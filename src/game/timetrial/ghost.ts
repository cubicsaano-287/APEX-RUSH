import * as THREE from 'three'
import { CarModel } from '../CarModel'
import type { VehicleLook } from '../vehicles/types'
import { GHOST_FRAME_STRIDE } from './saveData'
import { buildGhostTrack, sampleGhostTrack, type GhostTrack } from './ghostTrack'
import type { GhostLap } from './types'

export {
  buildGhostTrack,
  ghostTimeAtProgress,
  sampleGhostTrack,
  type GhostSample,
  type GhostTrack,
} from './ghostTrack'

/** Default ghost recording interval in milliseconds (20 samples per second). */
export const GHOST_SAMPLE_MS = 50
/** Ghosts longer than this are not recorded (5 minutes). */
export const GHOST_MAX_MS = 300000

/**
 * Records the player's car state at a fixed interval during one lap.
 * The buffer is kept in memory and only saved when the lap sets a new best.
 */
export class GhostRecorder {
  private frames: number[] = []
  private nextSampleMs = 0
  private readonly sampleMs: number
  private readonly maxMs: number

  constructor(sampleMs = GHOST_SAMPLE_MS, maxMs = GHOST_MAX_MS) {
    this.sampleMs = sampleMs
    this.maxMs = maxMs
  }

  reset(): void {
    this.frames = []
    this.nextSampleMs = 0
  }

  /** Call once per physics step while the lap is running. */
  sample(lapMs: number, x: number, y: number, z: number, yaw: number, trackIndex: number): void {
    if (lapMs > this.maxMs) return
    if (lapMs + 0.5 < this.nextSampleMs) return
    this.frames.push(
      Math.round(lapMs),
      Math.round(x * 100),
      Math.round(y * 100),
      Math.round(z * 100),
      Math.round(yaw * 1000),
      Math.round(trackIndex),
    )
    this.nextSampleMs = lapMs + this.sampleMs
  }

  get frameCount(): number {
    return this.frames.length / GHOST_FRAME_STRIDE
  }

  /** Build a saved ghost for a completed lap, or null when nothing was recorded. */
  build(lapTimeMs: number): GhostLap | null {
    if (this.frames.length < GHOST_FRAME_STRIDE * 2) return null
    return {
      v: 1,
      durationMs: Math.max(1, Math.round(lapTimeMs)),
      sampleMs: this.sampleMs,
      frames: this.frames.slice(),
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const GHOST_TINT = 0x8fe8ff

/**
 * Visual-only ghost car. It has no physics body and no collider, so it cannot
 * touch the player's car or change the simulation. Position and yaw come only
 * from the recorded personal-best lap.
 */
type GhostLook = Pick<VehicleLook, 'id' | 'paint' | 'number' | 'wheels'>

export class GhostCar {
  private readonly scene: THREE.Scene
  private readonly anisotropy: number
  private lookKey = ''
  private model: CarModel
  private track: GhostTrack | null = null
  private enabled = true
  private visible = false

  constructor(scene: THREE.Scene, anisotropy: number, look: GhostLook) {
    this.scene = scene
    this.anisotropy = anisotropy
    this.model = this.createModel(look)
  }

  /** Build one ghost model for a car look, tinted and translucent. */
  private createModel(look: GhostLook): CarModel {
    this.lookKey = `${look.id}|${look.paint}|${look.number}|${look.wheels}`
    const model = new CarModel(this.anisotropy, {
      vehicleId: look.id,
      lod: 'race',
      paint: look.paint,
      number: look.number,
      wheels: look.wheels,
      spotlights: false,
    })
    this.model = model
    this.applyGhostLook()
    model.root.visible = false
    model.root.renderOrder = 3
    this.scene.add(model.root)
    return model
  }

  /**
   * Change the displayed car body, e.g. to show the recorded vehicle of a
   * downloaded rival ghost. Reuses the same ghost tint and current pose.
   */
  setLook(look: GhostLook): void {
    const key = `${look.id}|${look.paint}|${look.number}|${look.wheels}`
    if (key === this.lookKey) return
    const wasVisible = this.model.root.visible
    this.scene.remove(this.model.root)
    this.model.dispose()
    this.createModel(look)
    this.model.root.visible = wasVisible
  }

  private applyGhostLook(): void {
    this.model.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = false
      mesh.receiveShadow = false
    })
    const cache = new Map<THREE.Material, THREE.Material>()
    const ghostMaterial = (source: THREE.Material): THREE.Material => {
      const hit = cache.get(source)
      if (hit) return hit
      const mat = source.clone() as THREE.MeshStandardMaterial
      // The clone owns its resources; do not inherit shared-material flags.
      mat.userData = {}
      if (mat.color) mat.color.setHex(GHOST_TINT)
      if (mat.emissive) {
        mat.emissive.setHex(0x1d6f8a)
        mat.emissiveIntensity = 0.55
      }
      if (mat.map) mat.map = null
      mat.transparent = true
      mat.opacity = 0.34
      mat.depthWrite = false
      mat.roughness = 0.55
      mat.metalness = 0
      mat.needsUpdate = true
      cache.set(source, mat)
      return mat
    }
    this.model.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const source = mesh.material
      if (Array.isArray(source)) mesh.material = source.map((m) => ghostMaterial(m))
      else if (source) mesh.material = ghostMaterial(source)
    })
  }

  /** Replace the displayed ghost lap. Pass null to remove the ghost. */
  setLap(ghost: GhostLap | null, trackCount: number): void {
    this.track = buildGhostTrack(ghost, trackCount)
    if (!this.track) this.hide()
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) this.hide()
  }

  get hasLap(): boolean {
    return this.track !== null
  }

  get isEnabled(): boolean {
    return this.enabled
  }

  get isVisible(): boolean {
    return this.visible
  }

  /** Show the ghost at the given lap time. Returns true when it is visible. */
  update(lapTimeMs: number): boolean {
    if (!this.track || !this.enabled || lapTimeMs < 0) {
      this.hide()
      return false
    }
    // Wait briefly at the finish line, then disappear.
    if (lapTimeMs > this.track.durationMs + 1200) {
      this.hide()
      return false
    }
    const s = sampleGhostTrack(this.track, Math.min(lapTimeMs, this.track.durationMs))
    this.model.root.position.set(s.x, s.y, s.z)
    this.model.root.quaternion.setFromAxisAngle(UP, s.yaw)
    this.model.root.visible = true
    this.visible = true
    return true
  }

  hide(): void {
    this.model.root.visible = false
    this.visible = false
  }

  /** Remove the ghost from the scene and free its model resources. */
  dispose(): void {
    this.track = null
    this.hide()
    this.model.dispose()
  }
}
