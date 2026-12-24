import * as THREE from 'three'
import { CarModel } from '../CarModel'
import type { VehicleLook } from '../vehicles/types'
import { GHOST_FRAME_STRIDE } from './saveData'
import type { GhostLap } from './types'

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

/** Decoded ghost lap used for playback and live delta calculation. */
export interface GhostTrack {
  times: number[]
  xs: number[]
  ys: number[]
  zs: number[]
  yaws: number[]
  /** Unwrapped track sample progress (0 .. trackCount). */
  progress: number[]
  durationMs: number
}

export function buildGhostTrack(ghost: GhostLap | null | undefined, trackCount: number): GhostTrack | null {
  if (!ghost || !Array.isArray(ghost.frames)) return null
  const n = Math.max(1, Math.round(trackCount))
  const frameCount = Math.floor(ghost.frames.length / GHOST_FRAME_STRIDE)
  if (frameCount < 2) return null
  const times: number[] = []
  const xs: number[] = []
  const ys: number[] = []
  const zs: number[] = []
  const yaws: number[] = []
  const progress: number[] = []
  let prevRaw = -1
  let offset = 0
  for (let i = 0; i < frameCount; i++) {
    const b = i * GHOST_FRAME_STRIDE
    const f = ghost.frames
    const t = Number.isFinite(f[b]) ? Math.max(0, f[b]) : 0
    const raw = Math.max(0, Math.min(n - 1, Math.round(Number.isFinite(f[b + 5]) ? f[b + 5] : 0)))
    if (prevRaw >= 0 && prevRaw > n * 0.7 && raw < n * 0.3) offset += n
    let prog = offset + raw
    if (progress.length > 0 && prog < progress[progress.length - 1]) prog = progress[progress.length - 1]
    prevRaw = raw
    times.push(t)
    xs.push(Number.isFinite(f[b + 1]) ? f[b + 1] / 100 : 0)
    ys.push(Number.isFinite(f[b + 2]) ? f[b + 2] / 100 : 0)
    zs.push(Number.isFinite(f[b + 3]) ? f[b + 3] / 100 : 0)
    yaws.push(Number.isFinite(f[b + 4]) ? f[b + 4] / 1000 : 0)
    progress.push(prog)
  }
  const lastT = times[times.length - 1]
  return {
    times,
    xs,
    ys,
    zs,
    yaws,
    progress,
    durationMs: Math.max(lastT, ghost.durationMs || 0),
  }
}

/** Time (ms) at which the ghost first reached a given track progress. */
export function ghostTimeAtProgress(track: GhostTrack, progressValue: number): number | null {
  const p = track.progress
  const times = track.times
  const last = p.length - 1
  if (last < 1) return null
  if (progressValue <= p[0]) return times[0]
  if (progressValue >= p[last]) return times[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (p[mid] <= progressValue) lo = mid
    else hi = mid
  }
  const span = p[hi] - p[lo]
  if (span <= 0.0001) return times[lo]
  const f = (progressValue - p[lo]) / span
  return times[lo] + (times[hi] - times[lo]) * Math.max(0, Math.min(1, f))
}

export interface GhostSample {
  x: number
  y: number
  z: number
  yaw: number
}

/** Interpolated ghost pose at a lap time (ms). */
export function sampleGhostTrack(track: GhostTrack, tMs: number): GhostSample {
  const times = track.times
  const last = times.length - 1
  if (tMs <= times[0]) {
    return { x: track.xs[0], y: track.ys[0], z: track.zs[0], yaw: track.yaws[0] }
  }
  if (tMs >= times[last]) {
    return { x: track.xs[last], y: track.ys[last], z: track.zs[last], yaw: track.yaws[last] }
  }
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= tMs) lo = mid
    else hi = mid
  }
  const span = times[hi] - times[lo]
  const f = span > 0.0001 ? (tMs - times[lo]) / span : 0
  let dyaw = track.yaws[hi] - track.yaws[lo]
  while (dyaw > Math.PI) dyaw -= Math.PI * 2
  while (dyaw < -Math.PI) dyaw += Math.PI * 2
  return {
    x: track.xs[lo] + (track.xs[hi] - track.xs[lo]) * f,
    y: track.ys[lo] + (track.ys[hi] - track.ys[lo]) * f,
    z: track.zs[lo] + (track.zs[hi] - track.zs[lo]) * f,
    yaw: track.yaws[lo] + dyaw * f,
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const GHOST_TINT = 0x8fe8ff

/**
 * Visual-only ghost car. It has no physics body and no collider, so it cannot
 * touch the player's car or change the simulation. Position and yaw come only
 * from the recorded personal-best lap.
 */
export class GhostCar {
  private readonly model: CarModel
  private track: GhostTrack | null = null
  private enabled = true
  private visible = false

  constructor(scene: THREE.Scene, anisotropy: number, look: Pick<VehicleLook, 'paint' | 'number' | 'wheels'>) {
    this.model = new CarModel(anisotropy, {
      paint: look.paint,
      number: look.number,
      wheels: look.wheels,
      spotlights: false,
    })
    this.applyGhostLook()
    this.model.root.visible = false
    this.model.root.renderOrder = 3
    scene.add(this.model.root)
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

  dispose(): void {
    this.model.root.removeFromParent()
    this.model.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.geometry?.dispose()
      const mat = mesh.material
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat?.dispose()
    })
  }
}
