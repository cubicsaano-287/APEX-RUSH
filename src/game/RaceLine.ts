import * as THREE from 'three'
import type { TrackData } from './trackData'
import { clamp } from './utils'

const wrapIndex = (i: number, n: number): number => ((i % n) + n) % n

/** Lateral distance (m) kept between the racing line and the road edge. */
const LINE_EDGE_MARGIN = 1.15
/** Relaxation steps for the constrained minimum-curvature line. */
const LINE_ITERATIONS = 500
const LINE_RELAX = 0.9
/** Pull back toward the centerline. Keeps apex radii sensible (no sharp kinks). */
const LINE_ANCHOR = 0.006

/**
 * Precomputed racing line and helpers for the AI field.
 *
 * The line is solved per circuit as a minimum-curvature path inside the usable
 * road width: it starts on the centerline and repeatedly relaxes every point
 * toward the midpoint of its neighbours, then clamps it back inside the road.
 * That produces a proper out-in-out line that uses the available width, clips
 * apexes, opens exit angles and adapts to each corner combination and layout.
 */
export class RaceLine {
  readonly offsets: number[]
  readonly curvature: number[]
  /** Centerline spacing used by track features (m). */
  readonly step: number
  /** Distance along the racing line from sample i to i+1 (m). */
  readonly segments: number[]
  /** Largest lateral offset from the centerline available to the line (m). */
  readonly limit: number
  /** Run-off distance from the road edge to the barrier line (m). */
  readonly barrierExtra: number
  private readonly data: TrackData
  private readonly lineX: number[]
  private readonly lineZ: number[]

  constructor(data: TrackData) {
    this.data = data
    const n = data.count
    this.step = data.totalLength / n
    const limit = Math.max(0.4, data.halfWidth - LINE_EDGE_MARGIN)
    this.limit = limit
    this.barrierExtra = data.barrierOffset - data.halfWidth

    const cx = new Float64Array(n)
    const cz = new Float64Array(n)
    const lx = new Float64Array(n)
    const lz = new Float64Array(n)
    const px = new Float64Array(n)
    const pz = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const p = data.points[i]
      const l = data.lefts[i]
      cx[i] = p.x
      cz[i] = p.z
      lx[i] = l.x
      lz[i] = l.z
      px[i] = p.x
      pz[i] = p.z
    }

    // Constrained Laplacian relaxation: each point moves toward the average of
    // its neighbours (which lowers curvature and path length) and is then
    // projected back into the corridor at the same centerline station.
    const off = new Float64Array(n)
    for (let iter = 0; iter < LINE_ITERATIONS; iter++) {
      for (let i = 0; i < n; i++) {
        const im = i === 0 ? n - 1 : i - 1
        const ip = i === n - 1 ? 0 : i + 1
        const mx = 0.5 * (px[im] + px[ip])
        const mz = 0.5 * (pz[im] + pz[ip])
        const ox = px[i] - cx[i]
        const oz = pz[i] - cz[i]
        const nx = px[i] + (mx - px[i]) * LINE_RELAX - ox * LINE_ANCHOR
        const nz = pz[i] + (mz - pz[i]) * LINE_RELAX - oz * LINE_ANCHOR
        const raw = (nx - cx[i]) * lx[i] + (nz - cz[i]) * lz[i]
        off[i] = clamp(raw, -limit, limit)
        px[i] = cx[i] + lx[i] * off[i]
        pz[i] = cz[i] + lz[i] * off[i]
      }
    }

    // Final light smoothing keeps steering inputs calm around sample noise.
    const raw = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const im = i === 0 ? n - 1 : i - 1
      const ip = i === n - 1 ? 0 : i + 1
      raw[i] = (off[im] + 6 * off[i] + off[ip]) / 8
    }
    const offsets = new Array<number>(n)
    for (let i = 0; i < n; i++) offsets[i] = clamp(raw[i], -limit, limit)
    this.offsets = offsets
    this.lineX = new Array<number>(n)
    this.lineZ = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      this.lineX[i] = cx[i] + lx[i] * offsets[i]
      this.lineZ[i] = cz[i] + lz[i] * offsets[i]
    }

    // Distance along the racing line for every sample step.
    const segments = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const ip = i === n - 1 ? 0 : i + 1
      segments[i] = Math.hypot(this.lineX[ip] - this.lineX[i], this.lineZ[ip] - this.lineZ[i])
    }
    this.segments = segments

    // Signed curvature of the racing line (positive = left turn).
    const lineK = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const im = i === 0 ? n - 1 : i - 1
      const ip = i === n - 1 ? 0 : i + 1
      const y1 = Math.atan2(this.lineX[i] - this.lineX[im], this.lineZ[i] - this.lineZ[im])
      const y2 = Math.atan2(this.lineX[ip] - this.lineX[i], this.lineZ[ip] - this.lineZ[i])
      let da = y2 - y1
      while (da > Math.PI) da -= Math.PI * 2
      while (da < -Math.PI) da += Math.PI * 2
      const ds = Math.max(0.001, 0.5 * (segments[im] + segments[i]))
      lineK[i] = da / ds
    }
    // Light smoothing removes one-sample noise from the finite difference.
    this.curvature = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      this.curvature[i] =
        (lineK[wrapIndex(i - 1, n)] + 2 * lineK[i] + lineK[wrapIndex(i + 1, n)]) / 4
    }
  }

  get count(): number {
    return this.offsets.length
  }

  /** Racing line offset (positive = left) at a fractional sample index. */
  offsetAt(index: number): number {
    const n = this.count
    const i = Math.floor(index)
    const f = index - i
    return this.offsets[wrapIndex(i, n)] * (1 - f) + this.offsets[wrapIndex(i + 1, n)] * f
  }

  /** Signed curvature (rad/m, positive = left) of the racing line. */
  curvatureAt(index: number): number {
    const n = this.count
    const i = Math.floor(index)
    const f = index - i
    return this.curvature[wrapIndex(i, n)] * (1 - f) + this.curvature[wrapIndex(i + 1, n)] * f
  }

  /** World point at a fractional sample index with an absolute lateral offset. */
  pointAtOffset(index: number, lateral: number, target = new THREE.Vector3()): THREE.Vector3 {
    const n = this.count
    const i = Math.floor(index)
    const f = index - i
    const ia = wrapIndex(i, n)
    const ib = wrapIndex(i + 1, n)
    const pa = this.data.points[ia]
    const pb = this.data.points[ib]
    const la = this.data.lefts[ia]
    const lb = this.data.lefts[ib]
    return target.set(
      pa.x * (1 - f) + pb.x * f + (la.x * (1 - f) + lb.x * f) * lateral,
      0,
      pa.z * (1 - f) + pb.z * f + (la.z * (1 - f) + lb.z * f) * lateral,
    )
  }

  /**
   * Build a per-sample speed target for one driver setup.
   * Corner speeds come from the lateral acceleration limit and the line's own
   * curvature; a backward pass adds braking distance before every corner
   * using the braking deceleration and the real distance along the line.
   */
  buildSpeedProfile(
    lateralG: number,
    brakeDecel: number,
    topSpeed: number,
    lineScale = 1,
    yawFactor = 0,
    yawTop = 56,
    yawLow = 0.9,
    yawHigh = 0.52,
  ): Float32Array {
    const n = this.count
    const data = this.data
    const speed = new Float32Array(n)
    const k = new Array<number>(n)
    const ds = new Array<number>(n)
    const scaled = Math.abs(lineScale - 1) >= 0.001
    if (!scaled) {
      for (let i = 0; i < n; i++) {
        k[i] = this.curvature[i]
        ds[i] = this.segments[i]
      }
    } else {
      // Scaled line: recompute geometry on the narrower/wider line.
      const px = new Array<number>(n)
      const pz = new Array<number>(n)
      for (let i = 0; i < n; i++) {
        const p = data.points[i]
        const l = data.lefts[i]
        const o = this.offsets[i] * lineScale
        px[i] = p.x + l.x * o
        pz[i] = p.z + l.z * o
      }
      for (let i = 0; i < n; i++) {
        const im = wrapIndex(i - 1, n)
        const ip = wrapIndex(i + 1, n)
        ds[i] = Math.hypot(px[ip] - px[i], pz[ip] - pz[i])
        const y1 = Math.atan2(px[i] - px[im], pz[i] - pz[im])
        const y2 = Math.atan2(px[ip] - px[i], pz[ip] - pz[i])
        let da = y2 - y1
        while (da > Math.PI) da -= Math.PI * 2
        while (da < -Math.PI) da += Math.PI * 2
        k[i] = da / Math.max(0.001, 0.5 * (ds[im] + ds[i]))
      }
      const rawK = k.slice()
      for (let i = 0; i < n; i++) {
        k[i] = (rawK[wrapIndex(i - 1, n)] + 2 * rawK[i] + rawK[wrapIndex(i + 1, n)]) / 4
      }
    }
    const yawFall = (yawLow - yawHigh) / Math.max(1, yawTop)
    const yawK = yawFactor > 0 ? yawFactor * yawFall : 0
    const yawLowF = yawFactor * yawLow
    for (let i = 0; i < n; i++) {
      const kAbs = Math.max(Math.abs(k[i]), 0.0006)
      let v = Math.sqrt(lateralG / kAbs)
      // Steering ceiling: the yaw rate the car can hold falls with speed, so a
      // tight corner has a maximum speed that does not depend on tyre grip.
      if (yawFactor > 0) v = Math.min(v, yawLowF / (kAbs + yawK))
      speed[i] = Math.min(topSpeed, v)
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = speed[(i + 1) % n]
        const limit = Math.sqrt(next * next + 2 * brakeDecel * ds[i])
        if (speed[i] > limit) speed[i] = limit
      }
    }
    return speed
  }
}
