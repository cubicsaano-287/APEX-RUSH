/** Shared vehicle catalogue types. Pure data: no rendering or save imports. */

export type VehicleTier = 'D' | 'C' | 'B' | 'A' | 'S'
export type VehicleDiscipline = 'GT' | 'OPEN WHEEL' | 'ENDURANCE'
export type WheelStyleId = 'classic' | 'silver' | 'gunmetal' | 'forged' | 'gold'

export interface PaintOption {
  name: string
  hex: number
  css: string
}

export interface WheelOption {
  id: WheelStyleId
  name: string
  description: string
  /** Number of rim spokes. */
  spokes: number
  /** Rim finish colour. */
  color: number
  css: string
  metalness: number
  roughness: number
}

/**
 * Physics tuning applied to the player car. All multipliers are relative to
 * the base Kestrel setup in config.ts, so a tuning of all ones is the original
 * prototype handling.
 */
export interface VehicleTuning {
  massKg: number
  engineForceMul: number
  topSpeedMul: number
  brakeForceMul: number
  gripMul: number
  steerMul: number
  nitroMul: number
}

/**
 * Complete tuning after upgrade multipliers are applied. The extra fields all
 * default to 1, so an untuned car behaves exactly like the base VehicleTuning.
 */
export interface EffectiveVehicleTuning extends VehicleTuning {
  /** Drivetrain force multiplier (transmission). */
  driveMul: number
  /** Multiplier on the high-speed power fade term (lower keeps power longer). */
  powerFadeMul: number
  /** Multiplier on wet grip loss (lower keeps more grip in rain). */
  wetGripMul: number
  /** Spring stiffness multiplier. */
  suspensionStiffnessMul: number
  /** Damper (compression / relaxation) multiplier. */
  suspensionDampingMul: number
  /** Nitro tank size multiplier. */
  nitroCapacityMul: number
  /** Nitro recharge speed multiplier. */
  nitroRegenMul: number
}

export type UpgradeCategoryId =
  | 'engine'
  | 'transmission'
  | 'suspension'
  | 'brakes'
  | 'tyres'
  | 'nitro'

export interface VehicleUpgradeLevels {
  engine: number
  transmission: number
  suspension: number
  brakes: number
  tyres: number
  nitro: number
}

/** Tunable multipliers an upgrade level can scale. */
export type UpgradeEffectKey = Exclude<keyof EffectiveVehicleTuning, 'massKg'>

/** Multipliers applied at each level of an upgrade category. */
export type UpgradeEffects = Partial<Record<UpgradeEffectKey, number>>

export interface VehicleUnlock {
  /** Price in credits. Zero means the starter car or not for sale. */
  price: number
  /** Minimum driver level required before purchase. */
  minLevel?: number
  /** Championship requirement, checked against real Career Mode progress. */
  championship?: string
  /** Planned vehicle whose 3D model and setup are not built yet. */
  development?: boolean
}

export interface VehicleDefinition {
  id: string
  name: string
  tier: VehicleTier
  discipline: VehicleDiscipline
  tagline: string
  description: string
  /** Race number shown on the side roundels. */
  number: string
  defaultPaint: number
  defaultWheels: WheelStyleId
  physics: VehicleTuning
  unlock: VehicleUnlock
}

/** Visual identity used by the showroom and the player car. */
export interface VehicleLook {
  id: string
  name: string
  number: string
  paint: number
  wheels: WheelStyleId
}

export interface VehicleStatSheet {
  topSpeed: number
  acceleration: number
  handling: number
  braking: number
  nitro: number
  raw: {
    topSpeedMph: number
    massKg: number
    engineForceN: number
    thrustToWeight: number
    gripG: number
    brakeForceMul: number
    brakeForce: number
    nitroSpeedBonus: number
    nitroEngineBoostPct: number
    /** Upgrade-related values shown as improvement highlights. */
    driveMul: number
    topEndPowerPct: number
    suspensionStiffnessPct: number
    wetGripPct: number
    nitroCapacityPct: number
    nitroRegenPct: number
  }
}
