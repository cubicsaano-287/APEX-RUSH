import * as THREE from 'three'
import type { TrackData } from './trackData'
import { clamp } from './utils'

const wrapIndex = (i: number, n: number): number => ((i % n) + n) % n

/**
 * Precomputed racing line and helpers for the AI field.
 *
 * The line is a smooth lateral offset from the centerline. It moves to the
 * outside before a corner, clips the inside near the apex and drifts back out
 * on exit, within a safe margin of the road edges.
 */
export class RaceLine {
  readonly offsets: number[]
  readonly curvature: number[]
  readonly step: number
  private readonly data: TrackData

  constructor(data: TrackData) {
    this.data = data
    const n = data.count
    this.step = data.totalLength / n
    const k = data.curvature

    const smoothK = (radius: number): number[] => {
      const out = new Array<number>(n)
      for (let i = 0; i < n; i++) {
        let sum = 0
        let weight = 0
        for (let j = -radius; j <= radius; j++) {
          const w = radius + 1 - Math.abs(j)
          sum += k[wrapIndex(i + j, n)] * w
          weight += w
        }
        out[i] = sum / weight
      }
      return out
    }
    const averageRange = (from: number, to: number): number[] => {
      const out = new Array<number>(n)
      for (let i = 0; i < n; i++) {
        let sum = 0
        for (let j = from; j <= to; j++) sum += k[wrapIndex(i + j, n)]
        out[i] = sum / (to - from + 1)
      }
      return out
    }
    const blur = (arr: number[], radius: number, passes: number): number[] => {
      let cur = arr.slice()
      for (let p = 0; p < passes; p++) {
        const next = new Array<number>(n)
        for (let i = 0; i < n; i++) {
          let sum = 0
          let weight = 0
          for (let j = -radius; j <= radius; j++) {
            const w = radius + 1 - Math.abs(j)
            sum += cur[wrapIndex(i + j, n)] * w
            weight += w
          }
          next[i] = sum / weight
        }
        cur = next
      }
      return cur
    }

    // Positive curvature = left turn. The "here" term puts the line on the
    // inside; the ahead/behind terms move it to the outside on entry and exit.
    const here = smoothK(4)
    const ahead = averageRange(3, 24)
    const behind = averageRange(-24, -3)
    const raw = new Array<number>(n)
    for (let i = 0; i < n; i++) raw[i] = 150 * here[i] - 45 * ahead[i] - 45 * behind[i]

    // Blur before limiting so the line stays within the road and remains smooth.
    let offsets = blur(raw, 9, 2)
    let maxPos = 0
    let maxNeg = 0
    for (const v of offsets) {
      if (v > maxPos) maxPos = v
      if (-v > maxNeg) maxNeg = -v
    }
    const scale = Math.min(1, 3.2 / Math.max(maxPos, 0.001), 2.9 / Math.max(maxNeg, 0.001))
    offsets = offsets.map((v) => clamp(v * scale, -2.9, 3.2))
    this.offsets = blur(offsets, 3, 1)

    // Curvature of the displaced line, used for corner speeds and braking.
    const lineK = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const im = wrapIndex(i - 1, n)
      const ip = wrapIndex(i + 1, n)
      const pm = data.point(im, this.offsets[im], 0, new THREE.Vector3())
      const p0 = data.point(i, this.offsets[i], 0, new THREE.Vector3())
      const pp = data.point(ip, this.offsets[ip], 0, new THREE.Vector3())
      const y1 = Math.atan2(p0.x - pm.x, p0.z - pm.z)
      const y2 = Math.atan2(pp.x - p0.x, pp.z - p0.z)
      let da = y2 - y1
      while (da > Math.PI) da -= Math.PI * 2
      while (da < -Math.PI) da += Math.PI * 2
      lineK[i] = da / this.step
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
   * Build a per-sample speed target for one driver profile.
   * Corner speeds come from lateral acceleration; the backward pass adds
   * braking distance before each corner.
   */
  buildSpeedProfile(lateralG: number, brakeDecel: number, topSpeed: number, lineScale = 1): Float32Array {
    const n = this.count
    const data = this.data
    const speed = new Float32Array(n)
    const k = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      if (Math.abs(lineScale - 1) < 0.001) {
        k[i] = this.curvature[i]
      } else {
        const im = wrapIndex(i - 1, n)
        const ip = wrapIndex(i + 1, n)
        const pm = data.point(im, this.offsets[im] * lineScale, 0, new THREE.Vector3())
        const p0 = data.point(i, this.offsets[i] * lineScale, 0, new THREE.Vector3())
        const pp = data.point(ip, this.offsets[ip] * lineScale, 0, new THREE.Vector3())
        const y1 = Math.atan2(p0.x - pm.x, p0.z - pm.z)
        const y2 = Math.atan2(pp.x - p0.x, pp.z - p0.z)
        let da = y2 - y1
        while (da > Math.PI) da -= Math.PI * 2
        while (da < -Math.PI) da += Math.PI * 2
        k[i] = da / this.step
      }
    }
    if (Math.abs(lineScale - 1) >= 0.001) {
      const raw = k.slice()
      for (let i = 0; i < n; i++) k[i] = (raw[wrapIndex(i - 1, n)] + 2 * raw[i] + raw[wrapIndex(i + 1, n)]) / 4
    }
    for (let i = 0; i < n; i++) {
      const kAbs = Math.max(Math.abs(k[i]), 0.0006)
      speed[i] = Math.min(topSpeed, Math.sqrt(lateralG / kAbs))
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = speed[(i + 1) % n]
        const limit = Math.sqrt(next * next + 2 * brakeDecel * this.step)
        if (speed[i] > limit) speed[i] = limit
      }
    }
    return speed
  }
}
