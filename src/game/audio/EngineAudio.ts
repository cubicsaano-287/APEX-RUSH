import { clamp, RPM_IDLE, RPM_MAX } from '../utils'
import { createEngineWaves } from './Synth'
import {
  ENGINE_PROFILES,
  isEngineProfileId,
  type EngineCoreType,
  type EngineProfileId,
  type EngineVoice,
} from './engineProfiles'

export interface EngineDebug {
  profile: EngineProfileId
  profileLabel: string
  profileCore: EngineCoreType
  firingPerRev: number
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
  turboGain: number
  limiterCut: number
  limiterOver: number
  outGain: number
  shiftDip: number
  lope: number
  shaperDrive: number
  variation: number
}

function setParam(param: AudioParam, value: number, now: number, tau: number): void {
  param.setTargetAtTime(value, now, tau)
}

/** Asymmetric saturation curve, DC-free and normalised to a 1.0 peak. */
function buildShaperCurve(asymmetry: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049)
  let mean = 0
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    const y = Math.tanh(2.0 * (x + asymmetry * x * x))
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
  return curve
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
 *  - the separate nitro jet and whine;
 *  - a turbo spool layer for endurance and special profiles;
 *  - a soft limiter chop near the redline.
 *
 * Engine Audio V2 adds per-vehicle voices: each EngineVoice selects firing
 * order, exhaust waveforms, saturation, filter voicing, layer balance, turbo
 * and limiter character. All nodes are created once; setProfile swaps the
 * waveforms and tuning with a short output dip instead of rebuilding.
 */
export class EngineAudio {
  private readonly ctx: AudioContext
  private readonly out: GainNode
  private profileId: EngineProfileId
  private voice: EngineVoice

  // Exhaust pulse banks and shaper.
  private readonly pulseDark: OscillatorNode
  private readonly pulseHard: OscillatorNode
  private readonly pulseBank: OscillatorNode
  private readonly pulseHardGain: GainNode
  private readonly shaperIn: GainNode
  private readonly shaper: WaveShaperNode

  // Low body path and mid roar path.
  private readonly lowShelf: BiquadFilterNode
  private readonly exhaustFreqFilter: BiquadFilterNode
  private readonly exhaustGain: GainNode
  private readonly roarPeak: BiquadFilterNode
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

  // Turbo spool layer (silent on profiles with turbo = 0).
  private readonly turboOsc: OscillatorNode
  private readonly turboGain: GainNode
  private readonly turboNoiseFilter: BiquadFilterNode
  private readonly turboNoiseGain: GainNode

  private readonly sources: Array<OscillatorNode | AudioBufferSourceNode> = []

  private lopePhase = 0
  private time = 0
  private dip = 0
  private last: EngineDebug

  constructor(
    ctx: AudioContext,
    destination: AudioNode,
    whiteNoise: AudioBuffer,
    pinkNoise: AudioBuffer,
    profileId: EngineProfileId = 'flat4',
  ) {
    this.ctx = ctx
    this.profileId = isEngineProfileId(profileId) ? profileId : 'flat4'
    this.voice = ENGINE_PROFILES[this.profileId]
    const p = this.voice
    const waves = createEngineWaves(ctx, p.waves)
    const idleFiring = (RPM_IDLE / 60) * p.firingPerRev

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
    this.pulseDark.frequency.value = idleFiring
    this.pulseHard = ctx.createOscillator()
    this.pulseHard.setPeriodicWave(waves.pulseHard)
    this.pulseHard.frequency.value = idleFiring
    this.pulseBank = ctx.createOscillator()
    this.pulseBank.setPeriodicWave(waves.pulseBank)
    this.pulseBank.frequency.value = idleFiring * p.bankDetune

    const gDark = ctx.createGain()
    gDark.gain.value = 0.45
    this.pulseHardGain = ctx.createGain()
    this.pulseHardGain.gain.value = p.hardMixBase
    const gBank = ctx.createGain()
    gBank.gain.value = 0.42

    this.shaperIn = ctx.createGain()
    this.shaperIn.gain.value = p.shaperBase
    this.pulseDark.connect(gDark).connect(this.shaperIn)
    this.pulseHard.connect(this.pulseHardGain).connect(this.shaperIn)
    this.pulseBank.connect(gBank).connect(this.shaperIn)

    // Mild asymmetric saturation. The curve's mean is removed so it cannot
    // push DC into the output, and peaks are normalised to 1.
    const shaper = ctx.createWaveShaper()
    shaper.curve = buildShaperCurve(p.shaperAsym)
    shaper.oversample = '2x'
    this.shaper = shaper
    this.shaperIn.connect(shaper)

    // Warm low body: low-shelf for the deep exhaust thump, then a low-pass
    // that opens with rpm and load but stays well below the old fizzy top.
    const lowShelf = ctx.createBiquadFilter()
    lowShelf.type = 'lowshelf'
    lowShelf.frequency.value = 110
    lowShelf.gain.value = p.lowShelfGain
    this.lowShelf = lowShelf
    shaper.connect(lowShelf)
    this.exhaustFreqFilter = ctx.createBiquadFilter()
    this.exhaustFreqFilter.type = 'lowpass'
    this.exhaustFreqFilter.frequency.value = p.exhaustCutBase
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
    roarPeak.frequency.value = p.roarPeakHz
    roarPeak.Q.value = 0.85
    roarPeak.gain.value = p.roarPeakGain
    this.roarPeak = roarPeak
    roarHP.connect(roarPeak)
    this.roarFilter = ctx.createBiquadFilter()
    this.roarFilter.type = 'lowpass'
    this.roarFilter.frequency.value = p.roarCutBase
    this.roarFilter.Q.value = 0.7
    roarPeak.connect(this.roarFilter)
    this.roarGain = ctx.createGain()
    this.roarGain.gain.value = 0
    this.roarFilter.connect(this.roarGain).connect(this.out)

    // ---------------------------------------------------------- sub layers
    this.sub = ctx.createOscillator()
    this.sub.setPeriodicWave(waves.sub)
    this.sub.frequency.value = idleFiring * 0.5
    this.subGain = ctx.createGain()
    this.subGain.gain.value = 0
    this.sub.connect(this.subGain).connect(this.out)

    this.deep = ctx.createOscillator()
    this.deep.setPeriodicWave(waves.deep)
    this.deep.frequency.value = idleFiring * 0.25
    this.deepGain = ctx.createGain()
    this.deepGain.gain.value = 0
    this.deep.connect(this.deepGain).connect(this.out)

    // ------------------------------------------------------- intake layers
    this.intake = ctx.createOscillator()
    this.intake.setPeriodicWave(waves.intake)
    this.intake.frequency.value = idleFiring * p.intakeOrder
    this.intakeFilter = ctx.createBiquadFilter()
    this.intakeFilter.type = 'bandpass'
    this.intakeFilter.frequency.value = p.intakeFilterBase
    this.intakeFilter.Q.value = 0.75
    this.intakeGain = ctx.createGain()
    this.intakeGain.gain.value = 0
    this.intake.connect(this.intakeFilter).connect(this.intakeGain).connect(this.out)

    this.intakeNoiseFilter = ctx.createBiquadFilter()
    this.intakeNoiseFilter.type = 'bandpass'
    this.intakeNoiseFilter.frequency.value = p.intakeNoiseFilterBase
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
    this.combMod.frequency.value = idleFiring
    this.combModDepth = ctx.createGain()
    this.combModDepth.gain.value = 0.01
    this.combMod.connect(this.combModDepth)
    this.combFilter = ctx.createBiquadFilter()
    this.combFilter.type = 'bandpass'
    this.combFilter.frequency.value = p.combFilterBase + idleFiring * p.combFilterFiringMul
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
    this.raspFilter.frequency.value = p.raspFilterBase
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
    this.mechFilter.frequency.value = p.mechFilterBase
    this.mechFilter.Q.value = 2.2
    this.mechGain = ctx.createGain()
    this.mechGain.gain.value = 0
    whiteSrc.connect(this.mechFilter).connect(this.mechGain).connect(this.out)

    // Overrun rumble: low-mid noise that fades in on closed throttle at speed.
    this.overrunFilter = ctx.createBiquadFilter()
    this.overrunFilter.type = 'bandpass'
    this.overrunFilter.frequency.value = p.overrunFilterBase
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
    this.nitroFilter.frequency.value = p.nitroFilterBase
    this.nitroGain = ctx.createGain()
    this.nitroGain.gain.value = 0
    whiteSrc.connect(this.nitroFilter).connect(this.nitroGain).connect(this.out)

    this.nitroWhine = ctx.createOscillator()
    this.nitroWhine.type = 'sawtooth'
    this.nitroWhine.frequency.value = p.nitroWhineBase
    const whineFilter = ctx.createBiquadFilter()
    whineFilter.type = 'bandpass'
    whineFilter.frequency.value = 1100
    whineFilter.Q.value = 2.5
    this.nitroWhineGain = ctx.createGain()
    this.nitroWhineGain.gain.value = 0
    this.nitroWhine.connect(whineFilter).connect(this.nitroWhineGain).connect(this.out)

    // ---------------------------------------------------------- turbo spool
    // Sine whine plus filtered air. Silent until a profile sets turbo > 0.
    this.turboOsc = ctx.createOscillator()
    this.turboOsc.type = 'sine'
    this.turboOsc.frequency.value = p.turboFreqBase
    this.turboGain = ctx.createGain()
    this.turboGain.gain.value = 0
    this.turboOsc.connect(this.turboGain).connect(this.out)

    this.turboNoiseFilter = ctx.createBiquadFilter()
    this.turboNoiseFilter.type = 'bandpass'
    this.turboNoiseFilter.frequency.value = p.turboFreqBase
    this.turboNoiseFilter.Q.value = p.turboQ
    this.turboNoiseGain = ctx.createGain()
    this.turboNoiseGain.gain.value = 0
    whiteSrc.connect(this.turboNoiseFilter).connect(this.turboNoiseGain).connect(this.out)

    this.sources.push(
      this.pulseDark,
      this.pulseHard,
      this.pulseBank,
      this.sub,
      this.deep,
      this.intake,
      this.combMod,
      this.nitroWhine,
      this.turboOsc,
      whiteSrc,
      pinkSrc,
    )
    for (const src of this.sources) src.start()

    this.last = {
      profile: this.profileId,
      profileLabel: p.label,
      profileCore: p.core,
      firingPerRev: p.firingPerRev,
      rpm: RPM_IDLE,
      firingHz: idleFiring,
      load: 0,
      overrun: 0,
      exhaustCutoffHz: p.exhaustCutBase,
      roarCutoffHz: p.roarCutBase,
      exhaustGain: 0,
      roarGain: 0,
      subGain: 0,
      deepGain: 0,
      combustionGain: 0,
      intakeGain: 0,
      noiseGain: 0,
      mechanicalGain: 0,
      overrunGain: 0,
      nitroGain: 0,
      nitroWhineHz: p.nitroWhineBase,
      turboGain: 0,
      limiterCut: 1,
      limiterOver: 0,
      outGain: 0,
      shiftDip: 0,
      lope: 0,
      shaperDrive: p.shaperBase,
      variation: 0,
    }
  }

  get profile(): EngineProfileId {
    return this.profileId
  }

  /** Swap the engine voice without stopping or rebuilding the audio graph. */
  setProfile(id: EngineProfileId): void {
    if (!isEngineProfileId(id) || id === this.profileId) return
    this.profileId = id
    this.voice = ENGINE_PROFILES[id]
    const p = this.voice
    const waves = createEngineWaves(this.ctx, p.waves)
    this.pulseDark.setPeriodicWave(waves.pulseDark)
    this.pulseHard.setPeriodicWave(waves.pulseHard)
    this.pulseBank.setPeriodicWave(waves.pulseBank)
    this.sub.setPeriodicWave(waves.sub)
    this.deep.setPeriodicWave(waves.deep)
    this.intake.setPeriodicWave(waves.intake)
    this.shaper.curve = buildShaperCurve(p.shaperAsym)
    this.lowShelf.gain.value = p.lowShelfGain
    this.roarPeak.frequency.value = p.roarPeakHz
    this.roarPeak.gain.value = p.roarPeakGain
    this.turboNoiseFilter.Q.value = p.turboQ
    // Short dip hides the waveform swap; the new tuning glides in next frame.
    this.dip = Math.max(this.dip, 1)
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
    const p = this.voice
    const rpmNorm = clamp((rpm - RPM_IDLE) / (RPM_MAX - RPM_IDLE), 0, 1)
    const driveLoad = clamp(load, 0, 1)
    const nitro = clamp(nitroPower, 0, 1)
    const tau = p.freqTau

    // Closed-throttle overrun at speed: drives the engine-braking rumble.
    const overrun = clamp(1 - driveLoad * 2.2, 0, 1) * clamp((rpm - 1500) / 3000, 0, 1)

    // Idle lope (slow wobble plus a half-rate component) and non-repeating
    // drift so the tone never feels locked to a static oscillator.
    this.time += step
    const t = this.time
    const variation = 0.5 * Math.sin(t * 2.3 + 1.1) + 0.3 * Math.sin(t * 5.9 + 0.3) + 0.2 * Math.sin(t * 13.7 + 2.1)
    this.lopePhase += step * Math.PI * 2 * (1.2 + rpmNorm * 2.6)
    const lope = Math.sin(this.lopePhase) + 0.35 * Math.sin(this.lopePhase * 0.5 + 0.6)
    const lopeDepth = p.lopeDepth * (1 - 0.55 * driveLoad) * (1 - 0.6 * rpmNorm)
    this.dip *= Math.exp(-step / 0.045)

    const firingBase = (rpm / 60) * p.firingPerRev
    const firing = firingBase * (1 + p.nitroPitch * nitro) * (1 + 0.003 * lope * (1 - 0.5 * driveLoad) + 0.0008 * variation)

    setParam(this.pulseDark.frequency, firing, now, tau)
    setParam(this.pulseHard.frequency, firing, now, tau)
    setParam(this.pulseBank.frequency, firing * p.bankDetune + 0.25 * lope * (1 - 0.45 * driveLoad), now, tau * 1.15)
    setParam(this.sub.frequency, firing * 0.5, now, tau * 1.15)
    setParam(this.deep.frequency, firing * 0.25, now, tau * 1.3)
    setParam(this.intake.frequency, firing * p.intakeOrder, now, tau)
    setParam(this.combMod.frequency, firing, now, tau)

    // Soft limiter near the redline: level chop plus extra hard harmonics.
    const limiterOver = clamp((rpm - p.limiterStart) / Math.max(1, RPM_MAX - p.limiterStart), 0, 1)
    let limiterCut = 1
    const limiterAmount = Math.pow(limiterOver, 0.6)
    if (limiterOver > 0) {
      const chop = 0.5 + 0.5 * Math.sin(t * p.limiterRateHz * Math.PI * 2)
      limiterCut = 1 - p.limiterDepth * limiterAmount * (0.45 + 0.55 * chop)
    }
    const limiterBuzz = limiterAmount * p.limiterBuzz

    // Load changes the pulse mix and saturation before the filters, so full
    // throttle adds harmonics at the source rather than only turning volume up.
    const hardMix = clamp(
      p.hardMixBase + p.hardMixLoad * Math.pow(driveLoad, p.hardMixPower) + p.hardMixNitro * nitro + limiterBuzz * 0.35,
      0,
      1.3,
    )
    const shaperDrive = clamp(p.shaperBase + p.shaperLoad * driveLoad + p.shaperNitro * nitro + limiterBuzz * 0.3, 0.08, 1)
    setParam(this.pulseHardGain.gain, hardMix, now, 0.05)
    setParam(this.shaperIn.gain, shaperDrive, now, 0.05)

    // Exhaust voicing.
    const cutoff = (p.exhaustCutBase + rpmNorm * p.exhaustCutRpm + driveLoad * p.exhaustCutLoad + nitro * p.exhaustCutNitro) * (1 + 0.03 * variation)
    const roarCutoff = p.roarCutBase + rpmNorm * p.roarCutRpm + driveLoad * p.roarCutLoad + nitro * p.roarCutNitro
    const exhaustGain = (p.exhaustGainBase + p.exhaustGainLoad * driveLoad + p.exhaustGainNitro * nitro) * (p.exhaustGainRpmMin + p.exhaustGainRpmSpan * rpmNorm)
    const roarGain = (p.roarGainBase + p.roarGainLoad * Math.pow(driveLoad, p.roarGainPower) + p.roarGainNitro * nitro) * (p.roarGainRpmMin + p.roarGainRpmSpan * rpmNorm)
    setParam(this.exhaustFreqFilter.frequency, cutoff, now, tau * 1.3)
    setParam(this.roarFilter.frequency, roarCutoff, now, tau * 1.3)
    setParam(this.exhaustGain.gain, exhaustGain, now, 0.05)
    setParam(this.roarGain.gain, roarGain, now, 0.05)

    // Deep foundation.
    const subGain = p.subGainBase + p.subGainRpm * rpmNorm + p.subGainLoad * driveLoad + p.subGainNitro * nitro + p.subGainOverrun * overrun * (0.5 + rpmNorm)
    const deepGain = p.deepGainBase + p.deepGainRpm * rpmNorm + p.deepGainLoad * driveLoad + p.deepGainNitro * nitro + p.deepGainOverrun * overrun * rpmNorm
    setParam(this.subGain.gain, subGain, now, 0.06)
    setParam(this.deepGain.gain, deepGain, now, 0.06)

    // Pulsing combustion noise.
    const combLevel = (p.combBase + p.combLoad * Math.pow(driveLoad, p.combLoadPower) + p.combNitro * nitro) * (0.52 + 0.48 * rpmNorm) * (1 + 0.06 * variation)
    setParam(this.combFilter.frequency, p.combFilterBase + firing * p.combFilterFiringMul + rpmNorm * p.combFilterRpm, now, 0.05)
    setParam(this.combGain.gain, combLevel, now, 0.06)
    setParam(this.combModDepth.gain, combLevel * 0.38, now, 0.06)

    // Induction drone and air.
    const intakeGain = (p.intakeGainBase + p.intakeGainLoad * Math.pow(driveLoad, p.intakeGainPower)) * (p.intakeGainRpmMin + p.intakeGainRpmSpan * rpmNorm) + p.intakeGainNitro * nitro
    setParam(this.intakeFilter.frequency, p.intakeFilterBase + rpmNorm * p.intakeFilterRpm + driveLoad * p.intakeFilterLoad + nitro * p.intakeFilterNitro, now, 0.04)
    setParam(this.intakeGain.gain, intakeGain, now, 0.05)

    const intakeNoiseGain = (p.intakeNoiseBase + p.intakeNoiseLoad * Math.pow(driveLoad, p.intakeNoisePower)) * (p.intakeNoiseRpmMin + p.intakeNoiseRpmSpan * rpmNorm) + p.intakeNoiseNitro * nitro
    setParam(this.intakeNoiseFilter.frequency, p.intakeNoiseFilterBase + rpmNorm * p.intakeNoiseFilterRpm + driveLoad * p.intakeNoiseFilterLoad, now, 0.045)
    setParam(this.intakeNoiseGain.gain, intakeNoiseGain, now, 0.055)

    // Exhaust rasp, mechanical texture and overrun rumble.
    const raspGain = (p.raspBase + p.raspLoad * driveLoad) * Math.pow(rpmNorm, 1.2) * (1 + p.raspNitroMul * nitro) * (1 + 0.08 * variation)
    setParam(this.raspFilter.frequency, p.raspFilterBase + rpmNorm * p.raspFilterRpm + driveLoad * p.raspFilterLoad, now, 0.05)
    setParam(this.raspGain.gain, raspGain, now, 0.06)

    const mechanicalGain = p.mechBase + p.mechRpm * rpmNorm + p.mechLoad * driveLoad
    setParam(this.mechFilter.frequency, p.mechFilterBase + rpmNorm * p.mechFilterRpm + 30 * variation, now, 0.06)
    setParam(this.mechGain.gain, mechanicalGain, now, 0.06)

    const overrunGain = overrun * (p.overrunBase + p.overrunRpm * rpmNorm)
    setParam(this.overrunFilter.frequency, p.overrunFilterBase + rpmNorm * p.overrunFilterRpm + 20 * lope, now, 0.06)
    setParam(this.overrunGain.gain, overrunGain, now, 0.07)

    // Nitro jet.
    const nitroGain = Math.pow(nitro, 1.2) * p.nitroGainMul
    const nitroWhineGain = nitro * p.nitroWhineMul
    setParam(this.nitroFilter.frequency, p.nitroFilterBase + p.nitroFilterSweep * nitro + rpmNorm * p.nitroFilterRpm, now, 0.08)
    setParam(this.nitroGain.gain, nitroGain, now, 0.08)
    const nitroWhineHz = p.nitroWhineBase + p.nitroWhineSweep * nitro + p.nitroWhineRpm * rpmNorm
    setParam(this.nitroWhine.frequency, nitroWhineHz, now, 0.08)
    setParam(this.nitroWhineGain.gain, nitroWhineGain, now, 0.08)

    // Turbo spool: rises with throttle and rpm, settles a little on overrun.
    const turboSpool = p.turbo > 0 ? clamp(0.1 + 0.9 * Math.pow(driveLoad, 1.25), 0, 1) * (0.2 + 0.8 * rpmNorm) * (1 - 0.2 * overrun) : 0
    const turboGain = p.turbo * turboSpool * p.turboGain
    const turboNoiseGain = p.turbo * turboSpool * p.turboNoise
    const turboHz = p.turboFreqBase + p.turboFreqRpm * rpmNorm + 420 * driveLoad
    setParam(this.turboOsc.frequency, turboHz, now, 0.1)
    setParam(this.turboGain.gain, turboGain, now, 0.09)
    setParam(this.turboNoiseFilter.frequency, turboHz * 1.1 + 240 * driveLoad, now, 0.08)
    setParam(this.turboNoiseGain.gain, turboNoiseGain, now, 0.09)

    // Master output of the engine voice, with idle lope, shift dip and limiter.
    const wobble = 1 + lopeDepth * lope * (1 - 0.15 * driveLoad)
    const outGain = 0.95 * p.outputTrim * (0.82 + 0.18 * rpmNorm) * wobble * (1 - 0.4 * this.dip) * limiterCut
    setParam(this.out.gain, outGain, now, 0.04)

    this.last = {
      profile: this.profileId,
      profileLabel: p.label,
      profileCore: p.core,
      firingPerRev: p.firingPerRev,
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
      nitroWhineHz,
      turboGain,
      limiterCut,
      limiterOver,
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
