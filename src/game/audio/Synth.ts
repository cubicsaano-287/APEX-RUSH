/**
 * Original procedural audio synthesis for APEX RUSH.
 *
 * Every sound in the game is generated here from oscillators, noise and
 * filters. No third-party samples or recordings are used.
 */

export interface EngineWaves {
  /** Exhaust pulse, soft spectrum (low load / idle body). */
  pulseDark: PeriodicWave
  /** Exhaust pulse, hard spectrum (opens with throttle for the roar). */
  pulseHard: PeriodicWave
  /** Second exhaust bank, slightly different pulse shape for roughness. */
  pulseBank: PeriodicWave
  /** Half-order sub rumble (firing / 2). */
  sub: PeriodicWave
  /** Quarter-order deep foundation (firing / 4). */
  deep: PeriodicWave
  /** Soft induction drone (twice firing, low harmonics only). */
  intake: PeriodicWave
}

/** Harmonic recipe for the engine exhaust pulse trains. */
export interface EngineWaveShape {
  dark: number[]
  hard: number[]
  bank: number[]
  sub: number[]
  deep: number[]
  intake: number[]
  darkPhase: number
  darkPhasePow: number
  hardPhase: number
  hardPhasePow: number
  bankPhaseBase: number
  bankPhasePow: number
  intakePhaseBase: number
  intakePhaseStep: number
}

/** Neutral smooth exhaust shape. Engine profiles override parts of this. */
export const DEFAULT_ENGINE_WAVE_SHAPE: EngineWaveShape = {
  dark: [1.0, 0.7, 0.5, 0.36, 0.27, 0.2, 0.145, 0.105, 0.075, 0.052, 0.036, 0.025, 0.017, 0.011, 0.007, 0.004],
  hard: [1.0, 0.78, 0.62, 0.48, 0.38, 0.3, 0.23, 0.175, 0.132, 0.1, 0.075, 0.056, 0.042, 0.031, 0.023, 0.017, 0.012, 0.009],
  bank: [1.0, 0.65, 0.42, 0.3, 0.2, 0.13, 0.085, 0.055, 0.035, 0.022, 0.014, 0.008],
  sub: [1.0, 0.2, 0.09, 0.04, 0.02],
  deep: [1.0, 0.28, 0.12, 0.05],
  intake: [1.0, 0.38, 0.2, 0.1, 0.05, 0.025, 0.012],
  darkPhase: 0.09,
  darkPhasePow: 1.35,
  hardPhase: 0.06,
  hardPhasePow: 1.35,
  bankPhaseBase: 0.35,
  bankPhasePow: 1.2,
  intakePhaseBase: 0.7,
  intakePhaseStep: 0.25,
}

export interface UiBuffers {
  navigate: AudioBuffer
  click: AudioBuffer
  confirm: AudioBuffer
  back: AudioBuffer
  vehicleSelect: AudioBuffer
  purchase: AudioBuffer
}

export interface FxBuffers {
  gearUp: AudioBuffer
  gearDown: AudioBuffer
  pops: AudioBuffer[]
  nitroIgnite: AudioBuffer
  nitroShutdown: AudioBuffer
  crashes: AudioBuffer[]
  barrierHits: AudioBuffer[]
  birds: AudioBuffer[]
}

/** Small deterministic random generator (mulberry32). */
function rngFrom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Looping noise buffer (white or pink). Shared by the continuous layers. */
export function makeNoiseBuffer(
  ctx: BaseAudioContext,
  seconds: number,
  channels = 1,
  seed = 1,
  pink = false,
): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.max(1, Math.floor(seconds * sr))
  const buf = ctx.createBuffer(channels, len, sr)
  const rng = rngFrom(seed)
  for (let c = 0; c < channels; c++) {
    const data = buf.getChannelData(c)
    if (!pink) {
      for (let i = 0; i < len; i++) data[i] = rng() * 2 - 1
    } else {
      // Paul Kellet's economy pink filter.
      let b0 = 0, b1 = 0, b2 = 0
      for (let i = 0; i < len; i++) {
        const w = rng() * 2 - 1
        b0 = 0.99765 * b0 + w * 0.099046
        b1 = 0.963 * b1 + w * 0.2965164
        b2 = 0.57 * b2 + w * 1.0526913
        data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22
      }
    }
    // Short crossfade at the loop point keeps the seam inaudible.
    const fade = Math.min(512, Math.floor(len / 8))
    for (let i = 0; i < fade; i++) {
      const k = i / fade
      data[len - fade + i] = data[len - fade + i] * (1 - k) + data[i] * k
    }
  }
  return buf
}

/**
 * Harmonic wave with per-partial phase. Cosine phase (0) gives a thumping
 * pulse train; sine phase (pi/2) gives a sawtooth. A small phase spread makes
 * the pulse wider and less electronic than a pure saw or square wave.
 */
function phasedWave(ctx: BaseAudioContext, amps: number[], phase: (n: number) => number): PeriodicWave {
  const real = new Float32Array(amps.length + 1)
  const imag = new Float32Array(amps.length + 1)
  for (let i = 0; i < amps.length; i++) {
    const n = i + 1
    const p = phase(n)
    real[n] = amps[i] * Math.cos(p)
    imag[n] = amps[i] * Math.sin(p)
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false })
}

/**
 * Engine waveforms built as exhaust pulse trains rather than sawtooth stacks.
 * The firing fundamental sits at index 0 of each amplitude list. High orders
 * roll off quickly so the engine has body instead of buzz; the low-pass,
 * peaking and saturation stages in EngineAudio finish the exhaust voicing.
 */
export function createEngineWaves(ctx: BaseAudioContext, shape: EngineWaveShape = DEFAULT_ENGINE_WAVE_SHAPE): EngineWaves {
  return {
    pulseDark: phasedWave(ctx, shape.dark, (n) => shape.darkPhase * Math.pow(n, shape.darkPhasePow)),
    pulseHard: phasedWave(ctx, shape.hard, (n) => shape.hardPhase * Math.pow(n, shape.hardPhasePow)),
    pulseBank: phasedWave(ctx, shape.bank, (n) => shape.bankPhaseBase + shape.bankPhasePow * Math.pow(n, 1.2)),
    sub: phasedWave(ctx, shape.sub, () => Math.PI / 2),
    deep: phasedWave(ctx, shape.deep, () => Math.PI / 2),
    intake: phasedWave(ctx, shape.intake, (n) => shape.intakePhaseBase + shape.intakePhaseStep * n),
  }
}

// ------------------------------------------------------------------ helpers

function bufferFromMono(ctx: BaseAudioContext, seconds: number, fill: (data: Float32Array, sr: number) => void): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.max(1, Math.ceil(seconds * sr))
  const data = new Float32Array(len)
  fill(data, sr)
  let peak = 0
  for (let i = 0; i < len; i++) {
    const a = Math.abs(data[i])
    if (a > peak) peak = a
  }
  if (peak > 0.99) {
    const k = 0.99 / peak
    for (let i = 0; i < len; i++) data[i] *= k
  }
  const buf = ctx.createBuffer(1, len, sr)
  buf.getChannelData(0).set(data)
  return buf
}

function normalize(data: Float32Array, targetPeak: number): void {
  let peak = 0
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i])
    if (a > peak) peak = a
  }
  if (peak > 1e-6) {
    const k = targetPeak / peak
    for (let i = 0; i < data.length; i++) data[i] *= k
  }
}

/** Chamberlin state-variable filter with a time-varying cutoff. */
function svf(
  input: Float32Array,
  sr: number,
  cutoff: (t: number) => number,
  q: number,
  mode: 'lp' | 'bp' | 'hp',
): Float32Array {
  const out = new Float32Array(input.length)
  const damp = 1 / Math.max(0.15, q)
  let low = 0
  let band = 0
  for (let i = 0; i < input.length; i++) {
    const t = i / sr
    const fc = Math.min(Math.max(cutoff(t), 30), sr * 0.16)
    const f = Math.min(1.15, 2 * Math.sin((Math.PI * fc) / sr))
    const x = input[i]
    low += f * band
    const high = x - low - damp * band
    band += f * high
    out[i] = mode === 'lp' ? low : mode === 'bp' ? band : high
  }
  return out
}

function tone(
  data: Float32Array,
  sr: number,
  start: number,
  dur: number,
  f0: number,
  f1: number,
  amp: number,
  decay: number,
  opts: { attack?: number; harmonics?: number[]; hold?: number } = {},
): void {
  const s = Math.max(0, Math.floor(start * sr))
  const n = Math.min(data.length - s, Math.floor(dur * sr))
  if (n <= 0) return
  const attack = opts.attack ?? 0.002
  const harmonics = opts.harmonics ?? [1]
  const hold = opts.hold ?? 0
  for (let h = 0; h < harmonics.length; h++) {
    const hn = h + 1
    const a = amp * harmonics[h]
    if (Math.abs(a) < 1e-5) continue
    let phase = 0
    for (let i = 0; i < n; i++) {
      const t = i / sr
      const u = i / n
      const f = (f0 + (f1 - f0) * u) * hn
      phase += (Math.PI * 2 * f) / sr
      let env = t < attack ? t / attack : 1
      if (t > attack + hold) env *= Math.exp(-(t - attack - hold) / decay)
      data[s + i] += Math.sin(phase) * a * env
    }
  }
}

function noiseBurst(
  data: Float32Array,
  sr: number,
  start: number,
  dur: number,
  amp: number,
  decay: number,
  opts: {
    seed?: number
    attack?: number
    hold?: number
    filter?: { mode: 'lp' | 'bp' | 'hp'; cutoff: (t: number) => number; q: number }
  } = {},
): void {
  const s = Math.max(0, Math.floor(start * sr))
  const n = Math.min(data.length - s, Math.floor(dur * sr))
  if (n <= 0) return
  const rng = rngFrom(opts.seed ?? 1234)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = rng() * 2 - 1
  const shaped = opts.filter ? svf(raw, sr, opts.filter.cutoff, opts.filter.q, opts.filter.mode) : raw
  const attack = opts.attack ?? 0.001
  const hold = opts.hold ?? 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    let env = t < attack ? t / attack : 1
    if (t > attack + hold) env *= Math.exp(-(t - attack - hold) / decay)
    data[s + i] += shaped[i] * amp * env
  }
}

function bell(
  data: Float32Array,
  sr: number,
  start: number,
  dur: number,
  freq: number,
  amp: number,
  decay: number,
): void {
  tone(data, sr, start, dur, freq, freq, amp, decay, { harmonics: [1, 0.3, 0.12, 0.05], attack: 0.004 })
}

// ------------------------------------------------------------- one-shot sets

export function createUiBuffers(ctx: BaseAudioContext): UiBuffers {
  // Soft navigation tick.
  const navigate = bufferFromMono(ctx, 0.07, (d, sr) => {
    tone(d, sr, 0, 0.07, 920, 760, 0.3, 0.013, { attack: 0.001, harmonics: [1, 0.18] })
    noiseBurst(d, sr, 0, 0.025, 0.05, 0.004, { seed: 11, filter: { mode: 'hp', cutoff: () => 2400, q: 0.9 } })
    normalize(d, 0.62)
  })

  // Mechanical button click with a low body.
  const click = bufferFromMono(ctx, 0.1, (d, sr) => {
    noiseBurst(d, sr, 0, 0.04, 0.42, 0.007, {
      seed: 12,
      filter: { mode: 'bp', cutoff: (t) => 1900 - 400 * (t / 0.04), q: 0.9 },
    })
    tone(d, sr, 0, 0.1, 330, 180, 0.34, 0.022, { attack: 0.001, harmonics: [1, 0.12] })
    tone(d, sr, 0, 0.05, 900, 680, 0.09, 0.008)
    normalize(d, 0.66)
  })

  // Rising two-note confirmation chime.
  const confirm = bufferFromMono(ctx, 0.52, (d, sr) => {
    bell(d, sr, 0, 0.4, 587.33, 0.3, 0.1)
    bell(d, sr, 0.075, 0.44, 880, 0.32, 0.16)
    tone(d, sr, 0.075, 0.3, 1318.5, 1318.5, 0.07, 0.11, { attack: 0.004 })
    noiseBurst(d, sr, 0.03, 0.16, 0.035, 0.06, {
      seed: 14,
      filter: { mode: 'bp', cutoff: () => 4200, q: 1.2 },
    })
    normalize(d, 0.72)
  })

  // Soft falling back/cancel sound.
  const back = bufferFromMono(ctx, 0.36, (d, sr) => {
    bell(d, sr, 0, 0.28, 493.88, 0.22, 0.075)
    bell(d, sr, 0.07, 0.28, 329.63, 0.24, 0.1)
    noiseBurst(d, sr, 0.05, 0.04, 0.05, 0.01, { seed: 15, filter: { mode: 'bp', cutoff: () => 1300, q: 1 } })
    normalize(d, 0.64)
  })

  // Vehicle selection: latch click followed by a short engine rev blip.
  const vehicleSelect = bufferFromMono(ctx, 0.64, (d, sr) => {
    noiseBurst(d, sr, 0, 0.045, 0.4, 0.009, {
      seed: 16,
      filter: { mode: 'bp', cutoff: () => 1500, q: 1.8 },
    })
    tone(d, sr, 0, 0.14, 140, 64, 0.42, 0.034)
    // Rev signal: ramps up, blips, falls back.
    const revDur = 0.58
    const start = Math.floor(0.015 * sr)
    const n = Math.min(d.length - start, Math.floor(revDur * sr))
    const raw = new Float32Array(n)
    let phase = 0
    for (let i = 0; i < n; i++) {
      const t = i / sr
      const u = Math.min(1, t / 0.24)
      const freq = t < 0.24 ? 96 + 140 * (1 - (1 - u) * (1 - u)) : 236 - 66 * Math.min(1, (t - 0.24) / 0.3)
      phase += (Math.PI * 2 * freq) / sr
      let s = 0
      for (let k = 1; k <= 7; k++) s += Math.sin(phase * k) / k
      const env = Math.min(1, t / 0.035) * Math.exp(-t / 0.24)
      raw[i] = Math.tanh(s * 0.75) * env
    }
    const shaped = svf(raw, sr, (t) => 280 + 900 * Math.min(1, t / 0.22) * Math.exp(-t / 0.3), 0.9, 'lp')
    for (let i = 0; i < n; i++) d[start + i] += shaped[i] * 0.55
    noiseBurst(d, sr, 0.02, 0.28, 0.1, 0.1, {
      seed: 17,
      attack: 0.02,
      filter: { mode: 'bp', cutoff: (t) => 600 + 900 * t, q: 0.8 },
    })
    normalize(d, 0.8)
  })

  // Purchase confirmation: bright metallic arpeggio with a coin shimmer.
  const purchase = bufferFromMono(ctx, 0.78, (d, sr) => {
    tone(d, sr, 0, 0.12, 112, 54, 0.24, 0.03)
    bell(d, sr, 0.01, 0.45, 880, 0.22, 0.13)
    bell(d, sr, 0.07, 0.45, 1108.73, 0.22, 0.14)
    bell(d, sr, 0.13, 0.5, 1318.51, 0.24, 0.16)
    bell(d, sr, 0.2, 0.56, 1760, 0.22, 0.18)
    tone(d, sr, 0.2, 0.45, 2637, 2637, 0.06, 0.15, { attack: 0.004 })
    noiseBurst(d, sr, 0.04, 0.26, 0.055, 0.09, {
      seed: 18,
      filter: { mode: 'bp', cutoff: () => 4800, q: 1.3 },
    })
    normalize(d, 0.78)
  })

  return { navigate, click, confirm, back, vehicleSelect, purchase }
}

export function createFxBuffers(ctx: BaseAudioContext): FxBuffers {
  const makePop = (variant: number): AudioBuffer =>
    bufferFromMono(ctx, 0.18, (d, sr) => {
      const base = 74 - variant * 5
      tone(d, sr, 0, 0.15, base, base * 0.58, 0.55, 0.026 + variant * 0.004)
      noiseBurst(d, sr, 0, 0.09, 0.36, 0.016, {
        seed: 40 + variant,
        filter: { mode: 'lp', cutoff: (t) => 900 - 260 * (t / 0.09), q: 0.8 },
      })
      noiseBurst(d, sr, 0, 0.035, 0.22, 0.006, {
        seed: 50 + variant,
        filter: { mode: 'bp', cutoff: () => 2100 + variant * 180, q: 1.1 },
      })
      if (variant % 2 === 1) {
        tone(d, sr, 0.055, 0.11, base * 0.82, base * 0.5, 0.32, 0.022)
        noiseBurst(d, sr, 0.055, 0.06, 0.2, 0.012, {
          seed: 60 + variant,
          filter: { mode: 'lp', cutoff: () => 760, q: 0.8 },
        })
      }
      normalize(d, 0.8)
    })

  const gearUp = bufferFromMono(ctx, 0.2, (d, sr) => {
    noiseBurst(d, sr, 0, 0.05, 0.4, 0.012, {
      seed: 70,
      filter: { mode: 'bp', cutoff: (t) => 1700 - 600 * (t / 0.05), q: 1.6 },
    })
    tone(d, sr, 0, 0.17, 104, 52, 0.46, 0.038, { harmonics: [1, 0.2] })
    tone(d, sr, 0.004, 0.08, 1900, 1650, 0.08, 0.02)
    normalize(d, 0.72)
  })

  const gearDown = bufferFromMono(ctx, 0.24, (d, sr) => {
    noiseBurst(d, sr, 0, 0.055, 0.32, 0.014, {
      seed: 71,
      filter: { mode: 'bp', cutoff: (t) => 1200 - 350 * (t / 0.055), q: 1.8 },
    })
    tone(d, sr, 0, 0.2, 86, 46, 0.4, 0.048, { harmonics: [1, 0.25] })
    tone(d, sr, 0.03, 0.15, 150, 220, 0.12, 0.055, { harmonics: [1, 0.3] })
    normalize(d, 0.68)
  })

  const nitroIgnite = bufferFromMono(ctx, 0.7, (d, sr) => {
    tone(d, sr, 0, 0.55, 92, 36, 0.48, 0.12, { attack: 0.006, harmonics: [1, 0.25] })
    noiseBurst(d, sr, 0, 0.66, 0.6, 0.24, {
      seed: 80,
      attack: 0.03,
      filter: { mode: 'bp', cutoff: (t) => 340 + 3300 * (1 - Math.exp(-t / 0.16)), q: 1.05 },
    })
    noiseBurst(d, sr, 0, 0.45, 0.22, 0.16, {
      seed: 81,
      attack: 0.04,
      filter: { mode: 'hp', cutoff: () => 1900, q: 0.8 },
    })
    tone(d, sr, 0.02, 0.5, 240, 1350, 0.1, 0.2, { attack: 0.05, harmonics: [1, 0.25] })
    normalize(d, 0.86)
  })

  const nitroShutdown = bufferFromMono(ctx, 0.46, (d, sr) => {
    noiseBurst(d, sr, 0, 0.44, 0.46, 0.15, {
      seed: 82,
      attack: 0.012,
      filter: { mode: 'bp', cutoff: (t) => 250 + 2300 * Math.exp(-t / 0.12), q: 1.1 },
    })
    tone(d, sr, 0, 0.3, 126, 44, 0.34, 0.065, { harmonics: [1, 0.2] })
    normalize(d, 0.68)
  })

  const makeCrash = (variant: number): AudioBuffer =>
    bufferFromMono(ctx, 0.72, (d, sr) => {
      const v = variant
      // Low chassis thud and crumple.
      tone(d, sr, 0, 0.5, 92 - v * 7, 38 - v * 2, 0.85, 0.1 + v * 0.01, { harmonics: [1, 0.35, 0.12] })
      // Sharp crack.
      noiseBurst(d, sr, 0, 0.24, 0.78, 0.032 + v * 0.006, {
        seed: 100 + v,
        filter: { mode: 'bp', cutoff: (t) => 2600 - 900 * Math.min(1, t / 0.08), q: 0.7 },
      })
      // Body panel crash noise.
      noiseBurst(d, sr, 0, 0.36, 0.5, 0.06, {
        seed: 110 + v,
        filter: { mode: 'lp', cutoff: (t) => 1800 - 500 * Math.min(1, t / 0.25), q: 0.9 },
      })
      // Metallic ringing partials.
      const partials = [
        [310 + v * 22, 0.2, 0.2],
        [527 + v * 41, 0.15, 0.24],
        [784 - v * 30, 0.12, 0.17],
        [1210 + v * 66, 0.09, 0.12],
        [1730 - v * 80, 0.06, 0.09],
      ]
      for (const [f, a, dec] of partials) tone(d, sr, 0.004, 0.55, f, f * 0.992, a, dec, { attack: 0.002, harmonics: [1] })
      // Debris rattle.
      noiseBurst(d, sr, 0.07 + v * 0.012, 0.4, 0.18, 0.12, {
        seed: 120 + v,
        attack: 0.005,
        filter: { mode: 'bp', cutoff: (t) => 1500 + 600 * Math.sin(t * 33 + v), q: 2.4 },
      })
      normalize(d, 0.93)
    })

  const makeBarrierHit = (variant: number): AudioBuffer =>
    bufferFromMono(ctx, 0.82, (d, sr) => {
      const v = variant
      tone(d, sr, 0, 0.6, 66 - v * 4, 33, 0.9, 0.15, { harmonics: [1, 0.3, 0.1] })
      // Metal wall ring.
      const partials = [
        [156 + v * 9, 0.28, 0.28],
        [242 + v * 14, 0.22, 0.32],
        [397 - v * 11, 0.17, 0.24],
        [624 + v * 23, 0.12, 0.19],
        [941 - v * 30, 0.07, 0.13],
      ]
      for (const [f, a, dec] of partials) tone(d, sr, 0, 0.75, f, f * 0.995, a, dec, { attack: 0.004, harmonics: [1, 0.2] })
      // Grinding scrape burst.
      noiseBurst(d, sr, 0, 0.5, 0.42, 0.17, {
        seed: 130 + v,
        attack: 0.012,
        filter: { mode: 'bp', cutoff: (t) => 1150 - 450 * Math.min(1, t / 0.35), q: 2.0 },
      })
      noiseBurst(d, sr, 0, 0.18, 0.55, 0.028, {
        seed: 140 + v,
        filter: { mode: 'lp', cutoff: () => 1500, q: 0.8 },
      })
      normalize(d, 0.95)
    })

  // Small original bird calls for the track ambience (two variants).
  const makeBird = (variant: number): AudioBuffer =>
    bufferFromMono(ctx, 0.34, (d, sr) => {
      const chirps = variant === 0 ? [0, 0.085, 0.17] : [0, 0.075]
      for (let c = 0; c < chirps.length; c++) {
        const st = chirps[c]
        tone(d, sr, st, 0.075, 2700 + c * 180, 3650 + c * 120, 0.5 - c * 0.06, 0.03, { attack: 0.012 })
        tone(d, sr, st + 0.036, 0.06, 3320, 2880, 0.28, 0.024, { attack: 0.008 })
      }
      normalize(d, 0.5)
    })

  return {
    gearUp,
    gearDown,
    pops: [0, 1, 2, 3].map(makePop),
    nitroIgnite,
    nitroShutdown,
    crashes: [0, 1, 2].map(makeCrash),
    barrierHits: [0, 1, 2].map(makeBarrierHit),
    birds: [0, 1].map(makeBird),
  }
}
