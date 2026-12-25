import * as THREE from 'three'

export type TrackLayoutId = 'technical-gp' | 'high-speed-gp' | 'street' | 'national-gp' | 'endurance'

/** Environment ids that are mapped to a circuit layout. */
export type LayoutEnvironmentId = 'coastal' | 'neon' | 'desert' | 'mountain' | 'tropical'

export interface TrackLayoutDefinition {
  id: TrackLayoutId
  /** Display name of the road layout. */
  name: string
  short: string
  /** One-line description of the driving character. */
  character: string
  /** Control points of the closed circuit, in world meters: [x, z]. */
  points: ReadonlyArray<readonly [number, number]>
  /** Half road width in meters. */
  halfWidth: number
  /** Extra distance from the road edge to the barrier line in meters. */
  barrierExtra: number
  /** Expert AI look-ahead base along the racing line (m). Longer look cuts corners more. */
  aiLook: number
  /** Chain-link fence on top of the barriers. */
  fence: boolean
  /** Plain concrete barrier faces instead of sponsor panels (street circuit). */
  concreteBarriers: boolean
  /** Sample indices where the mountain tunnel portals sit. */
  tunnels?: readonly number[]
}

/** Control points of the original circuit, now the Technical GP layout. */
export const TRACK_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-60, -95], [-20, -95], [20, -95], [60, -95], [88, -92], [110, -80], [122, -58], [127, -28], [124, 4],
  [114, 34], [106, 58], [108, 74], [117, 88], [126, 102], [124, 116], [112, 124], [94, 121], [76, 110],
  [58, 98], [38, 94], [18, 104], [-2, 118], [-32, 113], [-55, 96], [-60, 74], [-48, 56], [-28, 52],
  [-11, 40], [-11, 22], [-28, 11], [-55, 12], [-80, 3], [-95, -18], [-92, -45], [-101, -68], [-97, -88], [-80, -95],
]

export const TRACK_HALF_WIDTH = 6.2
export const TRACK_SAMPLES = 760

/** Default tunnel portal sample indices (used by the Technical GP layout). */
export const DEFAULT_TUNNEL_INDICES: readonly number[] = [170, 565]

const TECHNICAL_POINTS: ReadonlyArray<readonly [number, number]> = TRACK_POINTS

const HIGH_SPEED_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-81, -175], [-40, -175], [3, -175], [46, -175], [86, -175], [113, -174], [140, -170], [165, -161], [184, -146], [197, -127], [204, -105], [205, -89],
  [208, -59], [209, -24],
  [213, 11], [224, 38], [230, 65], [221, 92], [208, 111], [203, 135],
  [197, 157], [185, 178], [165, 196], [140, 208], [116, 213],
  [84, 219], [49, 221], [11, 224], [-27, 227], [-65, 230], [-105, 230], [-140, 230], [-173, 230],
  [-181, 228], [-190, 223], [-198, 213], [-202, 203], [-202, 192],
  [-204, 157], [-204, 116], [-204, 76], [-204, 32], [-204, -11], [-204, -54], [-204, -97], [-202, -124], [-202, -143],
  [-201, -154], [-196, -163], [-188, -171], [-178, -174], [-170, -175],
  [-146, -175], [-113, -175], [-86, -175],
]

const STREET_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-34, -157], [0, -157], [34, -157], [65, -155], [87, -146], [101, -128], [103, -105], [103, -76], [103, -49],
  [101, -27], [90, -11], [69, 0], [47, 4], [31, 7], [18, 16], [11, 31], [9, 54], [9, 72], [-2, 85], [-20, 94],
  [-47, 96], [-76, 96],
  [-99, 94], [-114, 105], [-132, 105], [-148, 94], [-161, 92], [-181, 90],
  [-199, 87], [-215, 76], [-226, 58], [-231, 38],
  [-233, 11], [-233, -16], [-233, -45], [-233, -74], [-233, -101], [-233, -119],
  [-231, -137], [-222, -150], [-206, -157], [-188, -159],
  [-164, -159], [-137, -159], [-110, -159], [-81, -159], [-56, -159],
]

const NATIONAL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0, -121], [37, -120], [74, -115],
  [113, -106], [147, -90], [175, -67], [193, -37],
  [202, -2], [200, 32],
  [200, 62], [189, 94], [195, 126],
  [186, 150], [166, 168], [136, 179], [99, 182],
  [70, 180], [42, 192], [10, 198], [-22, 188], [-52, 174],
  [-83, 164], [-113, 145], [-138, 117], [-154, 87], [-163, 53], [-166, 18],
  [-161, -14], [-147, -39], [-152, -67],
  [-172, -80], [-198, -92], [-214, -113], [-207, -136],
  [-186, -147], [-159, -145], [-131, -129], [-103, -122], [-71, -121], [-37, -121],
]

const ENDURANCE_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-57, -227], [-11, -227], [37, -227], [85, -227], [125, -224],
  [170, -214], [210, -193], [241, -159], [260, -116],
  [264, -68], [264, -14],
  [264, 20], [281, 54], [270, 88], [256, 116], [270, 148], [264, 182],
  [250, 199], [224, 219], [187, 236], [142, 244],
  [97, 247], [40, 250],
  [3, 241], [-23, 224], [-37, 199],
  [-43, 162], [-45, 133],
  [-57, 111], [-82, 99],
  [-116, 94],
  [-142, 91], [-159, 77], [-168, 54],
  [-170, 23], [-173, -9],
  [-193, -28], [-219, -37],
  [-241, -40],
  [-258, -54], [-267, -77],
  [-267, -108], [-253, -131], [-258, -159], [-275, -182],
  [-275, -202], [-261, -219], [-239, -227], [-213, -230],
  [-185, -227], [-153, -227], [-119, -227], [-91, -227],
]

export const TRACK_LAYOUT_LIST: ReadonlyArray<TrackLayoutDefinition> = [
  {
    id: 'technical-gp',
    name: 'TECHNICAL GP',
    short: 'TECHNICAL',
    character: 'Tight corners, heavy braking zones and precision corner combinations.',
    points: TECHNICAL_POINTS,
    halfWidth: 6.2,
    barrierExtra: 2.7,
    aiLook: 18,
    fence: true,
    concreteBarriers: false,
    tunnels: DEFAULT_TUNNEL_INDICES,
  },
  {
    id: 'high-speed-gp',
    name: 'HIGH-SPEED GP',
    short: 'HIGH SPEED',
    character: 'Long straights, fast sweepers and two hard braking corners.',
    points: HIGH_SPEED_POINTS,
    halfWidth: 7.0,
    barrierExtra: 3.0,
    aiLook: 10,
    fence: true,
    concreteBarriers: false,
  },
  {
    id: 'street',
    name: 'STREET CIRCUIT',
    short: 'STREET',
    character: 'Narrow road, close concrete walls, sharp corners and a tight chicane.',
    points: STREET_POINTS,
    halfWidth: 5.0,
    barrierExtra: 1.6,
    aiLook: 9,
    fence: false,
    concreteBarriers: true,
  },
  {
    id: 'national-gp',
    name: 'NATIONAL GP',
    short: 'NATIONAL',
    character: 'Flowing medium and high-speed corners with varied linked sequences.',
    points: NATIONAL_POINTS,
    halfWidth: 6.4,
    barrierExtra: 2.8,
    aiLook: 9,
    fence: true,
    concreteBarriers: false,
  },
  {
    id: 'endurance',
    name: 'ENDURANCE CIRCUIT',
    short: 'ENDURANCE',
    character: 'Long lap with a fast outer loop and a technical infield sector.',
    points: ENDURANCE_POINTS,
    halfWidth: 6.8,
    barrierExtra: 2.9,
    aiLook: 9,
    fence: true,
    concreteBarriers: false,
  },
]

export const TRACK_LAYOUTS: Readonly<Record<TrackLayoutId, TrackLayoutDefinition>> = {
  'technical-gp': TRACK_LAYOUT_LIST[0],
  'high-speed-gp': TRACK_LAYOUT_LIST[1],
  street: TRACK_LAYOUT_LIST[2],
  'national-gp': TRACK_LAYOUT_LIST[3],
  endurance: TRACK_LAYOUT_LIST[4],
}

export const DEFAULT_LAYOUT_ID: TrackLayoutId = 'technical-gp'

/** Each venue uses one circuit layout that matches its character. */
export const ENVIRONMENT_LAYOUT: Readonly<Record<LayoutEnvironmentId, TrackLayoutId>> = {
  coastal: 'high-speed-gp',
  neon: 'street',
  desert: 'national-gp',
  mountain: 'technical-gp',
  tropical: 'endurance',
}

export function isTrackLayoutId(value: unknown): value is TrackLayoutId {
  return typeof value === 'string' && value in TRACK_LAYOUTS
}

export function getTrackLayout(id: string | null | undefined): TrackLayoutDefinition {
  return isTrackLayoutId(id) ? TRACK_LAYOUTS[id] : TRACK_LAYOUTS[DEFAULT_LAYOUT_ID]
}

export function layoutForEnvironment(envId: string | null | undefined): TrackLayoutId {
  if (envId && envId in ENVIRONMENT_LAYOUT) return ENVIRONMENT_LAYOUT[envId as LayoutEnvironmentId]
  return DEFAULT_LAYOUT_ID
}

/** Precomputed centerline data for one circuit layout. */
export class TrackData {
  readonly layoutId: TrackLayoutId
  readonly layout: TrackLayoutDefinition
  readonly halfWidth: number
  readonly barrierOffset: number
  readonly barrierHeight: number
  readonly fence: boolean
  readonly concreteBarriers: boolean
  readonly tunnelIndices: readonly number[]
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

  constructor(layoutId: TrackLayoutId = DEFAULT_LAYOUT_ID) {
    const layout = TRACK_LAYOUTS[layoutId] ?? TRACK_LAYOUTS[DEFAULT_LAYOUT_ID]
    this.layoutId = layout.id
    this.layout = layout
    this.halfWidth = layout.halfWidth
    this.barrierOffset = layout.halfWidth + layout.barrierExtra
    this.barrierHeight = layout.concreteBarriers ? 1.5 : 1.05
    this.fence = layout.fence
    this.concreteBarriers = layout.concreteBarriers
    this.tunnelIndices = layout.tunnels ?? DEFAULT_TUNNEL_INDICES

    const curve = new THREE.CatmullRomCurve3(
      layout.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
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

const layoutDataCache = new Map<TrackLayoutId, TrackData>()

/** Shared TrackData for a layout, built once and reused for previews and timing. */
export function getTrackData(layoutId: string | null | undefined): TrackData {
  const layout = getTrackLayout(layoutId)
  const hit = layoutDataCache.get(layout.id)
  if (hit) return hit
  const data = new TrackData(layout.id)
  layoutDataCache.set(layout.id, data)
  return data
}
