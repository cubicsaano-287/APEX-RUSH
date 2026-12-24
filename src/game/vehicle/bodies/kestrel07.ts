import * as THREE from 'three'
import { curveValue, extrudePlan, extrudeSide, roundedPlate, type Key } from '../CarGeometry'
import {
  addDiffuser,
  addExhaustTips,
  addLoftedHull,
  archCurve,
  hullWidthAt,
  topStripeGeometry,
  type Arch,
  type CanopySpec,
  type HullSpec,
} from './kit'
import { curvedSideSkirts, flushSideIntake, glasshouse, hoodVent, louvres, mirror, offsetKeys, paintPillars, roundLamp } from './gt'
import type { BodyContext, Vec3 } from './types'

// ---------------------------------------------------------------------------
// Kestrel 07: lightweight club racer in the GT3 style. The smallest GT body:
// compact fastback coupe, round headlamps, twin hood vents, ducktail spoiler
// and twin low exhausts. No rear wing keeps it the simple entry-level car.
// Uses the shared wheel centres (x +/-0.78, z 1.22 / -1.18).
// ---------------------------------------------------------------------------

const Z_FRONT = 2.0
const Z_REAR = -2.05

const WIDTH: readonly Key[] = [
  [-2.05, 0.68], [-1.99, 0.77], [-1.88, 0.85], [-1.7, 0.9], [-1.46, 0.922], [-1.28, 0.93],
  [-1.18, 0.93], [-1.0, 0.92], [-0.8, 0.895], [-0.5, 0.865], [-0.2, 0.848], [0.1, 0.842],
  [0.45, 0.842], [0.75, 0.86], [1.0, 0.885], [1.22, 0.905], [1.38, 0.9], [1.55, 0.875],
  [1.72, 0.83], [1.86, 0.76], [1.96, 0.67], [2.0, 0.59],
]

const SHOULDER: readonly Key[] = [
  [-2.05, 0.26], [-1.99, 0.31], [-1.88, 0.355], [-1.68, 0.378], [-1.44, 0.385], [-1.2, 0.382],
  [-0.98, 0.36], [-0.72, 0.32], [-0.45, 0.288], [-0.2, 0.272], [0.1, 0.272], [0.45, 0.282],
  [0.78, 0.305], [1.0, 0.328], [1.22, 0.342], [1.4, 0.334], [1.58, 0.295], [1.74, 0.235],
  [1.88, 0.16], [1.96, 0.09], [2.0, 0.04],
]

const CENTER: readonly Key[] = [
  [-2.05, 0.225], [-1.97, 0.29], [-1.8, 0.325], [-1.5, 0.33], [-1.2, 0.318], [-0.9, 0.302],
  [-0.6, 0.29], [-0.3, 0.283], [0, 0.283], [0.35, 0.292], [0.7, 0.3], [1.0, 0.295],
  [1.3, 0.27], [1.56, 0.21], [1.8, 0.115], [1.95, 0.035], [2.0, -0.02],
]

const LOWER: readonly Key[] = [
  [-2.05, -0.2], [-1.99, -0.245], [-1.89, -0.3], [-1.74, -0.33], [-1.0, -0.34], [0, -0.34],
  [1.0, -0.34], [1.62, -0.34], [1.8, -0.34], [1.93, -0.32], [2.0, -0.27],
]

const ARCH_F: Arch = { z: 1.22, r: 0.35 }
const ARCH_R: Arch = { z: -1.18, r: 0.365 }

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
  z0: -1.26,
  z1: 0.34,
  width: [
    [-1.26, 0.2], [-1.1, 0.36], [-0.86, 0.48], [-0.56, 0.55], [-0.24, 0.59], [0.04, 0.59],
    [0.22, 0.55], [0.34, 0.48],
  ],
  top: [
    [-1.26, 0.32], [-1.1, 0.39], [-0.9, 0.47], [-0.66, 0.545], [-0.4, 0.59], [-0.14, 0.605],
    [0.08, 0.595], [0.22, 0.55], [0.34, 0.33],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildKestrel07(ctx: BodyContext): void {
  buildShell(ctx)
  buildFront(ctx)
  buildCabin(ctx)
  buildRear(ctx)
  buildSides(ctx)
}

// ---------------------------------------------------------------- shell
function buildShell(ctx: BodyContext): void {
  addLoftedHull(ctx, {
    hull: HULL,
    ringFor: ring,
    tray: { width: 1.32, length: 3.3, y: -0.33 },
    lip: { radius: 0.019, stations: [22, 14, 8], samples: [14, 10, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats
  // Short carbon splitter.
  ctx.add(
    extrudePlan(
      [
        [-0.8, 1.52], [-0.85, 1.8], [-0.78, 1.98], [-0.58, 2.03], [0.58, 2.03],
        [0.78, 1.98], [0.85, 1.8], [0.8, 1.52], [0.62, 1.46], [-0.62, 1.46],
      ],
      0.026,
      0.008,
    ),
    mats.carbon,
    0,
    -0.335,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.016, 0.075, 0.22), mats.carbon, side * 0.82, -0.295, 1.86, 0, 0, 0, 1, false)
  }

  // Oval grille with slats and a cream bar above it.
  const grillY = -0.08
  const grillZ = 1.985
  ctx.add(roundedPlate(0.56, 0.16, 0.055, 0.055, 0.008), mats.matte, 0, grillY, grillZ)
  if (ctx.detailed) {
    for (const y of [-0.12, -0.08, -0.04]) {
      ctx.add(new THREE.BoxGeometry(0.5, 0.014, 0.024), mats.carbon, 0, y, grillZ + 0.03, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(0.6, 0.02, 0.055, 0.01, 0.004), mats.accent, 0, 0.012, grillZ + 0.006, 0, 0, 0, 1, false)

  // Corner intakes, small DRL strips and classic round headlamps.
  for (const side of [-1, 1] as const) {
    ctx.add(roundedPlate(0.2, 0.12, 0.05, 0.045, 0.008), mats.matte, side * 0.55, -0.085, 1.96, 0, side * 0.3, 0)
    ctx.add(new THREE.BoxGeometry(0.018, 0.09, 0.028), mats.drl, side * 0.64, -0.075, 1.93, 0.1, side * 0.42, side * 0.14, 1, false)
    roundLamp(ctx, side * 0.6, 0.138, 1.795, 0.098)
    hoodVent(ctx, side, 0.27, curveValue(CENTER, 1.12) + 0.022, 1.12, 0.22, 0.36, 4, 0.1)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  glasshouse(ctx, CANOPY, { z0: -0.92, z1: 0.04, inset: 0.8, lift: 0.014 }, { pillars: false })
  paintPillars(ctx, CANOPY, { zFront: 0.335, span: 0.28, radius: 0.028 })

  // Painted fastback buttress from the roof down to the short deck.
  const buttress: Array<[number, number]> = [
    [-0.72, 0.53], [-0.88, 0.49], [-1.08, 0.43], [-1.28, 0.375],
    [-1.28, 0.33], [-1.05, 0.34], [-0.86, 0.37], [-0.72, 0.42],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.13, 0.013), mats.paint, side * 0.42, 0, 0)
  }

  // Cream stripe over hood and roof.
  ctx.add(topStripeGeometry(CENTER, 0.36, 1.96, [[0.4, 0.12], [1.4, 0.11], [1.92, 0.06]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.86, 0.06, [[-0.84, 0.08], [0.12, 0.065]], 0.016, 14), mats.accent)

  for (const side of [-1, 1] as const) {
    const pts: Vec3[] = []
    for (const z of [0.32, 0.16, -0.04, -0.28, -0.52, -0.76, -0.98, -1.14, -1.24]) {
      pts.push([side * (curveValue(CANOPY.width, z) + 0.008), curveValue(CANOPY.base, z) + 0.01, z])
    }
    ctx.tube(pts, 0.013, mats.matte, 5, 12)
    mirror(ctx, side, 0.9, 0.32, 0.2, true, 0.9)
  }
  ctx.beam([-0.42, curveValue(CANOPY.base, 0.32) + 0.04, 0.32], [0.06, curveValue(CANOPY.base, 0.27) + 0.055, 0.27], 0.012, mats.carbon, 0.022)
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  // Trunk-lid louvres.
  louvres(ctx, 0, curveValue(CENTER, -1.62) + 0.02, -1.62, 0.32, 0.22, 3, -0.1)

  // Painted ducktail spoiler with a cream trailing edge.
  ctx.add(
    extrudeSide([[-1.84, 0.32], [-1.93, 0.365], [-2.04, 0.38], [-2.055, 0.35], [-1.95, 0.33], [-1.84, 0.3]], 1.46, 0.012),
    mats.paint,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-1.96, 0.345], [-2.04, 0.385], [-2.046, 0.37], [-1.97, 0.332]], 1.46, 0.008),
    mats.accent,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    false,
  )

  // Mesh insert, full-width light blade, dark lower bumper with twin exhausts.
  ctx.add(roundedPlate(1.02, 0.22, 0.036, 0.05, 0.006), mats.matte, 0, 0.19, -2.05, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.3, 0.07, 0.03, 0.03, 0.006), mats.matte, 0, 0.315, -2.046, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.2, 0.03, 0.02), mats.tail, 0, 0.315, -2.07, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.13, 0.03, 0.02), mats.tail, side * 0.66, 0.322, -2.066, 0, 0, side * 0.14, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.74, 0.33, -2.056, 0, 0, side * 0.14, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.23, 0.2]) {
      ctx.add(new THREE.BoxGeometry(0.56, 0.016, 0.02), mats.carbon, 0, y, -2.07, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(1.2, 0.28, 0.03, 0.05, 0.006), mats.matte, 0, -0.06, -2.052, 0, Math.PI, 0)
  addDiffuser(ctx, { width: 1.44, y: -0.3, z: -1.95, length: 0.36, strakes: 5, tilt: 0.3, finDepth: 0.13 })
  addExhaustTips(ctx, ctx.exhausts, 0.052, 0.17)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  curvedSideSkirts(ctx, HULL, { y: -0.335, bars: { z: [0.12, -0.32], y: -0.3, h: 0.038, len: 0.36, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Small flush intake ahead of the rear wheel.
    flushSideIntake(ctx, HULL, side, {
      z: -0.52,
      panel: { y: 0.1, w: 0.34, h: 0.1, depth: 0.028, corner: 0.045 },
      lip: { y: 0.17, w: 0.38, h: 0.036, depth: 0.034, corner: 0.018, dz: 0.012 },
      blade: { y: 0.035, w: 0.32, h: 0.022, depth: 0.032, corner: 0.011 },
    })

    const rotY = (side * Math.PI) / 2
    // Two carbon gill slots behind the front wheel arch.
    for (const z of [0.72, 0.66]) {
      ctx.add(roundedPlate(0.14, 0.03, 0.02, 0.011, 0.004), mats.matte, side * (hullWidthAt(HULL, z) * 0.994 + 0.004), 0.13, z, 0, rotY, -0.32, 1, false)
    }

    // Door roundel and rear-quarter fuel filler (left side only).
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.05) * 0.998 + 0.008), -0.025, 0.05, rotY, 0.145)
    if (side === 1) {
      const zf = -0.86
      const xf = hullWidthAt(HULL, zf) * 0.998 + 0.004
      ctx.add(new THREE.CircleGeometry(0.048, 20), mats.machined, xf, 0.225, zf, 0, Math.PI / 2, 0, 1, false)
      ctx.add(new THREE.CircleGeometry(0.033, 16), mats.matte, xf + 0.002, 0.225, zf, 0, Math.PI / 2, 0, 1, false)
    }
  }
}
