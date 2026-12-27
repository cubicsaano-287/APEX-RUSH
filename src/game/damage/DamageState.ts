import { clamp } from '../utils'

/**
 * Vehicle damage model shared by the player and every AI opponent.
 *
 * Two linked layers:
 * - Visual body damage per zone (front, rear, left, right) and per headlight.
 * - Mechanical damage per system (engine, transmission, suspension, steering,
 *   brakes, aero). System values are damage amounts: 0 = intact, 1 = destroyed.
 *
 * The damage difficulty mode controls the mechanical layer only:
 * - arcade: cosmetic only, every performance multiplier stays exactly 1.
 * - simulation: cosmetic plus reduced mechanical damage after significant hits.
 * - realistic: full mechanical damage with a low threshold, so impacts add up.
 */

export const DAMAGE_MODES = ['arcade', 'simulation', 'realistic'] as const
export type DamageMode = (typeof DAMAGE_MODES)[number]
export const DEFAULT_DAMAGE_MODE: DamageMode = 'simulation'

export function isDamageMode(v: unknown): v is DamageMode {
  return typeof v === 'string' && (DAMAGE_MODES as readonly string[]).includes(v)
}

export type DamageZone = 'front' | 'rear' | 'left' | 'right'
export type CollisionKind = 'barrier' | 'car'

export interface DamageZones {
  front: number
  rear: number
  left: number
  right: number
}

/** One collision that passed the severity and repeat-contact filters. */
export interface DamageImpact {
  /** Combined impact severity, 0..1. */
  severity: number
  /** Peak contact force in newtons. */
  force: number
  /** Vehicle speed at impact in km/h. */
  speedKmh: number
  kind: CollisionKind
  /** Localised hit weights, sum = 1. */
  zones: DamageZones
  /** Local x of the contact point (+X is the left side in car space). */
  localX: number
  primaryZone: DamageZone
}

/** Performance multipliers read by Vehicle.step(). All 1 when undamaged. */
export interface DamageEffects {
  /** Engine power (engine damage) and drive trim (transmission damage). */
  enginePower: number
  driveTrim: number
  /** Top-speed limit factor (engine and aero damage). */
  topSpeed: number
  /** Gearbox shift cooldown multiplier (transmission damage). */
  shiftDelay: number
  /** Brake and handbrake force factor. */
  brake: number
  /** Tyre grip factor (suspension damage). */
  grip: number
  /** Extra high-speed grip loss (aero damage: lost downforce). */
  aeroGripLoss: number
  /** Maximum steering angle factor. */
  steer: number
  /** Yaw response factor (worn suspension). */
  yaw: number
  /** Constant steering bias in radians (alignment pull). */
  pull: number
  /** Suspension spring stiffness factor. */
  suspStiffness: number
  /** Suspension damper factor. */
  suspDamping: number
}

/** Visual damage amounts, 0 = undamaged, 1 = fully damaged. */
export interface DamageVisualState {
  front: number
  rear: number
  left: number
  right: number
  headlightLeft: number
  headlightRight: number
}

/** Read-only view for the HUD. System values are condition, 1 = intact. */
export interface DamageSnapshot {
  mode: DamageMode
  overall: number
  engine: number
  transmission: number
  suspension: number
  steering: number
  brakes: number
  aero: number
  /** Visual damage amounts (0 = undamaged). */
  visual: DamageVisualState
  impacts: number
  lastSeverity: number
  lastZone: DamageZone | null
}

const IDENTITY_EFFECTS: DamageEffects = {
  enginePower: 1,
  driveTrim: 1,
  topSpeed: 1,
  shiftDelay: 1,
  brake: 1,
  grip: 1,
  aeroGripLoss: 0,
  steer: 1,
  yaw: 1,
  pull: 0,
  suspStiffness: 1,
  suspDamping: 1,
}

/** Mechanical damage bounds: how much each system can hurt the car at 100%. */
const LIMITS = {
  enginePowerLoss: 0.55,
  driveTrimLoss: 0.16,
  topSpeedEngineLoss: 0.1,
  topSpeedAeroLoss: 0.08,
  shiftDelayGain: 1.1,
  brakeLoss: 0.55,
  gripLoss: 0.2,
  aeroGripLoss: 0.26,
  steerLoss: 0.42,
  yawLoss: 0.18,
  pullSteering: 0.04,
  pullSuspensionImbalance: 0.035,
  suspStiffnessLoss: 0.34,
  suspDampingLoss: 0.2,
} as const

function buildEffects(
  engine: number,
  transmission: number,
  suspLeft: number,
  suspRight: number,
  steering: number,
  brakes: number,
  aero: number,
  out: DamageEffects,
): void {
  if (
    engine === 0 &&
    transmission === 0 &&
    suspLeft === 0 &&
    suspRight === 0 &&
    steering === 0 &&
    brakes === 0 &&
    aero === 0
  ) {
    Object.assign(out, IDENTITY_EFFECTS)
    return
  }
  const suspension = clamp(suspLeft + suspRight, 0, 1)
  out.enginePower = 1 - LIMITS.enginePowerLoss * engine
  out.driveTrim = 1 - LIMITS.driveTrimLoss * transmission
  out.topSpeed = 1 - LIMITS.topSpeedEngineLoss * engine - LIMITS.topSpeedAeroLoss * aero
  out.shiftDelay = 1 + LIMITS.shiftDelayGain * transmission
  out.brake = 1 - LIMITS.brakeLoss * brakes
  out.grip = 1 - LIMITS.gripLoss * suspension
  out.aeroGripLoss = LIMITS.aeroGripLoss * aero
  out.steer = 1 - LIMITS.steerLoss * steering
  out.yaw = 1 - LIMITS.yawLoss * suspension
  out.pull =
    LIMITS.pullSteering * steering + LIMITS.pullSuspensionImbalance * (suspLeft - suspRight)
  out.suspStiffness = 1 - LIMITS.suspStiffnessLoss * suspension
  out.suspDamping = 1 - LIMITS.suspDampingLoss * suspension
}

export class DamageState {
  readonly mode: DamageMode

  /** Mechanical damage, 0 (intact) .. 1 (destroyed). */
  engine = 0
  transmission = 0
  steering = 0
  brakes = 0
  aero = 0
  /** Suspension damage kept per side for the spring setup and alignment pull. */
  suspLeft = 0
  suspRight = 0

  /** Visual damage, 0 (intact) .. 1 (destroyed). */
  readonly visual: DamageVisualState = {
    front: 0,
    rear: 0,
    left: 0,
    right: 0,
    headlightLeft: 0,
    headlightRight: 0,
  }

  impacts = 0
  lastSeverity = 0
  lastZone: DamageZone | null = null

  /** Cached multipliers for Vehicle.step(); replaced only when damage changes. */
  effects: DamageEffects = { ...IDENTITY_EFFECTS }

  private readonly snap: DamageSnapshot = {
    mode: 'simulation',
    overall: 1,
    engine: 1,
    transmission: 1,
    suspension: 1,
    steering: 1,
    brakes: 1,
    aero: 1,
    visual: this.visual,
    impacts: 0,
    lastSeverity: 0,
    lastZone: null,
  }

  constructor(mode: DamageMode = DEFAULT_DAMAGE_MODE) {
    this.mode = mode
  }

  get suspension(): number {
    return clamp(this.suspLeft + this.suspRight, 0, 1)
  }

  /** True when any mechanical system has damage. */
  get hasMechanicalDamage(): boolean {
    return (
      this.engine > 0 ||
      this.transmission > 0 ||
      this.suspension > 0 ||
      this.steering > 0 ||
      this.brakes > 0 ||
      this.aero > 0
    )
  }

  reset(): void {
    this.engine = 0
    this.transmission = 0
    this.suspLeft = 0
    this.suspRight = 0
    this.steering = 0
    this.brakes = 0
    this.aero = 0
    this.visual.front = 0
    this.visual.rear = 0
    this.visual.left = 0
    this.visual.right = 0
    this.visual.headlightLeft = 0
    this.visual.headlightRight = 0
    this.impacts = 0
    this.lastSeverity = 0
    this.lastZone = null
    this.effects = { ...IDENTITY_EFFECTS }
  }

  /**
   * Apply one collision. Visual damage always accumulates; mechanical damage
   * depends on the difficulty mode and a minimum severity so light knocks do
   * not hurt performance. Returns true when the state changed.
   */
  applyImpact(impact: DamageImpact): boolean {
    const sev = clamp(impact.severity, 0, 1)
    if (sev < 0.01) return false
    const zf = clamp(impact.zones.front, 0, 1)
    const zr = clamp(impact.zones.rear, 0, 1)
    const zl = clamp(impact.zones.left, 0, 1)
    const zsr = clamp(impact.zones.right, 0, 1)
    const sum = zf + zr + zl + zsr
    if (!(sum > 0.0001)) return false
    const f = zf / sum
    const r = zr / sum
    const lft = zl / sum
    const rgt = zsr / sum

    // --- Visual layer: full cosmetic damage in every mode. ---
    const visualGain = this.mode === 'arcade' ? 1.3 : 1.5
    this.visual.front = clamp(this.visual.front + f * sev * visualGain, 0, 1)
    this.visual.rear = clamp(this.visual.rear + r * sev * visualGain, 0, 1)
    this.visual.left = clamp(this.visual.left + lft * sev * visualGain, 0, 1)
    this.visual.right = clamp(this.visual.right + rgt * sev * visualGain, 0, 1)
    const lamp = clamp(f * sev * 1.5, 0, 1)
    if (lamp > 0.001) {
      if (impact.localX >= 0) {
        this.visual.headlightLeft = clamp(this.visual.headlightLeft + lamp, 0, 1)
      } else {
        this.visual.headlightRight = clamp(this.visual.headlightRight + lamp, 0, 1)
      }
    }

    // --- Mechanical layer: mode scaled. Arcade stays at exactly zero. ---
    const mechScale = this.mode === 'simulation' ? 0.5 : this.mode === 'realistic' ? 1.25 : 0
    const mechThreshold = this.mode === 'simulation' ? 0.3 : 0.13
    const m = mechScale > 0 && sev >= mechThreshold ? sev * mechScale : 0
    if (m > 0) {
      this.engine = clamp(this.engine + m * (0.62 * f + 0.05 * r + 0.04 * lft + 0.04 * rgt), 0, 1)
      this.transmission = clamp(
        this.transmission + m * (0.06 * f + 0.62 * r + 0.06 * lft + 0.06 * rgt),
        0,
        1,
      )
      // Axle hits split across both sides; side hits load that side's springs.
      const axleShare = 0.5 * (0.28 * f + 0.42 * r)
      this.suspLeft = clamp(this.suspLeft + m * (axleShare + 0.7 * lft), 0, 1)
      this.suspRight = clamp(this.suspRight + m * (axleShare + 0.7 * rgt), 0, 1)
      this.steering = clamp(
        this.steering + m * (0.28 * f + 0.08 * r + 0.42 * lft + 0.42 * rgt),
        0,
        1,
      )
      this.brakes = clamp(this.brakes + m * (0.26 * f + 0.1 * r + 0.08 * lft + 0.08 * rgt), 0, 1)
      this.aero = clamp(this.aero + m * (0.3 * f + 0.34 * r + 0.22 * lft + 0.22 * rgt), 0, 1)
    }

    this.impacts += 1
    this.lastSeverity = sev
    this.lastZone = impact.primaryZone
    this.refreshEffects()
    return true
  }

  /**
   * Sustained scrape: only cosmetic wear, added at a limited rate by the
   * damage system. Mechanical systems are never touched here.
   */
  addScrape(zones: DamageZones, amount: number): void {
    if (!(amount > 0)) return
    const primary: DamageZone =
      zones.front >= zones.rear && zones.front >= zones.left && zones.front >= zones.right
        ? 'front'
        : zones.rear >= zones.left && zones.rear >= zones.right
          ? 'rear'
          : zones.left >= zones.right
            ? 'left'
            : 'right'
    const weight = clamp(zones[primary], 0, 1)
    if (weight <= 0) return
    this.visual[primary] = clamp(this.visual[primary] + amount * (0.45 + 0.55 * weight), 0, 1)
  }

  private refreshEffects(): void {
    buildEffects(
      this.engine,
      this.transmission,
      this.suspLeft,
      this.suspRight,
      this.steering,
      this.brakes,
      this.aero,
      this.effects,
    )
  }

  /** Snapshot for the HUD (reused object, do not store). */
  snapshot(): DamageSnapshot {
    const d = this.snap
    const suspension = this.suspension
    const mechOverall =
      0.24 * this.engine +
      0.2 * this.transmission +
      0.2 * suspension +
      0.12 * this.steering +
      0.13 * this.brakes +
      0.11 * this.aero
    const body = (this.visual.front + this.visual.rear + this.visual.left + this.visual.right) / 4
    // Arcade has no mechanical layer, so the overall readout follows the bodywork.
    const overallDamage =
      this.mode === 'arcade' ? clamp(body, 0, 1) : clamp(0.65 * mechOverall + 0.35 * body, 0, 1)
    d.mode = this.mode
    d.overall = 1 - overallDamage
    d.engine = 1 - this.engine
    d.transmission = 1 - this.transmission
    d.suspension = 1 - suspension
    d.steering = 1 - this.steering
    d.brakes = 1 - this.brakes
    d.aero = 1 - this.aero
    d.impacts = this.impacts
    d.lastSeverity = this.lastSeverity
    d.lastZone = this.lastZone
    return d
  }
}
