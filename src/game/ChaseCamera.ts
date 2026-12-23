import * as THREE from 'three'
import { CAMERA_MODES, CAR } from './config'
import type { Vehicle } from './Vehicle'
import { clamp, lerpAngle, smooth } from './utils'

/** Returns the free distance along a ray before an obstacle (or maxDist). */
export type ObstacleQuery = (from: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number

/** Third-person chase camera with camera presets, drift look and obstacle avoidance. */
export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera
  private modeIndex = 0
  private yaw = 0
  private readonly pos = new THREE.Vector3()
  private readonly look = new THREE.Vector3()
  private readonly hoodPos = new THREE.Vector3()
  private readonly hoodLook = new THREE.Vector3()
  private readonly tmpFrom = new THREE.Vector3()
  private readonly tmpDir = new THREE.Vector3()
  private fov: number
  private shakeT = 0
  private cut = false
  private obstacleQuery: ObstacleQuery | null = null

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

  setObstacleQuery(query: ObstacleQuery): void {
    this.obstacleQuery = query
  }

  /** Extra distance for narrow (portrait) viewports so the car does not fill the view. */
  private aspectBoost(): number {
    return clamp((0.95 - this.camera.aspect) * 3.4, 0, 2.4)
  }

  snap(vehicle: Vehicle, yaw: number): void {
    const mode = CAMERA_MODES[this.modeIndex]
    this.yaw = yaw
    const dirX = Math.sin(yaw)
    const dirZ = Math.cos(yaw)
    const boost = mode.hood ? 0 : this.aspectBoost()
    this.pos.set(
      vehicle.position.x - dirX * (mode.distance + boost),
      vehicle.position.y + mode.height + boost * 0.12,
      vehicle.position.z - dirZ * (mode.distance + boost),
    )
    this.look.set(
      vehicle.position.x + dirX * mode.lookAhead,
      vehicle.position.y + 1.0,
      vehicle.position.z + dirZ * mode.lookAhead,
    )
    this.fov = mode.fov
    this.camera.fov = this.fov
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(this.pos)
    this.camera.lookAt(this.look)
  }

  update(dt: number, vehicle: Vehicle): void {
    const mode = CAMERA_MODES[this.modeIndex]
    const speed = Math.max(0, vehicle.forwardSpeed)
    const ratio = clamp(speed / CAR.maxSpeed, 0, 1)

    if (mode.hood) {
      // Rigid bumper/hood view: sits just above the hood, outside the canopy.
      const q = vehicle.quaternion
      this.hoodPos.set(0, mode.height, mode.distance).applyQuaternion(q).add(vehicle.position)
      this.hoodPos.y = Math.max(this.hoodPos.y, 0.56)
      this.camera.position.copy(this.hoodPos)
      this.hoodLook.set(0, 0.3, mode.lookAhead).applyQuaternion(q).add(vehicle.position)
      this.camera.lookAt(this.hoodLook)
      this.pos.copy(this.hoodPos)
      this.look.copy(this.hoodLook)
      this.yaw = vehicle.yawAngle

      const fovTarget = mode.fov + (mode.maxFov - mode.fov) * Math.pow(ratio, 1.15)
      this.fov += (fovTarget - this.fov) * (this.cut ? 1 : smooth(4, dt))
      if (Math.abs(this.camera.fov - this.fov) > 0.01) {
        this.camera.fov = this.fov
        this.camera.updateProjectionMatrix()
      }
      this.cut = false
      return
    }

    // Follow the chassis heading, blended toward the direction of travel in a drift.
    let targetYaw = vehicle.yawAngle
    if (speed > 4) {
      const velYaw = Math.atan2(vehicle.velocity.x, vehicle.velocity.z)
      const blend = clamp(Math.abs(vehicle.slipAngle) / 0.7, 0, 1) * 0.45
      targetYaw = lerpAngle(targetYaw, velYaw, blend)
    }
    this.yaw = lerpAngle(this.yaw, targetYaw, this.cut ? 1 : smooth(4.6, dt))

    const dirX = Math.sin(this.yaw)
    const dirZ = Math.cos(this.yaw)
    // left = up x forward
    const leftX = dirZ
    const leftZ = -dirX
    const aspectBoost = this.aspectBoost()
    const baseDist = mode.distance + mode.extraDistance * ratio + (vehicle.drifting ? 0.35 : 0) + aspectBoost
    const height = mode.height + mode.extraHeight * ratio + aspectBoost * 0.12
    const lateral = vehicle.steerAmount * mode.lateral

    let camX = vehicle.position.x - dirX * baseDist + leftX * lateral
    let camY = vehicle.position.y + height
    let camZ = vehicle.position.z - dirZ * baseDist + leftZ * lateral

    // Obstacle avoidance: pull the camera in when a barrier or building is in the way.
    if (this.obstacleQuery) {
      this.tmpFrom.set(
        vehicle.position.x - dirX * 0.5,
        vehicle.position.y + 1.15,
        vehicle.position.z - dirZ * 0.5,
      )
      this.tmpDir.set(camX - this.tmpFrom.x, camY - this.tmpFrom.y, camZ - this.tmpFrom.z)
      const full = this.tmpDir.length()
      if (full > 0.01) {
        this.tmpDir.multiplyScalar(1 / full)
        const allowed = this.obstacleQuery(this.tmpFrom, this.tmpDir, full)
        if (allowed < 1.25) {
          // Squeezed against an obstacle: rise to a safe overhead view.
          camX = vehicle.position.x - dirX * 0.4
          camZ = vehicle.position.z - dirZ * 0.4
          camY = vehicle.position.y + 3.4
        } else if (allowed < full) {
          const dist = allowed - 0.4
          camX = this.tmpFrom.x + this.tmpDir.x * dist
          camY = this.tmpFrom.y + this.tmpDir.y * dist
          camZ = this.tmpFrom.z + this.tmpDir.z * dist
        }
      }
    }
    camY = Math.max(camY, 0.8)

    const lookAheadDist = mode.lookAhead + mode.extraLookAhead * ratio
    const lookX = vehicle.position.x + dirX * lookAheadDist + leftX * lateral * 0.6
    const lookY = vehicle.position.y + 1.0
    const lookZ = vehicle.position.z + dirZ * lookAheadDist + leftZ * lateral * 0.6

    const currentDist = Math.hypot(this.pos.x - vehicle.position.x, this.pos.z - vehicle.position.z)
    const targetDist = Math.hypot(camX - vehicle.position.x, camZ - vehicle.position.z)
    const posRate = this.cut ? 1000 : targetDist < currentDist - 0.05 ? 16 : 6.5
    const k = this.cut ? 1 : smooth(posRate, dt)
    this.pos.x += (camX - this.pos.x) * k
    this.pos.y += (camY - this.pos.y) * k
    this.pos.z += (camZ - this.pos.z) * k

    const lk = this.cut ? 1 : smooth(11, dt)
    this.look.x += (lookX - this.look.x) * lk
    this.look.y += (lookY - this.look.y) * lk
    this.look.z += (lookZ - this.look.z) * lk

    const fovTarget = mode.fov + (mode.maxFov - mode.fov) * Math.pow(ratio, 1.15)
    this.fov += this.cut ? fovTarget - this.fov : (fovTarget - this.fov) * smooth(2.6, dt)
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }

    // Very light high-speed vibration
    this.shakeT += dt
    const amp = Math.max(0, ratio - 0.55) * 0.04
    this.camera.position.set(
      this.pos.x + Math.sin(this.shakeT * 39) * amp,
      this.pos.y + Math.sin(this.shakeT * 57 + 1.3) * amp * 0.6,
      this.pos.z,
    )
    this.camera.lookAt(this.look)
    this.cut = false
  }
}
