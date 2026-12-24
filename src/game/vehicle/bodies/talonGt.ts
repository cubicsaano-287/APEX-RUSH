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
import { curvedSideSkirts, flushSideIntake, glasshouse, hoodVent, lampPod, louvres, mirror, offsetKeys, paintPillars, roofScoop } from './gt'
import type { BodyContext, Vec3 } from './types'

// ---------------------------------------------------------------------------
// Talon GT: aero-focused mid-engine GT racer in the GT3 style. Compact wedge
// body, roof scoop, dorsal fin, flying buttresses, big swan-neck wing and
// canard-topped splitter. Uses the shared wheel centres only.
// ---------------------------------------------------------------------------

const Z_FRONT = 2.06
const Z_REAR = -2.06

const WIDTH: readonly Key[] = [
  [-2.06, 0.72], [-2.0, 0.81], [-1.88, 0.885], [-1.7, 0.94], [-1.46, 0.97], [-1.28, 0.982],
  [-1.18, 0.982], [-1.0, 0.97], [-0.82, 0.945], [-0.55, 0.905], [-0.25, 0.88], [0, 0.872],
  [0.3, 0.878], [0.6, 0.895], [0.85, 0.92], [1.05, 0.94], [1.22, 0.95], [1.38, 0.942],
  [1.55, 0.915], [1.72, 0.872], [1.88, 0.79], [2.0, 0.69], [2.06, 0.58],
]

const SHOULDER: readonly Key[] = [
  [-2.06, 0.27], [-2.0, 0.32], [-1.9, 0.37], [-1.72, 0.4], [-1.5, 0.41], [-1.3, 0.415],
  [-1.15, 0.415], [-1.0, 0.398], [-0.85, 0.365], [-0.62, 0.315], [-0.35, 0.285], [-0.05, 0.265],
  [0.25, 0.265], [0.55, 0.282], [0.82, 0.312], [1.02, 0.34], [1.22, 0.352], [1.4, 0.342],
  [1.58, 0.3], [1.75, 0.235], [1.9, 0.155], [2.0, 0.085], [2.06, 0.025],
]

const CENTER: readonly Key[] = [
  [-2.06, 0.205], [-1.96, 0.28], [-1.8, 0.33], [-1.5, 0.34], [-1.2, 0.33], [-0.9, 0.31],
  [-0.62, 0.29], [-0.35, 0.275], [0, 0.268], [0.4, 0.272], [0.7, 0.275], [1.0, 0.272],
  [1.3, 0.255], [1.58, 0.19], [1.86, 0.09], [2.02, 0.01], [2.06, -0.045],
]

const LOWER: readonly Key[] = [
  [-2.06, -0.2], [-2.0, -0.245], [-1.9, -0.305], [-1.74, -0.335], [-1.0, -0.345], [0, -0.345],
  [1.0, -0.345], [1.64, -0.345], [1.84, -0.35], [1.98, -0.33], [2.06, -0.28],
]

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
  z0: -0.98,
  z1: 0.56,
  width: [
    [-0.98, 0.24], [-0.82, 0.42], [-0.58, 0.55], [-0.26, 0.63], [0.06, 0.66], [0.32, 0.64],
    [0.48, 0.6], [0.56, 0.55],
  ],
  top: [
    [-0.98, 0.35], [-0.82, 0.44], [-0.6, 0.52], [-0.35, 0.575], [-0.08, 0.6], [0.14, 0.605],
    [0.32, 0.585], [0.46, 0.53], [0.56, 0.42],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildTalonGt(ctx: BodyContext): void {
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
    tray: { width: 1.4, length: 3.42, y: -0.33 },
    lip: { radius: 0.02, stations: [22, 14, 8], samples: [14, 10, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats
  // Carbon splitter with end fences and canards.
  ctx.add(
    extrudePlan(
      [
        [-0.87, 1.56], [-0.94, 1.84], [-0.86, 2.06], [-0.64, 2.12], [0.64, 2.12],
        [0.86, 2.06], [0.94, 1.84], [0.87, 1.56], [0.66, 1.5], [-0.66, 1.5],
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
    ctx.add(new THREE.BoxGeometry(0.016, 0.085, 0.26), mats.carbon, side * 0.89, -0.3, 1.93, 0, 0, 0, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.013, 0.16), mats.accent, side * 0.86, -0.2, 1.97, 0.2, side * 0.3, side * 0.18)
    ctx.add(new THREE.BoxGeometry(0.15, 0.013, 0.15), mats.carbon, side * 0.865, -0.26, 1.94, 0.2, side * 0.3, side * 0.18)
  }

  // Central intake with slats, a dark centre bar and a cream lip.
  const grillY = -0.09
  const grillZ = 2.05
  ctx.add(roundedPlate(0.78, 0.15, 0.06, 0.05, 0.008), mats.matte, 0, grillY, grillZ)
  if (ctx.detailed) {
    for (const y of [-0.135, -0.09, -0.045]) {
      ctx.add(new THREE.BoxGeometry(0.7, 0.014, 0.024), mats.carbon, 0, y, grillZ + 0.03, 0, 0, 0, 1, false)
    }
  }
  ctx.add(roundedPlate(0.42, 0.028, 0.06, 0.014, 0.005), mats.accentAlt, 0, grillY, grillZ + 0.032, 0, 0, 0, 1, false)
  ctx.add(roundedPlate(0.82, 0.02, 0.06, 0.01, 0.004), mats.accent, 0, -0.004, grillZ + 0.006, 0, 0, 0, 1, false)

  // Corner intakes, vertical DRL blades and wedge headlamps.
  for (const side of [-1, 1] as const) {
    ctx.add(roundedPlate(0.26, 0.15, 0.055, 0.045, 0.008), mats.matte, side * 0.62, -0.085, 2.02, 0, side * 0.32, 0)
    if (ctx.detailed) {
      ctx.add(new THREE.BoxGeometry(0.016, 0.12, 0.05), mats.carbon, side * 0.665, -0.085, 2.035, 0, side * 0.32, 0, 1, false)
    }
    ctx.add(new THREE.BoxGeometry(0.02, 0.115, 0.03), mats.drl, side * 0.72, -0.08, 1.98, 0.1, side * 0.42, side * 0.14, 1, false)

    lampPod(ctx, {
      x: side * 0.61,
      y: 0.172,
      z: 1.82,
      rx: -0.3,
      ry: side * 0.5,
      rz: side * 0.15,
      housingMat: 'carbon',
      housing: { w: 0.4, h: 0.12, depth: 0.07, corner: 0.045 },
      lens: { w: 0.37, h: 0.092, depth: 0.03, corner: 0.034, lift: 0.03 },
      glow: { w: 0.34, h: 0.066, depth: 0.016, corner: 0.025, lift: 0.042, dx: -side * 0.01 },
      drl: { w: 0.31, thick: 0.018, depth: 0.014, y: 0.042, z: 0.05, rz: side * 0.06 },
      marker: { w: 0.095, thick: 0.014, depth: 0.014, x: -side * 0.095, y: -0.034, z: 0.05, rz: side * 0.5 },
      projectors: [
        { x: side * 0.055, y: -0.002, z: 0.048, r: 0.03 },
        { x: side * 0.135, y: -0.002, z: 0.043, r: 0.03 },
      ],
    })

    // Hood extractor, inner hood vent and fender-top vent.
    louvres(ctx, 0, curveValue(CENTER, 1.3) + 0.022, 1.3, 0.32, 0.34, 4, 0.1)
    hoodVent(ctx, side, 0.3, curveValue(CENTER, 0.98) + 0.02, 0.98, 0.2, 0.32, 4, 0.08)
    louvres(ctx, side * 0.72, curveValue(SHOULDER, 1.2) - 0.002, 1.2, 0.22, 0.36, 4, 0.06)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  glasshouse(ctx, CANOPY, { z0: -0.76, z1: 0.3, inset: 0.8, lift: 0.014 }, { pillars: false })
  paintPillars(ctx, CANOPY, { zFront: 0.555, span: 0.32, radius: 0.031 })

  // Wide flying buttress from the roof to each rear haunch.
  const buttress: Array<[number, number]> = [
    [-0.66, 0.55], [-0.82, 0.51], [-1.04, 0.45], [-1.3, 0.4], [-1.5, 0.37],
    [-1.5, 0.32], [-1.22, 0.33], [-0.88, 0.34], [-0.68, 0.41],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.15, 0.015), mats.paint, side * 0.5, 0, 0)
  }

  // Painted dorsal fin from the roof to the rear deck, with a cream stripe.
  ctx.add(
    extrudeSide([[-0.74, 0.49], [-0.98, 0.44], [-1.3, 0.4], [-1.56, 0.385], [-1.56, 0.33], [-0.98, 0.34], [-0.76, 0.38]], 0.026, 0.005),
    mats.paint,
    0,
    0,
    0,
  )
  if (ctx.detailed) {
    ctx.add(
      extrudeSide([[-0.8, 0.46], [-0.98, 0.42], [-1.3, 0.385], [-1.5, 0.37], [-1.5, 0.355], [-1.3, 0.37], [-0.98, 0.405], [-0.8, 0.445]], 0.03, 0.004),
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
  }

  // Roof scoop feeding the mid engine.
  roofScoop(ctx, { zFront: -0.12, zRear: -0.62, yBase: 0.47, hFront: 0.17, hRear: 0.09, width: 0.25 })

  // Cream stripe over hood and roof.
  ctx.add(topStripeGeometry(CENTER, 0.62, 2.02, [[0.62, 0.2], [1.3, 0.16], [1.98, 0.08]], 0.008), mats.accent)
  ctx.add(topStripeGeometry(CANOPY.top, -0.72, 0.22, [[-0.7, 0.1], [0.26, 0.08]], 0.016, 16), mats.accent)

  for (const side of [-1, 1] as const) {
    const pts: Vec3[] = []
    for (const z of [0.54, 0.38, 0.14, -0.1, -0.34, -0.58, -0.8, -0.94]) {
      pts.push([side * (curveValue(CANOPY.width, z) + 0.008), curveValue(CANOPY.base, z) + 0.01, z])
    }
    ctx.tube(pts, 0.013, mats.matte, 5, clampLod(ctx.lod, 20, 14, 8))
    mirror(ctx, side, 0.965, 0.335, 0.42, true, 0.9)
  }
  ctx.beam([-0.46, curveValue(CANOPY.base, 0.54) + 0.04, 0.54], [0.08, curveValue(CANOPY.base, 0.48) + 0.055, 0.48], 0.012, mats.carbon, 0.022)
}

// ---------------------------------------------------------------- wing
function buildWing(ctx: BodyContext): void {
  const mats = ctx.mats
  // Big swan-neck rear wing above roof height.
  ctx.add(
    extrudeSide([[-1.86, 0.6], [-1.89, 0.655], [-2.1, 0.725], [-2.16, 0.72], [-2.14, 0.69], [-1.94, 0.63]], 1.84, 0.01),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.06, 0.74], [-2.085, 0.78], [-2.24, 0.81], [-2.29, 0.8], [-2.27, 0.775], [-2.1, 0.75]], 1.84, 0.008),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide([[-1.82, 0.42], [-1.84, 0.8], [-2.2, 0.87], [-2.34, 0.81], [-2.34, 0.44], [-2.08, 0.35], [-1.88, 0.35]], 0.026, 0.006),
      mats.carbon,
      side * 0.932,
      0,
      0,
    )
    ctx.add(roundedPlate(0.44, 0.07, 0.022, 0.025, 0.006), mats.accent, side * 0.952, 0.74, -2.06, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.953, 0.59, -2.04, (side * Math.PI) / 2, 0.1)

    // Swan-neck pylon rising from the deck over the wing.
    ctx.tube(
      [
        [side * 0.29, 0.35, -1.6],
        [side * 0.29, 0.5, -1.76],
        [side * 0.29, 0.64, -1.88],
        [side * 0.29, 0.7, -1.97],
      ],
      0.024,
      mats.carbon,
      clampLod(ctx.lod, 8, 6, 4),
      clampLod(ctx.lod, 18, 12, 6),
    )
    ctx.add(roundedPlate(0.14, 0.2, 0.024, 0.03, 0.005), mats.carbon, side * 0.29, 0.36, -1.61, -Math.PI / 2 + 0.16, 0, 0, 1, false)
  }
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  // Engine-deck extractor vents either side of the fin.
  for (const side of [-1, 1] as const) {
    louvres(ctx, side * 0.3, curveValue(CENTER, -1.2) + 0.02, -1.2, 0.26, 0.4, 4, -0.26)
  }

  // Body-colour ducktail lip above the fascia.
  ctx.add(
    extrudeSide([[-1.9, 0.34], [-1.98, 0.375], [-2.14, 0.388], [-2.155, 0.36], [-2.0, 0.34], [-1.9, 0.32]], 1.56, 0.01),
    mats.paint,
    0,
    0,
    0,
  )

  // Mesh insert and full-width light blade, set just behind the hull tail.
  ctx.add(roundedPlate(1.1, 0.2, 0.04, 0.045, 0.006), mats.matte, 0, 0.225, Z_REAR - 0.002, 0, Math.PI, 0)
  ctx.add(roundedPlate(1.4, 0.07, 0.03, 0.03, 0.006), mats.matte, 0, 0.345, Z_REAR - 0.008, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.3, 0.032, 0.02), mats.tail, 0, 0.345, Z_REAR - 0.028, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.14, 0.03, 0.02), mats.tail, side * 0.71, 0.352, Z_REAR - 0.024, 0, 0, side * 0.14, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.022, 0.018), mats.amber, side * 0.79, 0.36, Z_REAR - 0.014, 0, 0, side * 0.14, 1, false)
  }
  if (ctx.detailed) {
    for (const y of [0.27, 0.24]) {
      ctx.add(new THREE.BoxGeometry(0.62, 0.016, 0.02), mats.carbon, 0, y, Z_REAR - 0.03, 0, 0, 0, 1, false)
    }
  }
  // Dark tail panel that carries the twin exhausts, then the diffuser.
  ctx.add(roundedPlate(1.14, 0.34, 0.02, 0.05, 0.006), mats.matte, 0, -0.04, Z_REAR - 0.002, 0, Math.PI, 0)
  addDiffuser(ctx, { width: 1.6, y: -0.3, z: -1.98, length: 0.42, strakes: 6, tilt: 0.34, finDepth: 0.16 })
  // Longer tips so the twin pipes reach past the tail panel.
  addExhaustTips(ctx, ctx.exhausts, 0.058, 0.27)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  curvedSideSkirts(ctx, HULL, { y: -0.34, bars: { z: [0.2, -0.36], y: -0.305, h: 0.042, len: 0.46, mat: mats.accent } })

  for (const side of [-1, 1] as const) {
    // Flush side intake ahead of the rear wheel.
    flushSideIntake(ctx, HULL, side, {
      z: -0.46,
      panel: { y: 0.15, w: 0.5, h: 0.18, depth: 0.035, corner: 0.06 },
      lip: { y: 0.252, w: 0.54, h: 0.052, depth: 0.04, corner: 0.026, dz: 0.02 },
      blade: { y: 0.05, w: 0.46, h: 0.026, depth: 0.04, corner: 0.013, dz: -0.01, out: 0.008 },
      vanes: (c, x, dir, rotY, z) => {
        if (!c.detailed) return
        c.add(roundedPlate(0.44, 0.02, 0.036, 0.01, 0.004), c.mats.carbon, x + dir * 0.01, 0.18, z, 0, rotY, 0.12, 1, false)
      },
    })

    const rotY = (side * Math.PI) / 2
    // Three carbon gill slots behind the front wheel arch.
    for (const z of [0.72, 0.65, 0.58]) {
      ctx.add(roundedPlate(0.15, 0.032, 0.022, 0.012, 0.004), mats.matte, side * (hullWidthAt(HULL, z) * 0.994 + 0.004), 0.14, z, 0, rotY, -0.32, 1, false)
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
