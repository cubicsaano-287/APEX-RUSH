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

export const RPM_IDLE = 950
export const RPM_MAX = 8000
export const RPM_REDLINE = 6900
