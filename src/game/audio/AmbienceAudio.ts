import { clamp } from '../utils'

export interface AmbienceDebug {
  wind: number
  air: number
  crowd: number
  level: number
  swell: number
  birdsTriggered: number
  racing: boolean
  paused: boolean
  crowdPan: number
}

function loop(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  return src
}

/**
 * Environmental bed: open-air wind, a wide low crowd/race murmur and sparse
 * original bird calls. The layers are persistent; only levels change.
 */
export class AmbienceAudio {
  private readonly ctx: AudioContext
  private readonly out: GainNode
  private readonly windGain: GainNode
  private readonly airGain: GainNode
  private readonly crowdGain: GainNode
  private readonly crowdPan: StereoPannerNode
  private readonly sources: AudioBufferSourceNode[] = []
  private readonly lfos: OscillatorNode[] = []
  private readonly onBird: (pan: number) => void
  private readonly windMod: GainNode
  private readonly airMod: GainNode
  private readonly crowdMod: GainNode
  private readonly crowdPanMod: GainNode

  private birdTimer = 2.2
  private birdsTriggered = 0
  private swellLevel = 0
  private last: AmbienceDebug = {
    wind: 0.2,
    air: 0.03,
    crowd: 0.06,
    level: 0.45,
    swell: 0,
    birdsTriggered: 0,
    racing: false,
    paused: false,
    crowdPan: 0,
  }

  constructor(
    ctx: AudioContext,
    destination: AudioNode,
    whiteNoise: AudioBuffer,
    pinkNoise: AudioBuffer,
    crowdNoise: AudioBuffer,
    onBird: (pan: number) => void,
  ) {
    this.ctx = ctx
    this.onBird = onBird
    this.out = ctx.createGain()
    this.out.gain.value = 0.45
    this.out.connect(destination)

    // Wind through the open parkland.
    const windSrc = loop(ctx, pinkNoise)
    const windFilter = ctx.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = 430
    windFilter.Q.value = 0.55
    this.windGain = ctx.createGain()
    this.windGain.gain.value = 0.2
    windSrc.connect(windFilter).connect(this.windGain).connect(this.out)

    // Soft upper air layer.
    const airSrc = loop(ctx, whiteNoise)
    const airFilter = ctx.createBiquadFilter()
    airFilter.type = 'bandpass'
    airFilter.frequency.value = 2600
    airFilter.Q.value = 0.35
    this.airGain = ctx.createGain()
    this.airGain.gain.value = 0.028
    airSrc.connect(airFilter).connect(this.airGain).connect(this.out)

    // Stereo crowd / race murmur.
    const crowdSrc = loop(ctx, crowdNoise)
    const crowdLow = ctx.createBiquadFilter()
    crowdLow.type = 'bandpass'
    crowdLow.frequency.value = 440
    crowdLow.Q.value = 0.32
    const crowdHigh = ctx.createBiquadFilter()
    crowdHigh.type = 'bandpass'
    crowdHigh.frequency.value = 1080
    crowdHigh.Q.value = 0.7
    this.crowdGain = ctx.createGain()
    this.crowdGain.gain.value = 0.06
    this.crowdPan = ctx.createStereoPanner()
    this.crowdPan.pan.value = 0
    crowdSrc.connect(crowdLow).connect(this.crowdGain)
    crowdSrc.connect(crowdHigh).connect(this.crowdGain)
    this.crowdGain.connect(this.crowdPan).connect(this.out)

    this.sources.push(windSrc, airSrc, crowdSrc)

    // Slow organic modulation for wind and crowd.
    const makeLfo = (freq: number, depth: number, param: AudioParam): GainNode => {
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.value = freq
      const g = ctx.createGain()
      g.gain.value = depth
      lfo.connect(g).connect(param)
      lfo.start()
      this.lfos.push(lfo)
      return g
    }
    this.windMod = makeLfo(0.085, 0.055, this.windGain.gain)
    this.airMod = makeLfo(0.12, 0.008, this.airGain.gain)
    this.crowdMod = makeLfo(0.14, 0.022, this.crowdGain.gain)
    this.crowdPanMod = makeLfo(0.07, 0.22, this.crowdPan.pan)

    for (const src of this.sources) src.start()
  }

  /** Short crowd swell (race start, big moment). */
  swell(amount = 1): void {
    this.swellLevel = Math.min(1.5, this.swellLevel + amount)
  }

  update(dt: number, racing: boolean, paused: boolean): void {
    const now = this.ctx.currentTime
    this.swellLevel *= Math.exp(-dt / 0.9)

    const levelTarget = paused ? 0.3 : racing ? 0.6 : 0.46
    const crowdBase = (paused ? 0.035 : racing ? 0.075 : 0.062) + this.swellLevel * 0.06
    this.out.gain.setTargetAtTime(levelTarget, now, 0.18)
    this.crowdGain.gain.setTargetAtTime(clamp(crowdBase, 0, 0.2), now, 0.25)

    // Sparse bird calls while the player is not paused.
    if (!paused) {
      this.birdTimer -= dt
      if (this.birdTimer <= 0) {
        this.birdTimer = 3.4 + Math.random() * 4.6
        this.birdsTriggered++
        this.onBird(Math.random() * 1.2 - 0.6)
      }
    }

    this.last = {
      wind: 0.2,
      air: 0.028,
      crowd: clamp(crowdBase, 0, 0.2),
      level: levelTarget,
      swell: this.swellLevel,
      birdsTriggered: this.birdsTriggered,
      racing,
      paused,
      crowdPan: this.crowdPan.pan.value,
    }
  }

  getDebug(): AmbienceDebug {
    return { ...this.last }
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
    for (const lfo of this.lfos) {
      try {
        lfo.stop()
      } catch {
        // Already stopped.
      }
      lfo.disconnect()
    }
    this.windMod.disconnect()
    this.airMod.disconnect()
    this.crowdMod.disconnect()
    this.crowdPanMod.disconnect()
    this.out.disconnect()
  }
}
