import * as THREE from 'three'
import { CAMERA_MODES, CAR } from './config'
import type { Vehicle } from './Vehicle'
import { clamp, lerp, lerpAngle, smooth } from './utils'

/** Returns the free distance along a ray before an obstacle (or maxDist). */
export type ObstacleQuery = (from: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number

const TAU = Math.PI * 2

/** Shortest signed angle from a to b, in (-PI, PI]. */
function angleDelta(a: number, b: number): number {
  let d = (b - a) % TAU
  if (d > Math.PI) d -= TAU
  else if (d < -Math.PI) d += TAU
  return d
}

/**
 * Third-person chase camera.
 *
 * The rig is attached to the car (no world-space position lag), follows a
 * smoothed orbit heading with a limited turn rate, blends toward the travel
 * direction in a slide, and pulls in smoothly when scenery blocks the view.
 */
export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera
  private modeIndex = 0
  private yaw = 0
  private yawRate = 0
  private readonly anchor = new THREE.Vector3()
  private readonly pos = new THREE.Vector3()
  private readonly look = new THREE.Vector3()
  private readonly hoodPos = new THREE.Vector3()
  private readonly hoodLook = new THREE.Vector3()
  private readonly tmpFrom = new THREE.Vector3()
  private readonly tmpDir = new THREE.Vector3()
  private dist = 0
  private height = 0
  private lookAhead = 0
  private lateral = 0
  private steerVis = 0
  private clearance = 1
  private overhead = 0
  private fov: number
  /** Blend 0..1 between the chase view and the look-back view. */
  private lookBackBlend = 0
  private cut = false
  private obstacleQuery: ObstacleQuery | null = null
  /** Player FOV offset in degrees from the camera settings. */
  fovOffset = 0

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera
    this.fov = CAMERA_MODES[0].fov
  }

  get modeName(): string {
    return CAMERA_MODES[this.modeIndex].name
  }

  /** Switch to the next camera preset and snap to its base view. */
  cycleMode(): string {
    this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length
    this.cut = true
    return this.modeName
  }

  /** Select a camera preset by name (used by the menu camera setting). */
  setModeByName(name: string): string {
    const index = CAMERA_MODES.findIndex((m) => m.name.toLowerCase() === name.toLowerCase())
    if (index >= 0) {
      this.modeIndex = index
      this.cut = true
    }
    return this.modeName
  }

  setObstacleQuery(query: ObstacleQuery): void {
    this.obstacleQuery = query
  }

  /** Extra distance for narrow (portrait) viewports so the car does not fill the view. */
  private aspectBoost(): number {
    return clamp((0.95 - this.camera.aspect) * 3.4, 0, 2.4)
  }

  /** Place the camera immediately behind the car (used on spawn and reset). */
  snap(vehicle: Vehicle, yaw: number): void {
    this.place(0, vehicle, true, yaw)
  }

  /** Drop any look-back blend at once (used when the game pauses). */
  cancelLookBack(): void {
    this.lookBackBlend = 0
  }

  update(dt: number, vehicle: Vehicle, lookBack = false): void {
    const target = lookBack ? 1 : 0
    if (this.cut) this.lookBackBlend = target
    else this.lookBackBlend += (target - this.lookBackBlend) * smooth(target > this.lookBackBlend ? 12 : 9, dt)
    if (this.lookBackBlend < 0.0005) this.lookBackBlend = 0
    this.place(dt, vehicle, this.cut)
    this.cut = false
  }

  /** Subtle FOV change for acceleration and braking, on top of the speed stretch. */
  private fovKick(vehicle: Vehicle): number {
    if (vehicle.braking && vehicle.forwardSpeed > 2) return -1.4
    return clamp(vehicle.longAccel, 0, 8) * 0.22
  }

  private placeHood(dt: number, vehicle: Vehicle, snap: boolean): void {
    const mode = CAMERA_MODES[this.modeIndex]
    const speed = Math.max(0, vehicle.forwardSpeed)
    const ratio = clamp(speed / CAR.maxSpeed, 0, 1)
    const q = vehicle.quaternion
    this.hoodPos.set(0, mode.height, mode.distance).applyQuaternion(q).add(vehicle.position)
    this.hoodPos.y = Math.max(this.hoodPos.y, 0.56)
    this.camera.position.copy(this.hoodPos)
    this.hoodLook.set(0, 0.3, mode.lookAhead).applyQuaternion(q).add(vehicle.position)
    this.camera.lookAt(this.hoodLook)
    this.pos.copy(this.hoodPos)
    this.look.copy(this.hoodLook)
    this.anchor.copy(vehicle.position)
    this.yaw = vehicle.yawAngle
    this.yawRate = 0
    this.steerVis = 0
    this.clearance = 1
    this.overhead = 0
    this.lookBackBlend = 0

    const fovTarget =
      mode.fov + this.fovOffset + (mode.maxFov - mode.fov) * Math.pow(ratio, 1.15) + this.fovKick(vehicle)
    this.fov = snap ? fovTarget : this.fov + (fovTarget - this.fov) * smooth(3.2, dt)
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }
  }

  private place(dt: number, vehicle: Vehicle, snap: boolean, forcedYaw?: number): void {
    const mode = CAMERA_MODES[this.modeIndex]
    if (mode.hood) {
      this.placeHood(dt, vehicle, snap)
      return
    }

    const speed = Math.max(0, vehicle.forwardSpeed)
    const ratio = clamp(speed / CAR.maxSpeed, 0, 1)
    const absSlip = Math.abs(vehicle.slipAngle)
    const driftBlend = clamp((absSlip - 0.15) / 0.4, 0, 1)

    // Rig follows the chassis, shifting smoothly toward the travel direction in a slide.
    let targetYaw = vehicle.yawAngle
    if (forcedYaw !== undefined) {
      targetYaw = forcedYaw
    } else if (speed > 4) {
      const velYaw = Math.atan2(vehicle.velocity.x, vehicle.velocity.z)
      const blend = clamp((absSlip - 0.08) / 0.5, 0, 1) * 0.7
      targetYaw = lerpAngle(targetYaw, velYaw, blend)
    }

    if (snap) {
      this.yaw = targetYaw
      this.yawRate = 0
      this.anchor.copy(vehicle.position)
      this.steerVis = vehicle.steerAmount
    } else {
      // Rate-limited angular spring: calm in normal turns, capped in fast spins.
      const err = angleDelta(this.yaw, targetYaw)
      const gain = lerp(5.0, 4.0, ratio)
      const maxRate = lerp(2.4, 1.75, ratio)
      const wantRate = clamp(err * gain, -maxRate, maxRate)
      this.yawRate += (wantRate - this.yawRate) * smooth(7.5, dt)
      this.yaw += this.yawRate * dt

      this.anchor.x = vehicle.position.x
      this.anchor.z = vehicle.position.z
      this.anchor.y += (vehicle.position.y - this.anchor.y) * smooth(14, dt)
      this.steerVis += (vehicle.steerAmount - this.steerVis) * smooth(4.8, dt)
    }

    // Smooth the scalar parts of the rig so speed and input changes never jump.
    const aspect = this.aspectBoost()
    // Ease back slightly under hard acceleration and in slightly on the brakes.
    const launchPull = clamp(vehicle.longAccel / 8, 0, 1) * 0.14
    const brakePull = vehicle.braking && speed > 4 ? 0.22 : 0
    const targetDist =
      mode.distance + mode.extraDistance * ratio + driftBlend * 0.35 + aspect + launchPull - brakePull
    const targetHeight = mode.height + mode.extraHeight * ratio + aspect * 0.12
    const targetLook = mode.lookAhead + mode.extraLookAhead * ratio
    const targetLateral = this.steerVis * mode.lateral
    if (snap) {
      this.dist = targetDist
      this.height = targetHeight
      this.lookAhead = targetLook
      this.lateral = targetLateral
    } else {
      this.dist += (targetDist - this.dist) * smooth(3.2, dt)
      this.height += (targetHeight - this.height) * smooth(3.8, dt)
      this.lookAhead += (targetLook - this.lookAhead) * smooth(3.0, dt)
      this.lateral += (targetLateral - this.lateral) * smooth(4.8, dt)
    }

    const dirX = Math.sin(this.yaw)
    const dirZ = Math.cos(this.yaw)
    // left = up x forward
    const leftX = dirZ
    const leftZ = -dirX
    const carX = this.anchor.x
    const carY = this.anchor.y
    const carZ = this.anchor.z

    let camX = carX - dirX * this.dist + leftX * this.lateral
    let camY = carY + this.height
    let camZ = carZ - dirZ * this.dist + leftZ * this.lateral

    // Look-back: swing the rig on an arc around the car to a spot in front of
    // it, slightly further out and higher, so the car and road behind are seen.
    const lb = this.lookBackBlend
    if (lb > 0.0001) {
      const bx = camX - carX
      const bz = camZ - carZ
      const len = Math.hypot(bx, bz) || 1
      const scale = (len + (1.1 + this.aspectBoost()) * lb) / len
      const ang = Math.PI * lb
      const cs = Math.cos(ang)
      const sn = Math.sin(ang)
      camX = carX + (bx * cs + bz * sn) * scale
      camZ = carZ + (-bx * sn + bz * cs) * scale
      camY = carY + this.height + lb * 0.45
    }

    // Obstacle avoidance: pull in quickly when blocked, ease back out slowly.
    let wantClear = 1
    let wantOverhead = 0
    if (this.obstacleQuery) {
      this.tmpFrom.set(carX - dirX * 0.5, carY + 1.15, carZ - dirZ * 0.5)
      this.tmpDir.set(camX - this.tmpFrom.x, camY - this.tmpFrom.y, camZ - this.tmpFrom.z)
      const full = this.tmpDir.length()
      if (full > 0.01) {
        this.tmpDir.multiplyScalar(1 / full)
        const allowed = this.obstacleQuery(this.tmpFrom, this.tmpDir, full)
        if (allowed < 2.0) {
          // Too close to stay between the wall and the car: rise to a clear high view.
          wantOverhead = 1
          wantClear = clamp((allowed - 0.45) / full, 0.05, 1)
        } else if (allowed < full) {
          wantClear = clamp((allowed - 0.45) / full, 0.05, 1)
        }
      }
      // Low ray at barrier height. The 3D ray can pass over a low barrier near
      // the camera, so this check keeps the camera inside the track walls.
      const lowX = carX - dirX * 0.5
      const lowZ = carZ - dirZ * 0.5
      const lx = camX - lowX
      const lz = camZ - lowZ
      const hFull = Math.hypot(lx, lz)
      if (hFull > 0.01) {
        this.tmpFrom.set(lowX, carY + 0.95, lowZ)
        this.tmpDir.set(lx / hFull, 0, lz / hFull)
        const allowedLow = this.obstacleQuery(this.tmpFrom, this.tmpDir, hFull + 0.6)
        const lowClear = clamp((allowedLow - 0.45) / hFull, 0.05, 1)
        if (lowClear < wantClear) wantClear = lowClear
      }
    }
    if (snap) {
      this.clearance = wantClear
      this.overhead = wantOverhead
    } else {
      const kClear = smooth(wantClear < this.clearance ? 45 : 4.5, dt)
      this.clearance += (wantClear - this.clearance) * kClear
      // Never let smoothing lag behind a new wall: pull in at once, ease out slowly.
      if (wantClear < this.clearance) this.clearance = wantClear
      const kOver = smooth(wantOverhead > this.overhead ? 16 : 4.0, dt)
      this.overhead += (wantOverhead - this.overhead) * kOver
    }

    camX = carX + (camX - carX) * this.clearance
    camY = carY + (camY - carY) * this.clearance
    camZ = carZ + (camZ - carZ) * this.clearance
    if (this.overhead > 0.0001) {
      camX += (carX - dirX * 0.4 - camX) * this.overhead
      camY += (carY + 3.4 - camY) * this.overhead
      camZ += (carZ - dirZ * 0.4 - camZ) * this.overhead
    }
    camY = Math.max(camY, 0.8)

    const along = this.lookAhead * (1 - 2 * lb)
    const latLook = this.lateral * 0.6 * (1 - 2 * lb)
    const lookX = carX + dirX * along + leftX * latLook
    const lookY = carY + 1.0 + lb * 0.25
    const lookZ = carZ + dirZ * along + leftZ * latLook
    this.look.set(lookX, lookY, lookZ)
    this.pos.set(camX, camY, camZ)
    this.camera.position.copy(this.pos)
    this.camera.lookAt(this.look)

    const fovTarget =
      mode.fov + this.fovOffset + (mode.maxFov - mode.fov) * Math.pow(ratio, 1.15) + this.fovKick(vehicle)
    this.fov = snap ? fovTarget : this.fov + (fovTarget - this.fov) * smooth(3.2, dt)
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }
  }
}
