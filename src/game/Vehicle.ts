import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d'
import { CAR, NITRO } from './config'
import { CarModel } from './CarModel'
import type { Input } from './Input'
import type { TrackData } from './trackData'
import type { EffectiveVehicleTuning, VehicleTuning } from './vehicles/types'
import type { CarLod } from './vehicle/bodies/types'
import { withTuningDefaults } from './vehicles/upgrades'
import { Gearbox } from './gearbox'
import { clamp, lerp, smooth } from './utils'
import {
  DamageState,
  DEFAULT_DAMAGE_MODE,
  type CollisionKind,
  type DamageMode,
  type DamageZone,
  type DamageZones,
} from './damage/DamageState'

/** Untuned Kestrel setup: reproduces the original prototype handling. */
const DEFAULT_TUNING: VehicleTuning = {
  massKg: CAR.mass,
  engineForceMul: 1,
  topSpeedMul: 1,
  brakeForceMul: 1,
  gripMul: 1,
  steerMul: 1,
  nitroMul: 1,
}

/** Rapier ray-cast vehicle with arcade grip and drift assists, plus visual sync. */
export class Vehicle {
  readonly body: RAPIER.RigidBody
  readonly controller: RAPIER.DynamicRayCastVehicleController
  readonly model: CarModel
  /** Chassis collider (contact force events are enabled on the player car). */
  readonly collider: RAPIER.Collider

  readonly position = new THREE.Vector3()
  readonly quaternion = new THREE.Quaternion()
  readonly velocity = new THREE.Vector3()
  /** Gear selector and continuous RPM, shared by the HUD and engine audio. */
  readonly gearbox = new Gearbox()
  /** Collision damage state (visual + mechanical). Fresh for every new car. */
  readonly damage: DamageState
  /** World velocity at the start of the current physics step (impact delta). */
  readonly preStepLinvel = new THREE.Vector3()

  trackIndex = 0
  steer = 0
  forwardSpeed = 0
  yawAngle = 0
  slipAngle = 0
  drifting = false
  braking = false
  /** 0..1 steering input after smoothing, used by the camera. */
  steerAmount = 0
  /** Smoothed longitudinal acceleration (m/s^2), positive when accelerating. */
  longAccel = 0
  /** Smoothed lateral acceleration (m/s^2), positive in a left turn. */
  latAccel = 0

  private hint = 0
  private prevStepSpeed = 0
  private gearThrottle = 0
  private gearBoost = 0
  private rearGripMul = 1
  private driftHold = 0
  private roll = 0
  private pitch = 0
  private readonly suspLengths = [0.17, 0.17, 0.17, 0.17]
  private readonly rotations = [0, 0, 0, 0]
  private readonly upVec = new THREE.Vector3(0, 1, 0)
  private readonly fixedDt = 1 / 60
  private readonly hitPoint = new THREE.Vector3()
  private readonly hitDir = new THREE.Vector3()
  /** Multiplier on the maximum steer angle (driving setup). */
  steerScale = 1
  /** Resolved vehicle tuning: base package plus installed upgrades. */
  readonly tuning: EffectiveVehicleTuning

  constructor(
    world: RAPIER.World,
    scene: THREE.Scene,
    anisotropy: number,
    contactEvents = false,
    spotlights = true,
    tuning?: VehicleTuning | EffectiveVehicleTuning,
    visual?: { vehicleId?: string; lod?: CarLod },
    damageMode: DamageMode = DEFAULT_DAMAGE_MODE,
  ) {
    this.tuning = withTuningDefaults(tuning ?? DEFAULT_TUNING)
    this.damage = new DamageState(damageMode)
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, CAR.spawnHeight, 0)
        .setLinearDamping(CAR.linearDamping)
        .setAngularDamping(0.06)
        .setCanSleep(false)
        .setCcdEnabled(true),
    )
    const chassis = RAPIER.ColliderDesc.cuboid(CAR.chassisHalf.x, CAR.chassisHalf.y, CAR.chassisHalf.z)
      .setMass(this.tuning.massKg)
      .setFriction(0.25)
      .setRestitution(0.05)
    if (contactEvents) {
      chassis.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(800)
    }
    this.collider = world.createCollider(chassis, this.body)

    this.controller = world.createVehicleController(this.body)
    this.controller.indexUpAxis = 1
    this.controller.setIndexForwardAxis = 2

    for (const w of CAR.wheels) {
      this.controller.addWheel(
        { x: w.x, y: CAR.wheelConnY, z: w.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        CAR.suspensionRest,
        CAR.wheelRadius,
      )
    }
    const n = this.controller.numWheels()
    for (let i = 0; i < n; i++) {
      // Suspension upgrades stiffen the springs and dampers on the real controller.
      this.controller.setWheelSuspensionStiffness(i, CAR.suspension.stiffness * this.tuning.suspensionStiffnessMul)
      this.controller.setWheelSuspensionCompression(i, CAR.suspension.compression * this.tuning.suspensionDampingMul)
      this.controller.setWheelSuspensionRelaxation(i, CAR.suspension.relaxation * this.tuning.suspensionDampingMul)
      this.controller.setWheelMaxSuspensionForce(i, CAR.suspension.maxForce * this.tuning.suspensionStiffnessMul)
      this.controller.setWheelMaxSuspensionTravel(i, CAR.suspension.maxTravel)
      this.controller.setWheelFrictionSlip(
        i,
        CAR.wheels[i].front ? CAR.frontFrictionSlip : CAR.rearFrictionSlip,
      )
      this.controller.setWheelSideFrictionStiffness(i, 1.0)
    }

    this.model = new CarModel(anisotropy, { spotlights, vehicleId: visual?.vehicleId, lod: visual?.lod })
    scene.add(this.model.root)
  }

  /** Drive the headlight beams and lens glow, 0..1. */
  setHeadlights(level: number): void {
    this.model.setHeadlights(level)
  }

  /**
   * Apply one localised collision from the damage system. Vectors are copied
   * because the damage system reuses its scratch objects.
   */
  applyCollisionDamage(hit: {
    severity: number
    force: number
    speedKmh: number
    kind: CollisionKind
    zones: DamageZones
    localPoint: THREE.Vector3
    localDir: THREE.Vector3
    localX: number
    primaryZone: DamageZone
  }): void {
    const point = this.hitPoint.copy(hit.localPoint)
    const dir = this.hitDir.copy(hit.localDir)
    const zones: DamageZones = {
      front: hit.zones.front,
      rear: hit.zones.rear,
      left: hit.zones.left,
      right: hit.zones.right,
    }
    const before: DamageZones = {
      front: this.damage.visual.front,
      rear: this.damage.visual.rear,
      left: this.damage.visual.left,
      right: this.damage.visual.right,
    }
    const changed = this.damage.applyImpact({
      severity: hit.severity,
      force: hit.force,
      speedKmh: hit.speedKmh,
      kind: hit.kind,
      zones,
      localX: hit.localX,
      primaryZone: hit.primaryZone,
    })
    if (!changed) return
    this.applySuspensionDamage()
    this.model.applyDamageHit(
      {
        zoneWeights: zones,
        severity: hit.severity,
        localPoint: point,
        localDir: dir,
        kind: hit.kind,
        primaryZone: hit.primaryZone,
      },
      before,
      this.damage.visual,
    )
    this.model.setDamageLights(
      this.damage.visual.rear,
      this.damage.visual.headlightLeft,
      this.damage.visual.headlightRight,
    )
  }

  /** Light cosmetic wear while sliding along a barrier (no mechanical effect). */
  applyScrape(zones: DamageZones, amount: number): void {
    this.damage.addScrape(zones, amount)
  }

  /** Push the suspension settings down with suspension damage (event driven). */
  private applySuspensionDamage(): void {
    const dmg = this.damage
    const s = CAR.suspension
    for (let i = 0; i < CAR.wheels.length; i++) {
      const w = CAR.wheels[i]
      const side = w.x < 0 ? dmg.suspLeft : dmg.suspRight
      this.controller.setWheelSuspensionStiffness(
        i,
        s.stiffness * this.tuning.suspensionStiffnessMul * (1 - 0.34 * side),
      )
      this.controller.setWheelSuspensionCompression(
        i,
        s.compression * this.tuning.suspensionDampingMul * (1 - 0.2 * side),
      )
      this.controller.setWheelSuspensionRelaxation(
        i,
        s.relaxation * this.tuning.suspensionDampingMul * (1 - 0.2 * side),
      )
      this.controller.setWheelMaxSuspensionForce(
        i,
        s.maxForce * this.tuning.suspensionStiffnessMul * (1 - 0.3 * side),
      )
    }
  }

  /** Place the car at a circuit sample, with an optional lateral offset in metres (positive = left). */
  spawn(track: TrackData, index: number, lateral = 0): void {
    const p = track.point(index, lateral, CAR.spawnHeight, new THREE.Vector3())
    this.resetAt(p, track.yawAt(index), index)
  }

  private resetAt(p: THREE.Vector3, yaw: number, index: number): void {
    this.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true)
    const q = new THREE.Quaternion().setFromAxisAngle(this.upVec, yaw)
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true)
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.steer = 0
    this.steerAmount = 0
    this.prevStepSpeed = 0
    this.rearGripMul = 1
    this.driftHold = 0
    this.longAccel = 0
    this.latAccel = 0
    this.roll = 0
    this.pitch = 0
    this.braking = false
    this.slipAngle = 0
    this.drifting = false
    this.hint = index
    this.trackIndex = index
    this.yawAngle = yaw
    this.velocity.set(0, 0, 0)
    this.forwardSpeed = 0
    this.gearThrottle = 0
    this.gearBoost = 0
    this.gearbox.reset()
    this.model.setTilt(0, 0)
    this.position.set(p.x, p.y, p.z)
    this.quaternion.copy(q)
    this.model.root.position.copy(this.position)
    this.model.root.quaternion.copy(this.quaternion)
  }

  /** Put the car back on the nearest point of the circuit. */
  recover(track: TrackData): void {
    const t = this.body.translation()
    const idx = track.nearestIndex(t.x, t.z)
    const p = track.point(idx, 0, CAR.spawnHeight, new THREE.Vector3())
    this.resetAt(p, track.yawAt(idx), idx)
  }

  /**
   * One fixed physics step. Call before world.step().
   * `nitro` is smoothed boost power 0..1 from NitroSystem; it only adds engine
   * force and top-speed headroom. All steering, grip and drift physics are
   * unchanged, so the base handling stays the same when nitro is off.
   */
  step(dt: number, input: Input, frozen: boolean, nitro = 0, gripLoss = 0): void {
    const ctrl = this.controller
    const tuning = this.tuning
    // Damage multipliers: every value is exactly neutral while the car is undamaged.
    const fx = this.damage.effects
    const lin0 = this.body.linvel()
    this.preStepLinvel.set(lin0.x, 0, lin0.z)
    // Wet-surface grip loss (0..~0.25) lowers tyre bite and braking a little.
    // Tyre upgrades scale this loss so wet grip improves while dry grip also rises.
    // The yaw controller is untouched, so the car slides more but stays controllable.
    const wetLoss = clamp(gripLoss * tuning.wetGripMul, 0, 0.35)
    // Tyre bite falls faster than the yaw assist, which gives a wider, calmer
    // wet line without making the car snap or spin.
    const wetMul = 1 - wetLoss * 1.45
    const wetYaw = 1 - wetLoss * 1.0
    const speed = ctrl.currentVehicleSpeed()
    const throttle = frozen ? 0 : input.throttle
    const brakeIn = frozen ? 1 : input.brake
    const steerIn = frozen ? 0 : input.steer
    const handbrake = !frozen && input.handbrake
    const boost = frozen ? 0 : clamp(nitro, 0, 1)
    this.gearThrottle = frozen ? 0 : throttle
    this.gearBoost = boost

    // Steering with speed-sensitive limit and smoothing. steerScale comes from
    // the driving setting (touring / standard / sharp).
    const limit =
      (CAR.maxSteer * tuning.steerMul * this.steerScale * fx.steer) /
      (1 + Math.abs(speed) * CAR.steerSpeedFactor)
    // Steering damage adds a constant pull toward the damaged side (alignment).
    const target = steerIn * limit + (frozen ? 0 : fx.pull)
    const rate = Math.abs(target) > Math.abs(this.steer) ? CAR.steerRate : CAR.steerReturnRate
    this.steer += (target - this.steer) * smooth(rate, dt)
    this.steerAmount = steerIn

    // Engine, brakes and reverse (scaled by the vehicle package tuning and damage).
    const brakeForce = CAR.brakeForce * tuning.brakeForceMul * fx.brake
    const topSpeedBase = CAR.maxSpeed * tuning.topSpeedMul * fx.topSpeed
    const powerTrim = fx.enginePower * fx.driveTrim
    let engine = 0
    let brake = 0
    if (frozen) {
      brake = brakeForce * 0.55
    } else if (throttle > 0 && brakeIn > 0) {
      brake = brakeForce
    } else if (throttle > 0) {
      if (speed < -1) {
        brake = brakeForce * throttle
      } else {
        // Nitro raises the engine force and the speed at which power fades.
        const topSpeed = topSpeedBase + NITRO.speedBonus * tuning.nitroMul * boost
        // Transmission lowers powerFadeMul, which keeps more power at high speed.
        // Power fades to zero at the top-speed limit, so the car cannot drive
        // past its design speed; drag settles the real terminal speed a little
        // below the limit (see computeVehicleStats in vehicles/stats.ts).
        const fade = Math.max(0, 1 - Math.pow(Math.max(0, speed) / topSpeed, 2) * tuning.powerFadeMul)
        const boostMul = 1 + NITRO.engineBoost * tuning.nitroMul * boost
        engine =
          CAR.maxEngineForce * tuning.engineForceMul * tuning.driveMul * powerTrim * throttle * fade * boostMul
      }
    } else if (brakeIn > 0) {
      if (speed > 1) {
        brake = brakeForce * brakeIn
      } else if (speed > -CAR.maxReverseSpeed) {
        engine = -CAR.reverseForce * tuning.engineForceMul * tuning.driveMul * powerTrim * brakeIn
      } else {
        brake = 12 * fx.brake
      }
    }

    brake *= 1 - wetLoss * 0.65

    // Weight transfer, cornering load and rear-grip state.
    const absSpeed = Math.abs(speed)
    const speedRatio = clamp(absSpeed / topSpeedBase, 0, 1)
    const brakeLoad = clamp(-this.longAccel / 9.5, -1, 1)
    const frontLoad = 1 + brakeLoad * CAR.loadTransfer
    const rearLoad = 1 - brakeLoad * CAR.loadTransfer
    const cornerGrip = 1 - CAR.lateralLoadLoss * clamp(Math.abs(this.latAccel) / 12, 0, 1)
    const frontSpeedGrip = 1 - CAR.frontSpeedGripLoss * speedRatio
    const powerFade = 1 - CAR.powerHighSpeedFade * clamp((absSpeed - 22) / 13, 0, 1)
    const powerOver =
      !frozen && throttle > 0
        ? CAR.powerOversteer *
          powerFade *
          throttle *
          clamp(Math.abs(steerIn), 0, 1) *
          clamp((absSpeed - 8) / 20, 0, 1)
        : 0
    if (!frozen) {
      const hbTarget = handbrake ? CAR.handbrakeGripScale : 1
      const rearRate = handbrake ? 16 : CAR.gripRecoverRate
      this.rearGripMul += (hbTarget - this.rearGripMul) * smooth(rearRate, dt)
      const holdTarget = handbrake ? 1 : 0
      const holdRate = handbrake ? 14 : CAR.driftHoldDecay
      this.driftHold += (holdTarget - this.driftHold) * smooth(holdRate, dt)
    }
    const frontMul = frontLoad * frontSpeedGrip * cornerGrip * wetMul
    const rearGrip = rearLoad * cornerGrip * this.rearGripMul * (1 - powerOver) * wetMul

    // Aero damage removes downforce at speed; suspension damage lowers tyre grip.
    const gripMul = tuning.gripMul * fx.grip * (1 - fx.aeroGripLoss * speedRatio)
    const frontFriction = CAR.frontFrictionSlip * gripMul * frontMul
    const rearFriction = CAR.rearFrictionSlip * gripMul * rearGrip
    for (let i = 0; i < CAR.wheels.length; i++) {
      const w = CAR.wheels[i]
      ctrl.setWheelEngineForce(i, w.front ? 0 : engine)
      ctrl.setWheelSteering(i, w.front ? this.steer : 0)
      ctrl.setWheelBrake(
        i,
        handbrake ? (w.front ? brake : CAR.handbrakeBrake * tuning.brakeForceMul * fx.brake) : brake,
      )
      ctrl.setWheelFrictionSlip(i, w.front ? frontFriction : rearFriction)
    }

    // Axle lateral grip: linear near zero slip, capped at peak force, then falls off.
    // Load transfer changes the axle balance so the car turns in under braking and
    // stays stable under power; the yaw controller below shapes the slide angle.
    const r = this.body.rotation()
    this.yawAngle = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x))
    const lin = this.body.linvel()
    const cos = Math.cos(this.yawAngle)
    const sin = Math.sin(this.yawAngle)
    const lvx = lin.x * cos - lin.z * sin
    const lvz = lin.x * sin + lin.z * cos
    const absLvz = Math.abs(lvz)
    const slip = Math.atan2(lvx * Math.sign(lvz || 1), absLvz + 0.5)
    if (absLvz > 1.5) {
      const slipTan = Math.abs(lvx) / Math.max(absLvz, 2.5)
      let gripCurve = 1
      if (slipTan > CAR.gripPeakSlip) {
        gripCurve =
          CAR.gripFalloff +
          (1 - CAR.gripFalloff) * Math.exp(-(slipTan - CAR.gripPeakSlip) / CAR.gripFalloffSlip)
      }
      const mass = tuning.massKg
      const massG = mass * 9.81
      const frontCap = massG * CAR.gripPeakForceFront * gripMul * frontMul
      const rearCap = massG * CAR.gripPeakForceRear * gripMul * rearGrip
      const frontMag = Math.min(mass * CAR.frontGrip * gripMul * frontMul * Math.abs(lvx), frontCap) * gripCurve
      const rearMag = Math.min(mass * CAR.rearGrip * gripMul * rearGrip * Math.abs(lvx), rearCap) * gripCurve
      const latDir = -Math.sign(lvx)
      const t = this.body.translation()
      const frontZ = CAR.wheels[0].z
      const rearZ = CAR.wheels[2].z
      const ix = latDir * cos * dt
      const iz = -latDir * sin * dt
      this.body.applyImpulseAtPoint(
        { x: ix * frontMag, y: 0, z: iz * frontMag },
        { x: t.x + sin * frontZ, y: t.y, z: t.z + cos * frontZ },
        true,
      )
      this.body.applyImpulseAtPoint(
        { x: ix * rearMag, y: 0, z: iz * rearMag },
        { x: t.x + sin * rearZ, y: t.y, z: t.z + cos * rearZ },
        true,
      )

      // Active yaw control: track a speed-based yaw rate and steer the body slip
      // angle toward a small target. The handbrake latch raises that target, then
      // lets it fade so a slide ends smoothly when the driver straightens out.
      const yawRate = this.body.angvel().y
      if (lvz > 1.5) {
        const steerE = clamp(this.steer / limit, -1, 1)
        const speedBlend = clamp((lvz - 2) / 8, 0, 1)
        const throttleAmt = clamp(throttle, 0, 1)
        const targetMag =
          (CAR.slipNormal * (0.35 + 0.65 * throttleAmt) +
            this.driftHold * (CAR.slipDrift + throttleAmt * CAR.slipThrottle)) *
          speedBlend
        const targetSlip = -steerE * targetMag
        const baseRate =
          steerE *
          tuning.steerMul *
          lerp(CAR.yawRateLow, CAR.yawRateHigh, speedRatio) *
          (1 + this.driftHold * CAR.driftYawBoost) *
          speedBlend *
          wetYaw *
          fx.yaw
        const maxRate =
          lerp(CAR.maxYawRateLow, CAR.maxYawRateHigh, speedRatio) *
          (1 + this.driftHold * CAR.driftYawBoost) *
          wetYaw *
          fx.yaw
        const rateRef = clamp(baseRate + (slip - targetSlip) * CAR.slipGain, -maxRate, maxRate)
        let yawAccel = (rateRef - yawRate) * CAR.yawRateGain
        yawAccel -= Math.max(0, Math.abs(slip) - CAR.driftLimitSlip) * CAR.driftLimitGain * yawRate
        this.body.applyTorqueImpulse({ x: 0, y: CAR.yawInertia * yawAccel * dt, z: 0 }, true)
      } else {
        this.body.applyTorqueImpulse({ x: 0, y: -CAR.yawInertia * 0.8 * yawRate * dt, z: 0 }, true)
      }
    }

    ctrl.updateVehicle(dt)
    this.braking = brake > 0 || handbrake
    this.forwardSpeed = speed
  }

  /** Copy physics state after world.step(). */
  postStep(track: TrackData): void {
    const t = this.body.translation()
    const r = this.body.rotation()
    const lin = this.body.linvel()
    this.position.set(t.x, t.y, t.z)
    this.quaternion.set(r.x, r.y, r.z, r.w)
    this.velocity.set(lin.x, lin.y, lin.z)
    this.yawAngle = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x))
    const cos = Math.cos(this.yawAngle)
    const sin = Math.sin(this.yawAngle)
    const lvx = lin.x * cos - lin.z * sin
    const lvz = lin.x * sin + lin.z * cos
    this.slipAngle = Math.atan2(lvx * Math.sign(lvz || 1), Math.abs(lvz) + 0.5)
    this.forwardSpeed = lvz
    this.drifting = Math.abs(this.slipAngle) > 0.2 && Math.abs(this.forwardSpeed) > 5
    this.latAccel = clamp(this.body.angvel().y * this.forwardSpeed, -22, 22)
    const rawLong = clamp((this.forwardSpeed - this.prevStepSpeed) / this.fixedDt, -16, 16)
    this.longAccel += (rawLong - this.longAccel) * smooth(9, this.fixedDt)
    this.prevStepSpeed = this.forwardSpeed
    this.trackIndex = track.nearestIndex(t.x, t.z, this.hint)
    this.hint = this.trackIndex
    // Gearbox runs at the fixed physics rate so HUD and audio share one RPM curve.
    this.gearbox.update(
      this.fixedDt,
      this.forwardSpeed * 2.23694,
      this.gearThrottle,
      this.gearBoost,
      this.tuning.topSpeedMul,
      this.damage.effects.shiftDelay,
    )
  }

  /** Update the visual model (call once per rendered frame). */
  sync(dt: number): void {
    const ctrl = this.controller
    this.model.root.position.copy(this.position)
    this.model.root.quaternion.copy(this.quaternion)

    for (let i = 0; i < CAR.wheels.length; i++) {
      let susp = ctrl.wheelSuspensionLength(i)
      if (susp === null || !Number.isFinite(susp)) susp = CAR.suspensionRest
      this.suspLengths[i] = clamp(susp, 0, CAR.suspensionRest + 0.2)
      this.rotations[i] = ctrl.wheelRotation(i) ?? 0
    }
    this.model.updateWheels(this.steer, this.suspLengths, this.rotations)

    // Visual weight transfer: roll in corners, dive under braking, squat on power.
    // Stiffer suspension reduces body roll and pitch.
    const bodyStiffness = Math.sqrt(this.tuning.suspensionStiffnessMul * this.damage.effects.suspStiffness)
    const rollTarget = clamp((this.latAccel * 0.0052) / bodyStiffness, -0.1, 0.1)
    const pitchTarget = clamp((-this.longAccel * 0.0032) / bodyStiffness, -0.06, 0.06)
    const k = smooth(6.5, dt)
    this.roll += (rollTarget - this.roll) * k
    this.pitch += (pitchTarget - this.pitch) * k
    this.model.setTilt(this.roll, this.pitch)
    this.model.setBraking(this.braking)
  }

  get speedKmh(): number {
    return this.forwardSpeed * 3.6
  }

  get speedMph(): number {
    return this.forwardSpeed * 2.23694
  }
}
