import type { EngineWaves } from './Synth'
import { clamp } from '../utils'

export interface EngineDebug {
  rpm: number
  firingHz: number
  load: number
  exhaustCutoffHz: number
  exhaustGain: number
  intakeGain: number
  noiseGain: number
  nitroGain: number
  nitroWhineHz: number
  outGain: number
  shiftDip: number
  lope: number
}

function setParam(param: AudioParam, value: number, now: number, tau: number): void {
  param.setTargetAtTime(value, now, tau)
}

/**
 * Persistent synthesised engine for the player car.
 *
 * The graph is created once and only AudioParams change each frame: a firing
 * fundamental with two detuned growl oscillators through an exhaust shaper,
 * a sub layer, an intake layer, exhaust air noise and a separate nitro jet.
 */
export class EngineAudio {
  private readonly ctx: AudioContext
  private readonly out: GainNode
  private readonly growlA: OscillatorNode
  private readonly growlB: OscillatorNode
  private readonly sub: OscillatorNode
  private readonly intake: OscillatorNode
  private readonly shaperIn: GainNode
  private readonly exhaustFilter: BiquadFilterNode
  private readonly exhaustGain: GainNode
  private readonly subGain: GainNode
  private readonly intakeFilter: BiquadFilterNode
  private readonly intakeGain: GainNode
  private readonly noiseFilter: BiquadFilterNode
  private readonly noiseGain: GainNode
  private readonly noiseSrc: AudioBufferSourceNode
  private readonly nitroFilter: BiquadFilterNode
  private readonly nitroGain: GainNode
  private readonly nitroWhine: OscillatorNode
  private readonly nitroWhineGain: GainNode
  private readonly nitroNoiseSrc: AudioBufferSourceNode
  private readonly sources: Array<OscillatorNode | AudioBufferSourceNode> = []

  private lopePhase = 0
  private dip = 0
  private last: EngineDebug = {
    rpm: 950,
    firingHz: 47.5,
    load: 0,
    exhaustCutoffHz: 300,
    exhaustGain: 0.2,
    intakeGain: 0.02,
    noiseGain: 0.03,
    nitroGain: 0,
    nitroWhineHz: 220,
    outGain: 0,
    shiftDip: 0,
    lope: 0,
  }

  constructor(ctx: AudioContext, destination: AudioNode, waves: EngineWaves, noiseBuffer: AudioBuffer) {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(destination)

    // Growl oscillators -> waveshaper -> exhaust filter.
    this.growlA = ctx.createOscillator()
    this.growlA.setPeriodicWave(waves.growl)
    this.growlA.frequency.value = 47.5
    this.growlB = ctx.createOscillator()
    this.growlB.setPeriodicWave(waves.growl2)
    this.growlB.frequency.value = 47.5 * 1.006
    const gA = ctx.createGain()
    gA.gain.value = 0.5
    const gB = ctx.createGain()
    gB.gain.value = 0.5
    this.growlA.connect(gA)
    this.growlB.connect(gB)

    this.shaperIn = ctx.createGain()
    this.shaperIn.gain.value = 0.4
    gA.connect(this.shaperIn)
    gB.connect(this.shaperIn)

    const shaper = ctx.createWaveShaper()
    const curve = new Float32Array(2049)
    const drive = 2.4
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      // Slight asymmetry adds even harmonics for a rougher race-engine tone.
      curve[i] = Math.tanh(drive * x + 0.28 * drive * x * x)
    }
    shaper.curve = curve
    shaper.oversample = '2x'
    this.shaperIn.connect(shaper)

    this.exhaustFilter = ctx.createBiquadFilter()
    this.exhaustFilter.type = 'lowpass'
    this.exhaustFilter.frequency.value = 900
    this.exhaustFilter.Q.value = 1.3
    shaper.connect(this.exhaustFilter)
    this.exhaustGain = ctx.createGain()
    this.exhaustGain.gain.value = 0
    this.exhaustFilter.connect(this.exhaustGain)
    this.exhaustGain.connect(this.out)

    // Sub rumble at half the firing frequency.
    this.sub = ctx.createOscillator()
    this.sub.type = 'sine'
    this.sub.frequency.value = 23.75
    this.subGain = ctx.createGain()
    this.subGain.gain.value = 0
    this.sub.connect(this.subGain)
    this.subGain.connect(this.out)

    // Intake roar at twice the firing frequency.
    this.intake = ctx.createOscillator()
    this.intake.setPeriodicWave(waves.bright)
    this.intake.frequency.value = 95
    this.intakeFilter = ctx.createBiquadFilter()
    this.intakeFilter.type = 'bandpass'
    this.intakeFilter.Q.value = 0.8
    this.intakeFilter.frequency.value = 500
    this.intakeGain = ctx.createGain()
    this.intakeGain.gain.value = 0
    this.intake.connect(this.intakeFilter)
    this.intakeFilter.connect(this.intakeGain)
    this.intakeGain.connect(this.out)

    // Exhaust air noise.
    this.noiseSrc = ctx.createBufferSource()
    this.noiseSrc.buffer = noiseBuffer
    this.noiseSrc.loop = true
    this.noiseFilter = ctx.createBiquadFilter()
    this.noiseFilter.type = 'bandpass'
    this.noiseFilter.Q.value = 0.75
    this.noiseFilter.frequency.value = 900
    this.noiseGain = ctx.createGain()
    this.noiseGain.gain.value = 0
    this.noiseSrc.connect(this.noiseFilter)
    this.noiseFilter.connect(this.noiseGain)
    this.noiseGain.connect(this.out)

    // Nitro jet layer: filtered noise rush plus a rising whine.
    this.nitroNoiseSrc = ctx.createBufferSource()
    this.nitroNoiseSrc.buffer = noiseBuffer
    this.nitroNoiseSrc.loop = true
    this.nitroFilter = ctx.createBiquadFilter()
    this.nitroFilter.type = 'bandpass'
    this.nitroFilter.Q.value = 1.0
    this.nitroFilter.frequency.value = 800
    this.nitroGain = ctx.createGain()
    this.nitroGain.gain.value = 0
    this.nitroNoiseSrc.connect(this.nitroFilter)
    this.nitroFilter.connect(this.nitroGain)
    this.nitroGain.connect(this.out)

    this.nitroWhine = ctx.createOscillator()
    this.nitroWhine.type = 'sawtooth'
    this.nitroWhine.frequency.value = 320
    const whineFilter = ctx.createBiquadFilter()
    whineFilter.type = 'bandpass'
    whineFilter.frequency.value = 1100
    whineFilter.Q.value = 2.5
    this.nitroWhineGain = ctx.createGain()
    this.nitroWhineGain.gain.value = 0
    this.nitroWhine.connect(whineFilter)
    whineFilter.connect(this.nitroWhineGain)
    this.nitroWhineGain.connect(this.out)

    this.sources.push(this.growlA, this.growlB, this.sub, this.intake, this.noiseSrc, this.nitroNoiseSrc, this.nitroWhine)
    for (const src of this.sources) src.start()
  }

  /** Short torque-cut dip when the gearbox shifts. */
  onShift(): void {
    this.dip = 1
  }

  /**
   * @param dt frame delta in seconds
   * @param rpm smoothed engine rpm
   * @param load smoothed throttle load 0..1
   * @param nitroPower smoothed boost power 0..1
   */
  update(dt: number, rpm: number, load: number, nitroPower: number): void {
    const now = this.ctx.currentTime
    const rpmNorm = clamp((rpm - 950) / (8000 - 950), 0, 1)
    const driveLoad = clamp(load, 0, 1)
    const nitro = clamp(nitroPower, 0, 1)
    const firing = (rpm / 60) * 3 * (1 + 0.06 * nitro)

    // Idle lope and a tiny amount of high-rpm flutter.
    this.lopePhase += dt * Math.PI * 2 * (1.05 + rpmNorm * 2.4)
    const lope = Math.sin(this.lopePhase)
    this.dip *= Math.exp(-dt / 0.04)

    // Slightly longer frequency follow keeps pitch changes continuous through shifts.
    setParam(this.growlA.frequency, firing, now, 0.035)
    setParam(this.growlB.frequency, firing * 1.006, now, 0.035)
    setParam(this.sub.frequency, firing * 0.5, now, 0.04)
    setParam(this.intake.frequency, firing * 2, now, 0.035)

    const cutoff = 260 + rpmNorm * 2300 + driveLoad * 1100 + nitro * 900
    setParam(this.exhaustFilter.frequency, cutoff, now, 0.04)
    setParam(this.intakeFilter.frequency, 220 + rpmNorm * 2400 + driveLoad * 600, now, 0.04)
    setParam(this.noiseFilter.frequency, 520 + rpmNorm * 1400 + driveLoad * 600, now, 0.05)

    const shaperDrive = 0.35 + driveLoad * 0.45 + nitro * 0.2
    setParam(this.shaperIn.gain, shaperDrive, now, 0.05)
    setParam(this.exhaustGain.gain, (0.32 + 0.4 * driveLoad + 0.14 * nitro) * (0.72 + 0.28 * rpmNorm), now, 0.05)
    setParam(this.subGain.gain, 0.16 + 0.12 * rpmNorm + 0.05 * driveLoad, now, 0.06)
    setParam(this.intakeGain.gain, 0.02 + 0.11 * driveLoad * rpmNorm + 0.03 * nitro, now, 0.05)
    setParam(this.noiseGain.gain, (0.025 + 0.13 * driveLoad + 0.07 * nitro) * (0.55 + 0.45 * rpmNorm), now, 0.06)

    // Nitro jet.
    setParam(this.nitroFilter.frequency, 650 + 1050 * nitro + rpmNorm * 250, now, 0.08)
    setParam(this.nitroGain.gain, Math.pow(nitro, 1.2) * 0.32, now, 0.08)
    setParam(this.nitroWhine.frequency, 220 + 520 * nitro + 120 * rpmNorm, now, 0.08)
    setParam(this.nitroWhineGain.gain, nitro * 0.04, now, 0.08)

    // Master output of the engine voice, with idle wobble and shift dip.
    const wobble = 1 + 0.045 * lope * (1 - driveLoad * 0.55)
    const outGain = 0.86 * (0.72 + 0.28 * rpmNorm) * wobble * (1 - 0.32 * this.dip)
    setParam(this.out.gain, outGain, now, 0.04)

    this.last = {
      rpm,
      firingHz: firing,
      load: driveLoad,
      exhaustCutoffHz: cutoff,
      exhaustGain: (0.32 + 0.4 * driveLoad + 0.14 * nitro) * (0.72 + 0.28 * rpmNorm),
      intakeGain: 0.02 + 0.11 * driveLoad * rpmNorm + 0.03 * nitro,
      noiseGain: (0.025 + 0.13 * driveLoad + 0.07 * nitro) * (0.55 + 0.45 * rpmNorm),
      nitroGain: Math.pow(nitro, 1.2) * 0.32,
      nitroWhineHz: 220 + 520 * nitro + 120 * rpmNorm,
      outGain,
      shiftDip: this.dip,
      lope,
    }
  }

  getDebug(): EngineDebug {
    return { ...this.last, shiftDip: this.dip }
  }

  dispose(): void {
    for (const src of this.sources) {
      try {
        src.stop()
      } catch {
        // Source already stopped.
      }
      src.disconnect()
    }
    this.out.disconnect()
  }
}
