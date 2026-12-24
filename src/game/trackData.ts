import * as THREE from 'three'

/** Control points of the closed circuit, in world meters: [x, z]. */
export const TRACK_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-60, -95],
  [-20, -95],
  [20, -95],
  [60, -95],
  [88, -92],
  [110, -80],
  [122, -58],
  [127, -28],
  [124, 4],
  [114, 34],
  [106, 58],
  [108, 74],
  [117, 88],
  [126, 102],
  [124, 116],
  [112, 124],
  [94, 121],
  [76, 110],
  [58, 98],
  [38, 94],
  [18, 104],
  [-2, 118],
  [-32, 113],
  [-55, 96],
  [-60, 74],
  [-48, 56],
  [-28, 52],
  [-11, 40],
  [-11, 22],
  [-28, 11],
  [-55, 12],
  [-80, 3],
  [-95, -18],
  [-92, -45],
  [-101, -68],
  [-97, -88],
  [-80, -95],
]

export const TRACK_HALF_WIDTH = 6.2
export const TRACK_SAMPLES = 760

/** Precomputed centerline data for the circuit. */
export class TrackData {
  readonly points: THREE.Vector3[] = []
  readonly tangents: THREE.Vector3[] = []
  /** Unit vector pointing to the left of the driving direction. */
  readonly lefts: THREE.Vector3[] = []
  readonly distances: number[] = []
  /** Signed curvature in rad/m. Positive means the track turns left. */
  readonly curvature: number[] = []
  readonly totalLength: number
  readonly count: number
  readonly bounds = new THREE.Box2()

  constructor() {
    const curve = new THREE.CatmullRomCurve3(
      TRACK_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal',
    )
    const pts = curve.getSpacedPoints(TRACK_SAMPLES)
    // getSpacedPoints returns count + 1 points where the last equals the first.
    this.count = TRACK_SAMPLES
    let dist = 0
    const min = new THREE.Vector2(Infinity, Infinity)
    const max = new THREE.Vector2(-Infinity, -Infinity)

    for (let i = 0; i < this.count; i++) {
      const p = pts[i].clone()
      p.y = 0
      this.points.push(p)
      if (i > 0) dist += p.distanceTo(this.points[i - 1])
      this.distances.push(dist)
      min.x = Math.min(min.x, p.x)
      min.y = Math.min(min.y, p.z)
      max.x = Math.max(max.x, p.x)
      max.y = Math.max(max.y, p.z)
    }
    this.bounds.set(min, max)
    this.totalLength = dist + this.points[0].distanceTo(this.points[this.count - 1])

    for (let i = 0; i < this.count; i++) {
      const prev = this.points[(i - 1 + this.count) % this.count]
      const next = this.points[(i + 1) % this.count]
      const t = new THREE.Vector3().subVectors(next, prev)
      t.y = 0
      t.normalize()
      this.tangents.push(t)
      // Left of travel direction (up = +Y): left = up x tangent.
      this.lefts.push(new THREE.Vector3(0, 1, 0).cross(t).normalize())
    }

    for (let i = 0; i < this.count; i++) {
      const t0 = this.tangents[(i - 1 + this.count) % this.count]
      const t1 = this.tangents[(i + 1) % this.count]
      const a0 = Math.atan2(t0.x, t0.z)
      let da = Math.atan2(t1.x, t1.z) - a0
      while (da > Math.PI) da -= Math.PI * 2
      while (da < -Math.PI) da += Math.PI * 2
      const prevD = this.distances[(i - 1 + this.count) % this.count]
      const nextD = i === this.count - 1 ? this.totalLength : this.distances[i + 1]
      const d0 = i === 0 ? prevD - this.totalLength : prevD
      const ds = Math.max(nextD - d0, 0.001)
      this.curvature.push(da / ds)
    }
    // Lightly smooth curvature to avoid one-sample spikes.
    const raw = this.curvature.slice()
    for (let i = 0; i < this.count; i++) {
      let sum = 0
      for (let k = -2; k <= 2; k++) sum += raw[(i + k + this.count) % this.count]
      this.curvature[i] = sum / 5
    }
  }

  /** World position on the centerline plus a lateral offset (positive = left). */
  point(i: number, offset = 0, y = 0, target = new THREE.Vector3()): THREE.Vector3 {
    const idx = ((i % this.count) + this.count) % this.count
    const p = this.points[idx]
    const l = this.lefts[idx]
    return target.set(p.x + l.x * offset, y, p.z + l.z * offset)
  }

  /** Signed yaw (radians) of the driving direction at a sample. */
  yawAt(i: number): number {
    const idx = ((i % this.count) + this.count) % this.count
    const t = this.tangents[idx]
    return Math.atan2(t.x, t.z)
  }

  /** Find the nearest sample index to a world position, searching near a hint. */
  nearestIndex(x: number, z: number, hint = -1): number {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return hint >= 0 ? hint % this.count : 0
    const n = this.count
    let best = 0
    let bestD = Infinity
    if (hint >= 0) {
      const h = ((Math.trunc(hint) % n) + n) % n
      for (let k = -70; k <= 70; k++) {
        const i = (h + k + n) % n
        const p = this.points[i]
        const dx = p.x - x
        const dz = p.z - z
        const d = dx * dx + dz * dz
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
      // Normal driving stays close to the hinted part of the track. If the car
      // is far from it (teleport, tunnel jump, bad push), search the whole lap.
      if (bestD <= 1600) return best
      bestD = Infinity
    }
    for (let i = 0; i < n; i++) {
      const p = this.points[i]
      const dx = p.x - x
      const dz = p.z - z
      const d = dx * dx + dz * dz
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    return best
  }
}
