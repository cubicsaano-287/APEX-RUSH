import { CAR, NITRO } from '../config'
import type { EffectiveVehicleTuning, VehicleStatSheet, VehicleTuning } from './types'

/** Map a raw physics value onto a 0-100 garage rating. */
function rate(value: number, inputMin: number, inputMax: number, outMin = 35, outMax = 99): number {
  const t = (value - inputMin) / (inputMax - inputMin)
  return Math.round(Math.max(5, Math.min(99, outMin + t * (outMax - outMin))))
}

/** Read optional upgrade tuning fields, defaulting to the stock value 1. */
function effective(t: VehicleTuning | EffectiveVehicleTuning): EffectiveVehicleTuning {
  const e = t as Partial<EffectiveVehicleTuning>
  return {
    massKg: t.massKg,
    engineForceMul: t.engineForceMul,
    topSpeedMul: t.topSpeedMul,
    brakeForceMul: t.brakeForceMul,
    gripMul: t.gripMul,
    steerMul: t.steerMul,
    nitroMul: t.nitroMul,
    driveMul: e.driveMul ?? 1,
    powerFadeMul: e.powerFadeMul ?? 1,
    wetGripMul: e.wetGripMul ?? 1,
    suspensionStiffnessMul: e.suspensionStiffnessMul ?? 1,
    suspensionDampingMul: e.suspensionDampingMul ?? 1,
    nitroCapacityMul: e.nitroCapacityMul ?? 1,
    nitroRegenMul: e.nitroRegenMul ?? 1,
  }
}

/**
 * Garage ratings and raw setup values derived from the same tuning that feeds
 * Vehicle. Base tuning and upgrade tuning both flow through here, so the
 * garage numbers always match the car physics.
 */
export function computeVehicleStats(tuning: VehicleTuning | EffectiveVehicleTuning): VehicleStatSheet {
  const t = effective(tuning)
  const topSpeedMph = CAR.maxSpeed * t.topSpeedMul * 2.2369362920544
  // Engine + drivetrain determine the force delivered to the wheels.
  const engineForceN = CAR.maxEngineForce * t.engineForceMul * t.driveMul
  const thrustToWeight = engineForceN / t.massKg
  // Transmission keeps more power at speed; include that in the acceleration rating.
  const accelIndex = thrustToWeight * (1 + (1 - t.powerFadeMul) * 0.35)
  // Average peak lateral acceleration from the two axle grip limits.
  const gripG = ((CAR.gripPeakForceFront + CAR.gripPeakForceRear) / 2) * t.gripMul
  const handlingIndex = gripG * (0.75 + 0.25 * t.steerMul)
  const brakeForce = CAR.brakeForce * t.brakeForceMul
  const nitroSpeedBonus = NITRO.speedBonus * t.nitroMul
  const nitroEngineBoostPct = NITRO.engineBoost * t.nitroMul * 100
  // Boost strength, tank size and recharge all count toward the nitro rating.
  const nitroIndex = t.nitroMul * (0.55 + 0.25 * t.nitroCapacityMul + 0.2 * t.nitroRegenMul)

  return {
    topSpeed: rate(topSpeedMph, 100, 170),
    acceleration: rate(accelIndex, 2.8, 6.2),
    handling: rate(handlingIndex, 0.42, 0.72),
    braking: rate(brakeForce, 70, 115),
    nitro: rate(nitroIndex, 0.85, 1.35),
    raw: {
      topSpeedMph: Math.round(topSpeedMph),
      massKg: t.massKg,
      engineForceN: Math.round(engineForceN),
      thrustToWeight,
      gripG,
      brakeForceMul: t.brakeForceMul,
      brakeForce: Math.round(brakeForce),
      nitroSpeedBonus: Math.round(nitroSpeedBonus * 10) / 10,
      nitroEngineBoostPct: Math.round(nitroEngineBoostPct),
      driveMul: t.driveMul,
      topEndPowerPct: Math.round(100 / t.powerFadeMul),
      suspensionStiffnessPct: Math.round(t.suspensionStiffnessMul * 100),
      wetGripPct: Math.round(100 / t.wetGripMul),
      nitroCapacityPct: Math.round(t.nitroCapacityMul * 100),
      nitroRegenPct: Math.round(t.nitroRegenMul * 100),
    },
  }
}

/** Human-readable values for the five garage stat rows. */
export function statRawTexts(sheet: VehicleStatSheet): Record<'topSpeed' | 'acceleration' | 'handling' | 'braking' | 'nitro', string> {
  return {
    topSpeed: `${sheet.raw.topSpeedMph} MPH`,
    acceleration: `${sheet.raw.thrustToWeight.toFixed(2)} N/KG`,
    handling: `${sheet.raw.gripG.toFixed(2)} G`,
    braking: `${sheet.raw.brakeForceMul.toFixed(2)}× BRAKE`,
    nitro: `+${sheet.raw.nitroSpeedBonus.toFixed(1)} M/S`,
  }
}
