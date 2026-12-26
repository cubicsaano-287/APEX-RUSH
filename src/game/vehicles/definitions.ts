import type {
  PaintOption,
  VehicleDefinition,
  VehicleTier,
  WheelOption,
  WheelStyleId,
} from './types'

/**
 * Garage catalogue: paints, wheel styles and vehicle definitions.
 * This file holds data only. Rendering lives in CarModel / CarShowroom, and
 * ownership and purchase logic lives in garage.ts.
 */

export const DEFAULT_VEHICLE_ID = 'kestrel-07'

export const TIER_ORDER: readonly VehicleTier[] = ['D', 'C', 'B', 'A', 'S']

export const TIER_LABELS: Record<VehicleTier, string> = {
  D: 'TIER D',
  C: 'TIER C',
  B: 'TIER B',
  A: 'TIER A',
  S: 'TIER S',
}

export const DISCIPLINES: readonly VehicleDefinition['discipline'][] = [
  'GT',
  'OPEN WHEEL',
  'ENDURANCE',
]

export const PAINT_OPTIONS: readonly PaintOption[] = [
  { name: 'RACING GREEN', hex: 0x156b51, css: '#156b51' },
  { name: 'MIDNIGHT', hex: 0x162234, css: '#162234' },
  { name: 'PEARL', hex: 0xe9dfcc, css: '#e9dfcc' },
  { name: 'SOLAR ORANGE', hex: 0xe2702a, css: '#e2702a' },
  { name: 'CRIMSON', hex: 0xb4202a, css: '#b4202a' },
  { name: 'COBALT', hex: 0x1f5fbf, css: '#1f5fbf' },
]

export const WHEEL_OPTIONS: readonly WheelOption[] = [
  {
    id: 'classic',
    name: 'CLASSIC BRONZE',
    description: 'Five-spoke bronze race wheel.',
    spokes: 5,
    color: 0xc39460,
    css: '#c39460',
    metalness: 0.96,
    roughness: 0.27,
  },
  {
    id: 'silver',
    name: 'AERO SILVER',
    description: 'Seven-spoke bright silver alloy.',
    spokes: 7,
    color: 0xd7dde2,
    css: '#d7dde2',
    metalness: 1.0,
    roughness: 0.22,
  },
  {
    id: 'gunmetal',
    name: 'ENDURANCE GUNMETAL',
    description: 'Ten-spoke gunmetal endurance wheel.',
    spokes: 10,
    color: 0x5b6470,
    css: '#5b6470',
    metalness: 0.9,
    roughness: 0.34,
  },
  {
    id: 'forged',
    name: 'FORGED CARBON',
    description: 'Six-spoke dark forged wheel.',
    spokes: 6,
    color: 0x23272d,
    css: '#23272d',
    metalness: 0.72,
    roughness: 0.4,
  },
  {
    id: 'gold',
    name: 'CENTER-LOCK GOLD',
    description: 'Five-spoke gold center-lock wheel.',
    spokes: 5,
    color: 0xd6a84a,
    css: '#d6a84a',
    metalness: 1.0,
    roughness: 0.24,
  },
]

/** Colors are the PAINT_OPTIONS hex values so every default is selectable. */
const GREEN = 0x156b51
const MIDNIGHT = 0x162234
const PEARL = 0xe9dfcc
const ORANGE = 0xe2702a
const CRIMSON = 0xb4202a
const COBALT = 0x1f5fbf

/**
 * Ordered by tier from D to S, then by discipline. The Kestrel 07 is the
 * starter car and keeps the original prototype physics unchanged.
 */
export const VEHICLE_DEFINITIONS: readonly VehicleDefinition[] = [
  {
    id: 'kestrel-07',
    name: 'KESTREL 07',
    tier: 'D',
    discipline: 'GT',
    tagline: 'Lightweight club racer',
    description:
      'The original Kestrel. A light, rear-drive sports roadster with balanced handling and an honest limit.',
    number: '07',
    defaultPaint: GREEN,
    defaultWheels: 'classic',
    physics: { massKg: 980, engineForceMul: 1, topSpeedMul: 1, brakeForceMul: 1, gripMul: 1, steerMul: 1, nitroMul: 1 },
    unlock: { price: 0 },
  },
  {
    id: 'kestrel-enduro',
    name: 'KESTREL ENDURO',
    tier: 'D',
    discipline: 'ENDURANCE',
    tagline: 'Long-stint roadster',
    description:
      'Endurance setup with longer legs, stronger brakes and a calmer rear axle for long stints.',
    number: '12',
    defaultPaint: MIDNIGHT,
    defaultWheels: 'gunmetal',
    physics: { massKg: 1030, engineForceMul: 0.96, topSpeedMul: 1.02, brakeForceMul: 1.12, gripMul: 1.06, steerMul: 0.95, nitroMul: 0.9 },
    unlock: { price: 8500 },
  },
  {
    id: 'vesper-gt',
    name: 'VESPER GT',
    tier: 'C',
    discipline: 'GT',
    tagline: 'Sprint-bred GT',
    description:
      'A sharper GT with a lighter chassis, quicker steering and a stronger top end.',
    number: '21',
    defaultPaint: COBALT,
    defaultWheels: 'silver',
    physics: { massKg: 940, engineForceMul: 1.13, topSpeedMul: 1.09, brakeForceMul: 1.08, gripMul: 1.09, steerMul: 1.07, nitroMul: 1.06 },
    unlock: { price: 16500, minLevel: 2 },
  },
  {
    id: 'vortex-fw',
    name: 'VORTEX FW',
    tier: 'C',
    discipline: 'OPEN WHEEL',
    tagline: 'Formula-style junior racer',
    description:
      'A light open-wheel racer with quick steering, high cornering grip and a high-revving race engine. The entry point to the Open Wheel discipline.',
    number: '27',
    defaultPaint: CRIMSON,
    defaultWheels: 'gold',
    physics: { massKg: 720, engineForceMul: 1.15, topSpeedMul: 1.1, brakeForceMul: 1.12, gripMul: 1.18, steerMul: 1.15, nitroMul: 1.1 },
    unlock: { price: 21000, minLevel: 2 },
  },
  {
    id: 'talon-gt',
    name: 'TALON GT',
    tier: 'B',
    discipline: 'GT',
    tagline: 'Aero-focused GT',
    description:
      'A stiffer B-tier GT built around high-speed stability and fast direction changes.',
    number: '44',
    defaultPaint: ORANGE,
    defaultWheels: 'forged',
    physics: { massKg: 915, engineForceMul: 1.31, topSpeedMul: 1.2, brakeForceMul: 1.17, gripMul: 1.24, steerMul: 1.13, nitroMul: 1.2 },
    unlock: { price: 34000, minLevel: 3, championship: 'Win 2 National GT Cup events' },
  },
  {
    id: 'talon-r',
    name: 'TALON R',
    tier: 'B',
    discipline: 'ENDURANCE',
    tagline: 'Endurance bruiser',
    description:
      'A long-distance racer with a larger fuel load, durable brakes and stable aero.',
    number: '62',
    defaultPaint: CRIMSON,
    defaultWheels: 'gunmetal',
    physics: { massKg: 980, engineForceMul: 1.28, topSpeedMul: 1.21, brakeForceMul: 1.21, gripMul: 1.23, steerMul: 1.07, nitroMul: 1.1 },
    unlock: { price: 30000, minLevel: 3, championship: 'Complete 3 Endurance rounds' },
  },
  {
    id: 'aurelia-rs',
    name: 'AURELIA RS',
    tier: 'A',
    discipline: 'GT',
    tagline: 'Flagship GT',
    description:
      'An A-tier GT with a lightweight chassis, fast response and a strong top end for clean laps.',
    number: '08',
    defaultPaint: PEARL,
    defaultWheels: 'silver',
    physics: { massKg: 880, engineForceMul: 1.36, topSpeedMul: 1.23, brakeForceMul: 1.19, gripMul: 1.25, steerMul: 1.16, nitroMul: 1.2 },
    unlock: { price: 38000, minLevel: 4 },
  },
  {
    id: 'apex-fw',
    name: 'APEX FW',
    tier: 'A',
    discipline: 'OPEN WHEEL',
    tagline: 'Open-wheel prototype',
    description:
      'A rapid A-tier open-wheel prototype with strong downforce and a high top end. Built for the European and World Open Wheel championships.',
    number: '03',
    defaultPaint: ORANGE,
    defaultWheels: 'gold',
    physics: { massKg: 690, engineForceMul: 1.34, topSpeedMul: 1.24, brakeForceMul: 1.22, gripMul: 1.28, steerMul: 1.2, nitroMul: 1.22 },
    unlock: { price: 44000, minLevel: 4, championship: 'Complete the National Open Wheel Series' },
  },
  {
    id: 'sovereign-s',
    name: 'SOVEREIGN S',
    tier: 'S',
    discipline: 'GT',
    tagline: 'The GT flagship',
    description:
      'The S-tier GT flagship. Maximum downforce, carbon construction and podium pace.',
    number: '01',
    defaultPaint: MIDNIGHT,
    defaultWheels: 'forged',
    physics: { massKg: 850, engineForceMul: 1.52, topSpeedMul: 1.31, brakeForceMul: 1.26, gripMul: 1.35, steerMul: 1.23, nitroMul: 1.32 },
    unlock: { price: 85000, minLevel: 5, championship: 'Win the APEX GT Championship' },
  },
  {
    id: 'sovereign-24',
    name: 'SOVEREIGN 24',
    tier: 'S',
    discipline: 'ENDURANCE',
    tagline: '24-hour prototype',
    description:
      'An S-tier endurance prototype built for constant pace, long stints and low-drama stops.',
    number: '24',
    defaultPaint: COBALT,
    defaultWheels: 'gunmetal',
    physics: { massKg: 900, engineForceMul: 1.49, topSpeedMul: 1.29, brakeForceMul: 1.3, gripMul: 1.35, steerMul: 1.2, nitroMul: 1.16 },
    unlock: { price: 110000, minLevel: 6, championship: 'Win the 24-hour Endurance Championship' },
  },
  {
    id: 'apex-gp',
    name: 'APEX GP',
    tier: 'S',
    discipline: 'OPEN WHEEL',
    tagline: 'Grand prix flagship',
    description:
      'The S-tier open-wheel flagship. The lightest car in the garage, with the fastest cornering and the strongest nitro boost.',
    number: '11',
    defaultPaint: ORANGE,
    defaultWheels: 'gold',
    physics: { massKg: 640, engineForceMul: 1.48, topSpeedMul: 1.32, brakeForceMul: 1.28, gripMul: 1.34, steerMul: 1.26, nitroMul: 1.35 },
    unlock: { price: 125000, minLevel: 6, championship: 'Win the APEX Open Wheel Championship' },
  },
]

const byId = new Map(VEHICLE_DEFINITIONS.map((v) => [v.id, v]))
const paintByHex = new Map(PAINT_OPTIONS.map((p) => [p.hex, p]))
const wheelById = new Map(WHEEL_OPTIONS.map((w) => [w.id, w]))

export function getVehicleDefinition(id: string | null | undefined): VehicleDefinition | undefined {
  return id ? byId.get(id) : undefined
}

export function requireVehicleDefinition(id: string): VehicleDefinition {
  const def = byId.get(id)
  if (!def) throw new Error(`Unknown vehicle: ${id}`)
  return def
}

export function isVehicleId(id: unknown): id is string {
  return typeof id === 'string' && byId.has(id)
}

export function getPaintOption(hex: number): PaintOption | undefined {
  return paintByHex.get(hex)
}

export function isPaintHex(hex: unknown): hex is number {
  return typeof hex === 'number' && paintByHex.has(hex)
}

export function getWheelOption(id: string | null | undefined): WheelOption {
  return (id ? wheelById.get(id as WheelStyleId) : undefined) ?? WHEEL_OPTIONS[0]
}

export function isWheelId(id: unknown): id is WheelStyleId {
  return typeof id === 'string' && wheelById.has(id as WheelStyleId)
}
