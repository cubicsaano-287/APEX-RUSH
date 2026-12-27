import * as THREE from 'three'
import type RAPIER from '@dimforge/rapier3d'
import { CAR } from '../config'
import { clamp } from '../utils'
import type { Vehicle } from '../Vehicle'
import type { DamageZone, DamageZones, CollisionKind } from './DamageState'

/**
 * Turns Rapier contact force events into localised, rate-limited damage for
 * every car (player and AI).
 *
 * - Contact points come from the Rapier narrow-phase manifolds and are mapped
 *   into car space (+Z front, +X left) to find the hit zone.
 * - Severity combines contact force with the car's speed at impact.
 * - A sustained contact (same pair of colliders still touching on the next
 *   step) is not a new impact: it only adds light cosmetic scrape wear at a
 *   capped rate. A short per-car cooldown also blocks rapid re-triggers.
 */

/** Contact force needed before an event can cause damage. */
const MIN_EVENT_FORCE = 12000
/** Force with zero severity and force with full (1.0) severity. */
const FORCE_FLOOR = 20000
const FULL_FORCE = 2500000
const MIN_SEVERITY = 0.02
/** Minimum time between two separate impacts on the same car. */
const IMPACT_COOLDOWN = 0.25
/** Sustained sliding contact: cosmetic scrape limits. */
const SCRAPE_MIN_FORCE = 12000
const SCRAPE_MIN_SPEED_KMH = 16
const SCRAPE_RATE = 0.4

interface ContactRecord {
  lastEventStep: number
  lastOther: number
  lastImpactTime: number
  lastScrapeTime: number
}

export class DamageSystem {
  private readonly physics: RAPIER.World
  private readonly vehicles = new Map<number, Vehicle>()
  private readonly records = new Map<Vehicle, ContactRecord>()
  private stepIndex = 0
  private time = 0

  private readonly tmpP = { x: 0, y: 0, z: 0 }
  private readonly tmpQuat = new THREE.Quaternion()
  private readonly tmpLocal = new THREE.Vector3()
  private readonly tmpDir = new THREE.Vector3()
  private readonly tmpConv = new THREE.Vector3()
  private readonly tmpT = new THREE.Vector3()
  private readonly zones: DamageZones = { front: 0, rear: 0, left: 0, right: 0 }
  /** Strongest contact per car in the current step (resolved once per step). */
  private readonly pending = new Map<
    Vehicle,
    { otherHandle: number; isCar: boolean; force: number }
  >()

  constructor(physics: RAPIER.World) {
    this.physics = physics
  }

  /** Register a car so its chassis collider can take damage. */
  register(vehicle: Vehicle): void {
    this.vehicles.set(vehicle.collider.handle, vehicle)
    this.records.set(vehicle, {
      lastEventStep: -10,
      lastOther: -1,
      lastImpactTime: -10,
      lastScrapeTime: -10,
    })
  }

  vehicleFor(colliderHandle: number): Vehicle | null {
    return this.vehicles.get(colliderHandle) ?? null
  }

  /** Advance the damage clock once per fixed physics step (before the step). */
  beginStep(dt: number): void {
    this.stepIndex += 1
    this.time += dt
    this.pending.clear()
  }

  /**
   * Record one Rapier contact force event from the point of view of one car.
   * Several events can arrive for the same car in one step (for example two
   * adjacent wall segments): only the strongest one is kept for that step.
   */
  process(ownHandle: number, otherHandle: number, isCar: boolean, force: number): void {
    const vehicle = this.vehicles.get(ownHandle)
    if (!vehicle) return
    if (!(force >= MIN_EVENT_FORCE)) return
    const prev = this.pending.get(vehicle)
    if (!prev || force > prev.force) {
      this.pending.set(vehicle, { otherHandle, isCar, force })
    }
  }

  /** Resolve the recorded contacts of this step (call after draining events). */
  endStep(): void {
    if (this.pending.size === 0) return
    for (const [vehicle, event] of this.pending) {
      this.resolve(vehicle, event.otherHandle, event.isCar, event.force)
    }
    this.pending.clear()
  }

  private resolve(vehicle: Vehicle, otherHandle: number, isCar: boolean, force: number): void {
    const other = this.physics.getCollider(otherHandle)
    if (!other) return
    const rec = this.records.get(vehicle)
    if (!rec) return

    const sustained = rec.lastEventStep === this.stepIndex - 1 && rec.lastOther === otherHandle
    rec.lastEventStep = this.stepIndex
    rec.lastOther = otherHandle

    this.contactInfo(vehicle, other)
    const speedKmh = Math.abs(vehicle.forwardSpeed) * 3.6

    if (sustained) {
      // Same contact still touching: no new impact. Light cosmetic wear only.
      if (force >= SCRAPE_MIN_FORCE && speedKmh >= SCRAPE_MIN_SPEED_KMH) {
        const dt = clamp(this.time - rec.lastScrapeTime, 0, 0.05)
        rec.lastScrapeTime = this.time
        if (dt > 0) vehicle.applyScrape(this.zones, SCRAPE_RATE * dt)
      }
      return
    }

    if (this.time - rec.lastImpactTime < IMPACT_COOLDOWN) return

    // Severity: contact strength, boosted at higher impact speeds.
    const strength = clamp((force - FORCE_FLOOR) / (FULL_FORCE - FORCE_FLOOR), 0, 1)
    const speedFactor = 0.55 + 0.45 * clamp(speedKmh / 110, 0, 1)
    const severity = strength * speedFactor
    if (severity < MIN_SEVERITY) return

    rec.lastImpactTime = this.time
    const kind: CollisionKind = isCar ? 'car' : 'barrier'
    const primary = this.primaryZone(this.zones)
    vehicle.applyCollisionDamage({
      severity,
      force,
      speedKmh,
      kind,
      zones: this.zones,
      localPoint: this.tmpLocal,
      localDir: this.tmpDir,
      localX: this.tmpLocal.x,
      primaryZone: primary,
    })
  }

  private primaryZone(z: DamageZones): DamageZone {
    if (z.front >= z.rear && z.front >= z.left && z.front >= z.right) return 'front'
    if (z.rear >= z.left && z.rear >= z.right) return 'rear'
    return z.left >= z.right ? 'left' : 'right'
  }

  /** Contact point (Rapier manifold), local hit zone and push direction. */
  private contactInfo(vehicle: Vehicle, other: RAPIER.Collider): void {
    let px = 0
    let py = 0
    let pz = 0
    let count = 0
    this.physics.contactPair(vehicle.collider, other, (manifold) => {
      const n = manifold.numSolverContacts()
      for (let i = 0; i < n; i++) {
        const p = manifold.solverContactPoint(i, this.tmpP)
        if (!p) continue
        px += p.x
        py += p.y
        pz += p.z
        count += 1
      }
    })
    if (count > 0) {
      this.tmpConv.set(px / count, py / count, pz / count)
    } else {
      const t = other.translation()
      this.tmpConv.set(t.x, t.y, t.z)
    }

    const t = vehicle.body.translation()
    const r = vehicle.body.rotation()
    this.tmpQuat.set(r.x, r.y, r.z, r.w).invert()
    this.tmpT.set(t.x, t.y, t.z)
    this.tmpLocal.copy(this.tmpConv).sub(this.tmpT).applyQuaternion(this.tmpQuat)

    // Localised hit weights from the contact point relative to the chassis.
    const nx = this.tmpLocal.x / CAR.chassisHalf.x
    const nz = this.tmpLocal.z / CAR.chassisHalf.z
    let left = Math.max(0, nx)
    let right = Math.max(0, -nx)
    let front = Math.max(0, nz)
    let rear = Math.max(0, -nz)
    let sum = left + right + front + rear
    if (sum < 1e-4) {
      front = 1
      sum = 1
    }
    this.zones.front = front / sum
    this.zones.rear = rear / sum
    this.zones.left = left / sum
    this.zones.right = right / sum

    // Push direction: velocity change of the car across the physics step.
    // If that is too small (resting contact), push inward from the hit side.
    const lin = vehicle.body.linvel()
    this.tmpConv.set(lin.x - vehicle.preStepLinvel.x, 0, lin.z - vehicle.preStepLinvel.z)
    this.tmpConv.applyQuaternion(this.tmpQuat)
    if (this.tmpConv.lengthSq() < 0.12) {
      this.tmpConv.set(-this.tmpLocal.x, 0, -this.tmpLocal.z)
    }
    if (this.tmpConv.lengthSq() < 1e-6) this.tmpConv.set(0, 0, -1)
    this.tmpDir.copy(this.tmpConv).setY(0).normalize()
  }
}
