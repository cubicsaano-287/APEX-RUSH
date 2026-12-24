import type { EngineWaves } from './Synth'
import { clamp } from '../utils'

export interface EngineDebug {
  rpm: number
  firingHz: number
  load: number
  overrun: number
  exhaustCutoffHz: number
  roarCutoffHz: number
  /** Low body path gain (warm exhaust fundamentals). */
  exhaustGain: number
  /** Mid roar path gain (combustion harmonics at load). */
  roarGain: number
  subGain: number
  deepGain: number
  combustionGain: number
  intakeGain: number
  noiseGain: number
  mechanicalGain: number
  overrunGain: number
  nitroGain: number
  nitroWhineHz: number
  outGain: number
  shiftDip: number
  lope: number
  shaperDrive: number
  variation: number
}

function setParam(param: AudioParam, value: number, now: number, tau: number): void {
  param.setTargetAtTime(value, now, tau)
}

/**
 * Persistent synthesised engine for the player car.
 *
 * Layered procedural voice driven only by the existing rpm, throttle load and
 * nitro values:
 *  - exhaust pulse oscillators (soft + hard spectrum + second bank) through
 *    mild asymmetric saturation, then split into a warm low body path and a
 *    load-driven mid roar path with resonant exhaust shaping;
 *  - half-order and quarter-order sub layers for the deep foundation;
 *  - pink-noise combustion layer pulsed at firing rate, plus induction and
 *    exhaust-rasp noise;
 *  - low-level narrow-band mechanical texture;
 *  - an overrun rumble layer that appears on closed throttle at speed;
 *  - the separate nitro jet and whine.
 *
 * All sources and filters are created once. Only AudioParams and the LFO
 * phases change each frame, so there are no per-frame allocations and no
 * clicks from starting or stopping nodes.
 */
export class EngineAudio {
  private readonly ctx: AudioContext
  private readonly out: GainNode

  // Exhaust pulse banks and shaper.
  private readonly pulseDark: OscillatorNode
  private readonly pulseHard: OscillatorNode
  private readonly pulseBank: OscillatorNode
  private readonly pulseHardGain: GainNode
  private readonly shaperIn: GainNode

  // Low body path and mid roar path.
  private readonly exhaustFreqFilter: BiquadFilterNode
  private readonly exhaustGain: GainNode
  private readonly roarFilter: BiquadFilterNode
  private readonly roarGain: GainNode

  // Sub layers.
  private readonly sub: OscillatorNode
  private readonly subGain: GainNode
  private readonly deep: OscillatorNode
  private readonly deepGain: GainNode

  // Intake drone and induction air.
  private readonly intake: OscillatorNode
  private readonly intakeFilter: BiquadFilterNode
  private readonly intakeGain: GainNode
  private readonly intakeNoiseFilter: BiquadFilterNode
  private readonly intakeNoiseGain: GainNode

  // Pulsed combustion noise.
  private readonly combMod: OscillatorNode
  private readonly combModDepth: GainNode
  private readonly combFilter: BiquadFilterNode
  private readonly combGain: GainNode

  // Exhaust rasp, mechanical texture and overrun rumble.
  private readonly raspFilter: BiquadFilterNode
  private readonly raspGain: GainNode
  private readonly mechFilter: BiquadFilterNode
  private readonly mechGain: GainNode
  private readonly overrunFilter: BiquadFilterNode
  private readonly overrunGain: GainNode

  // Nitro jet.
  private readonly nitroFilter: BiquadFilterNode
  private readonly nitroGain: GainNode
  private readonly nitroWhine: OscillatorNode
  private readonly nitroWhineGain: GainNode

  private readonly sources: Array<OscillatorNode | AudioBufferSourceNode> = []

  private lopePhase = 0
  private time = 0
  private dip = 0
  private last: EngineDebug = {
    rpm: 950,
    firingHz: 47.5,
    load: 0,
    overrun: 0,
    exhaustCutoffHz: 330,
    roarCutoffHz: 1000,
    exhaustGain: 0.3,
    roarGain: 0.02,
    subGain: 0.1,
    deepGain: 0.015,
    combustionGain: 0.02,
    intakeGain: 0,
    noiseGain: 0,
    mechanicalGain: 0.012,
    overrunGain: 0,
    nitroGain: 0,
    nitroWhineHz: 220,
    outGain: 0,
    shiftDip: 0,
    lope: 0,
    shaperDrive: 0.36,
    variation: 0,
  }

  constructor(
    ctx: AudioContext,
    destination: AudioNode,
    waves: EngineWaves,
    whiteNoise: AudioBuffer,
    pinkNoise: AudioBuffer,
  ) {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(destination)

    // Shared looping noise sources. Each layer filters its own frequency band,
    // so two buffer sources cover all noise layers.
    const whiteSrc = ctx.createBufferSource()
    whiteSrc.buffer = whiteNoise
    whiteSrc.loop = true
    const pinkSrc = ctx.createBufferSource()
    pinkSrc.buffer = pinkNoise
    pinkSrc.loop = true

    // ---------------------------------------------------------- pulse core
    this.pulseDark = ctx.createOscillator()
    this.pulseDark.setPeriodicWave(waves.pulseDark)
    this.pulseDark.frequency.value = 47.5
    this.pulseHard = ctx.createOscillator()
    this.pulseHard.setPeriodicWave(waves.pulseHard)
    this.pulseHard.frequency.value = 47.5
    this.pulseBank = ctx.createOscillator()
    this.pulseBank.setPeriodicWave(waves.pulseBank)
    this.pulseBank.frequency.value = 47.5 * 1.006

    const gDark = ctx.createGain()
    gDark.gain.value = 0.45
    this.pulseHardGain = ctx.createGain()
    this.pulseHardGain.gain.value = 0.06
    const gBank = ctx.createGain()
    gBank.gain.value = 0.42

    this.shaperIn = ctx.createGain()
    this.shaperIn.gain.value = 0.36
    this.pulseDark.connect(gDark).connect(this.shaperIn)
    this.pulseHard.connect(this.pulseHardGain).connect(this.shaperIn)
    this.pulseBank.connect(gBank).connect(this.shaperIn)

    // Mild asymmetric saturation. The curve's mean is removed so it cannot
    // push DC into the output, and peaks are normalised to 1.
    const shaper = ctx.createWaveShaper()
    const curve = new Float32Array(2049)
    let mean = 0
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      const y = Math.tanh(2.0 * (x + 0.2 * x * x))
      curve[i] = y
      mean += y
    }
    mean /= curve.length
    let peak = 0
    for (let i = 0; i < curve.length; i++) {
      curve[i] -= mean
      const a = Math.abs(curve[i])
      if (a > peak) peak = a
    }
    if (peak > 0) {
      for (let i = 0; i < curve.length; i++) curve[i] /= peak
    }
    shaper.curve = curve
    shaper.oversample = '2x'
    this.shaperIn.connect(shaper)

    // Warm low body: low-shelf for the deep exhaust thump, then a low-pass
    // that opens with rpm and load but stays well below the old fizzy top.
    const lowShelf = ctx.createBiquadFilter()
    lowShelf.type = 'lowshelf'
    lowShelf.frequency.value = 110
    lowShelf.gain.value = 4.0
    shaper.connect(lowShelf)
    this.exhaustFreqFilter = ctx.createBiquadFilter()
    this.exhaustFreqFilter.type = 'lowpass'
    this.exhaustFreqFilter.frequency.value = 380
    this.exhaustFreqFilter.Q.value = 0.75
    lowShelf.connect(this.exhaustFreqFilter)
    this.exhaustGain = ctx.createGain()
    this.exhaustGain.gain.value = 0
    this.exhaustFreqFilter.connect(this.exhaustGain).connect(this.out)

    // Mid roar: high-passed pulse harmonics with a resonant peak around the
    // exhaust pipe's mid formant. Its gain rises sharply with throttle load.
    const roarHP = ctx.createBiquadFilter()
    roarHP.type = 'highpass'
    roarHP.frequency.value = 260
    roarHP.Q.value = 0.7
    shaper.connect(roarHP)
    const roarPeak = ctx.createBiquadFilter()
    roarPeak.type = 'peaking'
    roarPeak.frequency.value = 600
    roarPeak.Q.value = 0.85
    roarPeak.gain.value = 4.5
    roarHP.connect(roarPeak)
    this.roarFilter = ctx.createBiquadFilter()
    this.roarFilter.type = 'lowpass'
    this.roarFilter.frequency.value = 900
    this.roarFilter.Q.value = 0.7
    roarPeak.connect(this.roarFilter)
    this.roarGain = ctx.createGain()
    this.roarGain.gain.value = 0
    this.roarFilter.connect(this.roarGain).connect(this.out)

    // ---------------------------------------------------------- sub layers
    this.sub = ctx.createOscillator()
    this.sub.setPeriodicWave(waves.sub)
    this.sub.frequency.value = 23.75
    this.subGain = ctx.createGain()
    this.subGain.gain.value = 0
    this.sub.connect(this.subGain).connect(this.out)

    this.deep = ctx.createOscillator()
    this.deep.setPeriodicWave(waves.deep)
    this.deep.frequency.value = 11.875
    this.deepGain = ctx.createGain()
    this.deepGain.gain.value = 0
    this.deep.connect(this.deepGain).connect(this.out)

    // ------------------------------------------------------- intake layers
    this.intake = ctx.createOscillator()
    this.intake.setPeriodicWave(waves.intake)
    this.intake.frequency.value = 95
    this.intakeFilter = ctx.createBiquadFilter()
    this.intakeFilter.type = 'bandpass'
    this.intakeFilter.frequency.value = 380
    this.intakeFilter.Q.value = 0.75
    this.intakeGain = ctx.createGain()
    this.intakeGain.gain.value = 0
    this.intake.connect(this.intakeFilter).connect(this.intakeGain).connect(this.out)

    this.intakeNoiseFilter = ctx.createBiquadFilter()
    this.intakeNoiseFilter.type = 'bandpass'
    this.intakeNoiseFilter.frequency.value = 500
    this.intakeNoiseFilter.Q.value = 0.6
    this.intakeNoiseGain = ctx.createGain()
    this.intakeNoiseGain.gain.value = 0
    whiteSrc.connect(this.intakeNoiseFilter).connect(this.intakeNoiseGain).connect(this.out)

    // ------------------------------------------------ combustion noise layer
    // Pink noise through a moving band-pass. A sine at firing frequency
    // modulates the gain so the noise pulses once per cylinder firing, giving
    // a chuffing combustion texture instead of steady hiss.
    this.combMod = ctx.createOscillator()
    this.combMod.type = 'sine'
    this.combMod.frequency.value = 47.5
    this.combModDepth = ctx.createGain()
    this.combModDepth.gain.value = 0.01
    this.combMod.connect(this.combModDepth)
    this.combFilter = ctx.createBiquadFilter()
    this.combFilter.type = 'bandpass'
    this.combFilter.frequency.value = 226
    this.combFilter.Q.value = 0.55
    const combLP = ctx.createBiquadFilter()
    combLP.type = 'lowpass'
    combLP.frequency.value = 1600
    combLP.Q.value = 0.6
    this.combGain = ctx.createGain()
    this.combGain.gain.value = 0
    pinkSrc.connect(this.combFilter).connect(combLP).connect(this.combGain).connect(this.out)
    this.combModDepth.connect(this.combGain.gain)

    // ------------------------------------------------- exhaust/mech texture
    this.raspFilter = ctx.createBiquadFilter()
    this.raspFilter.type = 'bandpass'
    this.raspFilter.frequency.value = 1100
    this.raspFilter.Q.value = 0.85
    const raspLP = ctx.createBiquadFilter()
    raspLP.type = 'lowpass'
    raspLP.frequency.value = 3200
    raspLP.Q.value = 0.6
    this.raspGain = ctx.createGain()
    this.raspGain.gain.value = 0
    whiteSrc.connect(this.raspFilter).connect(raspLP).connect(this.raspGain).connect(this.out)

    this.mechFilter = ctx.createBiquadFilter()
    this.mechFilter.type = 'bandpass'
    this.mechFilter.frequency.value = 1900
    this.mechFilter.Q.value = 2.2
    this.mechGain = ctx.createGain()
    this.mechGain.gain.value = 0
    whiteSrc.connect(this.mechFilter).connect(this.mechGain).connect(this.out)

    // Overrun rumble: low-mid noise that fades in on closed throttle at speed.
    this.overrunFilter = ctx.createBiquadFilter()
    this.overrunFilter.type = 'bandpass'
    this.overrunFilter.frequency.value = 170
    this.overrunFilter.Q.value = 1.6
    const overrunLP = ctx.createBiquadFilter()
    overrunLP.type = 'lowpass'
    overrunLP.frequency.value = 800
    overrunLP.Q.value = 0.6
    this.overrunGain = ctx.createGain()
    this.overrunGain.gain.value = 0
    whiteSrc.connect(this.overrunFilter).connect(overrunLP).connect(this.overrunGain).connect(this.out)

    // ---------------------------------------------------------- nitro layers
    this.nitroFilter = ctx.createBiquadFilter()
    this.nitroFilter.type = 'bandpass'
    this.nitroFilter.Q.value = 1.0
    this.nitroFilter.frequency.value = 800
    this.nitroGain = ctx.createGain()
    this.nitroGain.gain.value = 0
    whiteSrc.connect(this.nitroFilter).connect(this.nitroGain).connect(this.out)

    this.nitroWhine = ctx.createOscillator()
    this.nitroWhine.type = 'sawtooth'
    this.nitroWhine.frequency.value = 320
    const whineFilter = ctx.createBiquadFilter()
    whineFilter.type = 'bandpass'
    whineFilter.frequency.value = 1100
    whineFilter.Q.value = 2.5
    this.nitroWhineGain = ctx.createGain()
    this.nitroWhineGain.gain.value = 0
    this.nitroWhine.connect(whineFilter).connect(this.nitroWhineGain).connect(this.out)

    this.sources.push(
      this.pulseDark,
      this.pulseHard,
      this.pulseBank,
      this.sub,
      this.deep,
      this.intake,
      this.combMod,
      this.nitroWhine,
      whiteSrc,
      pinkSrc,
    )
    for (const src of this.sources) src.start()
  }

  /** Short torque-cut dip when the gearbox shifts. */
  onShift(): void {
    this.dip = 1
  }

  /**
   * @param dt frame delta in seconds
   * @param rpm smoothed engine rpm (existing gearbox output)
   * @param load smoothed throttle load 0..1
   * @param nitroPower smoothed boost power 0..1
   */
  update(dt: number, rpm: number, load: number, nitroPower: number): void {
    const now = this.ctx.currentTime
    const step = clamp(dt, 0, 0.05)
    const rpmNorm = clamp((rpm - 950) / (8000 - 950), 0, 1)
    const driveLoad = clamp(load, 0, 1)
    const nitro = clamp(nitroPower, 0, 1)

    // Closed-throttle overrun at speed: drives the engine-braking rumble.
    const overrun = clamp(1 - driveLoad * 2.2, 0, 1) * clamp((rpm - 1500) / 3000, 0, 1)

    // Idle lope (slow wobble plus a half-rate component) and non-repeating
    // drift so the tone never feels locked to a static oscillator.
    this.time += step
    const t = this.time
    const variation = 0.5 * Math.sin(t * 2.3 + 1.1) + 0.3 * Math.sin(t * 5.9 + 0.3) + 0.2 * Math.sin(t * 13.7 + 2.1)
    this.lopePhase += step * Math.PI * 2 * (1.2 + rpmNorm * 2.6)
    const lope = Math.sin(this.lopePhase) + 0.35 * Math.sin(this.lopePhase * 0.5 + 0.6)
    const lopeDepth = 0.085 * (1 - 0.55 * driveLoad) * (1 - 0.6 * rpmNorm)
    this.dip *= Math.exp(-step / 0.045)

    const firingBase = (rpm / 60) * 3
    const firing = firingBase * (1 + 0.06 * nitro) * (1 + 0.003 * lope * (1 - 0.5 * driveLoad) + 0.0008 * variation)

    setParam(this.pulseDark.frequency, firing, now, 0.035)
    setParam(this.pulseHard.frequency, firing, now, 0.035)
    setParam(this.pulseBank.frequency, firing * 1.006 + 0.25 * lope * (1 - 0.45 * driveLoad), now, 0.04)
    setParam(this.sub.frequency, firing * 0.5, now, 0.04)
    setParam(this.deep.frequency, firing * 0.25, now, 0.045)
    setParam(this.intake.frequency, firing * 2, now, 0.035)
    setParam(this.combMod.frequency, firing, now, 0.035)

    // Load changes the pulse mix and saturation before the filters, so full
    // throttle adds harmonics at the source rather than only turning volume up.
    const hardMix = 0.06 + 0.42 * Math.pow(driveLoad, 1.15) + 0.1 * nitro
    const shaperDrive = 0.38 + 0.34 * driveLoad + 0.1 * nitro
    setParam(this.pulseHardGain.gain, hardMix, now, 0.05)
    setParam(this.shaperIn.gain, shaperDrive, now, 0.05)

    // Exhaust voicing.
    const cutoff = 380 + rpmNorm * 1700 + driveLoad * 450 + nitro * 250
    const roarCutoff = 900 + rpmNorm * 1600 + driveLoad * 450 + nitro * 200
    const exhaustGain = (0.32 + 0.27 * driveLoad + 0.1 * nitro) * (0.78 + 0.22 * rpmNorm)
    const roarGain = (0.015 + 0.29 * Math.pow(driveLoad, 1.35) + 0.075 * nitro) * (0.42 + 0.58 * rpmNorm)
    setParam(this.exhaustFreqFilter.frequency, cutoff * (1 + 0.03 * variation), now, 0.045)
    setParam(this.roarFilter.frequency, roarCutoff, now, 0.045)
    setParam(this.exhaustGain.gain, exhaustGain, now, 0.05)
    setParam(this.roarGain.gain, roarGain, now, 0.05)

    // Deep foundation.
    const subGain = 0.075 + 0.1 * rpmNorm + 0.06 * driveLoad + 0.03 * nitro + 0.025 * overrun * (0.5 + rpmNorm)
    const deepGain = 0.008 + 0.09 * rpmNorm + 0.045 * driveLoad + 0.02 * nitro + 0.02 * overrun * rpmNorm
    setParam(this.subGain.gain, subGain, now, 0.06)
    setParam(this.deepGain.gain, deepGain, now, 0.06)

    // Pulsing combustion noise.
    const combLevel = (0.025 + 0.125 * Math.pow(driveLoad, 0.9) + 0.05 * nitro) * (0.52 + 0.48 * rpmNorm) * (1 + 0.06 * variation)
    setParam(this.combFilter.frequency, 130 + firing * 1.7 + rpmNorm * 100, now, 0.05)
    setParam(this.combGain.gain, combLevel, now, 0.06)
    setParam(this.combModDepth.gain, combLevel * 0.38, now, 0.06)

    // Induction drone and air.
    const intakeGain = (0.004 + 0.055 * Math.pow(driveLoad, 1.4)) * (0.3 + 0.7 * rpmNorm) + 0.022 * nitro
    setParam(this.intakeFilter.frequency, 380 + rpmNorm * 1050 + driveLoad * 280 + nitro * 150, now, 0.04)
    setParam(this.intakeGain.gain, intakeGain, now, 0.05)

    const intakeNoiseGain = (0.006 + 0.034 * Math.pow(driveLoad, 1.2)) * (0.35 + 0.65 * rpmNorm) + 0.018 * nitro
    setParam(this.intakeNoiseFilter.frequency, 500 + rpmNorm * 1100 + driveLoad * 250, now, 0.045)
    setParam(this.intakeNoiseGain.gain, intakeNoiseGain, now, 0.055)

    // Exhaust rasp, mechanical texture and overrun rumble.
    const raspGain = (0.003 + 0.028 * driveLoad) * Math.pow(rpmNorm, 1.2) * (1 + 0.3 * nitro) * (1 + 0.08 * variation)
    setParam(this.raspFilter.frequency, 1100 + rpmNorm * 900 + driveLoad * 300, now, 0.05)
    setParam(this.raspGain.gain, raspGain, now, 0.06)

    const mechanicalGain = 0.01 + 0.016 * rpmNorm + 0.006 * driveLoad
    setParam(this.mechFilter.frequency, 1900 + rpmNorm * 1000 + 30 * variation, now, 0.06)
    setParam(this.mechGain.gain, mechanicalGain, now, 0.06)

    const overrunGain = overrun * (0.07 + 0.12 * rpmNorm)
    setParam(this.overrunFilter.frequency, 170 + rpmNorm * 210 + 20 * lope, now, 0.06)
    setParam(this.overrunGain.gain, overrunGain, now, 0.07)

    // Nitro jet.
    const nitroGain = Math.pow(nitro, 1.2) * 0.3
    const nitroWhineGain = nitro * 0.032
    setParam(this.nitroFilter.frequency, 650 + 1050 * nitro + rpmNorm * 250, now, 0.08)
    setParam(this.nitroGain.gain, nitroGain, now, 0.08)
    setParam(this.nitroWhine.frequency, 220 + 520 * nitro + 120 * rpmNorm, now, 0.08)
    setParam(this.nitroWhineGain.gain, nitroWhineGain, now, 0.08)

    // Master output of the engine voice, with idle lope and shift dip.
    const wobble = 1 + lopeDepth * lope * (1 - 0.15 * driveLoad)
    const outGain = 0.95 * (0.82 + 0.18 * rpmNorm) * wobble * (1 - 0.4 * this.dip)
    setParam(this.out.gain, outGain, now, 0.04)

    this.last = {
      rpm,
      firingHz: firing,
      load: driveLoad,
      overrun,
      exhaustCutoffHz: cutoff,
      roarCutoffHz: roarCutoff,
      exhaustGain,
      roarGain,
      subGain,
      deepGain,
      combustionGain: combLevel,
      intakeGain,
      noiseGain: intakeNoiseGain + raspGain,
      mechanicalGain,
      overrunGain,
      nitroGain,
      nitroWhineHz: 220 + 520 * nitro + 120 * rpmNorm,
      outGain,
      shiftDip: this.dip,
      lope,
      shaperDrive,
      variation,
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
