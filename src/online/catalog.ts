import { CIRCUIT_LAYOUT, TRACK_META } from './trackMeta'

/**
 * Server-safe catalogue of circuits and vehicles. It mirrors the game
 * catalogue (src/game/vehicles/definitions.ts and timetrial/circuits.ts) but
 * has no rendering or save imports, so the Worker can use the same data.
 * The self-check test verifies that it stays in sync with the game data.
 */

export type OnlineTier = 'D' | 'C' | 'B' | 'A' | 'S'
export type OnlineDiscipline = 'GT' | 'OPEN WHEEL' | 'ENDURANCE'

export const ONLINE_TIERS: readonly OnlineTier[] = ['D', 'C', 'B', 'A', 'S']
export const ONLINE_DISCIPLINES: readonly OnlineDiscipline[] = ['GT', 'OPEN WHEEL', 'ENDURANCE']

export interface OnlineCircuit {
  id: string
  name: string
  layoutId: string
  lengthM: number
  count: number
  halfWidth: number
  barrierOffset: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface OnlineVehicle {
  id: string
  name: string
  tier: OnlineTier
  discipline: OnlineDiscipline
}

export const ONLINE_CIRCUIT_NAMES: Readonly<Record<string, string>> = {
  coastal: 'COASTAL HIGHWAY',
  neon: 'NEON CITY',
  desert: 'DESERT RUN',
  mountain: 'MOUNTAIN PASS',
  tropical: 'TROPICAL CIRCUIT',
}

export const ONLINE_CIRCUITS: readonly OnlineCircuit[] = Object.keys(CIRCUIT_LAYOUT).map((id) => {
  const meta = TRACK_META[CIRCUIT_LAYOUT[id]]
  return {
    id,
    name: ONLINE_CIRCUIT_NAMES[id] ?? id.toUpperCase(),
    layoutId: meta.id,
    lengthM: meta.lengthM,
    count: meta.count,
    halfWidth: meta.halfWidth,
    barrierOffset: meta.barrierOffset,
    minX: meta.minX,
    maxX: meta.maxX,
    minZ: meta.minZ,
    maxZ: meta.maxZ,
  }
})

const circuitById = new Map(ONLINE_CIRCUITS.map((c) => [c.id, c]))

export const ONLINE_VEHICLES: readonly OnlineVehicle[] = [
  { id: 'kestrel-07', name: 'KESTREL 07', tier: 'D', discipline: 'GT' },
  { id: 'kestrel-enduro', name: 'KESTREL ENDURO', tier: 'D', discipline: 'ENDURANCE' },
  { id: 'vesper-gt', name: 'VESPER GT', tier: 'C', discipline: 'GT' },
  { id: 'vortex-fw', name: 'VORTEX FW', tier: 'C', discipline: 'OPEN WHEEL' },
  { id: 'talon-gt', name: 'TALON GT', tier: 'B', discipline: 'GT' },
  { id: 'talon-r', name: 'TALON R', tier: 'B', discipline: 'ENDURANCE' },
  { id: 'aurelia-rs', name: 'AURELIA RS', tier: 'A', discipline: 'GT' },
  { id: 'apex-fw', name: 'APEX FW', tier: 'A', discipline: 'OPEN WHEEL' },
  { id: 'sovereign-s', name: 'SOVEREIGN S', tier: 'S', discipline: 'GT' },
  { id: 'sovereign-24', name: 'SOVEREIGN 24', tier: 'S', discipline: 'ENDURANCE' },
  { id: 'apex-gp', name: 'APEX GP', tier: 'S', discipline: 'OPEN WHEEL' },
]

const vehicleById = new Map(ONLINE_VEHICLES.map((v) => [v.id, v]))

export function getOnlineCircuit(id: unknown): OnlineCircuit | undefined {
  return typeof id === 'string' ? circuitById.get(id) : undefined
}

export function getOnlineVehicle(id: unknown): OnlineVehicle | undefined {
  return typeof id === 'string' ? vehicleById.get(id) : undefined
}

export function isOnlineDiscipline(v: unknown): v is OnlineDiscipline {
  return typeof v === 'string' && (ONLINE_DISCIPLINES as readonly string[]).includes(v)
}

export function isOnlineTier(v: unknown): v is OnlineTier {
  return typeof v === 'string' && (ONLINE_TIERS as readonly string[]).includes(v)
}

/** Highest tune value: six upgrade categories at level 5. */
export const MAX_TUNE_POINTS = 30
