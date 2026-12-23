/** Small shared helpers. */

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** Frame-rate independent smoothing factor. */
export const smooth = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

/** Interpolate an angle along the shortest path. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

/** Deterministic pseudo random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Format milliseconds as m:ss.mmm */
export function formatTime(ms: number | null): string {
  if (ms === null || !isFinite(ms)) return '--:--.---'
  const total = Math.max(0, Math.floor(ms))
  const minutes = Math.floor(total / 60000)
  const seconds = Math.floor((total % 60000) / 1000)
  const millis = total % 1000
  return `${minutes}:${seconds.toString().padStart(2, '0')}.${millis.toString().padStart(3, '0')}`
}

/** Top speed of each gear in MPH. Used for the gear and RPM display. */
export const GEAR_MAX_MPH = [27, 45, 67, 89, 111, 134] as const

export const RPM_IDLE = 950
export const RPM_MAX = 8000
export const RPM_REDLINE = 6900

/** Gear shown on the HUD, derived from signed speed in MPH. */
export function gearForSpeed(signedMph: number): string {
  if (signedMph < -1) return 'R'
  const v = Math.abs(signedMph)
  if (v < 0.6) return 'N'
  for (let i = 0; i < GEAR_MAX_MPH.length; i++) {
    if (v < GEAR_MAX_MPH[i]) return String(i + 1)
  }
  return '6'
}

/** Engine speed (RPM) for the HUD tachometer. Simplified model, no clutch physics. */
export function rpmForState(signedMph: number, throttle: number, gear: string): number {
  const v = Math.abs(signedMph)
  if (gear === 'N') return RPM_IDLE + throttle * 4200
  if (gear === 'R') return RPM_IDLE + Math.min(1, v / 15) * 3200
  const g = clamp(parseInt(gear, 10) - 1, 0, GEAR_MAX_MPH.length - 1)
  const lo = g === 0 ? 0 : GEAR_MAX_MPH[g - 1]
  const hi = GEAR_MAX_MPH[g]
  const frac = clamp((v - lo) / (hi - lo), 0, 1)
  return RPM_IDLE + throttle * 260 + frac * (7100 - RPM_IDLE)
}
