import { ENVIRONMENT_LIST } from '../environments'
import type { EnvironmentId } from '../environments'
import { DEFAULT_LAYOUT_ID, TRACK_SAMPLES, getTrackData, getTrackLayout, layoutForEnvironment } from '../trackData'
import { formatTime } from '../utils'
import type { VehicleDefinition, VehicleTier, VehicleDiscipline } from '../vehicles/types'

/** Default layout data. Every circuit uses its own layout length and preview. */
const TRACK = getTrackData(DEFAULT_LAYOUT_ID)

export const TRACK_COUNT = TRACK_SAMPLES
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
  /** One-line description of the layout character. */
  layoutCharacter: string
  lengthM: number
  sectors: typeof SECTOR_COUNT
  /** Vehicle requirement, or null when any owned vehicle is allowed. */
  requires: CircuitRequirement | null
  description: string
}

const TIER_ORDER: readonly VehicleTier[] = ['D', 'C', 'B', 'A', 'S']
const tierRank = (tier: VehicleTier): number => TIER_ORDER.indexOf(tier)

/**
 * Circuits are built from the existing environment list. Each venue is paired
 * with its own road layout: geometry, width, length and character differ.
 */
export const CIRCUITS: readonly CircuitDefinition[] = ENVIRONMENT_LIST.map((env) => {
  const layoutId = layoutForEnvironment(env.id)
  const layout = getTrackLayout(layoutId)
  const track = getTrackData(layoutId)
  return {
    id: env.id,
    envId: env.id,
    name: env.name,
    short: env.short,
    accentCss: env.accentCss,
    accentCss2: env.accentCss2,
    layoutId,
    layoutName: layout.name,
    layoutCharacter: layout.character,
    lengthM: Math.round(track.totalLength),
    sectors: SECTOR_COUNT,
    requires: null,
    description: `${layout.character} ${env.description}`,
  }
})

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

const previewCache = new Map<string, CircuitPreview>()

/** SVG path of one layout's centreline, normalised to a 200 × 120 viewBox. */
export function getCircuitPreview(layoutId: string = DEFAULT_LAYOUT_ID): CircuitPreview {
  const data = getTrackData(layoutId)
  const hit = previewCache.get(data.layoutId)
  if (hit) return hit
  const vbW = 200
  const vbH = 120
  const pad = 14
  const w = data.bounds.max.x - data.bounds.min.x
  const h = data.bounds.max.y - data.bounds.min.y
  const scale = Math.min((vbW - pad * 2) / w, (vbH - pad * 2) / h)
  const offX = (vbW - w * scale) / 2 - data.bounds.min.x * scale
  const offY = (vbH - h * scale) / 2 - data.bounds.min.y * scale
  const map = (x: number, z: number): [number, number] => [offX + x * scale, offY + z * scale]
  let d = ''
  for (let i = 0; i < data.points.length; i++) {
    const p = data.points[i]
    const [x, y] = map(p.x, p.z)
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  const [sx, sy] = map(data.points[0].x, data.points[0].z)
  const sectorMarks: Array<{ x: number; y: number }> = []
  for (const k of [1, 2]) {
    const p = data.points[Math.floor((data.count * k) / SECTOR_COUNT)]
    const [x, y] = map(p.x, p.z)
    sectorMarks.push({ x, y })
  }
  const preview: CircuitPreview = { viewBox: `0 0 ${vbW} ${vbH}`, path: `${d}Z`, startX: sx, startY: sy, sectorMarks }
  previewCache.set(data.layoutId, preview)
  return preview
}
