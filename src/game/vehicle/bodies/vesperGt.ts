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
// Vesper GT: front-engine sprint GT coupe in the GT3 style. Long flat hood,
// cab-rearward glasshouse with a fastback buttress, short deck, low single-plane
// sprint wing and twin low exhausts. Uses the shared wheel centres only.
// ---------------------------------------------------------------------------

const Z_FRONT = 2.08
const Z_REAR = -2.06

const WIDTH: readonly Key[] = [
  [-2.06, 0.7], [-2.0, 0.79], [-1.88, 0.87], [-1.68, 0.925], [-1.42, 0.952], [-1.22, 0.958],
  [-1.18, 0.958], [-1.0, 0.948], [-0.8, 0.92], [-0.5, 0.885], [-0.2, 0.868], [0.1, 0.862],
  [0.45, 0.858], [0.75, 0.872], [1.0, 0.9], [1.22, 0.92], [1.38, 0.915], [1.55, 0.89],
  [1.72, 0.85], [1.9, 0.77], [2.0, 0.67], [2.08, 0.56],
]

const SHOULDER: readonly Key[] = [
  [-2.06, 0.27], [-2.0, 0.32], [-1.88, 0.365], [-1.66, 0.388], [-1.4, 0.395], [-1.15, 0.39],
  [-0.95, 0.365], [-0.7, 0.32], [-0.45, 0.285], [-0.2, 0.27], [0.1, 0.272], [0.45, 0.285],
  [0.78, 0.31], [1.0, 0.335], [1.22, 0.35], [1.4, 0.342], [1.58, 0.3], [1.74, 0.24],
  [1.9, 0.16], [2.0, 0.09], [2.08, 0.03],
]

const CENTER: readonly Key[] = [
  [-2.06, 0.235], [-1.98, 0.3], [-1.8, 0.33], [-1.5, 0.33], [-1.2, 0.315], [-0.9, 0.3],
  [-0.6, 0.29], [-0.3, 0.285], [0, 0.288], [0.35, 0.3], [0.7, 0.315], [1.0, 0.315],
  [1.3, 0.295], [1.58, 0.225], [1.84, 0.12], [2.0, 0.03], [2.08, -0.04],
]

const LOWER: readonly Key[] = [
  [-2.06, -0.2], [-2.0, -0.245], [-1.9, -0.305], [-1.74, -0.335], [-1.0, -0.345], [0, -0.345],
  [1.0, -0.345], [1.64, -0.345], [1.84, -0.35], [1.99, -0.33], [2.08, -0.28],
]

const ARCH_F: Arch = { z: 1.22, r: 0.355 }
const ARCH_R: Arch = { z: -1.18, r: 0.37 }

const HULL: HullSpec = {
  zFront: Z_FRONT,
  zRear: Z_REAR,
  width: WIDTH,
  fender: SHOULDER,
  center: CENTER,
  lower: LOWER,
  arches: [ARCH_F, ARCH_R],
}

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
  z0: -1.32,
  z1: 0.38,
  width: [
    [-1.32, 0.22], [-1.15, 0.38], [-0.9, 0.5], [-0.6, 0.58], [-0.28, 0.62], [0.02, 0.62],
    [0.2, 0.58], [0.38, 0.5],
  ],
  top: [
    [-1.32, 0.33], [-1.15, 0.4], [-0.95, 0.48], [-0.72, 0.555], [-0.45, 0.6], [-0.18, 0.62],
    [0.05, 0.61], [0.2, 0.57], [0.3, 0.48], [0.38, 0.34],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildVesperGt(ctx: BodyContext): void {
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
    tray: { width: 1.38, length: 3.4, y: -0.33 },
    lip: { radius: 0.02, stations: [22, 14, 8], samples: [14, 10, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats
  // Carbon splitter with end fences and small canards.
  ctx.add(
    extrudePlan(
      [
        [-0.84, 1.56], [-0.9, 1.84], [-0.82, 2.06], [-0.6, 2.12], [0.6, 2.12],
        [0.82, 2.06], [0.9, 1.84], [0.84, 1.56], [0.64, 1.5], [-0.64, 1.5],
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
    ctx.add(new THREE.BoxGeometry(0.016, 0.08, 0.24), mats.carbon, side * 0.865, -0.295, 1.92, 0, 0, 0, 1, false)
    ctx.add(new THREE.BoxGeometry(0.15, 0.013, 0.14), mats.carbon, side * 0.84, -0.19, 1.97, 0.2, side * 0.3, side * 0.18)
  }

  // Oval grille with slats and a cream bar above it.
  const grillY = -0.075
  const grillZ = 2.056
  ctx.add(roundedPlate(0.62, 0.18, 0.06, 0.06, 0.008), mats.matte, 0, grillY, grillZ)
  if (ctx.detailed) {
    for (const y of [-0.12, -0.075, -0.03]) {
      ctx.add(new THREE.BoxGeometry(0.56, 0.014, 0.024), mats.carbon, 0, y, grillZ + 0.03, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(0.66, 0.022, 0.06, 0.011, 0.004), mats.accent, 0, 0.024, grillZ + 0.006, 0, 0, 0, 1, false)

  // Corner intakes, vertical DRL blades and swept headlamps.
  for (const side of [-1, 1] as const) {
    ctx.add(roundedPlate(0.24, 0.15, 0.055, 0.05, 0.008), mats.matte, side * 0.6, -0.08, 2.03, 0, side * 0.3, 0)
    if (ctx.detailed) {
      ctx.add(new THREE.BoxGeometry(0.016, 0.12, 0.05), mats.carbon, side * 0.645, -0.08, 2.045, 0, side * 0.3, 0, 1, false)
    }
    ctx.add(new THREE.BoxGeometry(0.02, 0.11, 0.03), mats.drl, side * 0.7, -0.07, 1.995, 0.1, side * 0.42, side * 0.14, 1, false)

    lampPod(ctx, {
      x: side * 0.62,
      y: 0.17,
      z: 1.84,
      rx: -0.3,
      ry: side * 0.5,
      rz: side * 0.16,
      housingMat: 'matte',
      housing: { w: 0.36, h: 0.115, depth: 0.07, corner: 0.045 },
      lens: { w: 0.33, h: 0.085, depth: 0.03, corner: 0.032, lift: 0.03 },
      glow: { w: 0.3, h: 0.06, depth: 0.016, corner: 0.024, lift: 0.042, dx: -side * 0.008 },
      drl: { w: 0.28, thick: 0.018, depth: 0.014, y: 0.04, z: 0.05, rz: side * 0.06 },
      marker: { w: 0.09, thick: 0.014, depth: 0.014, x: -side * 0.09, y: -0.034, z: 0.05, rz: side * 0.5 },
      projectors: [
        { x: side * 0.05, y: -0.002, z: 0.048, r: 0.03 },
        { x: side * 0.13, y: -0.002, z: 0.043, r: 0.03 },
      ],
    })

    // Hood extractor over each front wheel.
    louvres(ctx, side * 0.27, curveValue(CENTER, 1.15) + 0.022, 1.15, 0.24, 0.4, 4, 0.1)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  glasshouse(ctx, CANOPY, { z0: -0.95, z1: 0.06, inset: 0.8, lift: 0.014 }, { pillars: false })
  paintPillars(ctx, CANOPY, { zFront: 0.375, span: 0.3, radius: 0.03 })

  // Painted fastback buttress from the roof down to the short deck.
  const buttress: Array<[number, number]> = [
    [-0.76, 0.54], [-0.92, 0.5], [-1.12, 0.44], [-1.34, 0.385],
    [-1.34, 0.34], [-1.1, 0.35], [-0.9, 0.38], [-0.76, 0.43],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.14, 0.014), mats.paint, side * 0.46, 0, 0)
  }

  // Cream stripe over hood and roof.
  ctx.add(topStripeGeometry(CENTER, 0.4, 2.04, [[0.45, 0.13], [1.4, 0.12], [1.98, 0.07]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.9, 0.08, [[-0.88, 0.085], [0.14, 0.07]], 0.016, 14), mats.accent)

  for (const side of [-1, 1] as const) {
    const pts: Vec3[] = []
    for (const z of [0.36, 0.2, 0.0, -0.24, -0.48, -0.72, -0.94, -1.12, -1.26]) {
      pts.push([side * (curveValue(CANOPY.width, z) + 0.008), curveValue(CANOPY.base, z) + 0.01, z])
    }
    ctx.tube(pts, 0.013, mats.matte, 5, clampLod(ctx.lod, 20, 14, 8))
    mirror(ctx, side, 0.93, 0.33, 0.26, true, 0.9)
  }
  ctx.beam([-0.46, curveValue(CANOPY.base, 0.36) + 0.04, 0.36], [0.06, curveValue(CANOPY.base, 0.3) + 0.055, 0.3], 0.012, mats.carbon, 0.022)
}

// ---------------------------------------------------------------- wing
function buildWing(ctx: BodyContext): void {
  const mats = ctx.mats
  // Low single-plane sprint wing with a small gurney flap.
  ctx.add(
    extrudeSide([[-1.86, 0.47], [-1.89, 0.505], [-2.06, 0.555], [-2.11, 0.548], [-2.09, 0.522], [-1.93, 0.48]], 1.72, 0.012),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.06, 0.548], [-2.075, 0.585], [-2.095, 0.58], [-2.085, 0.548]], 1.72, 0.008),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide([[-1.84, 0.36], [-1.86, 0.58], [-2.08, 0.64], [-2.2, 0.6], [-2.2, 0.42], [-2.02, 0.35], [-1.88, 0.35]], 0.024, 0.006),
      mats.carbon,
      side * 0.885,
      0,
      0,
    )
    ctx.add(roundedPlate(0.3, 0.05, 0.02, 0.022, 0.006), mats.accent, side * 0.902, 0.53, -2.04, 0, (side * Math.PI) / 2, 0)

    // Upright from the deck to the wing.
    ctx.beam([side * 0.28, 0.355, -1.78], [side * 0.28, 0.5, -1.95], 0.024, mats.carbon, 0.1)
  }
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  // Trunk-lid vent.
  louvres(ctx, 0, curveValue(CENTER, -1.66) + 0.02, -1.66, 0.34, 0.22, 3, -0.1)

  // Body-colour ducktail lip above the fascia.
  ctx.add(
    extrudeSide([[-1.9, 0.315], [-1.98, 0.35], [-2.11, 0.36], [-2.125, 0.335], [-1.99, 0.315], [-1.9, 0.295]], 1.54, 0.01),
    mats.paint,
    0,
    0,
    0,
  )

  // Mesh insert, full-width light blade, dark lower bumper with twin exhausts.
  ctx.add(roundedPlate(1.1, 0.24, 0.036, 0.05, 0.006), mats.matte, 0, 0.17, -2.052, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.36, 0.07, 0.03, 0.03, 0.006), mats.matte, 0, 0.315, -2.046, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.26, 0.03, 0.02), mats.tail, 0, 0.315, -2.07, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.13, 0.03, 0.02), mats.tail, side * 0.69, 0.322, -2.066, 0, 0, side * 0.14, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.77, 0.33, -2.056, 0, 0, side * 0.14, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.21, 0.18, 0.15]) {
      ctx.add(new THREE.BoxGeometry(0.62, 0.016, 0.02), mats.carbon, 0, y, -2.074, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(1.26, 0.24, 0.024, 0.05, 0.006), mats.matte, 0, -0.04, -2.054, 0, Math.PI, 0)
  addDiffuser(ctx, { width: 1.5, y: -0.3, z: -1.96, length: 0.38, strakes: 5, tilt: 0.3, finDepth: 0.14 })
  addExhaustTips(ctx, ctx.exhausts, 0.055, 0.17)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  curvedSideSkirts(ctx, HULL, { y: -0.34, bars: { z: [0.15, -0.34], y: -0.305, h: 0.04, len: 0.4, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Small flush intake ahead of the rear wheel.
    flushSideIntake(ctx, HULL, side, {
      z: -0.5,
      panel: { y: 0.12, w: 0.4, h: 0.12, depth: 0.03, corner: 0.05 },
      lip: { y: 0.2, w: 0.44, h: 0.04, depth: 0.036, corner: 0.02, dz: 0.015 },
      blade: { y: 0.045, w: 0.38, h: 0.024, depth: 0.035, corner: 0.012 },
    })

    const rotY = (side * Math.PI) / 2
    // Two carbon gill slots behind the front wheel arch.
    for (const z of [0.72, 0.65]) {
      ctx.add(roundedPlate(0.15, 0.032, 0.022, 0.012, 0.004), mats.matte, side * (hullWidthAt(HULL, z) * 0.994 + 0.004), 0.15, z, 0, rotY, -0.32, 1, false)
    }

    // Door roundel and rear-quarter fuel filler (left side only).
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.05) * 0.998 + 0.008), -0.025, 0.05, rotY, 0.155)
    if (side === 1) {
      const zf = -0.88
      const xf = hullWidthAt(HULL, zf) * 0.998 + 0.004
      ctx.add(new THREE.CircleGeometry(0.05, 20), mats.machined, xf, 0.235, zf, 0, Math.PI / 2, 0, 1, false)
      ctx.add(new THREE.CircleGeometry(0.035, 16), mats.matte, xf + 0.002, 0.235, zf, 0, Math.PI / 2, 0, 1, false)
    }
  }
}
