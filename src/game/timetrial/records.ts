import { getSave, persistSave } from '../menu/save'
import { getTrackData } from '../trackData'
import { getVehicleDefinition, isVehicleId, VEHICLE_DEFINITIONS } from '../vehicles/definitions'
import type { VehicleDefinition, VehicleDiscipline } from '../vehicles/types'
import {
  CIRCUITS,
  circuitAllowsVehicle,
  getCircuit,
  type CircuitDefinition,
} from './circuits'
import { buildGhostTrack } from './ghostTrack'
import {
  GHOST_FRAME_STRIDE,
  MAX_GHOST_FRAMES,
  sanitizeTimeTrialSettings,
  ttRecordKey,
} from './saveData'
import type { TimeTrialReference } from './timing'
import { EMPTY_TIME_TRIAL_REFERENCE } from './timing'
import type { RivalSelection } from '../../online/types'
import { getRivalSelection } from './online'
import type {
  GhostLap,
  LapResult,
  TimeTrialConfig,
  TimeTrialRecord,
  TimeTrialSettings,
} from './types'

/** Maximum number of stored ghost laps. Older ghosts are dropped first. */
const MAX_STORED_GHOSTS = 16
const PENDING_KEY = 'apex-rush.tt.pending.v1'

// ------------------------------------------------------------------ settings

export function getTimeTrialSettings(): TimeTrialSettings {
  return getSave().timeTrial.settings
}

/** Merge and validate a settings patch, then save it. */
export function updateTimeTrialSettings(patch: Partial<TimeTrialSettings>): TimeTrialSettings {
  const save = getSave()
  const current = save.timeTrial.settings
  // Invalid fields in the patch keep the current valid value instead of a default.
  save.timeTrial.settings = sanitizeTimeTrialSettings({ ...current, ...patch }, current)
  persistSave()
  return save.timeTrial.settings
}

// ------------------------------------------------------------------- records

export function getTimeTrialRecord(
  circuitId: string,
  vehicleId: string,
  save = getSave(),
): TimeTrialRecord | null {
  return save.timeTrial.records[ttRecordKey(circuitId, vehicleId)] ?? null
}

export interface CircuitBest {
  record: TimeTrialRecord
  vehicleId: string
}

/** Fastest personal best for a circuit across all vehicles. */
export function getCircuitBest(circuitId: string, save = getSave()): CircuitBest | null {
  let best: CircuitBest | null = null
  for (const record of Object.values(save.timeTrial.records)) {
    if (record.circuitId !== circuitId) continue
    if (!best || record.bestMs < best.record.bestMs) best = { record, vehicleId: record.vehicleId }
  }
  return best
}

/** Fastest personal best for a circuit in one vehicle class (discipline). */
export function getCircuitClassBest(
  circuitId: string,
  discipline: VehicleDiscipline,
  save = getSave(),
): CircuitBest | null {
  let best: CircuitBest | null = null
  for (const record of Object.values(save.timeTrial.records)) {
    if (record.circuitId !== circuitId) continue
    const cls = record.vehicleClass || getVehicleDefinition(record.vehicleId)?.discipline || ''
    if (cls !== discipline) continue
    if (!best || record.bestMs < best.record.bestMs) best = { record, vehicleId: record.vehicleId }
  }
  return best
}

export interface TimeTrialLapRecordResult {
  accepted: boolean
  newBest: boolean
  previousBestMs: number | null
  bestMs: number | null
  improvementMs: number | null
  newSectorBests: [boolean, boolean, boolean]
}

/**
 * Store one completed lap. Slower laps never replace the best time or ghost,
 * but a valid lap can still improve one of the individual sector records.
 */
export function recordTimeTrialLap(
  circuitId: string,
  vehicleId: string,
  lap: LapResult,
): TimeTrialLapRecordResult {
  const save = getSave()
  const circuit = getCircuit(circuitId)
  const def = getVehicleDefinition(vehicleId)
  const key = ttRecordKey(circuitId, vehicleId)
  const prev = save.timeTrial.records[key] ?? null
  const previousBestMs = prev?.bestMs ?? null
  const empty: [boolean, boolean, boolean] = [false, false, false]
  if (!circuit || !def || !lap.valid || !lap.sectorMs) {
    return { accepted: false, newBest: false, previousBestMs, bestMs: previousBestMs, improvementMs: null, newSectorBests: empty }
  }

  const sectorBestMs: [number | null, number | null, number | null] = prev
    ? [prev.sectorBestMs[0], prev.sectorBestMs[1], prev.sectorBestMs[2]]
    : [null, null, null]
  const newSectorBests: [boolean, boolean, boolean] = [false, false, false]
  for (let i = 0; i < 3; i++) {
    const duration = Math.round(lap.sectorMs[i])
    if (duration <= 0) continue
    const current = sectorBestMs[i]
    if (current === null || duration < current) {
      sectorBestMs[i] = duration
      newSectorBests[i] = true
    }
  }

  const newBest = previousBestMs === null || lap.timeMs < previousBestMs
  if (newBest) {
    const cum: [number, number, number] = [
      Math.round(lap.sectorMs[0]),
      Math.round(lap.sectorMs[0] + lap.sectorMs[1]),
      Math.round(lap.timeMs),
    ]
    const record: TimeTrialRecord = {
      circuitId,
      vehicleId,
      vehicleClass: def.discipline,
      bestMs: Math.round(lap.timeMs),
      bestDate: Date.now(),
      bestSectorCumMs: cum,
      sectorBestMs,
      // The matching ghost is saved right after this call by the session.
      ghost: null,
      validLaps: (prev?.validLaps ?? 0) + 1,
    }
    save.timeTrial.records[key] = record
    persistSave()
    return {
      accepted: true,
      newBest: true,
      previousBestMs,
      bestMs: record.bestMs,
      improvementMs: previousBestMs === null ? null : previousBestMs - record.bestMs,
      newSectorBests,
    }
  }

  if (prev) {
    prev.sectorBestMs = sectorBestMs
    prev.validLaps += 1
    persistSave()
  }
  return {
    accepted: true,
    newBest: false,
    previousBestMs,
    bestMs: prev?.bestMs ?? null,
    improvementMs: null,
    newSectorBests,
  }
}

function pruneGhosts(): void {
  const save = getSave()
  const withGhost = Object.values(save.timeTrial.records)
    .filter((r) => r.ghost !== null)
    .sort((a, b) => b.bestDate - a.bestDate)
  for (let i = MAX_STORED_GHOSTS; i < withGhost.length; i++) {
    withGhost[i].ghost = null
  }
}

/** Save the personal-best ghost lap for one circuit + vehicle pair. */
export function saveTimeTrialGhost(circuitId: string, vehicleId: string, ghost: GhostLap): boolean {
  const save = getSave()
  const record = save.timeTrial.records[ttRecordKey(circuitId, vehicleId)]
  if (!record || !getCircuit(circuitId)) return false
  if (!ghost || !Array.isArray(ghost.frames)) return false
  const maxValues = MAX_GHOST_FRAMES * GHOST_FRAME_STRIDE
  const values: number[] = []
  for (const v of ghost.frames.slice(0, maxValues)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return false
    values.push(Math.round(v))
  }
  if (values.length < GHOST_FRAME_STRIDE * 2) return false
  values.length = Math.floor(values.length / GHOST_FRAME_STRIDE) * GHOST_FRAME_STRIDE
  record.ghost = {
    v: 1,
    durationMs: Math.max(1, Math.round(ghost.durationMs)),
    sampleMs: Math.max(10, Math.round(ghost.sampleMs)),
    frames: values,
  }
  pruneGhosts()
  persistSave()
  return true
}

/** Build the timing reference (PB, best sectors and ghost) for one session. */
export function buildTimeTrialReference(circuitId: string, vehicleId: string, save = getSave()): TimeTrialReference {
  const record = getTimeTrialRecord(circuitId, vehicleId, save)
  if (!record) {
    return {
      ...EMPTY_TIME_TRIAL_REFERENCE,
      sectorBestMs: [null, null, null],
    }
  }
  const track = getTrackData(getCircuit(circuitId)?.layoutId)
  return {
    personalBestMs: record.bestMs,
    pbSectorCumMs: [record.bestSectorCumMs[0], record.bestSectorCumMs[1], record.bestSectorCumMs[2]],
    sectorBestMs: [record.sectorBestMs[0], record.sectorBestMs[1], record.sectorBestMs[2]],
    ghost: record.ghost ? buildGhostTrack(record.ghost, track.count) : null,
  }
}

/** Validate an online rival selection against the circuit and vehicle catalogues. */
export function sanitizeRival(raw: unknown, circuitId: string): RivalSelection | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.recordId !== 'number' || !Number.isInteger(r.recordId) || r.recordId <= 0) return null
  if (r.circuitId !== circuitId) return null
  if (typeof r.vehicleId !== 'string' || !isVehicleId(r.vehicleId)) return null
  if (typeof r.lapMs !== 'number' || !Number.isFinite(r.lapMs) || r.lapMs < 2000 || r.lapMs > 3600000) return null
  const name = typeof r.playerName === 'string' ? r.playerName.trim().slice(0, 16) : ''
  if (!name) return null
  let sectors: [number, number, number] | null = null
  if (
    Array.isArray(r.sectors) &&
    r.sectors.length === 3 &&
    r.sectors.every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)
  ) {
    const a = Math.round(r.sectors[0] as number)
    const b = Math.round(r.sectors[1] as number)
    const c = Math.round(r.sectors[2] as number)
    if (Math.abs(a + b + c - Math.round(r.lapMs)) <= 5) sectors = [a, b, c]
  }
  return {
    recordId: r.recordId,
    circuitId,
    vehicleId: r.vehicleId,
    vehicleName: typeof r.vehicleName === 'string' ? r.vehicleName.slice(0, 32) : r.vehicleId.toUpperCase(),
    playerName: name,
    lapMs: Math.round(r.lapMs),
    sectors,
    date: typeof r.date === 'number' && Number.isFinite(r.date) ? Math.round(r.date) : 0,
  }
}

/**
 * Add a downloaded rival ghost to a session reference. The personal-best
 * fields stay untouched, so PB and sector-record logic does not change.
 */
export function applyRivalPace(
  reference: TimeTrialReference,
  rival: RivalSelection | null | undefined,
  rivalGhost: GhostLap | null,
  trackCount: number,
): TimeTrialReference {
  if (!rival || !rivalGhost) return reference
  const paceGhost = buildGhostTrack(rivalGhost, trackCount)
  if (!paceGhost) return reference
  return {
    ...reference,
    paceGhost,
    paceCumMs: rival.sectors ? [rival.sectors[0], rival.sectors[1], rival.sectors[2]] : null,
    paceName: rival.playerName,
  }
}

// -------------------------------------------------------------- race launch

export interface TimeTrialPrepareResult {
  ok: boolean
  message: string
  config: TimeTrialConfig | null
}

/** Owned vehicles that meet the circuit requirements, in catalogue order. */
export function eligibleTimeTrialVehicles(circuit: CircuitDefinition, save = getSave()): VehicleDefinition[] {
  return VEHICLE_DEFINITIONS.filter(
    (v) => save.garage.ownedVehicles.includes(v.id) && circuitAllowsVehicle(circuit, v).allowed,
  )
}

/**
 * Validate a Time Trial choice, select the owned car and build the session
 * configuration. The selected vehicle is stored in the garage selection so the
 * game, audio and HUD use the same car.
 */
export function prepareTimeTrialRace(circuitId: string, vehicleId?: string | null): TimeTrialPrepareResult {
  const save = getSave()
  const circuit = getCircuit(circuitId)
  if (!circuit) return { ok: false, message: 'CIRCUIT NOT FOUND', config: null }
  const owned = save.garage.ownedVehicles
  let chosen = vehicleId && owned.includes(vehicleId) ? vehicleId : ''
  if (!chosen) {
    const selected = save.garage.selectedVehicleId
    if (owned.includes(selected)) chosen = selected
  }
  if (!chosen) return { ok: false, message: 'NO OWNED VEHICLE AVAILABLE', config: null }
  const def = getVehicleDefinition(chosen)
  if (!def) return { ok: false, message: 'VEHICLE NOT FOUND', config: null }
  const check = circuitAllowsVehicle(circuit, def)
  if (!check.allowed) return { ok: false, message: check.reason.toUpperCase(), config: null }

  save.garage.selectedVehicleId = chosen
  const settings = sanitizeTimeTrialSettings({ ...save.timeTrial.settings, circuitId: circuit.id })
  save.timeTrial.settings = settings
  persistSave()

  const rival = sanitizeRival(getRivalSelection(circuit.id), circuit.id)
  const config: TimeTrialConfig = {
    timeTrial: true,
    circuitId: circuit.id,
    envId: circuit.envId,
    vehicleId: chosen,
    totalLaps: settings.laps,
    ghostEnabled: settings.ghost,
    aiGhost: settings.aiGhost,
    difficulty: settings.difficulty,
    camera: settings.camera,
    timeMode: settings.timeMode,
    weatherMode: settings.weatherMode,
    rival,
  }
  return { ok: true, message: '', config }
}

/** All Time Trial records, used by tests and diagnostics. */
export function listTimeTrialCircuits(): readonly CircuitDefinition[] {
  return CIRCUITS
}

// ------------------------------------------------- pending launch (retry/URL)

/** Save an exact session configuration for a reload (Retry button). */
export function storePendingTimeTrialLaunch(config: TimeTrialConfig): void {
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(config))
  } catch {
    // Storage may be unavailable; retry then falls back to the setup screen.
  }
}

export function clearPendingTimeTrialLaunch(): void {
  try {
    window.sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // Ignore unavailable storage.
  }
}

/** Read and validate a pending session configuration from sessionStorage. */
export function readPendingTimeTrialLaunch(): TimeTrialConfig | null {
  let raw: unknown = null
  try {
    const text = window.sessionStorage.getItem(PENDING_KEY)
    if (text) raw = JSON.parse(text)
  } catch {
    raw = null
  }
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Record<string, unknown>
  const circuit = getCircuit(typeof d.circuitId === 'string' ? d.circuitId : '')
  if (!circuit) return null
  const save = getSave()
  if (typeof d.vehicleId !== 'string' || !isVehicleId(d.vehicleId)) return null
  if (!save.garage.ownedVehicles.includes(d.vehicleId)) return null
  const def = getVehicleDefinition(d.vehicleId)
  if (!def || !circuitAllowsVehicle(circuit, def).allowed) return null
  const settings = sanitizeTimeTrialSettings({
    circuitId: circuit.id,
    laps: d.totalLaps,
    ghost: d.ghostEnabled,
    aiGhost: d.aiGhost,
    difficulty: d.difficulty,
    camera: d.camera,
    timeMode: d.timeMode,
    weatherMode: d.weatherMode,
  })
  return {
    timeTrial: true,
    circuitId: circuit.id,
    envId: circuit.envId,
    vehicleId: d.vehicleId,
    totalLaps: settings.laps,
    ghostEnabled: settings.ghost,
    aiGhost: settings.aiGhost,
    difficulty: settings.difficulty,
    camera: settings.camera,
    timeMode: settings.timeMode,
    weatherMode: settings.weatherMode,
    rival: sanitizeRival(d.rival, circuit.id),
  }
}
