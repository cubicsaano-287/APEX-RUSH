import { CAR } from '../config'
import { getTrackData } from '../trackData'
import type { RivalSelection } from '../../online/types'
import { BENCHMARK_WR_HOLDER, getBenchmarkWrMs } from './benchmarks'
import { getCircuit, SECTOR_COUNT } from './circuits'
import { buildGhostTrack, ghostTimeAtProgress } from './ghostTrack'
import type { GhostLap } from './types'

/**
 * APEX AI benchmark ghost.
 *
 * Builds a synthetic ghost lap for a circuit that follows the centreline at a
 * corner-limited speed profile and finishes in exactly the benchmark WR time.
 * Drivers can race it in Time Trial like a rival ghost: it is the visible ghost
 * and the live gap reference. It is a benchmark, not a recorded player lap.
 */

export const APEX_AI_NAME = BENCHMARK_WR_HOLDER
const AI_SAMPLE_MS = 50
/** Speed profile tuning (then scaled so the lap time matches the WR target). */
const TOP_SPEED = 78 // m/s
const LATERAL_ACCEL = 26 // m/s^2
const ACCEL = 14 // m/s^2
const BRAKE = 24 // m/s^2

export interface AiGhostLap {
  name: string
  lapMs: number
  lap: GhostLap
  /** Cumulative sector end times [s1, s2, total]. */
  sectors: [number, number, number]
  /** Rival-shaped pace reference for the timing layer (not an online record). */
  rival(vehicleId: string, vehicleName: string): RivalSelection
}

const cache = new Map<string, AiGhostLap | null>()

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function buildAiGhost(circuitId: string): AiGhostLap | null {
  const circuit = getCircuit(circuitId)
  if (!circuit) return null
  const lapMs = getBenchmarkWrMs(circuitId)
  if (lapMs === null || lapMs <= 0) return null
  const track = getTrackData(circuit.layoutId)
  const n = track.count
  if (n < SECTOR_COUNT * 2) return null

  // Distance of each sample step (the last step closes the loop).
  const ds = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    const next = i === n - 1 ? track.totalLength : track.distances[i + 1]
    ds[i] = Math.max(0.001, next - track.distances[i])
  }

  // Corner speed limit from curvature, then acceleration and braking passes.
  const speed = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    const k = Math.abs(track.curvature[i])
    speed[i] = Math.min(TOP_SPEED, Math.sqrt(LATERAL_ACCEL / Math.max(k, 0.0008)))
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = (i - 1 + n) % n
      speed[i] = Math.min(speed[i], Math.sqrt(speed[prev] * speed[prev] + 2 * ACCEL * ds[prev]))
    }
    for (let i = n - 1; i >= 0; i--) {
      const next = (i + 1) % n
      speed[i] = Math.min(speed[i], Math.sqrt(speed[next] * speed[next] + 2 * BRAKE * ds[i]))
    }
  }

  // Sample times (n + 1 points: 0 .. lap end) scaled to the WR target time.
  const rawTimes = new Array<number>(n + 1)
  rawTimes[0] = 0
  for (let i = 0; i < n; i++) rawTimes[i + 1] = rawTimes[i] + (ds[i] / speed[i]) * 1000
  const total = rawTimes[n]
  if (!Number.isFinite(total) || total <= 0) return null
  const scale = lapMs / total
  const times = rawTimes.map((t) => t * scale)

  const frames: number[] = []
  const spawnY = Math.round(CAR.spawnHeight * 100)
  const pushFrame = (tMs: number): void => {
    // Find the track segment that contains this time.
    let lo = 0
    let hi = n
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (times[mid] <= tMs) lo = mid
      else hi = mid
    }
    const j = Math.min(n - 1, lo)
    const span = times[j + 1] - times[j]
    const f = span > 0 ? clamp01((tMs - times[j]) / span) : 0
    const p0 = track.points[j]
    const p1 = track.points[(j + 1) % n]
    const x = p0.x + (p1.x - p0.x) * f
    const z = p0.z + (p1.z - p0.z) * f
    const y0 = track.yawAt(j)
    const y1 = track.yawAt((j + 1) % n)
    let dy = y1 - y0
    while (dy > Math.PI) dy -= Math.PI * 2
    while (dy < -Math.PI) dy += Math.PI * 2
    const yaw = y0 + dy * f
    // Raw index wraps to 0 at the finish line; ghost decoding unwraps progress.
    const rawIndex = Math.round(j + f) % n
    frames.push(
      Math.round(tMs),
      Math.round(x * 100),
      spawnY,
      Math.round(z * 100),
      Math.round(yaw * 1000),
      rawIndex,
    )
  }
  for (let t = 0; t < lapMs; t += AI_SAMPLE_MS) pushFrame(t)
  pushFrame(lapMs)

  const lap: GhostLap = { v: 1, durationMs: lapMs, sampleMs: AI_SAMPLE_MS, frames }
  const decoded = buildGhostTrack(lap, n)
  if (!decoded) return null
  // The ghost must cover the whole lap in the target time.
  if (decoded.durationMs !== lapMs) return null
  if (decoded.progress[0] > 1 || decoded.progress[decoded.progress.length - 1] < n - 1) return null

  const b1 = Math.floor(n / SECTOR_COUNT)
  const b2 = Math.floor((n * 2) / SECTOR_COUNT)
  const t1 = ghostTimeAtProgress(decoded, b1)
  const t2 = ghostTimeAtProgress(decoded, b2)
  const s1 = Math.round(t1 ?? lapMs / 3)
  const s2 = Math.round(t2 ?? (lapMs * 2) / 3)
  const sectors: [number, number, number] =
    s1 > 0 && s2 > s1 && s2 < lapMs ? [s1, s2, lapMs] : [Math.round(lapMs / 3), Math.round((lapMs * 2) / 3), lapMs]

  return {
    name: APEX_AI_NAME,
    lapMs,
    lap,
    sectors,
    rival(vehicleId: string, vehicleName: string): RivalSelection {
      return {
        recordId: -1,
        circuitId,
        vehicleId,
        vehicleName,
        playerName: APEX_AI_NAME,
        lapMs,
        sectors,
        date: 0,
      }
    },
  }
}

/** APEX AI benchmark ghost for a circuit, or null when none exists. */
export function getAiGhost(circuitId: string): AiGhostLap | null {
  if (cache.has(circuitId)) return cache.get(circuitId) ?? null
  const built = buildAiGhost(circuitId)
  cache.set(circuitId, built)
  return built
}
