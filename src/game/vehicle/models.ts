import type { VehicleDiscipline } from '../vehicles/types'
import { VEHICLE_DEFINITIONS } from '../vehicles/definitions'
import type { Vec3 } from './bodies/types'

/** Every distinct body model in the garage. */
export type BodyKind =
  | 'kestrel'
  | 'kestrelEnduro'
  | 'vesperGt'
  | 'talonGt'
  | 'aureliaRs'
  | 'sovereignS'
  | 'talonR'
  | 'sovereign24'
  | 'vortexFw'
  | 'apexFw'
  | 'apexGp'

export interface SpotSpec {
  x: number
  y: number
  z: number
  tx: number
  ty: number
  tz: number
}

export interface VehicleModelSpec {
  body: BodyKind
  /** Fixed secondary livery colour. */
  accent: number
  /** Fixed third livery colour. */
  accentAlt: number
  /** Visual tyre widths (front, rear) in metres. Radius stays CAR.wheelRadius. */
  wheelWidth: { front: number; rear: number }
  /** Rim radius as a fraction of the tyre radius. Defaults to 0.716; race slicks use about 0.8. */
  rimRatio?: number
  /** Exhaust tip positions in car space, shared with the nitro flame effects. */
  exhausts: readonly Vec3[]
  /** Headlight spotlight positions and aim points. */
  spots: readonly SpotSpec[]
  /** True for open-wheel cars with exposed suspension arms. */
  suspension?: boolean
}

const SPOT_GT: readonly SpotSpec[] = [
  { x: -0.58, y: 0.42, z: 1.85, tx: -0.22, ty: -0.65, tz: 24 },
  { x: 0.58, y: 0.42, z: 1.85, tx: 0.22, ty: -0.65, tz: 24 },
]

const SPOT_LOW: readonly SpotSpec[] = [
  { x: -0.55, y: 0.3, z: 1.9, tx: -0.25, ty: -0.65, tz: 24 },
  { x: 0.55, y: 0.3, z: 1.9, tx: 0.25, ty: -0.65, tz: 24 },
]

const SPOT_OPEN: readonly SpotSpec[] = [
  { x: -0.24, y: 0.16, z: 1.9, tx: -0.25, ty: -0.8, tz: 24 },
  { x: 0.24, y: 0.16, z: 1.9, tx: 0.25, ty: -0.8, tz: 24 },
]

const MODELS: Record<string, VehicleModelSpec> = {
  'kestrel-07': {
    body: 'kestrel',
    accent: 0xe9dfcc,
    accentAlt: 0xc39460,
    wheelWidth: { front: 0.245, rear: 0.285 },
    exhausts: [
      [-0.25, -0.175, -2.04],
      [0.25, -0.175, -2.04],
    ],
    spots: SPOT_GT,
  },
  'kestrel-enduro': {
    body: 'kestrelEnduro',
    accent: 0xd7b56d,
    accentAlt: 0x121518,
    wheelWidth: { front: 0.25, rear: 0.295 },
    rimRatio: 0.78,
    exhausts: [
      [-0.24, -0.175, -2.1],
      [0.24, -0.175, -2.1],
    ],
    spots: [
      { x: -0.56, y: 0.4, z: 1.82, tx: -0.22, ty: -0.65, tz: 24 },
      { x: 0.56, y: 0.4, z: 1.82, tx: 0.22, ty: -0.65, tz: 24 },
    ],
  },
  'vesper-gt': {
    body: 'vesperGt',
    accent: 0xe9dfcc,
    accentAlt: 0x1b1f26,
    wheelWidth: { front: 0.255, rear: 0.3 },
    rimRatio: 0.78,
    // Derived from the same B-tier GT file as Kestrel 07: exhaust tips and
    // headlight spots match the model (CHANGED for the imported body).
    exhausts: [
      [-0.25, -0.175, -2.04],
      [0.25, -0.175, -2.04],
    ],
    spots: SPOT_GT,
  },
  'talon-gt': {
    body: 'talonGt',
    accent: 0xe9dfcc,
    accentAlt: 0x15181c,
    wheelWidth: { front: 0.265, rear: 0.325 },
    rimRatio: 0.79,
    // Imported B-tier GT model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.15, -2.23]],
    spots: SPOT_LOW,
  },
  'aurelia-rs': {
    body: 'aureliaRs',
    accent: 0xb4202a,
    accentAlt: 0xe9dfcc,
    wheelWidth: { front: 0.285, rear: 0.345 },
    rimRatio: 0.8,
    // Imported A-tier GT model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.26, -2.25]],
    spots: SPOT_LOW,
  },
  'sovereign-s': {
    body: 'sovereignS',
    accent: 0xc9a24b,
    accentAlt: 0xece5d6,
    wheelWidth: { front: 0.275, rear: 0.34 },
    rimRatio: 0.8,
    // Imported S-tier GT model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.27, -2.25]],
    spots: SPOT_LOW,
  },
  'talon-r': {
    body: 'talonR',
    accent: 0xe9dfcc,
    accentAlt: 0x15181c,
    wheelWidth: { front: 0.275, rear: 0.335 },
    rimRatio: 0.79,
    exhausts: [
      [-0.2, -0.17, -2.14],
      [0.2, -0.17, -2.14],
    ],
    spots: SPOT_LOW,
  },
  'sovereign-24': {
    body: 'sovereign24',
    accent: 0xf0ead9,
    accentAlt: 0xd9822b,
    wheelWidth: { front: 0.295, rear: 0.36 },
    rimRatio: 0.79,
    // Imported S-tier endurance model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.12, -2.13]],
    spots: [
      { x: -0.52, y: 0.3, z: 1.9, tx: -0.25, ty: -0.65, tz: 24 },
      { x: 0.52, y: 0.3, z: 1.9, tx: 0.25, ty: -0.65, tz: 24 },
    ],
  },
  'vortex-fw': {
    body: 'vortexFw',
    accent: 0xe9dfcc,
    accentAlt: 0x15181c,
    wheelWidth: { front: 0.255, rear: 0.31 },
    // Imported F3 model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.06, -1.61]],
    spots: SPOT_OPEN,
    suspension: true,
  },
  'apex-fw': {
    body: 'apexFw',
    accent: 0x15181c,
    accentAlt: 0xe9dfcc,
    wheelWidth: { front: 0.265, rear: 0.33 },
    // Imported F2 model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.07, -2.02]],
    spots: SPOT_OPEN,
    suspension: true,
  },
  'apex-gp': {
    body: 'apexGp',
    accent: 0xe9dfcc,
    accentAlt: 0xc9a24b,
    wheelWidth: { front: 0.275, rear: 0.345 },
    // Imported F1 model: exhaust tips are remapped to the physics footprint.
    exhausts: [[0, -0.12, -1.63]],
    spots: SPOT_OPEN,
    suspension: true,
  },
}

export const DEFAULT_MODEL_ID = 'kestrel-07'

export function getVehicleModelSpec(vehicleId: string | null | undefined): VehicleModelSpec {
  return (vehicleId ? MODELS[vehicleId] : undefined) ?? MODELS[DEFAULT_MODEL_ID]
}

/** AI opponents use models from the same discipline as the player's car. */
export const AI_MODEL_CYCLES: Record<VehicleDiscipline, readonly string[]> = {
  GT: ['vesper-gt', 'talon-gt', 'aurelia-rs', 'sovereign-s'],
  'OPEN WHEEL': ['vortex-fw', 'apex-fw', 'apex-gp', 'apex-fw'],
  ENDURANCE: ['kestrel-enduro', 'talon-r', 'sovereign-24', 'talon-r'],
}

/**
 * AI opponents drive cars of the same class as the player's selected car, so a
 * D-tier driver races D-tier cars and an S-tier driver races S-tier cars. The
 * list falls back to the same tier, then the same discipline, then the car.
 */
export function aiModelCycleFor(vehicleId: string): readonly string[] {
  const def = VEHICLE_DEFINITIONS.find((v) => v.id === vehicleId)
  if (!def) return AI_MODEL_CYCLES.GT
  const sameClass = VEHICLE_DEFINITIONS.filter((v) => v.tier === def.tier && v.discipline === def.discipline)
  if (sameClass.length > 0) return sameClass.map((v) => v.id)
  const sameTier = VEHICLE_DEFINITIONS.filter((v) => v.tier === def.tier)
  if (sameTier.length > 0) return sameTier.map((v) => v.id)
  return AI_MODEL_CYCLES[def.discipline]
}
