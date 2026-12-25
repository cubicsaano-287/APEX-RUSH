import { GHOST_FRAME_STRIDE } from './saveData'
import type { GhostLap } from './types'

/**
 * Pure ghost-lap data: decoding, progress, interpolation. No THREE or model
 * imports, so the save, records and timing layers can use it without pulling
 * the 3D ghost car into their bundle chunk.
 */

/** Decoded ghost lap used for playback and live delta calculation. */
export interface GhostTrack {
  times: number[]
  xs: number[]
  ys: number[]
  zs: number[]
  yaws: number[]
  /** Unwrapped track sample progress (0 .. trackCount). */
  progress: number[]
  durationMs: number
}

export function buildGhostTrack(ghost: GhostLap | null | undefined, trackCount: number): GhostTrack | null {
  if (!ghost || !Array.isArray(ghost.frames)) return null
  const n = Math.max(1, Math.round(trackCount))
  const frameCount = Math.floor(ghost.frames.length / GHOST_FRAME_STRIDE)
  if (frameCount < 2) return null
  const times: number[] = []
  const xs: number[] = []
  const ys: number[] = []
  const zs: number[] = []
  const yaws: number[] = []
  const progress: number[] = []
  let prevRaw = -1
  let offset = 0
  for (let i = 0; i < frameCount; i++) {
    const b = i * GHOST_FRAME_STRIDE
    const f = ghost.frames
    const t = Number.isFinite(f[b]) ? Math.max(0, f[b]) : 0
    const raw = Math.max(0, Math.min(n - 1, Math.round(Number.isFinite(f[b + 5]) ? f[b + 5] : 0)))
    if (prevRaw >= 0 && prevRaw > n * 0.7 && raw < n * 0.3) offset += n
    let prog = offset + raw
    if (progress.length > 0 && prog < progress[progress.length - 1]) prog = progress[progress.length - 1]
    prevRaw = raw
    times.push(t)
    xs.push(Number.isFinite(f[b + 1]) ? f[b + 1] / 100 : 0)
    ys.push(Number.isFinite(f[b + 2]) ? f[b + 2] / 100 : 0)
    zs.push(Number.isFinite(f[b + 3]) ? f[b + 3] / 100 : 0)
    yaws.push(Number.isFinite(f[b + 4]) ? f[b + 4] / 1000 : 0)
    progress.push(prog)
  }
  const lastT = times[times.length - 1]
  return {
    times,
    xs,
    ys,
    zs,
    yaws,
    progress,
    durationMs: Math.max(lastT, ghost.durationMs || 0),
  }
}

/** Time (ms) at which the ghost first reached a given track progress. */
export function ghostTimeAtProgress(track: GhostTrack, progressValue: number): number | null {
  const p = track.progress
  const times = track.times
  const last = p.length - 1
  if (last < 1) return null
  if (progressValue <= p[0]) return times[0]
  if (progressValue >= p[last]) return times[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (p[mid] <= progressValue) lo = mid
    else hi = mid
  }
  const span = p[hi] - p[lo]
  if (span <= 0.0001) return times[lo]
  const f = (progressValue - p[lo]) / span
  return times[lo] + (times[hi] - times[lo]) * Math.max(0, Math.min(1, f))
}

export interface GhostSample {
  x: number
  y: number
  z: number
  yaw: number
}

/** Interpolated ghost pose at a lap time (ms). */
export function sampleGhostTrack(track: GhostTrack, tMs: number): GhostSample {
  const times = track.times
  const last = times.length - 1
  if (tMs <= times[0]) {
    return { x: track.xs[0], y: track.ys[0], z: track.zs[0], yaw: track.yaws[0] }
  }
  if (tMs >= times[last]) {
    return { x: track.xs[last], y: track.ys[last], z: track.zs[last], yaw: track.yaws[last] }
  }
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= tMs) lo = mid
    else hi = mid
  }
  const span = times[hi] - times[lo]
  const f = span > 0.0001 ? (tMs - times[lo]) / span : 0
  let dyaw = track.yaws[hi] - track.yaws[lo]
  while (dyaw > Math.PI) dyaw -= Math.PI * 2
  while (dyaw < -Math.PI) dyaw += Math.PI * 2
  return {
    x: track.xs[lo] + (track.xs[hi] - track.xs[lo]) * f,
    y: track.ys[lo] + (track.ys[hi] - track.ys[lo]) * f,
    z: track.zs[lo] + (track.zs[hi] - track.zs[lo]) * f,
    yaw: track.yaws[lo] + dyaw * f,
  }
}
