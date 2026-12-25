import { computeVehicleStats } from './stats'
import type {
  EffectiveVehicleTuning,
  UpgradeCategoryId,
  UpgradeEffectKey,
  UpgradeEffects,
  VehicleStatSheet,
  VehicleTier,
  VehicleTuning,
  VehicleUpgradeLevels,
} from './types'

/**
 * Central upgrade configuration and calculations.
 * No save, menu or rendering code lives here. Garage logic reads these tables
 * and the physics layer receives the resolved EffectiveVehicleTuning.
 */

export const MAX_UPGRADE_LEVEL = 5

export const UPGRADE_CATEGORY_IDS: readonly UpgradeCategoryId[] = [
  'engine',
  'transmission',
  'suspension',
  'brakes',
  'tyres',
  'nitro',
]

export interface UpgradeCategoryConfig {
  id: UpgradeCategoryId
  name: string
  description: string
  /** Short per-level effect line shown under the description. */
  perLevel: string
  /** Base credit cost for levels 1..MAX_UPGRADE_LEVEL on a D-tier car. */
  costs: readonly number[]
  /** Multipliers applied once for each installed level. */
  effects: UpgradeEffects
}

/**
 * Costs rise with every level. Higher tiers pay more for the same upgrade, so
 * a fully upgraded lower-tier car stays close to the next tier instead of
 * making tier progression trivial.
 */
export const UPGRADE_CATEGORIES: readonly UpgradeCategoryConfig[] = [
  {
    id: 'engine',
    name: 'ENGINE',
    description: 'Stronger engine for quicker acceleration and a higher top speed.',
    perLevel: '+3% engine force · +0.8% top speed',
    costs: [700, 1200, 2000, 3000, 4200],
    effects: { engineForceMul: 1.03, topSpeedMul: 1.008 },
  },
  {
    id: 'transmission',
    name: 'TRANSMISSION',
    description: 'Faster power delivery and a wider usable power band.',
    perLevel: '+1.5% drive force · −4% high-speed power fade',
    costs: [500, 900, 1600, 2400, 3400],
    effects: { driveMul: 1.015, powerFadeMul: 0.96 },
  },
  {
    id: 'suspension',
    name: 'SUSPENSION',
    description: 'Stiffer springs and dampers for a more stable, sharper car.',
    perLevel: '+4% stiffness · +3% damping · +0.6% grip · +1% steering',
    costs: [400, 800, 1300, 2000, 2800],
    effects: {
      suspensionStiffnessMul: 1.04,
      suspensionDampingMul: 1.03,
      gripMul: 1.006,
      steerMul: 1.01,
    },
  },
  {
    id: 'brakes',
    name: 'BRAKES',
    description: 'Stronger brakes for shorter stopping distances.',
    perLevel: '+4% brake force',
    costs: [350, 700, 1200, 1900, 2700],
    effects: { brakeForceMul: 1.04 },
  },
  {
    id: 'tyres',
    name: 'TYRES',
    description: 'More grip in the dry and better bite in the wet.',
    perLevel: '+1.5% dry grip · −8% wet grip loss',
    costs: [500, 1000, 1700, 2500, 3500],
    effects: { gripMul: 1.015, wetGripMul: 0.92 },
  },
  {
    id: 'nitro',
    name: 'NITRO',
    description: 'A larger tank, stronger boost and faster recharge.',
    perLevel: '+3% boost · +5% tank size · +5% regen',
    costs: [600, 1200, 1900, 2800, 4000],
    effects: { nitroMul: 1.03, nitroCapacityMul: 1.05, nitroRegenMul: 1.05 },
  },
]

/** Upgrade price factor by vehicle tier. */
export const TIER_UPGRADE_COST_MULTIPLIER: Record<VehicleTier, number> = {
  D: 1,
  C: 1.1,
  B: 1.2,
  A: 1.35,
  S: 1.5,
}

const categoryById = new Map(UPGRADE_CATEGORIES.map((c) => [c.id, c]))

export function getUpgradeCategory(id: string | null | undefined): UpgradeCategoryConfig | undefined {
  return id ? categoryById.get(id as UpgradeCategoryId) : undefined
}

export function isUpgradeCategoryId(id: unknown): id is UpgradeCategoryId {
  return typeof id === 'string' && categoryById.has(id as UpgradeCategoryId)
}

export function clampUpgradeLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, n))
}

export function emptyUpgradeLevels(): VehicleUpgradeLevels {
  return { engine: 0, transmission: 0, suspension: 0, brakes: 0, tyres: 0, nitro: 0 }
}

/** Fill missing or invalid category levels with 0 and clamp to 0..MAX. */
export function normalizeUpgradeLevels(raw: unknown): VehicleUpgradeLevels {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const levels = emptyUpgradeLevels()
  for (const id of UPGRADE_CATEGORY_IDS) levels[id] = clampUpgradeLevel(source[id])
  return levels
}

/** Cost in credits for one level (1-based) on a vehicle tier. */
export function getUpgradeLevelCost(
  categoryId: UpgradeCategoryId,
  level: number,
  tier: VehicleTier,
): number {
  const category = categoryById.get(categoryId)
  if (!category) return Infinity
  const index = level - 1
  if (!Number.isInteger(index) || index < 0 || index >= category.costs.length) return Infinity
  const raw = category.costs[index] * TIER_UPGRADE_COST_MULTIPLIER[tier]
  // Round to clean 50-credit steps so C/A/S tier prices stay readable.
  return Math.round(raw / 50) * 50
}

/** Add the default 1 for every extra tuning field (base cars have only 7 fields). */
export function withTuningDefaults(tuning: VehicleTuning | EffectiveVehicleTuning): EffectiveVehicleTuning {
  const t = tuning as Partial<EffectiveVehicleTuning>
  return {
    massKg: tuning.massKg,
    engineForceMul: tuning.engineForceMul,
    topSpeedMul: tuning.topSpeedMul,
    brakeForceMul: tuning.brakeForceMul,
    gripMul: tuning.gripMul,
    steerMul: tuning.steerMul,
    nitroMul: tuning.nitroMul,
    driveMul: t.driveMul ?? 1,
    powerFadeMul: t.powerFadeMul ?? 1,
    wetGripMul: t.wetGripMul ?? 1,
    suspensionStiffnessMul: t.suspensionStiffnessMul ?? 1,
    suspensionDampingMul: t.suspensionDampingMul ?? 1,
    nitroCapacityMul: t.nitroCapacityMul ?? 1,
    nitroRegenMul: t.nitroRegenMul ?? 1,
  }
}

/** Resolve base vehicle tuning plus installed upgrade levels. */
export function applyUpgrades(
  base: VehicleTuning | EffectiveVehicleTuning,
  levels: VehicleUpgradeLevels | Partial<Record<UpgradeCategoryId, number>>,
): EffectiveVehicleTuning {
  const normalized = normalizeUpgradeLevels(levels)
  const out = withTuningDefaults(base)
  for (const category of UPGRADE_CATEGORIES) {
    const level = normalized[category.id]
    for (let i = 0; i < level; i++) {
      for (const [key, mul] of Object.entries(category.effects) as Array<[UpgradeEffectKey, number]>) {
        out[key] = Number((out[key] * mul).toFixed(6))
      }
    }
  }
  return out
}

export interface UpgradeHighlight {
  label: string
  from: string
  to: string
}

const fmt = (value: number): string => Math.round(value).toLocaleString('en-US')

/** Performance changes for the next level, derived from real tuning data. */
export function getUpgradeHighlights(
  categoryId: UpgradeCategoryId,
  beforeTuning: EffectiveVehicleTuning,
  afterTuning: EffectiveVehicleTuning,
): UpgradeHighlight[] {
  const before = computeVehicleStats(beforeTuning)
  const after = computeVehicleStats(afterTuning)
  const rating = (label: string, key: keyof Pick<VehicleStatSheet, 'topSpeed' | 'acceleration' | 'handling' | 'braking' | 'nitro'>): UpgradeHighlight => ({
    label,
    from: String(before[key]),
    to: String(after[key]),
  })
  const b = before.raw
  const a = after.raw

  switch (categoryId) {
    case 'engine':
      return [
        rating('ACCELERATION', 'acceleration'),
        { label: 'TOP SPEED', from: `${b.topSpeedMph} MPH`, to: `${a.topSpeedMph} MPH` },
        { label: 'ENGINE FORCE', from: `${fmt(b.engineForceN)} N`, to: `${fmt(a.engineForceN)} N` },
      ]
    case 'transmission':
      return [
        rating('ACCELERATION', 'acceleration'),
        { label: 'DRIVE FORCE', from: `${fmt(b.engineForceN)} N`, to: `${fmt(a.engineForceN)} N` },
        { label: 'TOP-END POWER', from: `${b.topEndPowerPct}%`, to: `${a.topEndPowerPct}%` },
      ]
    case 'suspension':
      return [
        rating('HANDLING', 'handling'),
        { label: 'SUSPENSION STIFFNESS', from: `${b.suspensionStiffnessPct}%`, to: `${a.suspensionStiffnessPct}%` },
      ]
    case 'brakes':
      return [
        rating('BRAKING', 'braking'),
        { label: 'BRAKE FORCE', from: `${b.brakeForceMul.toFixed(2)}×`, to: `${a.brakeForceMul.toFixed(2)}×` },
      ]
    case 'tyres':
      return [
        rating('HANDLING', 'handling'),
        { label: 'WET GRIP', from: `${b.wetGripPct}%`, to: `${a.wetGripPct}%` },
      ]
    case 'nitro':
      return [
        rating('NITRO', 'nitro'),
        { label: 'NITRO TANK', from: `${b.nitroCapacityPct}%`, to: `${a.nitroCapacityPct}%` },
        { label: 'BOOST TOP SPEED', from: `+${b.nitroSpeedBonus.toFixed(1)} M/S`, to: `+${a.nitroSpeedBonus.toFixed(1)} M/S` },
        { label: 'NITRO REGEN', from: `${b.nitroRegenPct}%`, to: `${a.nitroRegenPct}%` },
      ]
  }
}
