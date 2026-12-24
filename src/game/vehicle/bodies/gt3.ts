import * as THREE from 'three'
import { curveValue, extrudePlan, extrudeSide, roundedPlate, type Key } from '../CarGeometry'
import {
  addDiffuser,
  addExhaustTips,
  addLoftedHull,
  archCurve,
  clampLod,
  hullWidthAt,
  topStripeGeometry,
  type Arch,
  type CanopySpec,
  type HullSpec,
} from './kit'
import { curvedSideSkirts, flushSideIntake, glasshouse, lampPod, louvres, mirror, offsetKeys, paintPillars } from './gt'
import type { BodyContext, Vec3 } from './types'

// ---------------------------------------------------------------------------
// GT3 / GT2 coupe body. Wide-body mid-engine silhouette: long low nose, tight
// wheel arches under flat-topped fenders, cab-rearward glasshouse with flying
// buttresses, flush side intakes and a swan-neck rear wing. Only the wheel
// centres (x +/-0.78, z 1.22 / -1.18) and the shared chassis footprint are used.
// ---------------------------------------------------------------------------

const Z_FRONT = 2.08
const Z_REAR = -2.1

/** Half width along the car: wide arches, waisted doors, tapered nose and tail. */
const WIDTH: readonly Key[] = [
  [-2.1, 0.7], [-2.06, 0.79], [-1.95, 0.87], [-1.75, 0.93], [-1.5, 0.968], [-1.3, 0.978],
  [-1.18, 0.978], [-1.0, 0.965], [-0.82, 0.94], [-0.55, 0.9], [-0.25, 0.878], [0, 0.872],
  [0.3, 0.878], [0.6, 0.895], [0.85, 0.925], [1.05, 0.945], [1.22, 0.955], [1.38, 0.948],
  [1.55, 0.92], [1.72, 0.88], [1.88, 0.8], [2.0, 0.7], [2.08, 0.58],
]

/** Shoulder / fender crown height: hood sits just below the front fenders. */
const SHOULDER: readonly Key[] = [
  [-2.1, 0.27], [-2.04, 0.325], [-1.94, 0.378], [-1.75, 0.405], [-1.5, 0.415], [-1.3, 0.42],
  [-1.15, 0.42], [-1.0, 0.405], [-0.85, 0.375], [-0.62, 0.33], [-0.35, 0.3], [-0.05, 0.285],
  [0.25, 0.29], [0.55, 0.305], [0.82, 0.335], [1.02, 0.36], [1.22, 0.37], [1.4, 0.36],
  [1.58, 0.315], [1.75, 0.25], [1.9, 0.165], [2.0, 0.09], [2.08, 0.03],
]

/** Centre hood, cowl, engine deck and tail height. */
const CENTER: readonly Key[] = [
  [-2.1, 0.215], [-2.0, 0.29], [-1.82, 0.34], [-1.5, 0.355], [-1.2, 0.345], [-0.9, 0.325],
  [-0.62, 0.305], [-0.35, 0.295], [0, 0.29], [0.4, 0.295], [0.7, 0.3], [1.0, 0.3],
  [1.3, 0.285], [1.6, 0.215], [1.85, 0.105], [2.02, 0.02], [2.08, -0.045],
]

/** Lower body edge before the wheel arches cut in. */
const LOWER: readonly Key[] = [
  [-2.1, -0.21], [-2.04, -0.25], [-1.92, -0.31], [-1.75, -0.335], [-1.0, -0.345], [0, -0.345],
  [1.0, -0.345], [1.66, -0.345], [1.86, -0.35], [2.0, -0.33], [2.08, -0.29],
]

/** Tight arches: the tyre fills the opening with a 4-6 cm gap. */
const ARCH_F: Arch = { z: 1.22, r: 0.37 }
const ARCH_R: Arch = { z: -1.18, r: 0.385 }

const HULL: HullSpec = {
  zFront: Z_FRONT,
  zRear: Z_REAR,
  width: WIDTH,
  fender: SHOULDER,
  center: CENTER,
  lower: LOWER,
  arches: [ARCH_F, ARCH_R],
}

/** Cross-section ring: near-vertical flanks, crisp shoulders, flat hood / deck. */
function ring(z: number): Array<[number, number]> {
  const w = Math.max(0.2, curveValue(WIDTH, z))
  let yL = curveValue(LOWER, z)
  for (const a of [ARCH_F, ARCH_R]) yL = Math.max(yL, archCurve(z, a))
  const yC = curveValue(CENTER, z)
  const yF = Math.max(curveValue(SHOULDER, z), yC + 0.025, yL + 0.05)
  const h = yF - yL
  const yd = yF - yC
  const left: Array<[number, number]> = [
    [0.885 * w, yL],
    [0.955 * w, yL + 0.09 * h],
    [0.988 * w, yL + 0.34 * h],
    [w, yL + 0.62 * h],
    [0.992 * w, yL + 0.84 * h],
    [0.955 * w, yF - 0.02],
    [0.86 * w, yF],
    [0.76 * w, yF - Math.max(0.2 * yd, 0.008)],
    [0.58 * w, yC + 0.26 * yd],
    [0.36 * w, yC + 0.1 * yd],
    [0.16 * w, yC + 0.025 * yd],
    [0, yC],
  ]
  const out = left.slice()
  for (let i = left.length - 2; i >= 0; i--) out.push([-left[i][0], left[i][1]])
  return out
}

const CANOPY: CanopySpec = {
  z0: -0.9,
  z1: 0.68,
  width: [
    [-0.9, 0.26], [-0.76, 0.48], [-0.55, 0.62], [-0.25, 0.7], [0.1, 0.725], [0.36, 0.71],
    [0.55, 0.69], [0.68, 0.64],
  ],
  top: [
    [-0.9, 0.37], [-0.76, 0.46], [-0.56, 0.54], [-0.32, 0.595], [-0.06, 0.625], [0.18, 0.635],
    [0.36, 0.615], [0.5, 0.56], [0.6, 0.47], [0.68, 0.34],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildAureliaRs(ctx: BodyContext): void {
  buildShell(ctx)
  buildFront(ctx)
  buildCabin(ctx)
  buildWing(ctx)
  buildRear(ctx)
  buildSides(ctx)
}

// ---------------------------------------------------------------- shell
function buildShell(ctx: BodyContext): void {
  addLoftedHull(ctx, {
    hull: HULL,
    ringFor: ring,
    tray: { width: 1.4, length: 3.44, y: -0.33 },
    lip: { radius: 0.02, stations: [22, 14, 8], samples: [14, 10, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats

  // Carbon splitter tucked under the bumper, with end fences and dive planes.
  ctx.add(
    extrudePlan(
      [
        [-0.86, 1.56], [-0.925, 1.84], [-0.86, 2.07], [-0.64, 2.16], [0.64, 2.16],
        [0.86, 2.07], [0.925, 1.84], [0.86, 1.56], [0.68, 1.5], [-0.68, 1.5],
      ],
      0.028,
      0.008,
    ),
    mats.carbon,
    0,
    -0.335,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.016, 0.085, 0.26), mats.carbon, side * 0.875, -0.295, 1.93, 0, 0, 0, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.013, 0.15), mats.carbon, side * 0.85, -0.2, 1.985, 0.2, side * 0.3, side * 0.18)
  }

  // Central intake: dark recess with slats and a slim V accent blade.
  const grillY = -0.078
  const grillZ = 2.076
  ctx.add(roundedPlate(0.8, 0.18, 0.06, 0.05, 0.008), mats.matte, 0, grillY, grillZ)
  if (ctx.detailed) {
    for (const y of [-0.128, -0.078, -0.028]) {
      ctx.add(new THREE.BoxGeometry(0.72, 0.016, 0.024), mats.carbon, 0, y, grillZ + 0.03, 0, 0, 0, 1, false)
    }
  }
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.17, 0.026, 0.028), mats.accent, side * 0.046, grillY, grillZ + 0.032, 0, 0, side * 0.55, 1, false)
  }
  ctx.add(roundedPlate(0.84, 0.022, 0.06, 0.011, 0.004), mats.accentAlt, 0, grillY + 0.098, grillZ + 0.006, 0, 0, 0, 1, false)

  // Corner intakes, vertical DRL blades and wedge headlamps.
  for (const side of [-1, 1] as const) {
    ctx.add(roundedPlate(0.27, 0.155, 0.055, 0.045, 0.008), mats.matte, side * 0.62, -0.08, 2.045, 0, side * 0.34, 0)
    if (ctx.detailed) {
      ctx.add(new THREE.BoxGeometry(0.016, 0.125, 0.05), mats.carbon, side * 0.665, -0.08, 2.062, 0, side * 0.34, 0, 1, false)
      ctx.add(new THREE.BoxGeometry(0.016, 0.125, 0.05), mats.carbon, side * 0.57, -0.08, 2.082, 0, side * 0.34, 0, 1, false)
    }
    ctx.add(new THREE.BoxGeometry(0.02, 0.12, 0.03), mats.drl, side * 0.73, -0.075, 2.0, 0.1, side * 0.42, side * 0.14, 1, false)

    lampPod(ctx, {
      x: side * 0.6,
      y: 0.18,
      z: 1.84,
      rx: -0.3,
      ry: side * 0.5,
      rz: side * 0.14,
      housingMat: 'matte',
      housing: { w: 0.4, h: 0.13, depth: 0.07, corner: 0.045 },
      lens: { w: 0.37, h: 0.1, depth: 0.03, corner: 0.035, lift: 0.03 },
      glow: { w: 0.34, h: 0.072, depth: 0.016, corner: 0.026, lift: 0.042, dx: -side * 0.01 },
      drl: { w: 0.31, thick: 0.02, depth: 0.014, y: 0.042, z: 0.05, rz: side * 0.06 },
      marker: { w: 0.1, thick: 0.015, depth: 0.014, x: -side * 0.1, y: -0.036, z: 0.05, rz: side * 0.5 },
      projectors: [
        { x: side * 0.06, y: -0.002, z: 0.048, r: 0.03 },
        { x: side * 0.14, y: -0.002, z: 0.043, r: 0.03 },
      ],
    })

    // Carbon hood extractor over each front wheel.
    louvres(ctx, side * 0.28, curveValue(CENTER, 1.16) + 0.024, 1.16, 0.26, 0.44, 5, 0.1)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  // Wide painted roof panel with a framed windscreen and side glass.
  glasshouse(ctx, CANOPY, { z0: -0.7, z1: 0.28, inset: 0.8, lift: 0.014 }, { pillars: false })

  // Thick body-colour A-pillars framing the windscreen.
  paintPillars(ctx, CANOPY, { zFront: 0.675, span: 0.34, radius: 0.032 })

  // Wide body-colour C-pillars sweeping from the roof down to the rear haunches.
  const buttress: Array<[number, number]> = [
    [-0.64, 0.58], [-0.8, 0.54], [-1.02, 0.475], [-1.28, 0.42], [-1.5, 0.39],
    [-1.5, 0.335], [-1.2, 0.34], [-0.86, 0.35], [-0.66, 0.43],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.17, 0.016), mats.paint, side * 0.53, 0, 0)
  }

  // Hood stripe and roof stripe in the fixed accent colour.
  ctx.add(topStripeGeometry(CENTER, 0.72, 2.03, [[0.72, 0.22], [1.3, 0.17], [2.0, 0.085]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.68, 0.24, [[-0.66, 0.11], [0.36, 0.09]], 0.016, 16), mats.accent)

  for (const side of [-1, 1] as const) {
    // Window belt trim and door mirror.
    const pts: Vec3[] = []
    for (const z of [0.66, 0.48, 0.22, -0.06, -0.34, -0.58, -0.82, -0.9]) {
      pts.push([side * (curveValue(CANOPY.width, z) + 0.008), curveValue(CANOPY.base, z) + 0.01, z])
    }
    ctx.tube(pts, 0.013, mats.matte, 5, clampLod(ctx.lod, 20, 14, 8))
    mirror(ctx, side, 0.95, 0.345, 0.48, true, 0.9)
  }

  // Windscreen wiper resting at the base of the glass.
  ctx.beam(
    [-0.5, curveValue(CANOPY.base, 0.64) + 0.04, 0.645],
    [0.08, curveValue(CANOPY.base, 0.58) + 0.055, 0.585],
    0.012,
    mats.carbon,
    0.022,
  )
}

// ---------------------------------------------------------------- wing
function buildWing(ctx: BodyContext): void {
  const mats = ctx.mats
  // Twin-element rear wing sitting just above roof height.
  ctx.add(
    extrudeSide([[-1.88, 0.62], [-1.91, 0.67], [-2.12, 0.73], [-2.18, 0.725], [-2.16, 0.7], [-1.96, 0.645]], 1.8, 0.01),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.08, 0.745], [-2.105, 0.775], [-2.25, 0.805], [-2.29, 0.795], [-2.27, 0.775], [-2.14, 0.755]], 1.8, 0.008),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    // Endplate with a livery band and race number.
    ctx.add(
      extrudeSide([[-1.84, 0.44], [-1.86, 0.8], [-2.22, 0.855], [-2.34, 0.8], [-2.34, 0.48], [-2.12, 0.4], [-1.92, 0.4]], 0.026, 0.006),
      mats.carbon,
      side * 0.905,
      0,
      0,
    )
    ctx.add(roundedPlate(0.42, 0.065, 0.022, 0.025, 0.006), mats.accent, side * 0.925, 0.755, -2.06, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.926, 0.6, -2.04, (side * Math.PI) / 2, 0.1)

    // Swan-neck pylon rising from the engine deck over the wing.
    ctx.tube(
      [
        [side * 0.3, 0.36, -1.62],
        [side * 0.3, 0.5, -1.78],
        [side * 0.3, 0.63, -1.9],
        [side * 0.3, 0.695, -1.99],
      ],
      0.023,
      mats.carbon,
      clampLod(ctx.lod, 8, 6, 4),
      clampLod(ctx.lod, 18, 12, 6),
    )
    ctx.add(roundedPlate(0.14, 0.2, 0.024, 0.03, 0.005), mats.carbon, side * 0.3, 0.375, -1.63, -Math.PI / 2 + 0.16, 0, 0, 1, false)
  }
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  // Engine-cover louvres between the rear haunches.
  louvres(ctx, 0, curveValue(CENTER, -1.2) + 0.02, -1.2, 0.5, 0.42, 6, -0.32)

  // Body-colour ducktail lip above the fascia.
  ctx.add(
    extrudeSide([[-1.94, 0.335], [-2.02, 0.37], [-2.17, 0.382], [-2.185, 0.356], [-2.03, 0.338], [-1.94, 0.315]], 1.56, 0.01),
    mats.paint,
    0,
    0,
    0,
  )

  // Dark mesh insert in the body-colour bumper, with a slim light blade across it.
  ctx.add(roundedPlate(1.1, 0.22, 0.04, 0.045, 0.006), mats.matte, 0, 0.235, -2.092, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.4, 0.075, 0.03, 0.03, 0.006), mats.matte, 0, 0.35, -2.086, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.3, 0.032, 0.02), mats.tail, 0, 0.35, -2.11, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.14, 0.03, 0.02), mats.tail, side * 0.72, 0.357, -2.106, 0, 0, side * 0.14, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.8, 0.365, -2.096, 0, 0, side * 0.14, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.285, 0.255]) {
      ctx.add(new THREE.BoxGeometry(0.62, 0.016, 0.02), mats.carbon, 0, y, -2.116, 0, 0, 0, 1, false)
    }
  }
  // Dark lower bumper / diffuser zone so the tail reads as aero, not bodywork.
  ctx.add(roundedPlate(1.3, 0.22, 0.03, 0.05, 0.006), mats.matte, 0, 0.02, -2.088, 0, Math.PI, 0)

  addDiffuser(ctx, { width: 1.58, y: -0.3, z: -1.99, length: 0.4, strakes: 6, tilt: 0.3, finDepth: 0.15 })
  addExhaustTips(ctx, ctx.exhausts, 0.055, 0.17)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats

  // Carbon side skirt tucked against the sill, with two accent bars.
  curvedSideSkirts(ctx, HULL, { y: -0.34, bars: { z: [0.2, -0.36], y: -0.305, h: 0.042, len: 0.46, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Flush side intake ahead of the rear wheel: recess, scoop lip, lower blade.
    flushSideIntake(ctx, HULL, side, {
      z: -0.46,
      panel: { y: 0.15, w: 0.48, h: 0.16, depth: 0.035, corner: 0.055 },
      lip: { y: 0.245, w: 0.52, h: 0.05, depth: 0.036, corner: 0.022, dz: 0.02 },
      blade: { y: 0.07, w: 0.44, h: 0.026, depth: 0.04, corner: 0.013, dz: -0.01, out: 0.008 },
      vanes: (c, x, dir, rotY, z) => {
        if (!c.detailed) return
        c.add(roundedPlate(0.44, 0.02, 0.036, 0.01, 0.004), c.mats.carbon, x + dir * 0.01, 0.185, z, 0, rotY, 0.12, 1, false)
      },
    })

    const rotY = (side * Math.PI) / 2
    // Three carbon gill slots behind the front wheel arch.
    for (const z of [0.72, 0.65, 0.58]) {
      ctx.add(roundedPlate(0.15, 0.032, 0.022, 0.012, 0.004), mats.matte, side * (hullWidthAt(HULL, z) * 0.994 + 0.004), 0.15, z, 0, rotY, -0.32, 1, false)
    }

    // Door roundel and rear-quarter fuel filler (left side only).
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.04) * 0.998 + 0.008), -0.025, 0.04, rotY, 0.16)
    if (side === 1) {
      const zf = -0.94
      const xf = hullWidthAt(HULL, zf) * 0.998 + 0.004
      ctx.add(new THREE.CircleGeometry(0.05, 20), mats.machined, xf, 0.235, zf, 0, Math.PI / 2, 0, 1, false)
      ctx.add(new THREE.CircleGeometry(0.035, 16), mats.matte, xf + 0.002, 0.235, zf, 0, Math.PI / 2, 0, 1, false)
    }
  }
}
