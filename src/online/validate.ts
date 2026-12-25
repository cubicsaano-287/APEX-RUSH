import { getOnlineCircuit, getOnlineVehicle, MAX_TUNE_POINTS, type OnlineCircuit } from './catalog'

/**
 * Server-side validation for online lap submissions. Pure code with no DOM,
 * storage or network use, shared by the Worker and the self-check tests.
 *
 * Two levels of protection:
 * - Reject (not stored at all): wrong IDs, impossible lap time, bad sectors,
 *   malformed ghost data, impossible frame speeds, or a ghost that does not
 *   cover the circuit.
 * - Flag (stored but hidden from public boards): data that is physically
 *   possible but clearly suspicious, such as a very short ghost path or an
 *   implausible average speed. The player still sees their own flagged state.
 */

export const GHOST_STRIDE = 6
export const MAX_GHOST_FRAMES = 6200
export const MAX_SUBMIT_BYTES = 600_000

/** Speed and path limits, in metres per second (m/s). */
export const VALIDATION_LIMITS = {
  /** Average lap speed above this is impossible: reject. */
  impossibleLapSpeed: 95,
  /** Average lap speed above this is implausible: flag. */
  suspiciousLapSpeed: 80,
  /** Speed between two ghost samples above this: reject. */
  impossibleSampleSpeed: 130,
  /** Speed between two ghost samples above this: flag. */
  suspiciousSampleSpeed: 100,
  /** Ghost path shorter than this part of the lap length: reject. */
  rejectPathRatio: 0.55,
  /** Ghost path shorter than this part of the lap length: flag. */
  suspiciousPathRatio: 0.96,
  /** Ghost forward progress below this part of the lap: flag. */
  minProgressRatio: 0.9,
  minLapMs: 2000,
  maxLapMs: 600_000,
  minSectorMs: 300,
  /** Allowed difference between the ghost duration and the lap time. */
  durationToleranceMs: 350,
  /** Allowed position margin outside the layout bounds (metres). */
  boundsMarginM: 45,
  minY: -5,
  maxY: 80,
} as const

export interface NormalizedGhost {
  v: 1
  durationMs: number
  sampleMs: number
  frames: number[]
}

export interface NormalizedSubmission {
  circuitId: string
  vehicleId: string
  tier: string
  discipline: string
  lapMs: number
  sectors: [number, number, number]
  tune: number
  ghost: NormalizedGhost
}

export type SubmissionRejectionCode =
  | 'INVALID_BODY'
  | 'INVALID_CIRCUIT'
  | 'INVALID_VEHICLE'
  | 'INVALID_LAP_TIME'
  | 'IMPOSSIBLE_TIME'
  | 'INVALID_SECTORS'
  | 'MALFORMED_GHOST'
  | 'GHOST_OUT_OF_BOUNDS'
  | 'GHOST_PATH_TOO_SHORT'
  | 'IMPOSSIBLE_SPEED'

export type SubmissionVerdict =
  | { ok: true; status: 'verified' | 'flagged'; flags: string[]; submission: NormalizedSubmission }
  | { ok: false; code: SubmissionRejectionCode; message: string }

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

/** Minimum legal lap time for a circuit, used on the client too. */
export function minLapMsForCircuit(circuit: Pick<OnlineCircuit, 'lengthM'>): number {
  return Math.max(4000, (circuit.lengthM / 95) * 1000)
}

/** Fastest lap time the server will let onto the public board without a flag. */
export function suspiciousLapMsForCircuit(circuit: Pick<OnlineCircuit, 'lengthM'>): number {
  return Math.max(4000, (circuit.lengthM / VALIDATION_LIMITS.suspiciousLapSpeed) * 1000)
}

/**
 * Clean a player name to 2..16 characters of letters, digits, space, dot,
 * dash and underscore. Returns null when nothing usable is left.
 */
export function sanitizePlayerName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw
    .replace(/[^\w .-]/g, '')
    .replace(/[_\s]+/g, ' ')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 16)
  if (name.length < 2) return null
  return name
}

function reject(code: SubmissionRejectionCode, message: string): SubmissionVerdict {
  return { ok: false, code, message }
}

/** Validate one submission payload. Never trusts client-supplied lap data. */
export function validateSubmission(raw: unknown): SubmissionVerdict {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return reject('INVALID_BODY', 'Body must be a JSON object.')
  const b = raw as Record<string, unknown>

  const circuit = getOnlineCircuit(b.circuitId)
  if (!circuit) return reject('INVALID_CIRCUIT', 'Unknown circuit id.')
  const vehicle = getOnlineVehicle(b.vehicleId)
  if (!vehicle) return reject('INVALID_VEHICLE', 'Unknown vehicle id.')

  const lapMs = b.lapMs
  if (!isInt(lapMs) || lapMs < VALIDATION_LIMITS.minLapMs || lapMs > VALIDATION_LIMITS.maxLapMs) {
    return reject('INVALID_LAP_TIME', 'Lap time is missing or out of range.')
  }
  if (lapMs < minLapMsForCircuit(circuit)) {
    return reject('IMPOSSIBLE_TIME', 'Lap time is faster than any car can complete this circuit.')
  }

  const sectors = b.sectors
  if (
    !Array.isArray(sectors) ||
    sectors.length !== 3 ||
    !sectors.every((s) => isInt(s) && s >= VALIDATION_LIMITS.minSectorMs && s <= VALIDATION_LIMITS.maxLapMs)
  ) {
    return reject('INVALID_SECTORS', 'Sector times must be three positive integers.')
  }
  const sum = (sectors[0] as number) + (sectors[1] as number) + (sectors[2] as number)
  if (Math.abs(sum - lapMs) > 2) {
    return reject('INVALID_SECTORS', 'Sector times do not add up to the lap time.')
  }

  // Tune is optional metadata; bad values fall back to zero and never reject.
  const tune = isInt(b.tune) ? Math.max(0, Math.min(MAX_TUNE_POINTS, b.tune)) : 0

  const g = b.ghost
  if (!g || typeof g !== 'object' || Array.isArray(g)) return reject('MALFORMED_GHOST', 'A recorded ghost lap is required.')
  const ghostRaw = g as Record<string, unknown>
  if (ghostRaw.v !== 1) return reject('MALFORMED_GHOST', 'Unsupported ghost version.')
  const durationMs = ghostRaw.durationMs
  const sampleMs = ghostRaw.sampleMs
  if (!isInt(durationMs) || durationMs < 1 || durationMs > VALIDATION_LIMITS.maxLapMs) {
    return reject('MALFORMED_GHOST', 'Ghost duration is invalid.')
  }
  if (!isInt(sampleMs) || sampleMs < 10 || sampleMs > 200) {
    return reject('MALFORMED_GHOST', 'Ghost sample interval is invalid.')
  }
  if (Math.abs(durationMs - lapMs) > VALIDATION_LIMITS.durationToleranceMs) {
    return reject('MALFORMED_GHOST', 'Ghost duration does not match the lap time.')
  }
  const framesRaw = ghostRaw.frames
  if (!Array.isArray(framesRaw)) return reject('MALFORMED_GHOST', 'Ghost frames are missing.')
  const total = framesRaw.length
  if (total < GHOST_STRIDE * 2 || total > MAX_GHOST_FRAMES * GHOST_STRIDE || total % GHOST_STRIDE !== 0) {
    return reject('MALFORMED_GHOST', 'Ghost frame count is invalid.')
  }
  const frames: number[] = new Array(total)
  for (let i = 0; i < total; i++) {
    const v = framesRaw[i]
    if (!isInt(v)) return reject('MALFORMED_GHOST', 'Ghost frames must contain integers only.')
    frames[i] = v
  }
  const frameCount = total / GHOST_STRIDE

  // --- ghost consistency, speed and path checks
  const limits = VALIDATION_LIMITS
  const margin = limits.boundsMarginM
  const count = circuit.count
  const flags: string[] = []
  let pathLength = 0
  let prevT = 0
  let prevX = 0
  let prevZ = 0
  let prevRaw = -1
  let wraps = 0
  let progressTotal = 0
  let minRaw = count
  let maxRaw = -1
  let badSequence = false
  let highSpeed = false

  for (let i = 0; i < frameCount; i++) {
    const o = i * GHOST_STRIDE
    const t = frames[o]
    const x = frames[o + 1] / 100
    const y = frames[o + 2] / 100
    const z = frames[o + 3] / 100
    const yaw = frames[o + 4] / 1000
    const rawIdx = frames[o + 5]

    if (!Number.isFinite(t) || t <= 0 && i > 0) return reject('MALFORMED_GHOST', 'Ghost timestamps must increase.')
    if (t < 0 || t > durationMs + sampleMs * 2) return reject('MALFORMED_GHOST', 'Ghost timestamp is outside the lap.')
    if (rawIdx < 0 || rawIdx >= count) return reject('MALFORMED_GHOST', 'Ghost track index is outside the circuit.')
    if (Math.abs(yaw) > 40) return reject('MALFORMED_GHOST', 'Ghost heading is invalid.')
    if (
      x < circuit.minX - margin ||
      x > circuit.maxX + margin ||
      z < circuit.minZ - margin ||
      z > circuit.maxZ + margin ||
      y < limits.minY ||
      y > limits.maxY
    ) {
      return reject('GHOST_OUT_OF_BOUNDS', 'Ghost leaves the circuit area.')
    }

    if (i === 0) {
      if (t > sampleMs * 2) return reject('MALFORMED_GHOST', 'Ghost does not start at the start line.')
    } else {
      const dt = t - prevT
      if (dt <= 0) return reject('MALFORMED_GHOST', 'Ghost timestamps must increase.')
      if (dt > sampleMs * 8 + 250) return reject('MALFORMED_GHOST', 'Ghost has a large time gap.')
      const dx = x - prevX
      const dz = z - prevZ
      const dy = y - frames[(i - 1) * GHOST_STRIDE + 2] / 100
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
      pathLength += dist
      const speed = dist / (dt / 1000)
      if (speed > limits.impossibleSampleSpeed) {
        return reject('IMPOSSIBLE_SPEED', 'Ghost moves faster than any car can.')
      }
      if (speed > limits.suspiciousSampleSpeed) highSpeed = true

      if (rawIdx === prevRaw) {
        // Same sample: no progress.
      } else if (rawIdx > prevRaw) {
        if (rawIdx - prevRaw > count * 0.05) badSequence = true
        progressTotal += rawIdx - prevRaw
      } else if (prevRaw > count * 0.6 && rawIdx < count * 0.4) {
        wraps += 1
        progressTotal += count - prevRaw + rawIdx
      } else {
        badSequence = true
      }
    }
    if (rawIdx < minRaw) minRaw = rawIdx
    if (rawIdx > maxRaw) maxRaw = rawIdx
    prevT = t
    prevX = x
    prevZ = z
    prevRaw = rawIdx
  }

  const lastT = frames[(frameCount - 1) * GHOST_STRIDE]
  const lastRaw = prevRaw
  if (lastT < lapMs - sampleMs * 3 - 150 || lastT > lapMs + sampleMs + 150) {
    return reject('MALFORMED_GHOST', 'Ghost does not end at the finish line time.')
  }
  // Start near the line, end near the end of the lap.
  const nearStart = minRaw <= count * 0.15 || prevRaw >= count * 0.85
  const nearEnd = lastRaw >= count * 0.8 || lastRaw <= count * 0.15
  if (!nearStart || !nearEnd) badSequence = true
  if (wraps > 1) badSequence = true
  if (progressTotal < count * limits.minProgressRatio) badSequence = true

  if (pathLength < circuit.lengthM * limits.rejectPathRatio) {
    return reject('GHOST_PATH_TOO_SHORT', 'Ghost does not travel around the circuit.')
  }
  if (pathLength < circuit.lengthM * limits.suspiciousPathRatio) flags.push('SHORT_PATH')
  if (highSpeed) flags.push('HIGH_SAMPLE_SPEED')
  if (badSequence) flags.push('TRACK_SEQUENCE')
  if (lapMs < suspiciousLapMsForCircuit(circuit)) flags.push('IMPLAUSIBLE_PACE')

  return {
    ok: true,
    status: flags.length > 0 ? 'flagged' : 'verified',
    flags,
    submission: {
      circuitId: circuit.id,
      vehicleId: vehicle.id,
      tier: vehicle.tier,
      discipline: vehicle.discipline,
      lapMs,
      sectors: [sectors[0] as number, sectors[1] as number, sectors[2] as number],
      tune,
      ghost: { v: 1, durationMs, sampleMs, frames },
    },
  }
}

/** Short human text for a validation code or flag. */
export function submissionReasonText(code: string): string {
  const text: Record<string, string> = {
    INVALID_BODY: 'The submission data is not valid.',
    INVALID_CIRCUIT: 'Unknown circuit.',
    INVALID_VEHICLE: 'Unknown vehicle.',
    INVALID_LAP_TIME: 'Lap time is out of range.',
    IMPOSSIBLE_TIME: 'Lap time is faster than any car can drive on this circuit.',
    INVALID_SECTORS: 'Sector times do not match the lap time.',
    MALFORMED_GHOST: 'The ghost recording is damaged.',
    GHOST_OUT_OF_BOUNDS: 'The ghost leaves the circuit area.',
    GHOST_PATH_TOO_SHORT: 'The ghost does not complete the circuit.',
    IMPOSSIBLE_SPEED: 'The ghost moves faster than any car can.',
    SHORT_PATH: 'Ghost line is much shorter than the circuit lap.',
    HIGH_SAMPLE_SPEED: 'Ghost has a very high speed sample.',
    TRACK_SEQUENCE: 'Ghost does not follow the circuit order.',
    IMPLAUSIBLE_PACE: 'Lap pace is faster than expected for this circuit.',
    DUPLICATE: 'This exact lap was already submitted.',
    SLOWER_THAN_PB: 'Your stored best for this car and circuit is equal or faster.',
  }
  return text[code] ?? code
}
