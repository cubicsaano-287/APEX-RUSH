import { NITRO } from './config'
import { clamp, smooth } from './utils'

/**
 * Energy and boost state for one car. The system only decides whether boost is
 * active and how strong its smoothed power is; the vehicle applies the power.
 */
export class NitroSystem {
  /** Tank size after nitro capacity upgrades. */
  readonly capacity: number
  /** Recharge rate after nitro regeneration upgrades. */
  private readonly regenRate: number
  /** Remaining energy, 0..capacity. */
  energy: number
  /** True while energy is being used (boost is applied). */
  active = false
  /** Smoothed boost power, 0..1. Ramps up and fades down smoothly. */
  power = 0

  /** True after the tank ran dry: the input must be released before a restart. */
  private locked = false
  private regenWait = 0

  constructor(capacityMul = 1, regenMul = 1) {
    this.capacity = NITRO.capacity * capacityMul
    this.regenRate = NITRO.regenRate * regenMul
    this.energy = this.capacity
  }

  /** Restore full energy (or empty) and clear all transient state. */
  reset(full = true): void {
    this.energy = full ? this.capacity : 0
    this.active = false
    this.power = 0
    this.locked = false
    this.regenWait = 0
  }

  /** Stop boosting at once and clear the smoothed power (reset/countdown). */
  cancel(): void {
    this.active = false
    this.power = 0
    this.locked = false
    this.regenWait = NITRO.regenDelay
  }

  /** 0..1 fill level for the HUD. */
  get ratio(): number {
    return clamp(this.energy / this.capacity, 0, 1)
  }

  /**
   * Advance the energy system by dt. `request` is true when the driver wants
   * boost (nitro control held, throttle on, brake off). Returns true if boost
   * is active this step. Call once per fixed physics step.
   */
  update(dt: number, request: boolean): boolean {
    if (dt <= 0) return this.active
    // A running boost drains all the way to empty. A new boost needs the
    // minimum start energy, so tapping near empty cannot flutter the meter.
    const canBoost = this.active ? this.energy > 0 : this.energy >= NITRO.minStart
    if (request && !this.locked && canBoost) {
      this.active = true
      this.regenWait = NITRO.regenDelay
      this.energy = Math.max(0, this.energy - NITRO.drainRate * dt)
      if (this.energy <= 0) {
        // Empty tank: cut power and wait for a fresh press after some refill.
        this.active = false
        this.locked = true
        this.regenWait = NITRO.regenDelay
      }
    } else {
      this.active = false
      // Releasing the request clears the dry-tank lock. A held control stays
      // locked after an empty tank until it is released once.
      if (!request) this.locked = false
      if (this.regenWait > 0) this.regenWait = Math.max(0, this.regenWait - dt)
      else this.energy = Math.min(this.capacity, this.energy + this.regenRate * dt)
    }

    const target = this.active ? 1 : 0
    const rate = target > this.power ? NITRO.attackRate : NITRO.releaseRate
    this.power += (target - this.power) * smooth(rate, dt)
    if (Math.abs(target - this.power) < 0.002) this.power = target
    return this.active
  }
}
