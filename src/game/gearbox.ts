import { clamp, RPM_IDLE, RPM_MAX } from './utils'

/**
 * Lightweight six-speed gearbox model shared by the HUD and engine audio.
 *
 * Engine RPM is linked to wheel speed through the current gear ratio, so RPM
 * is continuous and changes smoothly through every upshift and downshift.
 * Gear selection uses separate upshift and downshift thresholds (hysteresis)
 * and a short cooldown so the box never hunts between two gears.
 */

/** Overall ratio (engine rpm per wheel rpm) at stock top speed. */
const GEAR1_SHIFT_MPH = 40
const RATIO_STEP = 1.24
const MPH_TO_MPS = 0.44704
const WHEEL_RADIUS_M = 0.33

/** Wheel rpm for one mile per hour of road speed. */
export const WHEEL_RPM_PER_MPH = (60 * MPH_TO_MPS) / (2 * Math.PI * WHEEL_RADIUS_M)

export const UPSHIFT_RPM = 6200
export const DOWNSHIFT_RPM = 2500
/** Minimum time between two shifts (seconds). */
export const SHIFT_COOLDOWN = 0.22

const BASE_RATIO_1 = UPSHIFT_RPM / (GEAR1_SHIFT_MPH * WHEEL_RPM_PER_MPH)

/** Gear ratios from first to sixth. Shorter ratios mean a higher top speed. */
export const GEAR_RATIOS: readonly number[] = Array.from(
  { length: 6 },
  (_, i) => Number((BASE_RATIO_1 / Math.pow(RATIO_STEP, i)).toFixed(4)),
)

/** Overall ratio for a 1-based gear, shortened as top speed rises. */
export function ratioForGear(gear: number, topSpeedMul = 1): number {
  const g = clamp(Math.round(gear), 1, GEAR_RATIOS.length)
  return GEAR_RATIOS[g - 1] / clamp(topSpeedMul || 1, 0.5, 2.5)
}

/** Engine rpm that the current wheel speed demands in a 1-based gear. */
export function linkedRpm(signedMph: number, gear: number, topSpeedMul = 1): number {
  return Math.abs(signedMph) * WHEEL_RPM_PER_MPH * ratioForGear(gear, topSpeedMul)
}

/** Stateless display fallback: gear label for a speed. */
export function gearForSpeed(signedMph: number, topSpeedMul = 1): string {
  if (signedMph < -1) return 'R'
  const v = Math.abs(signedMph)
  if (v < 0.6) return 'N'
  let gear = 1
  while (gear < GEAR_RATIOS.length && linkedRpm(v, gear, topSpeedMul) >= UPSHIFT_RPM) gear++
  return String(gear)
}

/** Stateless display fallback: engine rpm for a speed and gear label. */
export function rpmForGear(signedMph: number, gear: string, topSpeedMul = 1): number {
  if (gear === 'R') return clamp(RPM_IDLE + Math.min(1, Math.abs(signedMph) / 14) * 3200, RPM_IDLE, RPM_MAX)
  if (gear === 'N') return RPM_IDLE
  return clamp(linkedRpm(signedMph, parseInt(gear, 10), topSpeedMul), RPM_IDLE, RPM_MAX)
}

export type ShiftDirection = 'up' | 'down' | 'none'

/**
 * Stateful gear selector and continuous RPM follower. Call update once per
 * physics step with signed road speed in mph, throttle 0..1, nitro power 0..1
 * and the vehicle top-speed multiplier.
 */
export class Gearbox {
  /** -1 = reverse, 0 = neutral, 1..6 = drive gears. */
  gear = 0
  rpm = RPM_IDLE
  lastShift: ShiftDirection = 'none'
  /** RPM before and after the most recent shift, for diagnostics. */
  lastShiftFromRpm = 0
  lastShiftToRpm = 0
  private shiftTimer = 0

  get label(): string {
    return this.gear === -1 ? 'R' : this.gear === 0 ? 'N' : String(this.gear)
  }

  get shifting(): boolean {
    return this.shiftTimer > 0
  }

  reset(): void {
    this.gear = 0
    this.rpm = RPM_IDLE
    this.lastShift = 'none'
    this.lastShiftFromRpm = 0
    this.lastShiftToRpm = 0
    this.shiftTimer = 0
  }

  update(
    dt: number,
    signedMph: number,
    throttle: number,
    nitro = 0,
    topSpeedMul = 1,
    shiftDelayMul = 1,
  ): void {
    const step = clamp(dt, 0, 0.05)
    if (step <= 0) return
    const thr = clamp(throttle, 0, 1)
    const boost = clamp(nitro, 0, 1)
    // Transmission damage stretches the time between shifts (1 = healthy).
    const shiftCooldown = SHIFT_COOLDOWN * clamp(shiftDelayMul, 1, 3)
    this.shiftTimer = Math.max(0, this.shiftTimer - step)

    // Reverse: simple rev-linked rpm with no forward gear logic.
    if (signedMph < -1) {
      if (this.gear !== -1) {
        this.gear = -1
        this.lastShift = 'none'
      }
      const target = clamp(RPM_IDLE + Math.min(1, Math.abs(signedMph) / 14) * 3200 + thr * 250, RPM_IDLE, RPM_MAX)
      this.rpm += (target - this.rpm) * (1 - Math.exp(-step / 0.07))
      return
    }
    if (this.gear === -1) {
      this.gear = Math.abs(signedMph) < 0.6 ? 0 : 1
      this.shiftTimer = 0
    }

    const speed = Math.abs(signedMph)
    if (speed < 0.6) {
      // Neutral at rest with a closed throttle; selecting first when throttle is applied.
      if (thr > 0.02) {
        if (this.gear <= 0) this.gear = 1
      } else {
        this.gear = 0
      }
    } else if (this.gear <= 0) {
      this.gear = 1
    }

    let target: number
    if (this.gear >= 1) {
      let linked = linkedRpm(speed, this.gear, topSpeedMul)
      if (this.shiftTimer <= 0 && speed > 4) {
        if (linked >= UPSHIFT_RPM && this.gear < GEAR_RATIOS.length) {
          this.gear++
          this.shiftTimer = shiftCooldown
          this.lastShift = 'up'
          this.lastShiftFromRpm = Math.min(this.rpm, RPM_MAX)
          linked = linkedRpm(speed, this.gear, topSpeedMul)
          this.lastShiftToRpm = linked
        } else if (linked <= DOWNSHIFT_RPM && this.gear > 1) {
          this.gear--
          this.shiftTimer = shiftCooldown
          this.lastShift = 'down'
          this.lastShiftFromRpm = Math.max(this.rpm, RPM_IDLE)
          linked = linkedRpm(speed, this.gear, topSpeedMul)
          this.lastShiftToRpm = linked
        }
      }
      // Clutch slip on launch: engine revs against the clutch until wheel speed catches up.
      const launch = thr > 0 ? RPM_IDLE + thr * 2350 : RPM_IDLE
      target = Math.max(linked, launch, RPM_IDLE) + boost * 300
      target = clamp(target, RPM_IDLE, RPM_MAX)
    } else {
      // Neutral: free revving.
      target = clamp(RPM_IDLE + thr * (RPM_MAX - RPM_IDLE - 1200), RPM_IDLE, RPM_MAX)
    }

    // Short, natural RPM movement on shifts; smoother when rising off a downshift.
    const tau = target > this.rpm ? 0.09 : 0.06
    this.rpm += (target - this.rpm) * (1 - Math.exp(-step / tau))
  }
}
