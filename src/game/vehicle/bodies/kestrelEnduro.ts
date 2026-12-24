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
import { curvedSideSkirts, flushSideIntake, glasshouse, hoodVent, lampPod, louvres, mirror, offsetKeys, paintPillars, roofScoop, roundLamp } from './gt'
import type { BodyContext } from './types'

// ---------------------------------------------------------------------------
// Kestrel Enduro: compact entry endurance prototype in the LMH style. Smaller
// and rounder than the Talon R, with a bubble canopy, small roof scoop, gold
// shark fin, low single-plane wing on uprights and twin round auxiliary lamps
// in the grille. Uses the shared wheel centres (x +/-0.78, z 1.22 / -1.18).
// ---------------------------------------------------------------------------

const Z_FRONT = 2.02
const Z_REAR = -2.08

const WIDTH: readonly Key[] = [
  [-2.08, 0.72], [-2.02, 0.81], [-1.9, 0.885], [-1.72, 0.925], [-1.48, 0.945], [-1.28, 0.955],
  [-1.18, 0.955], [-1.0, 0.945], [-0.8, 0.92], [-0.5, 0.885], [-0.2, 0.858], [0.1, 0.85],
  [0.4, 0.855], [0.7, 0.88], [0.95, 0.905], [1.12, 0.92], [1.22, 0.928], [1.35, 0.922],
  [1.5, 0.9], [1.68, 0.865], [1.84, 0.81], [1.96, 0.72], [2.02, 0.62],
]

const SHOULDER: readonly Key[] = [
  [-2.08, 0.27], [-2.02, 0.315], [-1.9, 0.36], [-1.72, 0.38], [-1.48, 0.385], [-1.25, 0.385],
  [-1.05, 0.37], [-0.85, 0.335], [-0.6, 0.285], [-0.35, 0.255], [-0.05, 0.245], [0.25, 0.245],
  [0.5, 0.26], [0.75, 0.28], [0.95, 0.298], [1.15, 0.31], [1.22, 0.312], [1.36, 0.302],
  [1.52, 0.265], [1.68, 0.205], [1.84, 0.135], [1.96, 0.07], [2.02, 0.02],
]

const CENTER: readonly Key[] = [
  [-2.08, 0.21], [-2.0, 0.27], [-1.85, 0.315], [-1.5, 0.325], [-1.15, 0.31], [-0.85, 0.28],
  [-0.55, 0.255], [-0.25, 0.25], [0.05, 0.255], [0.35, 0.24], [0.65, 0.195], [0.95, 0.14],
  [1.25, 0.105], [1.55, 0.07], [1.78, 0.04], [1.95, 0.01], [2.02, -0.04],
]

const LOWER: readonly Key[] = [
  [-2.08, -0.17], [-2.01, -0.215], [-1.9, -0.28], [-1.74, -0.33], [-1.0, -0.34], [0, -0.34],
  [1.0, -0.34], [1.64, -0.34], [1.84, -0.34], [1.96, -0.32], [2.02, -0.28],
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

/** Cross-section ring: soft rounded shoulders and a wide flat deck. */
function ring(z: number): Array<[number, number]> {
  const w = Math.max(0.2, curveValue(WIDTH, z))
  let yL = curveValue(LOWER, z)
  for (const a of [ARCH_F, ARCH_R]) yL = Math.max(yL, archCurve(z, a))
  const yC = curveValue(CENTER, z)
  const yF = Math.max(curveValue(SHOULDER, z), yC + 0.025, yL + 0.05)
  const h = yF - yL
  const yd = yF - yC
  const left: Array<[number, number]> = [
    [0.87 * w, yL],
    [0.95 * w, yL + 0.08 * h],
    [0.985 * w, yL + 0.32 * h],
    [w, yL + 0.6 * h],
    [0.992 * w, yL + 0.83 * h],
    [0.955 * w, yF - 0.018],
    [0.865 * w, yF],
    [0.75 * w, yF - 0.34 * yd],
    [0.6 * w, yC + 0.18 * yd],
    [0.36 * w, yC + 0.07 * yd],
    [0.16 * w, yC + 0.015 * yd],
    [0, yC],
  ]
  const out = left.slice()
  for (let i = left.length - 2; i >= 0; i--) out.push([-left[i][0], left[i][1]])
  return out
}

const CANOPY: CanopySpec = {
  z0: -0.98,
  z1: 0.55,
  width: [
    [-0.98, 0.22], [-0.82, 0.38], [-0.55, 0.48], [-0.2, 0.52], [0.12, 0.52], [0.38, 0.47],
    [0.55, 0.38],
  ],
  top: [
    [-0.98, 0.34], [-0.82, 0.43], [-0.58, 0.52], [-0.28, 0.585], [0.04, 0.605], [0.28, 0.58],
    [0.45, 0.5], [0.55, 0.34],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildKestrelEnduro(ctx: BodyContext): void {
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
    tray: { width: 1.38, length: 3.36, y: -0.33 },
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
        [-0.84, 1.5], [-0.9, 1.8], [-0.8, 2.0], [-0.6, 2.06], [0.6, 2.06],
        [0.8, 2.0], [0.9, 1.8], [0.84, 1.5], [0.64, 1.44], [-0.64, 1.44],
      ],
      0.028,
      0.008,
    ),
    mats.carbon,
    0,
    -0.34,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.018, 0.1, 0.3), mats.carbon, side * 0.885, -0.3, 1.84, 0, 0, 0, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.014, 0.17), mats.carbon, side * 0.83, -0.18, 1.9, 0.2, side * 0.26, side * 0.18)
    ctx.add(new THREE.BoxGeometry(0.16, 0.016, 0.032), mats.accent, side * 0.83, -0.18, 1.975, 0.2, side * 0.26, side * 0.18, 1, false)
  }

  // Wide grille with a gold centre blade and two endurance auxiliary lamps.
  ctx.add(roundedPlate(0.8, 0.14, 0.05, 0.05, 0.008), mats.matte, 0, -0.1, 2.01)
  ctx.add(roundedPlate(0.24, 0.15, 0.055, 0.035, 0.006), mats.accent, 0, -0.095, 2.032)
  for (const side of [-1, 1] as const) {
    roundLamp(ctx, side * 0.27, -0.1, 2.038, 0.058, false)
    if (ctx.detailed) {
      for (const y of [-0.135, -0.065]) {
        ctx.add(new THREE.BoxGeometry(0.12, 0.014, 0.024), mats.carbon, side * 0.37, y, 2.04, 0, -side * 0.08, 0, 1, false)
      }
    }
  }

  for (const side of [-1, 1] as const) {
    // Round-lens lamp pod set into each front fender.
    lampPod(ctx, {
      x: side * 0.66,
      y: 0.15,
      z: 1.8,
      rx: -0.34,
      ry: side * 0.5,
      rz: side * 0.1,
      housingMat: 'carbon',
      housing: { w: 0.3, h: 0.11, depth: 0.06, corner: 0.045 },
      lens: { w: 0.26, h: 0.082, depth: 0.028, corner: 0.03, lift: 0.026 },
      glow: { w: 0.22, h: 0.056, depth: 0.014, corner: 0.02, lift: 0.036 },
      drl: { w: 0.24, thick: 0.016, depth: 0.012, y: 0.034, z: 0.042, rz: side * 0.06 },
      marker: { w: 0.075, thick: 0.013, depth: 0.012, x: -side * 0.085, y: -0.03, z: 0.042, rz: side * 0.5 },
      projectors: [{ x: side * 0.05, y: -0.002, z: 0.042, r: 0.032 }],
    })
    // Fender extractor and a nose-top vent.
    louvres(ctx, side * 0.62, curveValue(SHOULDER, 1.1) - 0.002, 1.1, 0.24, 0.4, 4, 0.08)
    hoodVent(ctx, side, 0.3, curveValue(CENTER, 1.48) + 0.026, 1.48, 0.15, 0.28, 4, 0.16)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  glasshouse(ctx, CANOPY, { z0: -0.72, z1: 0.18, inset: 0.79, lift: 0.014 }, { pillars: false })
  paintPillars(ctx, CANOPY, { zFront: 0.545, span: 0.28, radius: 0.026, offset: 0.012 })
  for (const side of [-1, 1] as const) mirror(ctx, side, 0.72, 0.34, 0.32, true, 0.85)

  // Compact roof scoop.
  roofScoop(ctx, { zFront: -0.06, zRear: -0.62, yBase: 0.46, hFront: 0.15, hRear: 0.08, width: 0.26 })

  // Gold shark fin with a dark stripe and roundels.
  ctx.add(
    extrudeSide([[-0.52, 0.56], [-0.8, 0.51], [-1.12, 0.455], [-1.66, 0.42], [-1.68, 0.295], [-1.12, 0.295], [-0.8, 0.28], [-0.52, 0.3]], 0.028, 0.006),
    mats.accent,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide(
      [[-0.58, 0.525], [-0.8, 0.485], [-1.12, 0.435], [-1.62, 0.405], [-1.62, 0.385], [-1.12, 0.415], [-0.8, 0.465], [-0.58, 0.505]],
      0.032,
      0.004,
    ),
    mats.accentAlt,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    false,
  )
  for (const side of [-1, 1] as const) {
    ctx.addRoundel(side * 0.02, 0.46, -1.28, (side * Math.PI) / 2, 0.058)
  }

  // Gold stripes over nose and roof.
  ctx.add(topStripeGeometry(CENTER, 0.5, 1.98, [[0.5, 0.13], [1.4, 0.105], [1.95, 0.06]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.66, 0.14, [[-0.64, 0.085], [0.2, 0.07]], 0.016, 14), mats.accent)
}

// ---------------------------------------------------------------- wing
function buildWing(ctx: BodyContext): void {
  const mats = ctx.mats
  // Low single-plane wing on twin uprights, with painted endplates and gold bands.
  ctx.add(
    extrudeSide([[-1.84, 0.46], [-1.87, 0.51], [-2.06, 0.57], [-2.12, 0.562], [-2.1, 0.535], [-1.92, 0.478]], 1.68, 0.012),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.06, 0.565], [-2.075, 0.6], [-2.095, 0.595], [-2.085, 0.565]], 1.68, 0.008),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide([[-1.8, 0.36], [-1.82, 0.6], [-2.08, 0.66], [-2.2, 0.62], [-2.2, 0.44], [-2.02, 0.33], [-1.86, 0.33]], 0.026, 0.006),
      mats.carbon,
      side * 0.852,
      0,
      0,
    )
    ctx.add(roundedPlate(0.3, 0.05, 0.022, 0.022, 0.006), mats.accent, side * 0.871, 0.585, -2.02, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.872, 0.48, -2.01, (side * Math.PI) / 2, 0.075)

    // Straight upright from the deck to the wing.
    ctx.beam([side * 0.26, 0.32, -1.64], [side * 0.26, 0.49, -1.9], 0.03, mats.carbon, 0.12)
    ctx.add(roundedPlate(0.12, 0.22, 0.022, 0.03, 0.005), mats.carbon, side * 0.26, 0.33, -1.62, -Math.PI / 2 + 0.45, 0, 0, 1, false)
  }
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  const zRear = Z_REAR

  // Rear deck extractor vents either side of the fin.
  for (const side of [-1, 1] as const) {
    louvres(ctx, side * 0.28, curveValue(CENTER, -1.2) + 0.02, -1.2, 0.22, 0.32, 3, -0.24)
  }

  // Body-colour ducktail lip above the fascia.
  ctx.add(
    extrudeSide([[-1.88, 0.31], [-1.96, 0.34], [-2.06, 0.35], [-2.075, 0.325], [-1.97, 0.305], [-1.88, 0.29]], 1.5, 0.01),
    mats.paint,
    0,
    0,
    0,
  )

  // Tail fascia: mesh panel, light blade and dark lower bumper with twin exhausts.
  ctx.add(roundedPlate(1.2, 0.3, 0.04, 0.05, 0.006), mats.matte, 0, 0.11, zRear + 0.01, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.32, 0.075, 0.03, 0.03, 0.006), mats.matte, 0, 0.3, zRear + 0.016, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.22, 0.03, 0.02), mats.tail, 0, 0.3, zRear - 0.008, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.13, 0.03, 0.02), mats.tail, side * 0.67, 0.307, zRear - 0.004, 0, 0, side * 0.12, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.755, 0.312, zRear + 0.002, 0, 0, side * 0.12, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.23, 0.2, 0.17]) {
      ctx.add(new THREE.BoxGeometry(0.66, 0.016, 0.02), mats.carbon, 0, y, zRear - 0.012, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(1.28, 0.2, 0.03, 0.05, 0.006), mats.matte, 0, -0.16, zRear + 0.005, 0, Math.PI, 0)
  addDiffuser(ctx, { width: 1.44, y: -0.3, z: -1.96, length: 0.38, strakes: 5, tilt: 0.32, finDepth: 0.14 })
  addExhaustTips(ctx, ctx.exhausts, 0.058, 0.17)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  curvedSideSkirts(ctx, HULL, { y: -0.335, bars: { z: [0.18, -0.36], y: -0.3, h: 0.04, len: 0.42, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Compact side intake ahead of the rear wheel.
    flushSideIntake(ctx, HULL, side, {
      z: -0.52,
      panel: { y: 0.13, w: 0.44, h: 0.16, depth: 0.03, corner: 0.08 },
      lip: { y: 0.235, w: 0.5, h: 0.055, depth: 0.04, corner: 0.03, dz: 0.02 },
      blade: { y: 0.03, w: 0.42, h: 0.026, depth: 0.035, corner: 0.014, dz: -0.01 },
    })

    // Door roundel.
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.06) * 0.998 + 0.008), -0.02, 0.06, (side * Math.PI) / 2, 0.155)
  }
}
