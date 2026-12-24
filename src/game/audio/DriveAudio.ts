import { clamp } from '../utils'

export interface DriveInput {
  forwardSpeed: number
  slipAngle: number
  drifting: boolean
  braking: boolean
  throttle: number
  brake: number
  handbrake: boolean
  latAccel: number
  longAccel: number
  nitroPower: number
}

export interface DriveDebug {
  skid: number
  screech: number
  squealHz: number
  roadLow: number
  roadHiss: number
  wind: number
  brake: number
  brakeSqueal: number
  scrape: number
  scrapeEvents: number
  gains: { skid: number; skidHigh: number; squeal: number; roadLow: number; roadHiss: number; wind: number; brake: number; brakeSqueal: number; scrape: number }
}

function loopSource(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  return src
}

function gainNode(ctx: AudioContext, value = 0): GainNode {
  const g = ctx.createGain()
  g.gain.value = value
  return g
}

/**
 * Persistent continuous driving layers: tyre scrub/squeal, road rolling noise,
 * wind, brakes and barrier scraping. All sources are created once here; the
 * per-frame update only moves AudioParams and gain targets.
 */
export class DriveAudio {
  private readonly ctx: AudioContext
  private readonly out: GainNode
  private readonly sources: AudioBufferSourceNode[] = []
  private readonly skidFilterA: BiquadFilterNode
  private readonly skidFilterB: BiquadFilterNode
  private readonly squealOsc: OscillatorNode
  private readonly squealFilter: BiquadFilterNode
  private readonly vibrato: OscillatorNode
  private readonly vibratoDepth: GainNode
  private readonly gSkid: GainNode
  private readonly gSkidHigh: GainNode
  private readonly gSqueal: GainNode
  private readonly roadLowFilter: BiquadFilterNode
  private readonly roadHissFilter: BiquadFilterNode
  private readonly windFilter: BiquadFilterNode
  private readonly gRoadLow: GainNode
  private readonly gRoadHiss: GainNode
  private readonly gWind: GainNode
  private readonly gBrake: GainNode
  private readonly gBrakeHi: GainNode
  private readonly gScrape: GainNode
  private readonly gScrapeHigh: GainNode

  private scrapeTimer = 0
  private scrapeLevel = 0
  private scrapeEvents = 0
  private last: DriveDebug = {
    skid: 0,
    screech: 0,
    squealHz: 940,
    roadLow: 0,
    roadHiss: 0,
    wind: 0,
    brake: 0,
    brakeSqueal: 0,
    scrape: 0,
    scrapeEvents: 0,
    gains: { skid: 0, skidHigh: 0, squeal: 0, roadLow: 0, roadHiss: 0, wind: 0, brake: 0, brakeSqueal: 0, scrape: 0 },
  }

  constructor(ctx: AudioContext, destination: AudioNode, noiseBuffer: AudioBuffer) {
    this.ctx = ctx
    this.out = gainNode(ctx, 1)
    this.out.connect(destination)

    // ---- tyre scrub and squeal
    const skidNoise = loopSource(ctx, noiseBuffer)
    this.skidFilterA = ctx.createBiquadFilter()
    this.skidFilterA.type = 'bandpass'
    this.skidFilterA.frequency.value = 1050
    this.skidFilterA.Q.value = 2.2
    this.gSkid = gainNode(ctx)
    skidNoise.connect(this.skidFilterA).connect(this.gSkid).connect(this.out)

    this.skidFilterB = ctx.createBiquadFilter()
    this.skidFilterB.type = 'bandpass'
    this.skidFilterB.frequency.value = 1700
    this.skidFilterB.Q.value = 6.5
    this.gSkidHigh = gainNode(ctx)
    skidNoise.connect(this.skidFilterB).connect(this.gSkidHigh).connect(this.out)

    this.squealOsc = ctx.createOscillator()
    this.squealOsc.type = 'triangle'
    this.squealOsc.frequency.value = 940
    this.squealFilter = ctx.createBiquadFilter()
    this.squealFilter.type = 'bandpass'
    this.squealFilter.frequency.value = 1000
    this.squealFilter.Q.value = 3.2
    this.gSqueal = gainNode(ctx)
    this.squealOsc.connect(this.squealFilter).connect(this.gSqueal).connect(this.out)
    this.vibrato = ctx.createOscillator()
    this.vibrato.type = 'sine'
    this.vibrato.frequency.value = 7
    this.vibratoDepth = gainNode(ctx, 26)
    this.vibrato.connect(this.vibratoDepth).connect(this.squealOsc.frequency)

    // ---- road / tyre rolling noise and wind rush
    const roadNoise = loopSource(ctx, noiseBuffer)
    this.roadLowFilter = ctx.createBiquadFilter()
    this.roadLowFilter.type = 'lowpass'
    this.roadLowFilter.frequency.value = 360
    this.roadLowFilter.Q.value = 0.7
    this.gRoadLow = gainNode(ctx)
    roadNoise.connect(this.roadLowFilter).connect(this.gRoadLow).connect(this.out)

    this.roadHissFilter = ctx.createBiquadFilter()
    this.roadHissFilter.type = 'bandpass'
    this.roadHissFilter.frequency.value = 1100
    this.roadHissFilter.Q.value = 0.45
    this.gRoadHiss = gainNode(ctx)
    roadNoise.connect(this.roadHissFilter).connect(this.gRoadHiss).connect(this.out)

    const windNoise = loopSource(ctx, noiseBuffer)
    this.windFilter = ctx.createBiquadFilter()
    this.windFilter.type = 'bandpass'
    this.windFilter.frequency.value = 620
    this.windFilter.Q.value = 0.35
    this.gWind = gainNode(ctx)
    windNoise.connect(this.windFilter).connect(this.gWind).connect(this.out)

    // ---- brakes
    const brakeNoise = loopSource(ctx, noiseBuffer)
    const brakeFilter = ctx.createBiquadFilter()
    brakeFilter.type = 'bandpass'
    brakeFilter.frequency.value = 680
    brakeFilter.Q.value = 1.0
    this.gBrake = gainNode(ctx)
    brakeNoise.connect(brakeFilter).connect(this.gBrake).connect(this.out)

    const brakeHiFilter = ctx.createBiquadFilter()
    brakeHiFilter.type = 'bandpass'
    brakeHiFilter.frequency.value = 2700
    brakeHiFilter.Q.value = 4.0
    this.gBrakeHi = gainNode(ctx)
    brakeNoise.connect(brakeHiFilter).connect(this.gBrakeHi).connect(this.out)

    // ---- barrier scrape
    const scrapeNoise = loopSource(ctx, noiseBuffer)
    const scrapeFilter = ctx.createBiquadFilter()
    scrapeFilter.type = 'bandpass'
    scrapeFilter.frequency.value = 860
    scrapeFilter.Q.value = 2.4
    this.gScrape = gainNode(ctx)
    scrapeNoise.connect(scrapeFilter).connect(this.gScrape).connect(this.out)

    const scrapeFilterHi = ctx.createBiquadFilter()
    scrapeFilterHi.type = 'bandpass'
    scrapeFilterHi.frequency.value = 1720
    scrapeFilterHi.Q.value = 5.2
    this.gScrapeHigh = gainNode(ctx)
    scrapeNoise.connect(scrapeFilterHi).connect(this.gScrapeHigh).connect(this.out)

    this.sources.push(skidNoise, roadNoise, windNoise, brakeNoise, scrapeNoise)
    for (const src of this.sources) src.start()
    this.squealOsc.start()
    this.vibrato.start()
  }

  /** Called when the physics reports contact with a static barrier. */
  triggerScrape(strength: number): void {
    this.scrapeTimer = 0.17
    this.scrapeLevel = Math.max(this.scrapeLevel * 0.6, clamp(strength, 0, 1))
    this.scrapeEvents++
  }

  reset(): void {
    this.scrapeTimer = 0
    this.scrapeLevel = 0
  }

  update(dt: number, input: DriveInput): void {
    const now = this.ctx.currentTime
    const speedAbs = Math.abs(input.forwardSpeed)
    const speedNorm = clamp(speedAbs / 56, 0, 1)

    // Tyre scrub: normal grip stays silent; slides, drifts, handbrake and
    // hard lockup or launch wheelspin produce screech.
    const speedFactor = clamp((speedAbs - 1.5) / 9, 0, 1)
    const slide = clamp((Math.abs(input.slipAngle) - 0.06) / 0.24, 0, 1)
    let skid = slide * speedFactor
    if (input.drifting) skid = Math.max(skid, 0.6 * speedFactor)
    if (input.handbrake && speedAbs > 2.2) skid = Math.max(skid, 0.68 * clamp((speedAbs - 2.2) / 6, 0, 1))
    if (input.braking && speedAbs > 8 && Math.abs(input.latAccel) > 8) skid = Math.max(skid, 0.28)
    if (input.throttle > 0.85 && speedAbs > 0.8 && speedAbs < 16 && input.longAccel > 5.5) {
      skid = Math.max(skid, clamp((input.longAccel - 5.5) / 5, 0, 1) * 0.32)
    }
    skid = clamp(skid, 0, 1)

    const skidHz = 940 + 260 * skid + 5 * speedAbs
    this.skidFilterA.frequency.setTargetAtTime(980 + 200 * skid + 7 * speedAbs, now, 0.05)
    this.skidFilterB.frequency.setTargetAtTime(1620 + 240 * skid + 11 * speedAbs, now, 0.05)
    this.squealOsc.frequency.setTargetAtTime(skidHz, now, 0.05)
    this.squealFilter.frequency.setTargetAtTime(skidHz * 1.04, now, 0.05)
    this.vibrato.frequency.setTargetAtTime(6.8 + 2.2 * skid, now, 0.08)
    this.vibratoDepth.gain.setTargetAtTime(22 + 16 * skid, now, 0.08)
    this.gSkid.gain.setTargetAtTime(skid * 0.95, now, 0.05)
    this.gSkidHigh.gain.setTargetAtTime(skid * 0.6, now, 0.05)
    this.gSqueal.gain.setTargetAtTime(skid * 0.11, now, 0.06)

    // Road and wind noise rise with speed.
    const rolling = Math.pow(speedNorm, 0.7)
    const roadLow = rolling * 0.52
    const roadHiss = Math.pow(speedNorm, 1.2) * 0.36
    const wind = Math.pow(speedNorm, 1.7) * 0.4 + clamp(input.nitroPower, 0, 1) * 0.12
    this.roadLowFilter.frequency.setTargetAtTime(330 + 150 * speedNorm, now, 0.08)
    this.roadHissFilter.frequency.setTargetAtTime(1000 + 600 * speedNorm, now, 0.08)
    this.windFilter.frequency.setTargetAtTime(560 + 260 * speedNorm, now, 0.08)
    this.gRoadLow.gain.setTargetAtTime(roadLow, now, 0.08)
    this.gRoadHiss.gain.setTargetAtTime(roadHiss, now, 0.08)
    this.gWind.gain.setTargetAtTime(wind, now, 0.08)

    // Brake hiss / disc noise.
    const pressure = clamp(input.brake + (input.handbrake ? 0.5 : 0), 0, 1)
    const braking = input.braking || input.handbrake
    const brakeSpeed = clamp((speedAbs - 1.2) / 10, 0, 1)
    const brake = braking ? pressure * brakeSpeed * 0.3 : 0
    const brakeSqueal = braking ? pressure * brakeSpeed * 0.055 : 0
    this.gBrake.gain.setTargetAtTime(brake, now, 0.05)
    this.gBrakeHi.gain.setTargetAtTime(brakeSqueal, now, 0.06)

    // Wall scrape decays shortly after contact events stop.
    if (this.scrapeTimer > 0) this.scrapeTimer = Math.max(0, this.scrapeTimer - dt)
    const scrape = clamp(this.scrapeTimer / 0.17, 0, 1) * this.scrapeLevel * (0.35 + 0.65 * clamp(speedAbs / 12, 0, 1))
    this.gScrape.gain.setTargetAtTime(scrape * 0.95, now, 0.04)
    this.gScrapeHigh.gain.setTargetAtTime(scrape * 0.6, now, 0.04)

    this.last = {
      skid,
      screech: skid,
      squealHz: skidHz,
      roadLow,
      roadHiss,
      wind,
      brake,
      brakeSqueal,
      scrape,
      scrapeEvents: this.scrapeEvents,
      gains: {
        skid: this.gSkid.gain.value,
        skidHigh: this.gSkidHigh.gain.value,
        squeal: this.gSqueal.gain.value,
        roadLow: this.gRoadLow.gain.value,
        roadHiss: this.gRoadHiss.gain.value,
        wind: this.gWind.gain.value,
        brake: this.gBrake.gain.value,
        brakeSqueal: this.gBrakeHi.gain.value,
        scrape: this.gScrape.gain.value,
      },
    }
  }

  getDebug(): DriveDebug {
    return { ...this.last, gains: { ...this.last.gains } }
  }

  dispose(): void {
    for (const src of this.sources) {
      try {
        src.stop()
      } catch {
        // Already stopped.
      }
      src.disconnect()
    }
    this.squealOsc.stop()
    this.vibrato.stop()
    this.squealOsc.disconnect()
    this.vibrato.disconnect()
    this.out.disconnect()
  }
}
