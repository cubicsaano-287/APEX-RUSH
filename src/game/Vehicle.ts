import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d'
import { CAR } from './config'
import { CarModel } from './CarModel'
import type { Input } from './Input'
import type { TrackData } from './trackData'
import { clamp, lerp, smooth } from './utils'

/** Rapier ray-cast vehicle with arcade grip and drift assists, plus visual sync. */
export class Vehicle {
  readonly body: RAPIER.RigidBody
  readonly controller: RAPIER.DynamicRayCastVehicleController
  readonly model: CarModel

  readonly position = new THREE.Vector3()
  readonly quaternion = new THREE.Quaternion()
  readonly velocity = new THREE.Vector3()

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
  private rearGripMul = 1
  private driftHold = 0
  private roll = 0
  private pitch = 0
  private readonly suspLengths = [0.17, 0.17, 0.17, 0.17]
  private readonly rotations = [0, 0, 0, 0]
  private readonly upVec = new THREE.Vector3(0, 1, 0)
  private readonly fixedDt = 1 / 60

  constructor(world: RAPIER.World, scene: THREE.Scene, anisotropy: number) {
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, CAR.spawnHeight, 0)
        .setLinearDamping(0.015)
        .setAngularDamping(0.06)
        .setCanSleep(false)
        .setCcdEnabled(true),
    )
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(CAR.chassisHalf.x, CAR.chassisHalf.y, CAR.chassisHalf.z)
        .setMass(CAR.mass)
        .setFriction(0.25)
        .setRestitution(0.05),
      this.body,
    )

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
      this.controller.setWheelSuspensionStiffness(i, CAR.suspension.stiffness)
      this.controller.setWheelSuspensionCompression(i, CAR.suspension.compression)
      this.controller.setWheelSuspensionRelaxation(i, CAR.suspension.relaxation)
      this.controller.setWheelMaxSuspensionForce(i, CAR.suspension.maxForce)
      this.controller.setWheelMaxSuspensionTravel(i, CAR.suspension.maxTravel)
      this.controller.setWheelFrictionSlip(
        i,
        CAR.wheels[i].front ? CAR.frontFrictionSlip : CAR.rearFrictionSlip,
      )
      this.controller.setWheelSideFrictionStiffness(i, 1.0)
    }

    this.model = new CarModel(anisotropy)
    scene.add(this.model.root)
  }

  /** Place the car at a circuit sample. */
  spawn(track: TrackData, index: number): void {
    const p = track.point(index, 0, CAR.spawnHeight, new THREE.Vector3())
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

  /** One fixed physics step. Call before world.step(). */
  step(dt: number, input: Input, frozen: boolean): void {
    const ctrl = this.controller
    const speed = ctrl.currentVehicleSpeed()
    const throttle = frozen ? 0 : input.throttle
    const brakeIn = frozen ? 1 : input.brake
    const steerIn = frozen ? 0 : input.steer
    const handbrake = !frozen && input.handbrake

    // Steering with speed-sensitive limit and smoothing
    const limit = CAR.maxSteer / (1 + Math.abs(speed) * CAR.steerSpeedFactor)
    const target = steerIn * limit
    const rate = Math.abs(target) > Math.abs(this.steer) ? CAR.steerRate : CAR.steerReturnRate
    this.steer += (target - this.steer) * smooth(rate, dt)
    this.steerAmount = steerIn

    // Engine, brakes and reverse
    let engine = 0
    let brake = 0
    if (frozen) {
      brake = CAR.brakeForce * 0.55
    } else if (throttle > 0 && brakeIn > 0) {
      brake = CAR.brakeForce
    } else if (throttle > 0) {
      if (speed < -1) {
        brake = CAR.brakeForce * throttle
      } else {
        const fade = Math.max(0.12, 1 - Math.pow(Math.max(0, speed) / CAR.maxSpeed, 2))
        engine = CAR.maxEngineForce * throttle * fade
      }
    } else if (brakeIn > 0) {
      if (speed > 1) {
        brake = CAR.brakeForce * brakeIn
      } else if (speed > -CAR.maxReverseSpeed) {
        engine = -CAR.reverseForce * brakeIn
      } else {
        brake = 12
      }
    }

    // Weight transfer, cornering load and rear-grip state.
    const absSpeed = Math.abs(speed)
    const speedRatio = clamp(absSpeed / CAR.maxSpeed, 0, 1)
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
    const frontMul = frontLoad * frontSpeedGrip * cornerGrip
    const rearGrip = rearLoad * cornerGrip * this.rearGripMul * (1 - powerOver)

    const frontFriction = CAR.frontFrictionSlip * frontMul
    const rearFriction = CAR.rearFrictionSlip * rearGrip
    for (let i = 0; i < CAR.wheels.length; i++) {
      const w = CAR.wheels[i]
      ctrl.setWheelEngineForce(i, w.front ? 0 : engine)
      ctrl.setWheelSteering(i, w.front ? this.steer : 0)
      ctrl.setWheelBrake(i, handbrake ? (w.front ? brake : CAR.handbrakeBrake) : brake)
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
      const massG = CAR.mass * 9.81
      const frontCap = massG * CAR.gripPeakForceFront * frontMul
      const rearCap = massG * CAR.gripPeakForceRear * rearGrip
      const frontMag = Math.min(CAR.mass * CAR.frontGrip * frontMul * Math.abs(lvx), frontCap) * gripCurve
      const rearMag = Math.min(CAR.mass * CAR.rearGrip * rearGrip * Math.abs(lvx), rearCap) * gripCurve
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
          lerp(CAR.yawRateLow, CAR.yawRateHigh, speedRatio) *
          (1 + this.driftHold * CAR.driftYawBoost) *
          speedBlend
        const maxRate =
          lerp(CAR.maxYawRateLow, CAR.maxYawRateHigh, speedRatio) * (1 + this.driftHold * CAR.driftYawBoost)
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
    const rollTarget = clamp(this.latAccel * 0.0052, -0.1, 0.1)
    const pitchTarget = clamp(-this.longAccel * 0.0032, -0.06, 0.06)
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
