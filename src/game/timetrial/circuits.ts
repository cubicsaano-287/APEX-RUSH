import { ENVIRONMENT_LIST } from '../environments'
import type { EnvironmentId } from '../environments'
import { TrackData } from '../trackData'
import { formatTime } from '../utils'
import type { VehicleDefinition, VehicleTier, VehicleDiscipline } from '../vehicles/types'

/** One shared TrackData instance: circuits use it for length and preview. */
const TRACK = new TrackData()

export const TRACK_COUNT = TRACK.count
export const TRACK_LENGTH_M = TRACK.totalLength
export const TRACK_SAMPLE_STEP_M = TRACK.totalLength / TRACK.count
export const SECTOR_COUNT = 3

/**
 * One selectable Time Trial circuit. `layoutId` names the actual road layout,
 * so several venues can share one layout, and new layouts can be added later
 * without changing the timing or UI code.
 */
export interface CircuitRequirement {
  minTier?: VehicleTier
  discipline?: VehicleDiscipline
}

export interface CircuitDefinition {
  id: string
  envId: EnvironmentId
  name: string
  short: string
  accentCss: string
  accentCss2: string
  layoutId: string
  layoutName: string
  lengthM: number
  sectors: typeof SECTOR_COUNT
  /** Vehicle requirement, or null when any owned vehicle is allowed. */
  requires: CircuitRequirement | null
  description: string
}

/** All five existing environments currently share the same road layout. */
export const SHARED_LAYOUT_ID = 'apex-ring-v1'
export const SHARED_LAYOUT_NAME = 'APEX RING'

const TIER_ORDER: readonly VehicleTier[] = ['D', 'C', 'B', 'A', 'S']
const tierRank = (tier: VehicleTier): number => TIER_ORDER.indexOf(tier)

/**
 * Circuits are built from the existing environment list. All five venues use
 * the same underlying circuit today; this is stated in the UI rather than
 * presenting them as five different layouts.
 */
export const CIRCUITS: readonly CircuitDefinition[] = ENVIRONMENT_LIST.map((env) => ({
  id: env.id,
  envId: env.id,
  name: env.name,
  short: env.short,
  accentCss: env.accentCss,
  accentCss2: env.accentCss2,
  layoutId: SHARED_LAYOUT_ID,
  layoutName: SHARED_LAYOUT_NAME,
  lengthM: Math.round(TRACK_LENGTH_M),
  sectors: SECTOR_COUNT,
  requires: null,
  description: env.description,
}))

export const DEFAULT_CIRCUIT_ID = CIRCUITS[0].id

const CIRCUIT_BY_ID = new Map(CIRCUITS.map((c) => [c.id, c]))

export function getCircuit(id: string | null | undefined): CircuitDefinition | undefined {
  return id ? CIRCUIT_BY_ID.get(id) : undefined
}

export function isCircuitId(id: unknown): id is string {
  return typeof id === 'string' && CIRCUIT_BY_ID.has(id)
}

/** True when multiple venues share one layout (used for the honest UI note). */
export function circuitsShareLayout(): boolean {
  return new Set(CIRCUITS.map((c) => c.layoutId)).size < CIRCUITS.length
}

export interface CircuitVehicleCheck {
  allowed: boolean
  reason: string
}

/** Check whether a vehicle meets a circuit's requirements (none today). */
export function circuitAllowsVehicle(circuit: CircuitDefinition, vehicle: VehicleDefinition): CircuitVehicleCheck {
  const req = circuit.requires
  if (!req) return { allowed: true, reason: '' }
  if (req.minTier && tierRank(vehicle.tier) < tierRank(req.minTier)) {
    return { allowed: false, reason: `Requires tier ${req.minTier} or higher` }
  }
  if (req.discipline && vehicle.discipline !== req.discipline) {
    return { allowed: false, reason: `Requires a ${req.discipline} vehicle` }
  }
  return { allowed: true, reason: '' }
}

export function circuitRequirementText(circuit: CircuitDefinition): string {
  const req = circuit.requires
  if (!req) return 'ANY OWNED VEHICLE'
  const parts: string[] = []
  if (req.minTier) parts.push(`TIER ${req.minTier} OR HIGHER`)
  if (req.discipline) parts.push(req.discipline)
  return parts.join(' · ')
}

export function formatLapMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.---'
  return formatTime(ms)
}

export function formatGapMs(ms: number): string {
  const sign = ms < 0 ? '−' : '+'
  const abs = Math.abs(ms)
  if (abs < 60000) return `${sign}${(abs / 1000).toFixed(3)}`
  const m = Math.floor(abs / 60000)
  const s = ((abs % 60000) / 1000).toFixed(3).padStart(6, '0')
  return `${sign}${m}:${s}`
}

export interface CircuitPreview {
  viewBox: string
  path: string
  startX: number
  startY: number
  sectorMarks: Array<{ x: number; y: number }>
}

let previewCache: CircuitPreview | null = null

/** SVG path of the circuit centreline, normalised to a 200 × 120 viewBox. */
export function getCircuitPreview(): CircuitPreview {
  if (previewCache) return previewCache
  const vbW = 200
  const vbH = 120
  const pad = 14
  const w = TRACK.bounds.max.x - TRACK.bounds.min.x
  const h = TRACK.bounds.max.y - TRACK.bounds.min.y
  const scale = Math.min((vbW - pad * 2) / w, (vbH - pad * 2) / h)
  const offX = (vbW - w * scale) / 2 - TRACK.bounds.min.x * scale
  const offY = (vbH - h * scale) / 2 - TRACK.bounds.min.y * scale
  const map = (x: number, z: number): [number, number] => [offX + x * scale, offY + z * scale]
  let d = ''
  for (let i = 0; i < TRACK.points.length; i++) {
    const p = TRACK.points[i]
    const [x, y] = map(p.x, p.z)
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  const [sx, sy] = map(TRACK.points[0].x, TRACK.points[0].z)
  const sectorMarks: Array<{ x: number; y: number }> = []
  for (const k of [1, 2]) {
    const p = TRACK.points[Math.floor((TRACK.count * k) / SECTOR_COUNT)]
    const [x, y] = map(p.x, p.z)
    sectorMarks.push({ x, y })
  }
  previewCache = { viewBox: `0 0 ${vbW} ${vbH}`, path: `${d}Z`, startX: sx, startY: sy, sectorMarks }
  return previewCache
}
