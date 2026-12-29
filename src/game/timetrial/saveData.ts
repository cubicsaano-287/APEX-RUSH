import type { CameraChoice, SteerChoice, WetAssistChoice } from '../menu/save'
import type { TimeMode, WeatherMode } from '../weather/types'
import { isVehicleId } from '../vehicles/definitions'
import type { VehicleDiscipline } from '../vehicles/types'
import { CIRCUITS, DEFAULT_CIRCUIT_ID, getCircuit, isCircuitId } from './circuits'
import type {
  GhostLap,
  TimeTrialDifficulty,
  TimeTrialRecord,
  TimeTrialSaveData,
  TimeTrialSettings,
} from './types'

export type { TimeTrialSaveData } from './types'

export const GHOST_FRAME_STRIDE = 6
export const MAX_GHOST_FRAMES = 6200
const MAX_TT_RECORDS = CIRCUITS.length * 64

export const ALLOWED_LAPS: readonly number[] = [0, 3, 5, 10]
export const DIFFICULTY_ORDER: readonly TimeTrialDifficulty[] = ['assisted', 'standard', 'expert']

/**
 * Driving difficulty presets. Each one maps to the existing steering and wet
 * assist settings, so vehicle physics and the gearbox stay unchanged.
 */
export const DIFFICULTY_PRESETS: Record<
  TimeTrialDifficulty,
  { label: string; steering: SteerChoice; wetAssist: WetAssistChoice; note: string }
> = {
  assisted: {
    label: 'ASSISTED',
    steering: 'touring',
    wetAssist: 'assisted',
    note: 'Assisted: calmer steering and stronger wet grip for clean laps.',
  },
  standard: {
    label: 'STANDARD',
    steering: 'standard',
    wetAssist: 'standard',
    note: 'Standard: default steering and wet grip settings.',
  },
  expert: {
    label: 'EXPERT',
    steering: 'sharp',
    wetAssist: 'standard',
    note: 'Expert: sharper steering and standard wet grip. Less forgiving, faster when clean.',
  },
}
const CAMERAS: readonly CameraChoice[] = ['chase', 'far', 'hood']
const TIMES: readonly TimeMode[] = ['auto', 'day', 'sunset', 'night']
const WEATHERS: readonly WeatherMode[] = ['clear', 'rain']
const DISCIPLINES: readonly VehicleDiscipline[] = ['GT', 'OPEN WHEEL', 'ENDURANCE']

/** Canonical key for one circuit + vehicle record pair. */
export function ttRecordKey(circuitId: string, vehicleId: string): string {
  return `${circuitId}|${vehicleId}`
}

export function createDefaultTimeTrialSettings(): TimeTrialSettings {
  return {
    circuitId: DEFAULT_CIRCUIT_ID,
    laps: 3,
    ghost: true,
    aiGhost: true,
    difficulty: 'standard',
    camera: 'chase',
    timeMode: 'auto',
    weatherMode: 'clear',
  }
}

export function createDefaultTimeTrialData(): TimeTrialSaveData {
  return {
    version: 1,
    records: {},
    settings: createDefaultTimeTrialSettings(),
  }
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const intInRange = (v: unknown, lo: number, hi: number, fallback: number): number =>
  finite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : fallback

function sanitizeGhost(raw: unknown): GhostLap | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Record<string, unknown>
  if (!Array.isArray(g.frames)) return null
  const maxValues = MAX_GHOST_FRAMES * GHOST_FRAME_STRIDE
  const values: number[] = []
  for (const item of g.frames.slice(0, maxValues)) {
    if (!finite(item)) return null
    values.push(Math.round(item))
  }
  const frames = Math.floor(values.length / GHOST_FRAME_STRIDE) * GHOST_FRAME_STRIDE
  if (frames < GHOST_FRAME_STRIDE * 2) return null
  values.length = frames
  // Clamp channels and keep frame times non-decreasing.
  let lastT = -1
  for (let i = 0; i < frames; i += GHOST_FRAME_STRIDE) {
    const t = intInRange(values[i], 0, 600000, 0)
    const safeT = Math.max(t, lastT)
    values[i] = safeT
    lastT = safeT
    values[i + 1] = intInRange(values[i + 1], -200000, 200000, 0)
    values[i + 2] = intInRange(values[i + 2], -200000, 200000, 0)
    values[i + 3] = intInRange(values[i + 3], -200000, 200000, 0)
    values[i + 4] = intInRange(values[i + 4], -1000000, 1000000, 0)
    values[i + 5] = intInRange(values[i + 5], 0, 100000, 0)
  }
  const lastFrameT = values[frames - GHOST_FRAME_STRIDE]
  const durationMs = Math.max(lastFrameT, intInRange(g.durationMs, 1, 600000, lastFrameT))
  return {
    v: 1,
    durationMs,
    sampleMs: intInRange(g.sampleMs, 10, 200, 50),
    frames: values,
  }
}

function sanitizeSectorCum(raw: unknown, bestMs: number): [number, number, number] {
  if (Array.isArray(raw) && raw.length === 3 && raw.every((v) => finite(v) && v > 0)) {
    const a = Math.round(raw[0] as number)
    const b = Math.round(raw[1] as number)
    const c = Math.round(raw[2] as number)
    if (a < b && b < c && c >= bestMs - 2000 && c <= bestMs + 2000) {
      return [a, b, bestMs]
    }
  }
  const one = Math.round(bestMs / 3)
  return [one, Math.round((bestMs * 2) / 3), bestMs]
}

function sanitizeSectorBest(raw: unknown, bestMs: number): [number | null, number | null, number | null] {
  const out: [number | null, number | null, number | null] = [null, null, null]
  if (!Array.isArray(raw)) return out
  for (let i = 0; i < 3; i++) {
    const v = raw[i]
    if (finite(v) && v >= 500 && v <= bestMs * 2) out[i] = Math.round(v)
  }
  return out
}

function sanitizeRecord(circuitId: string, vehicleId: string, raw: unknown): TimeTrialRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!finite(r.bestMs) || r.bestMs < 2000 || r.bestMs > 3600000) return null
  const bestMs = Math.round(r.bestMs)
  const cls = typeof r.vehicleClass === 'string' && (DISCIPLINES as readonly string[]).includes(r.vehicleClass)
    ? (r.vehicleClass as VehicleDiscipline)
    : ''
  return {
    circuitId,
    vehicleId,
    vehicleClass: cls,
    bestMs,
    bestDate: finite(r.bestDate) ? Math.round(r.bestDate) : Date.now(),
    bestSectorCumMs: sanitizeSectorCum(r.bestSectorCumMs, bestMs),
    sectorBestMs: sanitizeSectorBest(r.sectorBestMs, bestMs),
    ghost: sanitizeGhost(r.ghost),
    validLaps: intInRange(r.validLaps, 1, 10_000_000, 1),
  }
}

export function sanitizeTimeTrialSettings(
  raw: unknown,
  fallback: TimeTrialSettings = createDefaultTimeTrialSettings(),
): TimeTrialSettings {
  const base = fallback
  if (!raw || typeof raw !== 'object') return base
  const s = raw as Record<string, unknown>
  const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
    typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
  return {
    circuitId: isCircuitId(s.circuitId) ? s.circuitId : base.circuitId,
    laps: finite(s.laps) && ALLOWED_LAPS.includes(Math.round(s.laps)) ? Math.round(s.laps) : base.laps,
    ghost: typeof s.ghost === 'boolean' ? s.ghost : base.ghost,
    aiGhost: typeof s.aiGhost === 'boolean' ? s.aiGhost : base.aiGhost,
    difficulty: oneOf(s.difficulty, DIFFICULTY_ORDER, base.difficulty),
    camera: oneOf(s.camera, CAMERAS, base.camera),
    timeMode: oneOf(s.timeMode, TIMES, base.timeMode),
    weatherMode: oneOf(s.weatherMode, WEATHERS, base.weatherMode),
  }
}

/** Validate and migrate unknown Time Trial save data. Missing sections get defaults. */
export function sanitizeTimeTrialData(raw: unknown): TimeTrialSaveData {
  const out = createDefaultTimeTrialData()
  if (!raw || typeof raw !== 'object') return out
  const d = raw as Record<string, unknown>
  out.settings = sanitizeTimeTrialSettings(d.settings)
  const rawRecords = d.records && typeof d.records === 'object' ? (d.records as Record<string, unknown>) : {}
  let count = 0
  for (const [key, value] of Object.entries(rawRecords)) {
    if (count >= MAX_TT_RECORDS) break
    const sep = key.indexOf('|')
    if (sep <= 0) continue
    const circuitId = key.slice(0, sep)
    const vehicleId = key.slice(sep + 1)
    if (!getCircuit(circuitId) || !isVehicleId(vehicleId)) continue
    const canonical = ttRecordKey(circuitId, vehicleId)
    const record = sanitizeRecord(circuitId, vehicleId, value)
    if (!record) continue
    out.records[canonical] = record
    count += 1
  }
  return out
}
