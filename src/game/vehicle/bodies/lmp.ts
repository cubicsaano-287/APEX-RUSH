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
import { curvedSideSkirts, flushSideIntake, glasshouse, hoodVent, lampPod, louvres, mirror, offsetKeys, paintPillars, roofScoop } from './gt'
import type { BodyContext } from './types'

// ---------------------------------------------------------------------------
// Talon R: closed endurance prototype (LMP-style). Lower and rounder than the
// Sovereign 24, with a tall bubble canopy, roof scoop, cream shark fin and
// straight-pylon rear wing, twin low exhausts, and a wide flat rear deck.
// Uses the shared wheel centres (x +/-0.78, z 1.22 / -1.18) only.
// ---------------------------------------------------------------------------

const Z_FRONT = 2.1
const Z_REAR = -2.14

const WIDTH: readonly Key[] = [
  [-2.14, 0.74], [-2.08, 0.84], [-1.96, 0.915], [-1.76, 0.955], [-1.5, 0.972], [-1.3, 0.978],
  [-1.18, 0.978], [-1.0, 0.965], [-0.8, 0.935], [-0.5, 0.895], [-0.2, 0.87], [0.1, 0.86],
  [0.4, 0.865], [0.7, 0.895], [0.95, 0.93], [1.12, 0.95], [1.22, 0.958], [1.35, 0.95],
  [1.5, 0.925], [1.68, 0.89], [1.85, 0.83], [2.0, 0.73], [2.1, 0.58],
]

/** Lower, flatter fender crests than the LMH: a wide and level rear deck. */
const SHOULDER: readonly Key[] = [
  [-2.14, 0.29], [-2.07, 0.34], [-1.95, 0.385], [-1.75, 0.405], [-1.5, 0.415], [-1.25, 0.415],
  [-1.05, 0.4], [-0.85, 0.36], [-0.6, 0.3], [-0.35, 0.265], [-0.05, 0.255], [0.25, 0.255],
  [0.5, 0.27], [0.75, 0.29], [0.95, 0.305], [1.15, 0.315], [1.22, 0.315], [1.36, 0.305],
  [1.52, 0.265], [1.68, 0.205], [1.85, 0.135], [2.0, 0.07], [2.1, 0.015],
]

const CENTER: readonly Key[] = [
  [-2.14, 0.21], [-2.04, 0.28], [-1.85, 0.325], [-1.5, 0.335], [-1.15, 0.32], [-0.85, 0.29],
  [-0.55, 0.265], [-0.25, 0.26], [0.05, 0.265], [0.35, 0.245], [0.65, 0.195], [0.95, 0.135],
  [1.25, 0.1], [1.55, 0.065], [1.8, 0.035], [2.0, 0.005], [2.1, -0.045],
]

const LOWER: readonly Key[] = [
  [-2.14, -0.16], [-2.07, -0.21], [-1.94, -0.28], [-1.78, -0.33], [-1.0, -0.34], [0, -0.34],
  [1.0, -0.34], [1.65, -0.34], [1.88, -0.34], [2.0, -0.32], [2.1, -0.27],
]

const ARCH_F: Arch = { z: 1.22, r: 0.365 }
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

/** Cross-section ring: rounded flanks and a shallow channel to the deck. */
function ring(z: number): Array<[number, number]> {
  const w = Math.max(0.2, curveValue(WIDTH, z))
  let yL = curveValue(LOWER, z)
  for (const a of [ARCH_F, ARCH_R]) yL = Math.max(yL, archCurve(z, a))
  const yC = curveValue(CENTER, z)
  const yF = Math.max(curveValue(SHOULDER, z), yC + 0.025, yL + 0.05)
  const h = yF - yL
  const yd = yF - yC
  const left: Array<[number, number]> = [
    [0.865 * w, yL],
    [0.948 * w, yL + 0.08 * h],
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
  z0: -1.08,
  z1: 0.62,
  width: [
    [-1.08, 0.22], [-0.9, 0.4], [-0.6, 0.5], [-0.2, 0.55], [0.15, 0.55], [0.42, 0.5],
    [0.62, 0.4],
  ],
  top: [
    [-1.08, 0.36], [-0.9, 0.46], [-0.62, 0.555], [-0.3, 0.63], [0.05, 0.655], [0.3, 0.625],
    [0.48, 0.54], [0.62, 0.36],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildTalonR(ctx: BodyContext): void {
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
    lip: { radius: 0.021, stations: [24, 14, 8], samples: [16, 12, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats
  const zF = Z_FRONT
  // Carbon splitter with end fences and dive planes.
  ctx.add(
    extrudePlan(
      [
        [-0.88, 1.55], [-0.96, 1.88], [-0.86, zF - 0.02], [-0.64, zF + 0.05], [0.64, zF + 0.05],
        [0.86, zF - 0.02], [0.96, 1.88], [0.88, 1.55], [0.68, 1.48], [-0.68, 1.48],
      ],
      0.03,
      0.008,
    ),
    mats.carbon,
    0,
    -0.34,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.018, 0.11, 0.34), mats.carbon, side * 0.94, -0.3, 1.9, 0, 0, 0, 1, false)
    ctx.add(new THREE.BoxGeometry(0.17, 0.014, 0.18), mats.carbon, side * 0.86, -0.17, 1.97, 0.2, side * 0.26, side * 0.18)
    ctx.add(new THREE.BoxGeometry(0.17, 0.016, 0.035), mats.accent, side * 0.86, -0.17, 2.055, 0.2, side * 0.26, side * 0.18, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.014, 0.18), mats.carbon, side * 0.865, -0.235, 1.95, 0.22, side * 0.26, side * 0.18)
  }

  // Low nose intake with slats and a dark lip.
  ctx.add(roundedPlate(0.72, 0.13, 0.05, 0.045, 0.008), mats.matte, 0, -0.105, 2.1)
  ctx.add(roundedPlate(0.78, 0.024, 0.05, 0.012, 0.004), mats.accentAlt, 0, -0.032, 2.11, 0, 0, 0, 1, false)
  if (ctx.detailed) {
    for (const y of [-0.14, -0.105, -0.07]) {
      ctx.add(new THREE.BoxGeometry(0.64, 0.014, 0.024), mats.carbon, 0, y, 2.125, 0, 0, 0, 1, false)
    }
  }

  for (const side of [-1, 1] as const) {
    // Lamp pod set into the leading edge of each front fender.
    lampPod(ctx, {
      x: side * 0.68,
      y: 0.145,
      z: 1.86,
      rx: -0.36,
      ry: side * 0.5,
      rz: side * 0.1,
      housingMat: 'carbon',
      housing: { w: 0.34, h: 0.115, depth: 0.06, corner: 0.045 },
      lens: { w: 0.3, h: 0.086, depth: 0.028, corner: 0.032, lift: 0.026 },
      glow: { w: 0.26, h: 0.06, depth: 0.014, corner: 0.022, lift: 0.036 },
      drl: { w: 0.28, thick: 0.016, depth: 0.012, y: 0.038, z: 0.042, rz: side * 0.06 },
      marker: { w: 0.08, thick: 0.013, depth: 0.012, x: -side * 0.09, y: -0.032, z: 0.042, rz: side * 0.5 },
      projectors: [
        { x: side * 0.06, y: -0.002, z: 0.042, r: 0.028 },
        { x: side * 0.13, y: -0.002, z: 0.038, r: 0.026 },
      ],
    })
    // Fender-top extractor and a nose-top vent.
    louvres(ctx, side * 0.64, curveValue(SHOULDER, 1.12) - 0.002, 1.12, 0.26, 0.44, 5, 0.08)
    hoodVent(ctx, side, 0.3, curveValue(CENTER, 1.52) + 0.028, 1.52, 0.16, 0.3, 4, 0.16)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  glasshouse(ctx, CANOPY, { z0: -0.8, z1: 0.22, inset: 0.79, lift: 0.014 }, { pillars: false })
  paintPillars(ctx, CANOPY, { zFront: 0.61, span: 0.3, radius: 0.027, offset: 0.012 })
  for (const side of [-1, 1] as const) mirror(ctx, side, 0.74, 0.36, 0.3, true, 0.85)

  // Roof scoop feeding the engine.
  roofScoop(ctx, { zFront: 0.02, zRear: -0.62, yBase: 0.5, hFront: 0.17, hRear: 0.09, width: 0.3 })

  // Cream shark fin from the scoop down to the rear deck, with a dark stripe and roundels.
  const fin: Array<[number, number]> = [
    [-0.56, 0.6], [-0.86, 0.56], [-1.22, 0.51], [-1.72, 0.46], [-1.74, 0.3],
    [-1.22, 0.3], [-0.86, 0.3], [-0.56, 0.32],
  ]
  ctx.add(extrudeSide(fin, 0.03, 0.006), mats.accent, 0, 0, 0)
  ctx.add(
    extrudeSide(
      [[-0.64, 0.56], [-0.86, 0.53], [-1.22, 0.485], [-1.66, 0.44], [-1.66, 0.42], [-1.22, 0.465], [-0.86, 0.51], [-0.64, 0.54]],
      0.036,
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
    ctx.addRoundel(side * 0.022, 0.4, -1.38, (side * Math.PI) / 2, 0.062)
  }

  // Stripes over nose and roof.
  ctx.add(topStripeGeometry(CENTER, 0.42, 2.04, [[0.45, 0.17], [1.4, 0.14], [2.0, 0.075]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.7, 0.2, [[-0.68, 0.1], [0.28, 0.075]], 0.016, 14), mats.accent)
}

// ---------------------------------------------------------------- wing
function buildWing(ctx: BodyContext): void {
  const mats = ctx.mats
  // Twin-element rear wing on straight pylons, with tall cream endplates.
  ctx.add(
    extrudeSide([[-1.86, 0.58], [-1.89, 0.64], [-2.12, 0.71], [-2.18, 0.705], [-2.16, 0.68], [-1.94, 0.61]], 1.8, 0.012),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.07, 0.73], [-2.1, 0.775], [-2.28, 0.81], [-2.33, 0.8], [-2.31, 0.775], [-2.14, 0.745]], 1.8, 0.01),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide([[-1.8, 0.4], [-1.82, 0.82], [-2.2, 0.9], [-2.36, 0.84], [-2.36, 0.44], [-2.1, 0.34], [-1.88, 0.34]], 0.03, 0.007),
      mats.accent,
      side * 0.915,
      0,
      0,
    )
    ctx.add(roundedPlate(0.44, 0.07, 0.022, 0.025, 0.006), mats.accentAlt, side * 0.935, 0.76, -2.08, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.936, 0.6, -2.06, (side * Math.PI) / 2, 0.1)

    // Straight pylon from the rear deck to the main plane.
    ctx.beam([side * 0.24, 0.3, -1.72], [side * 0.24, 0.6, -1.98], 0.032, mats.carbon, 0.13)
    ctx.add(roundedPlate(0.12, 0.24, 0.024, 0.03, 0.005), mats.carbon, side * 0.24, 0.31, -1.7, -Math.PI / 2 + 0.5, 0, 0, 1, false)
  }
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  const zRear = Z_REAR

  // Rear deck extractor vents either side of the fin.
  for (const side of [-1, 1] as const) {
    louvres(ctx, side * 0.3, curveValue(CENTER, -1.32) + 0.022, -1.32, 0.24, 0.36, 4, -0.26)
  }

  // Tail fascia: mesh panel, light blade, dark lower bumper with twin exhausts.
  ctx.add(roundedPlate(1.3, 0.36, 0.04, 0.05, 0.006), mats.matte, 0, 0.11, zRear + 0.014, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.38, 0.075, 0.03, 0.03, 0.006), mats.matte, 0, 0.325, zRear + 0.02, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.24, 0.03, 0.02), mats.tail, 0, 0.325, zRear - 0.004, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.14, 0.03, 0.02), mats.tail, side * 0.7, 0.33, zRear, 0, 0, side * 0.12, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.79, 0.335, zRear + 0.006, 0, 0, side * 0.12, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.245, 0.21, 0.175, 0.14]) {
      ctx.add(new THREE.BoxGeometry(0.72, 0.016, 0.02), mats.carbon, 0, y, zRear - 0.008, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(1.34, 0.2, 0.03, 0.05, 0.006), mats.matte, 0, -0.2, zRear + 0.035, 0, Math.PI, 0)
  addDiffuser(ctx, { width: 1.56, y: -0.3, z: -2.0, length: 0.44, strakes: 6, tilt: 0.34, finDepth: 0.16 })
  addExhaustTips(ctx, ctx.exhausts, 0.06, 0.17)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  curvedSideSkirts(ctx, HULL, { y: -0.335, bars: { z: [0.18, -0.36], y: -0.3, h: 0.042, len: 0.44, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Side intake ahead of the rear wheel with two inner splitters.
    flushSideIntake(ctx, HULL, side, {
      z: -0.52,
      panel: { y: 0.12, w: 0.48, h: 0.19, depth: 0.03, corner: 0.085 },
      lip: { y: 0.245, w: 0.54, h: 0.06, depth: 0.04, corner: 0.035, dz: 0.02 },
      blade: { y: 0.01, w: 0.44, h: 0.028, depth: 0.035, corner: 0.015, dz: -0.01 },
      vanes: (c, x, dir, rotY, z) => {
        if (!c.detailed) return
        c.add(roundedPlate(0.026, 0.2, 0.038, 0.011, 0.004), c.mats.carbon, x + dir * 0.01, 0.12, z - 0.14, 0, rotY, 0, 1, false)
        c.add(roundedPlate(0.026, 0.19, 0.038, 0.011, 0.004), c.mats.carbon, x + dir * 0.01, 0.12, z + 0.12, 0, rotY, 0, 1, false)
      },
    })

    // Door roundel and rear-haunch extractor.
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.06) * 0.998 + 0.008), -0.02, 0.06, (side * Math.PI) / 2, 0.16)
    louvres(ctx, side * 0.64, curveValue(SHOULDER, -1.3) - 0.004, -1.3, 0.24, 0.36, 4, -0.06)
  }
}
