import { DEFAULT_ENGINE_WAVE_SHAPE, type EngineWaveShape } from './Synth'

/**
 * Engine Audio V2 — per-vehicle engine voices for APEX RUSH.
 *
 * Five core engine identities are used across the garage:
 *  - Flat-4: D roadsters (light, raspy, agile)
 *  - Inline-6: C GT and endurance cars (GT and Endurance voicings)
 *  - V8 GT: GT3 / GT2 / elite GT cars (deep, muscular)
 *  - V8 Open-Wheel: open-wheel racers (sharp, high-pitched, fast-revving)
 *  - Rotary: special performance car (smooth, high-revving, unusual)
 *
 * Every profile feeds the existing EngineAudio voice. Only the tuning
 * changes: firing order, exhaust waveform, saturation, filter voicing,
 * layer balance, turbo spool, limiter character and response speed.
 */

export type EngineProfileId =
  | 'flat4'
  | 'inline6-gt'
  | 'inline6-enduro'
  | 'v8-gt'
  | 'v8-open-wheel'
  | 'rotary'

export type EngineCoreType = 'flat4' | 'inline6' | 'v8-gt' | 'v8-open-wheel' | 'rotary'

export const ENGINE_PROFILE_ORDER: readonly EngineProfileId[] = [
  'flat4',
  'inline6-gt',
  'inline6-enduro',
  'v8-gt',
  'v8-open-wheel',
  'rotary',
]

export interface EngineVoice {
  id: EngineProfileId
  core: EngineCoreType
  /** Short name shown in the audio test bench and debug state. */
  label: string
  coreLabel: string
  /** Vehicle class that uses this voice. */
  vehicles: string
  /** One-line sound character. */
  character: string
  /** Raw voice loudness trim so every profile sits at a similar mix level. */
  outputTrim: number

  // --- firing and waveform ---
  firingPerRev: number
  intakeOrder: number
  bankDetune: number
  waves: EngineWaveShape

  // --- saturation and base body ---
  shaperAsym: number
  hardMixBase: number
  hardMixLoad: number
  hardMixPower: number
  hardMixNitro: number
  shaperBase: number
  shaperLoad: number
  shaperNitro: number
  lowShelfGain: number

  // --- exhaust low body ---
  exhaustCutBase: number
  exhaustCutRpm: number
  exhaustCutLoad: number
  exhaustCutNitro: number
  exhaustGainBase: number
  exhaustGainLoad: number
  exhaustGainNitro: number
  exhaustGainRpmMin: number
  exhaustGainRpmSpan: number

  // --- load-driven mid roar ---
  roarCutBase: number
  roarCutRpm: number
  roarCutLoad: number
  roarCutNitro: number
  roarPeakHz: number
  roarPeakGain: number
  roarGainBase: number
  roarGainLoad: number
  roarGainPower: number
  roarGainNitro: number
  roarGainRpmMin: number
  roarGainRpmSpan: number

  // --- sub foundation ---
  subGainBase: number
  subGainRpm: number
  subGainLoad: number
  subGainNitro: number
  subGainOverrun: number
  deepGainBase: number
  deepGainRpm: number
  deepGainLoad: number
  deepGainNitro: number
  deepGainOverrun: number

  // --- intake drone and induction air ---
  intakeGainBase: number
  intakeGainLoad: number
  intakeGainPower: number
  intakeGainNitro: number
  intakeGainRpmMin: number
  intakeGainRpmSpan: number
  intakeFilterBase: number
  intakeFilterRpm: number
  intakeFilterLoad: number
  intakeFilterNitro: number
  intakeNoiseBase: number
  intakeNoiseLoad: number
  intakeNoisePower: number
  intakeNoiseNitro: number
  intakeNoiseRpmMin: number
  intakeNoiseRpmSpan: number
  intakeNoiseFilterBase: number
  intakeNoiseFilterRpm: number
  intakeNoiseFilterLoad: number

  // --- combustion pulse noise ---
  combBase: number
  combLoad: number
  combLoadPower: number
  combNitro: number
  combFilterBase: number
  combFilterFiringMul: number
  combFilterRpm: number

  // --- exhaust rasp and mechanical texture ---
  raspBase: number
  raspLoad: number
  raspNitroMul: number
  raspFilterBase: number
  raspFilterRpm: number
  raspFilterLoad: number
  mechBase: number
  mechRpm: number
  mechLoad: number
  mechFilterBase: number
  mechFilterRpm: number

  // --- closed-throttle overrun ---
  overrunBase: number
  overrunRpm: number
  overrunFilterBase: number
  overrunFilterRpm: number
  lopeDepth: number

  // --- nitro ---
  nitroPitch: number
  nitroGainMul: number
  nitroWhineMul: number
  nitroFilterBase: number
  nitroFilterSweep: number
  nitroFilterRpm: number
  nitroWhineBase: number
  nitroWhineSweep: number
  nitroWhineRpm: number

  // --- turbo spool layer (endurance / special vehicles) ---
  turbo: number
  turboFreqBase: number
  turboFreqRpm: number
  turboQ: number
  turboGain: number
  turboNoise: number

  // --- limiter and response ---
  limiterStart: number
  limiterDepth: number
  limiterRateHz: number
  limiterBuzz: number
  freqTau: number
}

type EngineTuning = Omit<EngineVoice, 'id' | 'core' | 'label' | 'coreLabel' | 'vehicles' | 'character'>

const BASE_TUNING: EngineTuning = {
  outputTrim: 1,
  firingPerRev: 3,
  intakeOrder: 2,
  bankDetune: 1.006,
  waves: DEFAULT_ENGINE_WAVE_SHAPE,

  shaperAsym: 0.2,
  hardMixBase: 0.06,
  hardMixLoad: 0.42,
  hardMixPower: 1.15,
  hardMixNitro: 0.1,
  shaperBase: 0.38,
  shaperLoad: 0.34,
  shaperNitro: 0.1,
  lowShelfGain: 4.0,

  exhaustCutBase: 380,
  exhaustCutRpm: 1700,
  exhaustCutLoad: 450,
  exhaustCutNitro: 250,
  exhaustGainBase: 0.32,
  exhaustGainLoad: 0.27,
  exhaustGainNitro: 0.1,
  exhaustGainRpmMin: 0.78,
  exhaustGainRpmSpan: 0.22,

  roarCutBase: 900,
  roarCutRpm: 1600,
  roarCutLoad: 450,
  roarCutNitro: 200,
  roarPeakHz: 600,
  roarPeakGain: 4.5,
  roarGainBase: 0.015,
  roarGainLoad: 0.29,
  roarGainPower: 1.35,
  roarGainNitro: 0.075,
  roarGainRpmMin: 0.42,
  roarGainRpmSpan: 0.58,

  subGainBase: 0.075,
  subGainRpm: 0.1,
  subGainLoad: 0.06,
  subGainNitro: 0.03,
  subGainOverrun: 0.025,
  deepGainBase: 0.008,
  deepGainRpm: 0.09,
  deepGainLoad: 0.045,
  deepGainNitro: 0.02,
  deepGainOverrun: 0.02,

  intakeGainBase: 0.004,
  intakeGainLoad: 0.055,
  intakeGainPower: 1.4,
  intakeGainNitro: 0.022,
  intakeGainRpmMin: 0.3,
  intakeGainRpmSpan: 0.7,
  intakeFilterBase: 380,
  intakeFilterRpm: 1050,
  intakeFilterLoad: 280,
  intakeFilterNitro: 150,
  intakeNoiseBase: 0.006,
  intakeNoiseLoad: 0.034,
  intakeNoisePower: 1.2,
  intakeNoiseNitro: 0.018,
  intakeNoiseRpmMin: 0.35,
  intakeNoiseRpmSpan: 0.65,
  intakeNoiseFilterBase: 500,
  intakeNoiseFilterRpm: 1100,
  intakeNoiseFilterLoad: 250,

  combBase: 0.025,
  combLoad: 0.125,
  combLoadPower: 0.9,
  combNitro: 0.05,
  combFilterBase: 130,
  combFilterFiringMul: 1.7,
  combFilterRpm: 100,

  raspBase: 0.003,
  raspLoad: 0.028,
  raspNitroMul: 0.3,
  raspFilterBase: 1100,
  raspFilterRpm: 900,
  raspFilterLoad: 300,
  mechBase: 0.01,
  mechRpm: 0.016,
  mechLoad: 0.006,
  mechFilterBase: 1900,
  mechFilterRpm: 1000,

  overrunBase: 0.07,
  overrunRpm: 0.12,
  overrunFilterBase: 170,
  overrunFilterRpm: 210,
  lopeDepth: 0.085,

  nitroPitch: 0.06,
  nitroGainMul: 0.3,
  nitroWhineMul: 0.032,
  nitroFilterBase: 650,
  nitroFilterSweep: 1050,
  nitroFilterRpm: 250,
  nitroWhineBase: 220,
  nitroWhineSweep: 520,
  nitroWhineRpm: 120,

  turbo: 0,
  turboFreqBase: 1900,
  turboFreqRpm: 2800,
  turboQ: 1.6,
  turboGain: 0.05,
  turboNoise: 0.03,

  limiterStart: 7000,
  limiterDepth: 0.34,
  limiterRateHz: 18,
  limiterBuzz: 0.15,
  freqTau: 0.035,
}

const withWaves = (partial: Partial<EngineWaveShape>): EngineWaveShape => ({ ...DEFAULT_ENGINE_WAVE_SHAPE, ...partial })

const FLAT4_WAVES = withWaves({
  dark: [1.0, 0.8, 0.42, 0.5, 0.32, 0.27, 0.2, 0.15, 0.11, 0.08, 0.058, 0.042, 0.03, 0.02, 0.013, 0.008],
  hard: [1.0, 0.84, 0.56, 0.6, 0.44, 0.36, 0.3, 0.235, 0.18, 0.14, 0.105, 0.078, 0.058, 0.042, 0.03, 0.021, 0.015, 0.01],
  bank: [1.0, 0.72, 0.44, 0.38, 0.28, 0.2, 0.14, 0.095, 0.062, 0.04, 0.026, 0.016],
})

const INLINE6_GT_WAVES = withWaves({
  dark: [1.0, 0.6, 0.42, 0.26, 0.17, 0.11, 0.075, 0.05, 0.033, 0.021, 0.014, 0.009, 0.006, 0.004, 0.002, 0.001],
  hard: [1.0, 0.7, 0.52, 0.38, 0.28, 0.21, 0.155, 0.115, 0.085, 0.062, 0.045, 0.033, 0.024, 0.017, 0.012, 0.009, 0.006, 0.004],
  bank: [1.0, 0.55, 0.34, 0.22, 0.14, 0.085, 0.052, 0.03, 0.018, 0.01, 0.006, 0.003],
})

const INLINE6_ENDURO_WAVES = withWaves({
  dark: [1.0, 0.66, 0.46, 0.26, 0.15, 0.09, 0.055, 0.034, 0.02, 0.012, 0.007, 0.004, 0.002, 0.001, 0.001, 0],
  hard: [1.0, 0.72, 0.52, 0.36, 0.25, 0.17, 0.12, 0.085, 0.06, 0.042, 0.03, 0.021, 0.015, 0.01, 0.007, 0.005, 0.003, 0.002],
  bank: [1.0, 0.5, 0.3, 0.18, 0.11, 0.065, 0.04, 0.022, 0.012, 0.007, 0.004, 0.002],
})

const V8_GT_WAVES = withWaves({
  dark: [1.0, 0.86, 0.58, 0.66, 0.4, 0.34, 0.23, 0.17, 0.12, 0.085, 0.06, 0.042, 0.03, 0.02, 0.014, 0.009],
  hard: [1.0, 0.9, 0.76, 0.7, 0.56, 0.46, 0.37, 0.29, 0.22, 0.165, 0.12, 0.09, 0.066, 0.048, 0.035, 0.025, 0.018, 0.013],
  bank: [1.0, 0.8, 0.58, 0.46, 0.34, 0.25, 0.18, 0.13, 0.09, 0.062, 0.042, 0.028],
})

const V8_OPEN_WHEEL_WAVES = withWaves({
  dark: [1.0, 0.72, 0.55, 0.44, 0.34, 0.27, 0.21, 0.16, 0.12, 0.09, 0.066, 0.048, 0.034, 0.024, 0.016, 0.01],
  hard: [1.0, 0.72, 0.82, 0.6, 0.58, 0.46, 0.4, 0.32, 0.26, 0.205, 0.16, 0.123, 0.094, 0.071, 0.053, 0.04, 0.03, 0.022],
  bank: [1.0, 0.6, 0.48, 0.36, 0.28, 0.2, 0.14, 0.095, 0.062, 0.04, 0.026, 0.016],
})

const ROTARY_WAVES = withWaves({
  dark: [1.0, 0.5, 0.68, 0.42, 0.52, 0.36, 0.4, 0.3, 0.25, 0.2, 0.16, 0.13, 0.1, 0.08, 0.06, 0.045],
  hard: [1.0, 0.58, 0.74, 0.52, 0.6, 0.46, 0.48, 0.38, 0.32, 0.26, 0.21, 0.17, 0.135, 0.105, 0.08, 0.06, 0.045, 0.034],
  bank: [1.0, 0.45, 0.56, 0.36, 0.4, 0.28, 0.26, 0.19, 0.15, 0.11, 0.08, 0.056],
})

export const ENGINE_PROFILES: Record<EngineProfileId, EngineVoice> = {
  flat4: {
    ...BASE_TUNING,
    id: 'flat4',
    core: 'flat4',
    label: 'Flat-4 Boxer',
    coreLabel: 'FLAT-4',
    vehicles: 'D roadsters and entry sports cars',
    character: 'Light, raspy, agile and sporty',
    outputTrim: 1.03,
    firingPerRev: 2,
    intakeOrder: 2,
    bankDetune: 1.009,
    waves: FLAT4_WAVES,
    shaperAsym: 0.28,
    hardMixBase: 0.08,
    hardMixLoad: 0.38,
    hardMixPower: 1.1,
    shaperBase: 0.4,
    shaperLoad: 0.32,
    lowShelfGain: 2.5,
    exhaustCutBase: 520,
    exhaustCutRpm: 2500,
    exhaustCutLoad: 520,
    exhaustCutNitro: 220,
    exhaustGainBase: 0.29,
    exhaustGainLoad: 0.25,
    exhaustGainNitro: 0.09,
    roarCutBase: 1300,
    roarCutRpm: 2700,
    roarCutLoad: 700,
    roarCutNitro: 200,
    roarPeakHz: 900,
    roarPeakGain: 4.8,
    roarGainBase: 0.022,
    roarGainLoad: 0.29,
    roarGainNitro: 0.07,
    subGainBase: 0.06,
    subGainRpm: 0.075,
    subGainLoad: 0.05,
    subGainNitro: 0.025,
    subGainOverrun: 0.02,
    deepGainBase: 0.006,
    deepGainRpm: 0.06,
    deepGainLoad: 0.035,
    deepGainNitro: 0.015,
    deepGainOverrun: 0.015,
    intakeGainLoad: 0.06,
    intakeGainNitro: 0.025,
    intakeFilterBase: 430,
    intakeFilterRpm: 1100,
    intakeNoiseLoad: 0.044,
    combLoad: 0.12,
    raspBase: 0.009,
    raspLoad: 0.065,
    raspFilterBase: 1400,
    raspFilterRpm: 1150,
    mechBase: 0.012,
    mechRpm: 0.021,
    overrunBase: 0.08,
    overrunRpm: 0.12,
    lopeDepth: 0.12,
    nitroGainMul: 0.24,
    nitroWhineMul: 0.026,
    turbo: 0,
    limiterStart: 6860,
    limiterDepth: 0.42,
    limiterRateHz: 18,
    limiterBuzz: 0.14,
    freqTau: 0.026,
  },
  'inline6-gt': {
    ...BASE_TUNING,
    id: 'inline6-gt',
    core: 'inline6',
    label: 'Inline-6 GT',
    coreLabel: 'INLINE-6',
    vehicles: 'C GT (refined, progressive midrange)',
    character: 'Smooth, mechanical, rich and progressively louder',
    outputTrim: 0.87,
    firingPerRev: 3,
    intakeOrder: 2,
    bankDetune: 1.004,
    waves: INLINE6_GT_WAVES,
    shaperAsym: 0.14,
    hardMixLoad: 0.36,
    hardMixPower: 1.25,
    shaperBase: 0.34,
    shaperLoad: 0.3,
    lowShelfGain: 3.2,
    exhaustCutBase: 350,
    exhaustCutRpm: 1650,
    exhaustCutLoad: 420,
    exhaustCutNitro: 220,
    exhaustGainBase: 0.31,
    exhaustGainLoad: 0.26,
    exhaustGainNitro: 0.09,
    roarCutBase: 820,
    roarCutRpm: 1500,
    roarCutLoad: 400,
    roarCutNitro: 190,
    roarPeakHz: 560,
    roarPeakGain: 3.6,
    roarGainBase: 0.012,
    roarGainLoad: 0.26,
    roarGainNitro: 0.065,
    subGainBase: 0.07,
    subGainRpm: 0.095,
    subGainLoad: 0.055,
    subGainNitro: 0.028,
    subGainOverrun: 0.022,
    deepGainBase: 0.007,
    deepGainRpm: 0.08,
    deepGainLoad: 0.04,
    deepGainNitro: 0.018,
    deepGainOverrun: 0.016,
    intakeGainLoad: 0.06,
    intakeFilterBase: 360,
    intakeFilterRpm: 1020,
    intakeFilterLoad: 260,
    intakeNoiseLoad: 0.036,
    combBase: 0.023,
    combLoad: 0.115,
    raspBase: 0.002,
    raspLoad: 0.022,
    raspFilterBase: 1000,
    raspFilterRpm: 850,
    mechBase: 0.009,
    mechRpm: 0.014,
    overrunBase: 0.065,
    overrunRpm: 0.11,
    lopeDepth: 0.07,
    nitroGainMul: 0.28,
    nitroWhineMul: 0.028,
    turbo: 0.1,
    limiterStart: 6920,
    limiterDepth: 0.36,
    limiterRateHz: 20,
    limiterBuzz: 0.13,
    freqTau: 0.036,
  },
  'inline6-enduro': {
    ...BASE_TUNING,
    id: 'inline6-enduro',
    core: 'inline6',
    label: 'Inline-6 Endurance',
    coreLabel: 'INLINE-6',
    vehicles: 'Endurance cars (sustained, turbo-assisted)',
    character: 'Sustained, controlled, smoother with turbo spool',
    outputTrim: 1.0,
    firingPerRev: 3,
    intakeOrder: 2,
    bankDetune: 1.003,
    waves: INLINE6_ENDURO_WAVES,
    shaperAsym: 0.1,
    hardMixLoad: 0.3,
    hardMixPower: 1.35,
    shaperBase: 0.32,
    shaperLoad: 0.27,
    lowShelfGain: 3.6,
    exhaustCutBase: 320,
    exhaustCutRpm: 1450,
    exhaustCutLoad: 380,
    exhaustCutNitro: 190,
    exhaustGainBase: 0.33,
    exhaustGainLoad: 0.25,
    exhaustGainNitro: 0.08,
    roarCutBase: 760,
    roarCutRpm: 1350,
    roarCutLoad: 360,
    roarCutNitro: 170,
    roarPeakHz: 500,
    roarPeakGain: 3.2,
    roarGainBase: 0.01,
    roarGainLoad: 0.22,
    roarGainNitro: 0.055,
    subGainBase: 0.08,
    subGainRpm: 0.09,
    subGainLoad: 0.055,
    subGainNitro: 0.026,
    subGainOverrun: 0.022,
    deepGainBase: 0.008,
    deepGainRpm: 0.08,
    deepGainLoad: 0.04,
    deepGainNitro: 0.018,
    deepGainOverrun: 0.016,
    intakeGainLoad: 0.07,
    intakeGainPower: 1.3,
    intakeGainNitro: 0.02,
    intakeFilterBase: 340,
    intakeFilterRpm: 980,
    intakeFilterLoad: 240,
    intakeNoiseLoad: 0.04,
    combBase: 0.022,
    combLoad: 0.1,
    raspBase: 0.0015,
    raspLoad: 0.016,
    raspFilterBase: 900,
    raspFilterRpm: 800,
    mechBase: 0.01,
    mechRpm: 0.013,
    mechFilterBase: 1700,
    mechFilterRpm: 850,
    overrunBase: 0.06,
    overrunRpm: 0.1,
    lopeDepth: 0.055,
    nitroGainMul: 0.24,
    nitroWhineMul: 0.03,
    turbo: 0.65,
    turboFreqBase: 1500,
    turboFreqRpm: 3200,
    turboQ: 1.8,
    turboGain: 0.09,
    turboNoise: 0.055,
    limiterStart: 6800,
    limiterDepth: 0.3,
    limiterRateHz: 15,
    limiterBuzz: 0.1,
    freqTau: 0.048,
  },
  'v8-gt': {
    ...BASE_TUNING,
    id: 'v8-gt',
    core: 'v8-gt',
    label: 'V8 GT',
    coreLabel: 'V8 GT',
    vehicles: 'GT3, GT2 and elite GT cars',
    character: 'Deep, muscular, aggressive exhaust with heavy low end',
    outputTrim: 0.64,
    firingPerRev: 4,
    intakeOrder: 2,
    bankDetune: 1.007,
    waves: V8_GT_WAVES,
    shaperAsym: 0.26,
    hardMixLoad: 0.5,
    hardMixPower: 1.05,
    hardMixNitro: 0.08,
    shaperBase: 0.42,
    shaperLoad: 0.38,
    shaperNitro: 0.08,
    lowShelfGain: 6.0,
    exhaustCutBase: 300,
    exhaustCutRpm: 1400,
    exhaustCutLoad: 420,
    exhaustCutNitro: 240,
    exhaustGainBase: 0.38,
    exhaustGainLoad: 0.29,
    exhaustGainNitro: 0.08,
    roarCutBase: 760,
    roarCutRpm: 1300,
    roarCutLoad: 420,
    roarCutNitro: 220,
    roarPeakHz: 460,
    roarPeakGain: 5.5,
    roarGainBase: 0.02,
    roarGainLoad: 0.34,
    roarGainNitro: 0.06,
    subGainBase: 0.095,
    subGainRpm: 0.115,
    subGainLoad: 0.075,
    subGainNitro: 0.035,
    subGainOverrun: 0.03,
    deepGainBase: 0.012,
    deepGainRpm: 0.105,
    deepGainLoad: 0.055,
    deepGainNitro: 0.024,
    deepGainOverrun: 0.022,
    intakeGainLoad: 0.045,
    intakeGainPower: 1.5,
    intakeGainNitro: 0.026,
    intakeFilterBase: 330,
    intakeFilterRpm: 950,
    intakeFilterLoad: 240,
    intakeNoiseLoad: 0.028,
    combBase: 0.03,
    combLoad: 0.14,
    combLoadPower: 0.85,
    combFilterBase: 110,
    combFilterFiringMul: 1.5,
    combFilterRpm: 90,
    raspBase: 0.0025,
    raspLoad: 0.03,
    mechBase: 0.012,
    mechRpm: 0.02,
    mechFilterBase: 1500,
    mechFilterRpm: 800,
    overrunBase: 0.09,
    overrunRpm: 0.14,
    overrunFilterBase: 150,
    overrunFilterRpm: 190,
    lopeDepth: 0.1,
    nitroGainMul: 0.27,
    nitroWhineMul: 0.026,
    turbo: 0.08,
    limiterStart: 6740,
    limiterDepth: 0.46,
    limiterRateHz: 15,
    limiterBuzz: 0.16,
    freqTau: 0.046,
  },
  'v8-open-wheel': {
    ...BASE_TUNING,
    id: 'v8-open-wheel',
    core: 'v8-open-wheel',
    label: 'V8 Open-Wheel',
    coreLabel: 'V8 OPEN-WHEEL',
    vehicles: 'Open-wheel racers',
    character: 'Sharp, high-pitched, intense and fast-revving',
    outputTrim: 0.9,
    firingPerRev: 4,
    intakeOrder: 3,
    bankDetune: 1.003,
    waves: V8_OPEN_WHEEL_WAVES,
    shaperAsym: 0.16,
    hardMixLoad: 0.5,
    hardMixPower: 1.0,
    shaperBase: 0.44,
    shaperLoad: 0.4,
    lowShelfGain: 1.2,
    exhaustCutBase: 520,
    exhaustCutRpm: 2400,
    exhaustCutLoad: 520,
    exhaustCutNitro: 320,
    exhaustGainBase: 0.25,
    exhaustGainLoad: 0.24,
    exhaustGainNitro: 0.1,
    roarCutBase: 1250,
    roarCutRpm: 2300,
    roarCutLoad: 520,
    roarCutNitro: 260,
    roarPeakHz: 1050,
    roarPeakGain: 5.0,
    roarGainBase: 0.025,
    roarGainLoad: 0.34,
    roarGainNitro: 0.09,
    subGainBase: 0.045,
    subGainRpm: 0.06,
    subGainLoad: 0.045,
    subGainNitro: 0.022,
    subGainOverrun: 0.014,
    deepGainBase: 0.003,
    deepGainRpm: 0.045,
    deepGainLoad: 0.028,
    deepGainNitro: 0.012,
    deepGainOverrun: 0.008,
    intakeGainLoad: 0.075,
    intakeGainPower: 1.25,
    intakeGainNitro: 0.03,
    intakeFilterBase: 520,
    intakeFilterRpm: 1300,
    intakeFilterLoad: 320,
    intakeNoiseLoad: 0.046,
    intakeNoiseNitro: 0.024,
    intakeNoiseFilterBase: 700,
    intakeNoiseFilterRpm: 1400,
    intakeNoiseFilterLoad: 300,
    combBase: 0.024,
    combFilterBase: 180,
    combFilterFiringMul: 1.8,
    combFilterRpm: 110,
    raspBase: 0.005,
    raspLoad: 0.04,
    raspNitroMul: 0.4,
    raspFilterBase: 1500,
    raspFilterRpm: 1100,
    raspFilterLoad: 350,
    mechBase: 0.014,
    mechRpm: 0.022,
    mechFilterBase: 2200,
    mechFilterRpm: 1200,
    overrunBase: 0.055,
    overrunRpm: 0.1,
    overrunFilterBase: 210,
    overrunFilterRpm: 230,
    lopeDepth: 0.045,
    nitroGainMul: 0.34,
    nitroWhineMul: 0.04,
    turbo: 0.18,
    turboFreqBase: 1900,
    turboFreqRpm: 3000,
    turboGain: 0.06,
    turboNoise: 0.035,
    limiterStart: 6880,
    limiterDepth: 0.56,
    limiterRateHz: 28,
    limiterBuzz: 0.24,
    freqTau: 0.022,
  },
  rotary: {
    ...BASE_TUNING,
    id: 'rotary',
    core: 'rotary',
    label: 'Rotary',
    coreLabel: 'ROTARY',
    vehicles: 'Special performance vehicle (Aurelia RS)',
    character: 'Smooth, high-revving and slightly unusual',
    outputTrim: 1.17,
    firingPerRev: 2,
    intakeOrder: 3,
    bankDetune: 1.011,
    waves: ROTARY_WAVES,
    shaperAsym: 0.18,
    hardMixLoad: 0.42,
    hardMixPower: 1.1,
    shaperBase: 0.4,
    shaperLoad: 0.32,
    lowShelfGain: 1.8,
    exhaustCutBase: 480,
    exhaustCutRpm: 2100,
    exhaustCutLoad: 480,
    exhaustCutNitro: 280,
    exhaustGainBase: 0.27,
    exhaustGainLoad: 0.25,
    exhaustGainNitro: 0.09,
    roarCutBase: 1100,
    roarCutRpm: 2000,
    roarCutLoad: 480,
    roarCutNitro: 240,
    roarPeakHz: 880,
    roarPeakGain: 4.2,
    roarGainBase: 0.018,
    roarGainLoad: 0.3,
    roarGainNitro: 0.08,
    subGainBase: 0.05,
    subGainRpm: 0.07,
    subGainLoad: 0.05,
    subGainNitro: 0.024,
    subGainOverrun: 0.016,
    deepGainBase: 0.004,
    deepGainRpm: 0.05,
    deepGainLoad: 0.03,
    deepGainNitro: 0.012,
    deepGainOverrun: 0.01,
    intakeGainLoad: 0.07,
    intakeGainPower: 1.35,
    intakeGainNitro: 0.028,
    intakeFilterBase: 480,
    intakeFilterRpm: 1200,
    intakeFilterLoad: 300,
    intakeNoiseLoad: 0.042,
    combBase: 0.024,
    combLoad: 0.115,
    combFilterBase: 160,
    combFilterFiringMul: 1.65,
    combFilterRpm: 100,
    raspBase: 0.002,
    raspLoad: 0.022,
    raspFilterBase: 1250,
    raspFilterRpm: 950,
    mechBase: 0.007,
    mechRpm: 0.01,
    mechFilterBase: 2400,
    mechFilterRpm: 1100,
    overrunBase: 0.06,
    overrunRpm: 0.1,
    overrunFilterBase: 190,
    overrunFilterRpm: 220,
    lopeDepth: 0.06,
    nitroGainMul: 0.3,
    nitroWhineMul: 0.03,
    turbo: 0.3,
    turboFreqBase: 1700,
    turboFreqRpm: 3000,
    turboGain: 0.065,
    turboNoise: 0.04,
    limiterStart: 6900,
    limiterDepth: 0.48,
    limiterRateHz: 24,
    limiterBuzz: 0.22,
    freqTau: 0.024,
  },
}

/** Fictional game-design engine assignment for every garage vehicle. */
export const VEHICLE_ENGINE_PROFILE: Readonly<Record<string, EngineProfileId>> = {
  'kestrel-07': 'flat4',
  'kestrel-enduro': 'flat4',
  'vesper-gt': 'inline6-gt',
  'vortex-fw': 'v8-open-wheel',
  'talon-gt': 'v8-gt',
  'talon-r': 'inline6-enduro',
  'aurelia-rs': 'rotary',
  'apex-fw': 'v8-open-wheel',
  'sovereign-s': 'v8-gt',
  'sovereign-24': 'inline6-enduro',
  'apex-gp': 'v8-open-wheel',
}

export function isEngineProfileId(value: unknown): value is EngineProfileId {
  return typeof value === 'string' && value in ENGINE_PROFILES
}

export function getEngineVoice(id: EngineProfileId): EngineVoice {
  return ENGINE_PROFILES[id]
}

/** Unknown vehicles fall back to the starter Flat-4 roadster voice. */
export function engineProfileForVehicle(vehicleId: string | null | undefined): EngineProfileId {
  return (vehicleId && VEHICLE_ENGINE_PROFILE[vehicleId]) || 'flat4'
}
