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
import { curvedSideSkirts, flushSideIntake, glasshouse, lampPod, louvres, mirror, offsetKeys, paintPillars, roofScoop } from './gt'
import type { BodyContext, Vec3 } from './types'

// ---------------------------------------------------------------------------
// Sovereign S: flagship mid-engine hyper-GT in the GT3 style. Longer, lower and
// wider than the Aurelia RS, with a teardrop canopy, roof air scoop, flying
// buttresses, deep side intakes and a swan-neck wing with gold endplate bands.
// Uses the shared wheel centres (x +/-0.78, z 1.22 / -1.18) only.
// ---------------------------------------------------------------------------

const Z_FRONT = 2.12
const Z_REAR = -2.12

const WIDTH: readonly Key[] = [
  [-2.12, 0.72], [-2.07, 0.81], [-1.96, 0.885], [-1.76, 0.94], [-1.5, 0.972], [-1.3, 0.985],
  [-1.18, 0.985], [-1.0, 0.972], [-0.82, 0.945], [-0.55, 0.905], [-0.25, 0.882], [0, 0.875],
  [0.3, 0.882], [0.6, 0.9], [0.85, 0.93], [1.05, 0.95], [1.22, 0.962], [1.38, 0.955],
  [1.55, 0.928], [1.72, 0.885], [1.9, 0.8], [2.04, 0.69], [2.12, 0.56],
]

const SHOULDER: readonly Key[] = [
  [-2.12, 0.26], [-2.06, 0.31], [-1.96, 0.36], [-1.75, 0.39], [-1.5, 0.4], [-1.3, 0.405],
  [-1.15, 0.405], [-1.0, 0.39], [-0.85, 0.36], [-0.62, 0.315], [-0.35, 0.285], [-0.05, 0.27],
  [0.25, 0.272], [0.55, 0.29], [0.82, 0.32], [1.02, 0.345], [1.22, 0.355], [1.4, 0.345],
  [1.58, 0.3], [1.76, 0.235], [1.92, 0.155], [2.04, 0.085], [2.12, 0.025],
]

const CENTER: readonly Key[] = [
  [-2.12, 0.2], [-2.02, 0.275], [-1.84, 0.325], [-1.5, 0.335], [-1.2, 0.325], [-0.9, 0.305],
  [-0.62, 0.285], [-0.35, 0.272], [0, 0.265], [0.4, 0.27], [0.7, 0.275], [1.0, 0.275],
  [1.32, 0.26], [1.62, 0.195], [1.88, 0.09], [2.05, 0.01], [2.12, -0.055],
]

const LOWER: readonly Key[] = [
  [-2.12, -0.2], [-2.05, -0.25], [-1.93, -0.31], [-1.75, -0.335], [-1.0, -0.345], [0, -0.345],
  [1.0, -0.345], [1.66, -0.345], [1.86, -0.35], [2.03, -0.33], [2.12, -0.28],
]

const ARCH_F: Arch = { z: 1.22, r: 0.365 }
const ARCH_R: Arch = { z: -1.18, r: 0.38 }

const HULL: HullSpec = {
  zFront: Z_FRONT,
  zRear: Z_REAR,
  width: WIDTH,
  fender: SHOULDER,
  center: CENTER,
  lower: LOWER,
  arches: [ARCH_F, ARCH_R],
}

/** Cross-section ring: near-vertical flanks, rounded shoulders, scrolled hood. */
function ring(z: number): Array<[number, number]> {
  const w = Math.max(0.2, curveValue(WIDTH, z))
  let yL = curveValue(LOWER, z)
  for (const a of [ARCH_F, ARCH_R]) yL = Math.max(yL, archCurve(z, a))
  const yC = curveValue(CENTER, z)
  const yF = Math.max(curveValue(SHOULDER, z), yC + 0.025, yL + 0.05)
  const h = yF - yL
  const yd = yF - yC
  const left: Array<[number, number]> = [
    [0.88 * w, yL],
    [0.952 * w, yL + 0.09 * h],
    [0.987 * w, yL + 0.35 * h],
    [w, yL + 0.62 * h],
    [0.992 * w, yL + 0.84 * h],
    [0.952 * w, yF - 0.02],
    [0.855 * w, yF],
    [0.755 * w, yF - Math.max(0.22 * yd, 0.008)],
    [0.57 * w, yC + 0.26 * yd],
    [0.35 * w, yC + 0.1 * yd],
    [0.16 * w, yC + 0.025 * yd],
    [0, yC],
  ]
  const out = left.slice()
  for (let i = left.length - 2; i >= 0; i--) out.push([-left[i][0], left[i][1]])
  return out
}

const CANOPY: CanopySpec = {
  z0: -1.02,
  z1: 0.74,
  width: [
    [-1.02, 0.22], [-0.86, 0.42], [-0.62, 0.56], [-0.3, 0.66], [0.02, 0.7], [0.32, 0.69],
    [0.56, 0.655], [0.74, 0.58],
  ],
  top: [
    [-1.02, 0.34], [-0.86, 0.43], [-0.64, 0.52], [-0.38, 0.575], [-0.1, 0.6], [0.14, 0.605],
    [0.34, 0.585], [0.5, 0.53], [0.62, 0.44], [0.74, 0.31],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildSovereignS(ctx: BodyContext): void {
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
    tray: { width: 1.42, length: 3.48, y: -0.33 },
    lip: { radius: 0.02, stations: [22, 14, 8], samples: [14, 10, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats
  // Carbon splitter with end fences and dive planes.
  ctx.add(
    extrudePlan(
      [
        [-0.88, 1.58], [-0.95, 1.86], [-0.88, 2.1], [-0.64, 2.19], [0.64, 2.19],
        [0.88, 2.1], [0.95, 1.86], [0.88, 1.58], [0.68, 1.52], [-0.68, 1.52],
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
    ctx.add(new THREE.BoxGeometry(0.016, 0.085, 0.26), mats.carbon, side * 0.895, -0.295, 1.95, 0, 0, 0, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.013, 0.15), mats.carbon, side * 0.865, -0.2, 2.0, 0.2, side * 0.3, side * 0.18)
  }

  // Wide low grille with slats and a gold blade.
  const grillY = -0.085
  const grillZ = 2.112
  ctx.add(roundedPlate(0.92, 0.155, 0.06, 0.045, 0.008), mats.matte, 0, grillY, grillZ)
  if (ctx.detailed) {
    for (const y of [-0.13, -0.085, -0.04]) {
      ctx.add(new THREE.BoxGeometry(0.84, 0.014, 0.024), mats.carbon, 0, y, grillZ + 0.03, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(0.34, 0.03, 0.06, 0.014, 0.005), mats.accent, 0, grillY, grillZ + 0.032, 0, 0, 0, 1, false)
  ctx.add(roundedPlate(0.96, 0.022, 0.06, 0.011, 0.004), mats.accentAlt, 0, grillY + 0.085, grillZ + 0.004, 0, 0, 0, 1, false)

  // Corner intakes, vertical DRL blades and slim headlamps.
  for (const side of [-1, 1] as const) {
    ctx.add(roundedPlate(0.3, 0.17, 0.055, 0.05, 0.008), mats.matte, side * 0.65, -0.085, 2.085, 0, side * 0.34, 0)
    if (ctx.detailed) {
      ctx.add(new THREE.BoxGeometry(0.016, 0.135, 0.05), mats.carbon, side * 0.698, -0.085, 2.1, 0, side * 0.34, 0, 1, false)
      ctx.add(new THREE.BoxGeometry(0.016, 0.135, 0.05), mats.carbon, side * 0.6, -0.085, 2.122, 0, side * 0.34, 0, 1, false)
    }
    ctx.add(new THREE.BoxGeometry(0.02, 0.13, 0.03), mats.drl, side * 0.775, -0.08, 2.03, 0.1, side * 0.42, side * 0.14, 1, false)

    lampPod(ctx, {
      x: side * 0.64,
      y: 0.178,
      z: 1.86,
      rx: -0.32,
      ry: side * 0.52,
      rz: side * 0.12,
      housingMat: 'carbon',
      housing: { w: 0.44, h: 0.105, depth: 0.07, corner: 0.045 },
      lens: { w: 0.41, h: 0.08, depth: 0.03, corner: 0.035, lift: 0.03 },
      glow: { w: 0.38, h: 0.058, depth: 0.016, corner: 0.026, lift: 0.042, dx: -side * 0.01 },
      drl: { w: 0.35, thick: 0.016, depth: 0.014, y: 0.036, z: 0.05, rz: side * 0.05 },
      marker: { w: 0.09, thick: 0.014, depth: 0.014, x: -side * 0.12, y: -0.03, z: 0.05, rz: side * 0.5 },
      projectors: [
        { x: side * 0.07, y: -0.004, z: 0.048, r: 0.027 },
        { x: side * 0.15, y: -0.004, z: 0.043, r: 0.027 },
      ],
    })

    // Hood extractor and a fender-top vent over each front wheel.
    louvres(ctx, side * 0.27, curveValue(CENTER, 1.18) + 0.022, 1.18, 0.24, 0.42, 5, 0.1)
    louvres(ctx, side * 0.74, curveValue(SHOULDER, 1.22) - 0.002, 1.22, 0.2, 0.34, 4, 0.06)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  // Wide painted roof panel with framed windscreen and side glass.
  glasshouse(ctx, CANOPY, { z0: -0.8, z1: 0.34, inset: 0.8, lift: 0.014 }, { pillars: false })
  paintPillars(ctx, CANOPY, { zFront: 0.735, span: 0.34, radius: 0.032 })

  // Wide flying buttress from the roof to each rear haunch.
  const buttress: Array<[number, number]> = [
    [-0.7, 0.56], [-0.88, 0.52], [-1.12, 0.46], [-1.4, 0.4], [-1.64, 0.365],
    [-1.64, 0.315], [-1.34, 0.32], [-0.96, 0.33], [-0.72, 0.41],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.16, 0.016), mats.paint, side * 0.56, 0, 0)
    ctx.add(
      extrudeSide(
        [[-0.78, 0.535], [-0.9, 0.505], [-1.12, 0.45], [-1.4, 0.39], [-1.6, 0.36], [-1.6, 0.345], [-1.4, 0.375], [-1.12, 0.435], [-0.9, 0.49], [-0.79, 0.515]],
        0.016,
        0.004,
      ),
      mats.accent,
      side * 0.648,
      0,
      0,
      0,
      0,
      0,
      1,
      false,
    )
  }

  // Gold stripe over hood and roof.
  ctx.add(topStripeGeometry(CENTER, 0.7, 2.07, [[0.7, 0.24], [1.3, 0.18], [2.04, 0.085]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.78, 0.3, [[-0.76, 0.12], [0.36, 0.095]], 0.016, 16), mats.accent)

  // Roof air scoop feeding the mid engine.
  roofScoop(ctx, { zFront: -0.2, zRear: -0.74, yBase: 0.45, hFront: 0.2, hRear: 0.12, width: 0.26 })

  for (const side of [-1, 1] as const) {
    // Window belt trim, door mirror and wiper.
    const pts: Vec3[] = []
    for (const z of [0.72, 0.54, 0.28, 0.0, -0.28, -0.56, -0.82, -0.94, -1.0]) {
      pts.push([side * (curveValue(CANOPY.width, z) + 0.008), curveValue(CANOPY.base, z) + 0.01, z])
    }
    ctx.tube(pts, 0.013, mats.matte, 5, clampLod(ctx.lod, 20, 14, 8))
    mirror(ctx, side, 0.975, 0.33, 0.5, true, 0.9)
  }
  ctx.beam([-0.52, curveValue(CANOPY.base, 0.7) + 0.04, 0.7], [0.08, curveValue(CANOPY.base, 0.64) + 0.055, 0.64], 0.012, mats.carbon, 0.022)
}

// ---------------------------------------------------------------- wing
function buildWing(ctx: BodyContext): void {
  const mats = ctx.mats
  // Twin-element swan-neck rear wing above roof height.
  ctx.add(
    extrudeSide([[-1.9, 0.6], [-1.93, 0.65], [-2.14, 0.71], [-2.2, 0.705], [-2.18, 0.68], [-1.98, 0.625]], 1.86, 0.01),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.1, 0.725], [-2.125, 0.755], [-2.27, 0.785], [-2.31, 0.775], [-2.29, 0.755], [-2.16, 0.735]], 1.86, 0.008),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide([[-1.86, 0.42], [-1.88, 0.78], [-2.24, 0.835], [-2.36, 0.78], [-2.36, 0.46], [-2.14, 0.38], [-1.94, 0.38]], 0.026, 0.006),
      mats.carbon,
      side * 0.943,
      0,
      0,
    )
    ctx.add(roundedPlate(0.44, 0.06, 0.022, 0.025, 0.006), mats.accent, side * 0.963, 0.735, -2.08, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.964, 0.585, -2.06, (side * Math.PI) / 2, 0.1)

    // Swan-neck pylon rising from the engine deck over the wing.
    ctx.tube(
      [
        [side * 0.31, 0.34, -1.66],
        [side * 0.31, 0.48, -1.82],
        [side * 0.31, 0.61, -1.94],
        [side * 0.31, 0.675, -2.03],
      ],
      0.023,
      mats.carbon,
      clampLod(ctx.lod, 8, 6, 4),
      clampLod(ctx.lod, 18, 12, 6),
    )
    ctx.add(roundedPlate(0.14, 0.2, 0.024, 0.03, 0.005), mats.carbon, side * 0.31, 0.35, -1.67, -Math.PI / 2 + 0.16, 0, 0, 1, false)
  }
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  // Engine-cover louvres between the rear haunches.
  louvres(ctx, 0, curveValue(CENTER, -1.28) + 0.02, -1.28, 0.5, 0.5, 6, -0.3)

  // Body-colour ducktail lip above the fascia.
  ctx.add(
    extrudeSide([[-1.94, 0.33], [-2.02, 0.365], [-2.19, 0.378], [-2.205, 0.352], [-2.04, 0.335], [-1.94, 0.31]], 1.6, 0.01),
    mats.paint,
    0,
    0,
    0,
  )

  // Dark mesh insert in the bumper with a slim light blade across it.
  ctx.add(roundedPlate(1.12, 0.22, 0.04, 0.045, 0.006), mats.matte, 0, 0.215, -2.1, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.44, 0.075, 0.03, 0.03, 0.006), mats.matte, 0, 0.345, -2.096, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.34, 0.032, 0.02), mats.tail, 0, 0.345, -2.12, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.14, 0.03, 0.02), mats.tail, side * 0.735, 0.352, -2.116, 0, 0, side * 0.14, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.815, 0.36, -2.106, 0, 0, side * 0.14, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.255, 0.225, 0.195]) {
      ctx.add(new THREE.BoxGeometry(0.64, 0.016, 0.02), mats.carbon, 0, y, -2.124, 0, 0, 0, 1, false)
    }
  }
  // Dark lower bumper / exhaust zone and diffuser.
  ctx.add(roundedPlate(1.34, 0.2, 0.03, 0.05, 0.006), mats.matte, 0, 0.0, -2.092, 0, Math.PI, 0)
  addDiffuser(ctx, { width: 1.62, y: -0.3, z: -2.01, length: 0.42, strakes: 6, tilt: 0.32, finDepth: 0.16 })
  addExhaustTips(ctx, ctx.exhausts, 0.058, 0.17)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  curvedSideSkirts(ctx, HULL, { y: -0.34, bars: { z: [0.2, -0.36], y: -0.305, h: 0.042, len: 0.46, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Deep side intake ahead of the rear wheel with two inner splitters.
    flushSideIntake(ctx, HULL, side, {
      z: -0.44,
      panel: { y: 0.14, w: 0.56, h: 0.2, depth: 0.035, corner: 0.07 },
      lip: { y: 0.258, w: 0.6, h: 0.055, depth: 0.04, corner: 0.03, dz: 0.02 },
      blade: { y: 0.035, w: 0.5, h: 0.028, depth: 0.04, corner: 0.014, dz: -0.01, out: 0.008 },
      vanes: (c, x, dir, rotY, z) => {
        if (!c.detailed) return
        c.add(roundedPlate(0.026, 0.23, 0.036, 0.011, 0.004), c.mats.carbon, x + dir * 0.01, 0.14, z - 0.16, 0, rotY, 0, 1, false)
        c.add(roundedPlate(0.026, 0.21, 0.036, 0.011, 0.004), c.mats.carbon, x + dir * 0.01, 0.13, z + 0.14, 0, rotY, 0, 1, false)
      },
    })

    const rotY = (side * Math.PI) / 2
    // Three carbon gill slots behind the front wheel arch.
    for (const z of [0.74, 0.67, 0.6]) {
      ctx.add(roundedPlate(0.15, 0.032, 0.022, 0.012, 0.004), mats.matte, side * (hullWidthAt(HULL, z) * 0.994 + 0.004), 0.15, z, 0, rotY, -0.32, 1, false)
    }

    // Door roundel and rear-quarter fuel filler (left side only).
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.04) * 0.998 + 0.008), -0.025, 0.04, rotY, 0.16)
    if (side === 1) {
      const zf = -0.98
      const xf = hullWidthAt(HULL, zf) * 0.998 + 0.004
      ctx.add(new THREE.CircleGeometry(0.05, 20), mats.machined, xf, 0.235, zf, 0, Math.PI / 2, 0, 1, false)
      ctx.add(new THREE.CircleGeometry(0.035, 16), mats.matte, xf + 0.002, 0.235, zf, 0, Math.PI / 2, 0, 1, false)
    }
  }
}
