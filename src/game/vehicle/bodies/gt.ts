import * as THREE from 'three'
import { curveValue, extrudePlan, extrudeSide, roundedPlate, type Key } from '../CarGeometry'
import {
  addClosedHull,
  addDiffuser,
  addExhaustTips,
  canopyGeometry,
  clampLod,
  hullWidthAt,
  roofPanelGeometry,
  topStripeGeometry,
  type CanopySpec,
  type HullSpec,
} from './kit'
import type { BodyContext } from './types'

/** Shared helpers for closed-body cars (roadsters, GT coupes, prototypes). */

export function offsetKeys(keys: readonly Key[], dy: number): Array<[number, number]> {
  return keys.map(([z, y]) => [z, y + dy] as [number, number])
}

export interface RoofSpec {
  z0: number
  z1: number
  inset?: number
  lift?: number
}

/** Glass canopy, painted roof panel and A-pillars. */
export function glasshouse(
  ctx: BodyContext,
  spec: CanopySpec,
  roof: RoofSpec | null,
  opts: { pillars?: boolean; glassMat?: THREE.Material } = {},
): void {
  ctx.add(canopyGeometry(spec, ctx.lod), opts.glassMat ?? ctx.mats.glass)
  if (roof) {
    ctx.add(
      roofPanelGeometry(spec, { z0: roof.z0, z1: roof.z1, inset: roof.inset ?? 0.77, lift: roof.lift ?? 0.012 }, ctx.lod),
      ctx.mats.paint,
    )
  }
  if (opts.pillars !== false) {
    for (const side of [-1, 1] as const) {
      const zFront = spec.z1
      const zBase = spec.z0
      const span = (zFront - zBase) * 0.32
      const pts: Array<[number, number, number]> = []
      for (let i = 0; i <= 4; i++) {
        const t = i / 4
        const z = zFront - t * span
        const w = curveValue(spec.width, z)
        const base = Math.min(curveValue(spec.base, z), curveValue(spec.top, z) - 0.02)
        const top = curveValue(spec.top, z)
        const f = 0.07 + 0.76 * t
        // Follow the curved side edge of the windshield up to the roof panel.
        pts.push([side * (w * (1 - 0.52 * f) + 0.006), base + (top - base) * f, z])
      }
      ctx.tube(pts, 0.019, ctx.mats.matte, clampLod(ctx.lod, 6, 5, 4), clampLod(ctx.lod, 16, 10, 6))
    }
  }
}

/** Slim swept LED headlight. x is the lamp centre, side picks the sweep. */
export function slimLamp(
  ctx: BodyContext,
  side: 1 | -1,
  x: number,
  y: number,
  z: number,
  len: number,
  height: number,
  rx = 0.16,
  ry = -side * 0.36,
  drl = true,
): void {
  const mats = ctx.mats
  const n = clampLod(ctx.lod, 20, 14, 8)
  ctx.add(new THREE.SphereGeometry(1, n, clampLod(ctx.lod, 10, 8, 6)), mats.headlight, x, y, z, rx, ry, 0, [height * 1.3, height, len])
  ctx.add(
    new THREE.SphereGeometry(1, n, clampLod(ctx.lod, 10, 8, 6)),
    mats.lens,
    x,
    y + 0.004,
    z,
    rx,
    ry,
    0,
    [height * 1.48, height * 1.3, len * 1.07],
    false,
  )
  ctx.add(
    new THREE.SphereGeometry(1, 12, 6),
    mats.headGlow,
    x,
    y + 0.004,
    z + 0.015,
    rx,
    ry,
    0,
    [height * 1.05, height * 0.72, len * 0.64],
    false,
  )
  if (drl && ctx.detailed) {
    ctx.add(new THREE.BoxGeometry(0.022, 0.012, len * 1.12), mats.drl, x - side * 0.015, y + height * 0.9, z + 0.01, rx, ry, side * 0.045, 1, false)
    ctx.add(new THREE.BoxGeometry(0.018, 0.01, len * 0.78), mats.drl, x + side * 0.028, y + height * 0.96, z - 0.01, rx, ry, -side * 0.035, 1, false)
  }
}

/** Round projector lamp with a DRL ring (endurance roadster, prototypes). */
export function roundLamp(ctx: BodyContext, x: number, y: number, z: number, r: number, ring = true): void {
  const mats = ctx.mats
  const n = clampLod(ctx.lod, 22, 14, 8)
  const housing = new THREE.CylinderGeometry(r * 1.06, r * 1.1, 0.06, n)
  housing.rotateX(Math.PI / 2)
  ctx.add(housing, mats.headlight, x, y, z)
  ctx.add(new THREE.CircleGeometry(r * 1.04, n), mats.lens, x, y, z + 0.033, 0, 0, 0, 1, false)
  ctx.add(new THREE.CircleGeometry(r * 0.7, n), mats.headGlow, x, y, z + 0.036, 0, 0, 0, 1, false)
  if (ring && ctx.detailed) {
    ctx.add(new THREE.TorusGeometry(r * 0.86, r * 0.1, 6, n), mats.drl, x, y, z + 0.04, 0, 0, 0, 1, false)
  }
  if (ctx.detailed) {
    const projector = new THREE.CylinderGeometry(r * 0.3, r * 0.34, 0.03, clampLod(ctx.lod, 14, 10, 6))
    projector.rotateX(Math.PI / 2)
    ctx.add(projector, mats.steel, x, y, z + 0.045, 0, 0, 0, 1, false)
  }
}

/** Window mirror / race mirror on a carbon stalk. */
export function mirror(ctx: BodyContext, side: 1 | -1, x: number, y: number, z: number, accent = false, s = 1): void {
  ctx.beam([side * (x - 0.15), y - 0.045, z - 0.06], [side * x, y, z], 0.015, ctx.mats.carbon)
  ctx.add(
    new THREE.SphereGeometry(1, clampLod(ctx.lod, 18, 12, 8), clampLod(ctx.lod, 12, 9, 6)),
    accent ? ctx.mats.accent : ctx.mats.paint,
    side * (x + 0.035 * s),
    y + 0.008,
    z,
    0,
    -side * 0.18,
    0,
    [0.08 * s, 0.05 * s, 0.118 * s],
  )
  if (ctx.detailed) {
    ctx.add(
      new THREE.CircleGeometry(0.052 * s, 16),
      ctx.mats.chrome,
      side * (x + 0.032 * s),
      y + 0.006,
      z - 0.116 * s,
      0,
      Math.PI + side * 0.18,
      0,
      [1, 0.78, 1],
      false,
    )
  }
}

/** Pair of carbon hood vents flush with the bodywork. */
export function hoodVent(
  ctx: BodyContext,
  side: 1 | -1,
  cx: number,
  y: number,
  z: number,
  w: number,
  d: number,
  slats = 4,
  tilt = 0.1,
): void {
  ctx.add(roundedPlate(w, d, 0.014, 0.03, 0.003), ctx.mats.matte, side * cx, y, z, -Math.PI / 2 + tilt, 0, 0, 1, false)
  if (!ctx.detailed) return
  for (let k = 0; k < slats; k++) {
    const f = slats === 1 ? 0.5 : k / (slats - 1)
    ctx.add(
      new THREE.BoxGeometry(w * 0.78, 0.012, 0.032),
      ctx.mats.carbon,
      side * cx,
      y + 0.012 + tilt * (0.5 - f) * d * 0.4,
      z - d * 0.36 + f * d * 0.72,
      -0.42 + tilt,
      0,
      0,
      1,
      false,
    )
  }
}

/** Row of louvre slats (engine deck or rear glass). */
export function louvres(ctx: BodyContext, x: number, y: number, z: number, w: number, d: number, slats: number, tilt = -0.3): void {
  if (!ctx.detailed) return
  ctx.add(roundedPlate(w, d, 0.01, 0.03, 0.003), ctx.mats.matte, x, y, z, -Math.PI / 2 + tilt * 0.2, 0, 0, 1, false)
  for (let k = 0; k < slats; k++) {
    const f = slats === 1 ? 0.5 : k / (slats - 1)
    ctx.add(new THREE.BoxGeometry(w * 0.9, 0.012, 0.034), ctx.mats.carbon, x, y + 0.013, z - d * 0.42 + f * d * 0.84, tilt, 0, 0, 1, false)
  }
}

/** Roof air scoop (GT race cars and prototypes). */
export function roofScoop(
  ctx: BodyContext,
  opts: { zFront: number; zRear: number; yBase: number; hFront: number; hRear: number; width: number; mat?: THREE.Material },
): void {
  const { zFront, zRear, yBase, hFront, hRear, width } = opts
  const profile: Array<[number, number]> = [
    [zFront, yBase],
    [zFront + 0.005, yBase + hFront * 0.55],
    [zFront - 0.07, yBase + hFront],
    [zRear, yBase + hRear * 0.72],
    [zRear, yBase],
  ]
  ctx.add(extrudeSide(profile, width, 0.02), opts.mat ?? ctx.mats.paint)
  ctx.add(
    new THREE.SphereGeometry(1, clampLod(ctx.lod, 16, 12, 8), clampLod(ctx.lod, 10, 8, 6)),
    ctx.mats.matte,
    0,
    yBase + hFront * 0.58,
    zFront + 0.006,
    0,
    0,
    0,
    [width * 0.36, hFront * 0.3, 0.025],
    false,
  )
}

/** Dark side intake recess with a body-colour/carbon blade above it. */
export function sideIntake(
  ctx: BodyContext,
  spec: HullSpec,
  side: 1 | -1,
  z: number,
  y: number,
  len: number,
  height: number,
  bladeMat?: THREE.Material,
): void {
  const x = side * (hullWidthAt(spec, z) * 0.975 + 0.012)
  const rotY = (side * Math.PI) / 2
  ctx.add(roundedPlate(len, height, 0.035, 0.06, 0.008), ctx.mats.matte, x, y, z, 0, rotY, 0)
  ctx.add(roundedPlate(len * 1.04, height * 0.24, 0.04, 0.03, 0.006), bladeMat ?? ctx.mats.carbon, x + side * 0.012, y + height * 0.52, z, 0, rotY, 0)
  if (ctx.detailed) {
    ctx.add(roundedPlate(len * 0.5, 0.026, 0.045, 0.012, 0.004), ctx.mats.carbon, x + side * 0.015, y - height * 0.16, z, 0, rotY, 0, 1, false)
  }
}

/** Carbon side skirt with an upswept end blade and optional accent stripe. */
export function sideSkirts(ctx: BodyContext, hull: HullSpec, stripeMat?: THREE.Material): void {
  const halfWidth = curveValue(hull.width, 0)
  for (const side of [-1, 1] as const) {
    const pts: Array<[number, number]> = [
      [side * (halfWidth - 0.15), 0.7],
      [side * (halfWidth - 0.04), 0.62],
      [side * (halfWidth - 0.005), 0.2],
      [side * (halfWidth - 0.005), -0.52],
      [side * (halfWidth - 0.04), -0.74],
      [side * (halfWidth - 0.15), -0.68],
      [side * (halfWidth - 0.13), -0.2],
      [side * (halfWidth - 0.13), 0.35],
    ]
    ctx.add(extrudePlan(pts, 0.026, 0.006), ctx.mats.carbon, 0, -0.31, 0)
    if (stripeMat) {
      // Two short livery bars that follow the sill line of the body.
      for (const z of [0.16, -0.38]) {
        const x = hullWidthAt(hull, z) * 0.942 + 0.006
        ctx.add(new THREE.BoxGeometry(0.02, 0.05, 0.52), stripeMat, side * x, -0.262, z, 0, 0, 0, 1, false)
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Kestrel Enduro: hardtop fastback endurance roadster.
// ---------------------------------------------------------------------------
export function buildKestrelEnduro(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.02,
    zRear: -2.1,
    width: [
      [-2.1, 0.7], [-2.04, 0.78], [-1.9, 0.84], [-1.7, 0.89], [-1.4, 0.92], [-1.18, 0.925],
      [-0.9, 0.91], [-0.6, 0.89], [-0.3, 0.87], [0, 0.86], [0.35, 0.85], [0.72, 0.86],
      [0.98, 0.885], [1.22, 0.9], [1.45, 0.89], [1.72, 0.84], [1.92, 0.74], [2.02, 0.62],
    ],
    fender: [
      [-2.1, 0.24], [-2.04, 0.28], [-1.9, 0.32], [-1.7, 0.36], [-1.42, 0.385], [-1.18, 0.385],
      [-0.9, 0.33], [-0.62, 0.27], [-0.35, 0.24], [0, 0.225], [0.35, 0.235], [0.72, 0.26],
      [0.98, 0.31], [1.22, 0.335], [1.5, 0.2], [1.72, 0.1], [1.9, 0.055], [2.02, 0.02],
    ],
    center: [
      [-2.1, 0.2], [-1.9, 0.27], [-1.5, 0.31], [-1.0, 0.315], [-0.6, 0.28], [-0.35, 0.24],
      [0, 0.215], [0.35, 0.225], [0.6, 0.235], [1.0, 0.17], [1.35, 0.125], [1.65, 0.075],
      [1.9, 0.01], [2.02, -0.05],
    ],
    lower: [
      [-2.1, -0.16], [-2.02, -0.2], [-1.9, -0.26], [-1.72, -0.3], [-1.0, -0.3], [0, -0.3],
      [1.0, -0.3], [1.62, -0.3], [1.82, -0.285], [1.92, -0.24], [2.02, -0.19],
    ],
    arches: [
      { z: 1.22, r: 0.415 },
      { z: -1.18, r: 0.435 },
    ],
  }
  addClosedHull(ctx, hull)

  const canopy: CanopySpec = {
    z0: -1.12,
    z1: 0.58,
    width: [
      [-1.12, 0.26], [-1.0, 0.36], [-0.82, 0.44], [-0.55, 0.5], [-0.2, 0.53], [0.1, 0.545],
      [0.35, 0.55], [0.5, 0.53], [0.58, 0.5],
    ],
    top: [
      [-1.12, 0.35], [-1.0, 0.44], [-0.85, 0.52], [-0.65, 0.585], [-0.42, 0.62], [-0.18, 0.635],
      [0.05, 0.63], [0.22, 0.6], [0.38, 0.53], [0.48, 0.44], [0.58, 0.27],
    ],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.62, z1: 0.3, inset: 0.76 })

  // Carbon targa hoop + painted fastback buttresses to the long tail.
  {
    const z = -0.63
    const w = curveValue(canopy.width, z) + 0.012
    const top = curveValue(canopy.top, z) + 0.028
    const base = curveValue(canopy.base, z) + 0.01
    const pts: Array<[number, number, number]> = []
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI / 2 - (k / 10) * Math.PI
      pts.push([Math.sin(a) * w, base + (top - base) * Math.pow(Math.max(0, Math.cos(a)), 0.65), z])
    }
    ctx.tube(pts, 0.027, mats.carbon, clampLod(ctx.lod, 8, 6, 4), clampLod(ctx.lod, 28, 18, 8))
  }
  const buttress: Array<[number, number]> = [
    [-0.6, 0.52], [-0.8, 0.48], [-1.05, 0.405], [-1.35, 0.335], [-1.78, 0.295],
    [-1.78, 0.26], [-1.3, 0.25], [-0.9, 0.235], [-0.6, 0.225],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.075, 0.012), mats.paint, side * 0.38, 0, 0)
    ctx.add(extrudeSide([[-0.82, 0.5], [-1.05, 0.42], [-1.35, 0.35], [-1.72, 0.312], [-1.72, 0.3], [-1.35, 0.335], [-1.05, 0.405], [-0.84, 0.48]], 0.014, 0.004), mats.accent, side * 0.425, 0, 0, 0, 0, 0, 1, false)
  }

  // Roof scoop: enduro air intake.
  roofScoop(ctx, { zFront: -0.28, zRear: -0.72, yBase: 0.615, hFront: 0.09, hRear: 0.045, width: 0.24 })

  // Front: splitter, wide grille with gold blade, vents, lamps.
  splitterCarbon(ctx, [
    [-0.82, 1.62], [-0.85, 1.88], [-0.74, 2.04], [-0.44, 2.09], [0.44, 2.09],
    [0.74, 2.04], [0.85, 1.88], [0.82, 1.62], [0.6, 1.56], [-0.6, 1.56],
  ], -0.26)
  ctx.add(roundedPlate(0.84, 0.15, 0.05, 0.055, 0.008), mats.matte, 0, -0.075, 2.025)
  ctx.add(roundedPlate(0.3, 0.17, 0.055, 0.035, 0.006), mats.accent, 0, -0.07, 2.045)
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 2; k++) {
      ctx.add(new THREE.BoxGeometry(0.02, 0.012, 0.17), mats.carbon, side * 0.36, -0.035 - k * 0.045, 2.06, 0, -side * 0.08, 0, 1, false)
    }
    hoodVent(ctx, side, 0.27, curveValue(hull.center, 1.25) + 0.018, 1.25, 0.26, 0.36, 4, 0.1)
    roundLamp(ctx, side * 0.6, 0.11, 1.87, 0.086)
    // Endurance auxiliary lamps in the grille.
    roundLamp(ctx, side * 0.25, -0.055, 2.055, 0.066, false)
  }
  ctx.add(topStripeGeometry(hull.center, 0.62, 1.98, 0.14, 0.007), mats.accent)

  // Rear: full-width light bar, ducktail wing, diffuser, exhausts.
  ctx.add(roundedPlate(1.34, 0.11, 0.03, 0.035, 0.006), mats.matte, 0, 0.235, -2.105, 0, Math.PI, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.46, 0.03, 0.016), mats.tail, side * 0.38, 0.24, -2.116, 0, 0, side * 0.03, 1, false)
    ctx.add(new THREE.BoxGeometry(0.1, 0.022, 0.014), mats.amber, side * 0.64, 0.238, -2.114, 0, 0, side * 0.06, 1, false)
  }
  ctx.add(new THREE.BoxGeometry(0.24, 0.02, 0.014), mats.tail, 0, 0.24, -2.118, 0, 0, 0, 1, false)
  louvres(ctx, 0, 0.32, -1.32, 0.42, 0.42, 5, -0.36)
  addDiffuser(ctx, { width: 1.4, y: -0.235, z: -1.98, length: 0.38, strakes: 5, tilt: 0.34 })
  addExhaustTips(ctx, ctx.exhausts, 0.055, 0.17)
  // Low ducktail wing.
  ctx.add(extrudeSide([[-1.94, 0.345], [-2.0, 0.39], [-2.15, 0.405], [-2.175, 0.385], [-2.03, 0.352], [-1.94, 0.325]], 1.5, 0.01), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide([[-1.94, 0.31], [-1.96, 0.405], [-2.16, 0.425], [-2.19, 0.37], [-2.1, 0.31]], 0.024, 0.006), mats.accent, side * 0.755, 0, 0)
    ctx.beam([side * 0.4, 0.3, -1.84], [side * 0.4, 0.385, -2.06], 0.02, mats.carbon, 0.06)
  }

  sideSkirts(ctx, hull, mats.accent)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.95, 0.26, 0.32)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.06) + 0.006), -0.01, 0.06, (side * Math.PI) / 2, 0.15)
    sideIntake(ctx, hull, side, -0.55, 0.09, 0.36, 0.12, mats.carbon)
  }
}

// Front splitter from a plan outline (centred on the slab height).
export function splitterCarbon(ctx: BodyContext, pts: Array<[number, number]>, y: number): void {
  ctx.add(extrudePlan(pts, 0.028, 0.008), ctx.mats.carbon, 0, y, 0)
}

// ---------------------------------------------------------------------------
// 2. Vesper GT: front-engine sprint GT coupe.
// ---------------------------------------------------------------------------
export function buildVesperGt(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.06,
    zRear: -2.04,
    width: [
      [-2.04, 0.68], [-1.98, 0.78], [-1.85, 0.85], [-1.6, 0.9], [-1.3, 0.935], [-1.05, 0.945],
      [-0.8, 0.92], [-0.5, 0.895], [-0.2, 0.875], [0.1, 0.86], [0.45, 0.855], [0.75, 0.87],
      [1.0, 0.895], [1.22, 0.91], [1.45, 0.9], [1.72, 0.85], [1.92, 0.76], [2.06, 0.6],
    ],
    fender: [
      [-2.04, 0.26], [-1.95, 0.31], [-1.75, 0.37], [-1.45, 0.41], [-1.15, 0.42], [-0.85, 0.36],
      [-0.5, 0.28], [-0.2, 0.25], [0.1, 0.235], [0.45, 0.24], [0.75, 0.265], [1.0, 0.315],
      [1.22, 0.34], [1.5, 0.23], [1.75, 0.12], [1.92, 0.06], [2.06, 0.02],
    ],
    center: [
      [-2.04, 0.24], [-1.85, 0.31], [-1.45, 0.34], [-1.05, 0.32], [-0.7, 0.29], [-0.35, 0.255],
      [0, 0.235], [0.35, 0.235], [0.55, 0.245], [0.85, 0.21], [1.2, 0.17], [1.55, 0.12],
      [1.85, 0.06], [2.06, -0.04],
    ],
    lower: [
      [-2.04, -0.17], [-1.97, -0.21], [-1.86, -0.27], [-1.7, -0.3], [-1.0, -0.3], [0, -0.3],
      [1.0, -0.3], [1.62, -0.3], [1.82, -0.285], [1.92, -0.24], [2.06, -0.18],
    ],
    arches: [
      { z: 1.22, r: 0.42 },
      { z: -1.18, r: 0.44 },
    ],
  }
  addClosedHull(ctx, hull)
  const canopy: CanopySpec = {
    z0: -1.4,
    z1: 0.56,
    width: [
      [-1.4, 0.2], [-1.2, 0.35], [-0.95, 0.45], [-0.6, 0.51], [-0.2, 0.54], [0.15, 0.555],
      [0.4, 0.545], [0.56, 0.5],
    ],
    top: [
      [-1.4, 0.31], [-1.2, 0.4], [-0.95, 0.49], [-0.7, 0.555], [-0.45, 0.595], [-0.2, 0.612],
      [0.05, 0.605], [0.25, 0.575], [0.42, 0.505], [0.52, 0.42], [0.56, 0.33],
    ],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.85, z1: 0.22, inset: 0.74 })

  // Hood centre stripe and louvres.
  ctx.add(topStripeGeometry(hull.center, 0.58, 2.02, [[0.6, 0.15], [1.4, 0.125], [2.0, 0.085]], 0.007), mats.accent)
  ctx.add(topStripeGeometry(canopy.top, -0.82, 0.2, [[-0.8, 0.09], [0.25, 0.075]], 0.015, 16), mats.accent)
  for (const side of [-1, 1] as const) {
    hoodVent(ctx, side, 0.27, curveValue(hull.center, 1.28) + 0.018, 1.28, 0.25, 0.36, 4, 0.13)
  }

  // Front: low grille, splitter, slim lamps, corner intakes.
  splitterCarbon(ctx, [
    [-0.84, 1.62], [-0.87, 1.9], [-0.76, 2.08], [-0.46, 2.12], [0.46, 2.12],
    [0.76, 2.08], [0.87, 1.9], [0.84, 1.62], [0.6, 1.56], [-0.6, 1.56],
  ], -0.265)
  ctx.add(roundedPlate(0.9, 0.14, 0.055, 0.06, 0.008), mats.matte, 0, -0.075, 2.075)
  ctx.add(roundedPlate(0.9, 0.026, 0.06, 0.012, 0.004), mats.accent, 0, -0.005, 2.082, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(roundedPlate(0.24, 0.11, 0.05, 0.04, 0.006), mats.matte, side * 0.6, -0.09, 2.055, 0, -side * 0.28, 0)
    slimLamp(ctx, side, side * 0.6, 0.105, 1.855, 0.27, 0.024, 0.16, -side * 0.36)
  }
  ctx.add(new THREE.CircleGeometry(0.03, 4), mats.bronze, 0, -0.07, 2.096, 0, 0, Math.PI / 4, [1, 0.7, 1], false)

  // Rear: full-width light blade, ducktail lip, louvres, diffuser, exhausts.
  ctx.add(roundedPlate(1.32, 0.1, 0.035, 0.035, 0.006), mats.matte, 0, 0.245, -2.045, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.18, 0.026, 0.016), mats.tail, 0, 0.25, -2.06, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.13, 0.022, 0.016), mats.tail, side * 0.67, 0.252, -2.055, 0, 0, side * 0.1, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.02, 0.015), mats.amber, side * 0.75, 0.25, -2.048, 0, 0, side * 0.12, 1, false)
  }
  ctx.add(extrudeSide([[-1.84, 0.33], [-1.94, 0.365], [-2.05, 0.375], [-2.065, 0.355], [-1.96, 0.34], [-1.84, 0.315]], 1.56, 0.01), mats.paint, 0, 0, 0)
  louvres(ctx, 0, 0.325, -1.66, 0.5, 0.24, 4, -0.18)
  addDiffuser(ctx, { width: 1.42, y: -0.235, z: -1.96, length: 0.4, strakes: 5, tilt: 0.34 })
  addExhaustTips(ctx, ctx.exhausts, 0.058, 0.17)

  sideSkirts(ctx, hull)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.955, 0.26, 0.34)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.05) + 0.007), -0.02, 0.05, (side * Math.PI) / 2, 0.15)
    // Accent fender vent behind the front wheel and a rear-quarter blade.
    ctx.add(roundedPlate(0.3, 0.055, 0.025, 0.025, 0.005), mats.accent, side * (hullWidthAt(hull, 0.72) * 0.985), 0.08, 0.72, 0, (side * Math.PI) / 2, 0)
    sideIntake(ctx, hull, side, -0.5, 0.12, 0.42, 0.1, mats.carbon)
    // Fuel filler (left side).
    if (side === 1) {
      const z = -0.86
      ctx.add(new THREE.CircleGeometry(0.052, 20), mats.machined, hullWidthAt(hull, z) * 0.955, 0.16, z, 0, Math.PI / 2, 0, 1, false)
      ctx.add(new THREE.CircleGeometry(0.036, 16), mats.matte, hullWidthAt(hull, z) * 0.958, 0.16, z, 0, Math.PI / 2, 0, 1, false)
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Talon GT: aero-focused mid-engine GT racer.
// ---------------------------------------------------------------------------
export function buildTalonGt(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.06,
    zRear: -2.06,
    width: [
      [-2.06, 0.72], [-1.98, 0.82], [-1.82, 0.9], [-1.55, 0.94], [-1.25, 0.955], [-1.0, 0.95],
      [-0.7, 0.92], [-0.35, 0.89], [0, 0.87], [0.35, 0.86], [0.7, 0.87], [0.98, 0.9],
      [1.22, 0.915], [1.45, 0.9], [1.7, 0.85], [1.9, 0.76], [2.06, 0.58],
    ],
    fender: [
      [-2.06, 0.3], [-1.95, 0.36], [-1.75, 0.41], [-1.45, 0.44], [-1.15, 0.445], [-0.85, 0.39],
      [-0.55, 0.3], [-0.25, 0.25], [0.05, 0.23], [0.35, 0.235], [0.7, 0.26], [0.98, 0.305],
      [1.22, 0.33], [1.45, 0.25], [1.7, 0.13], [1.88, 0.06], [2.06, 0.015],
    ],
    center: [
      [-2.06, 0.24], [-1.85, 0.34], [-1.45, 0.37], [-1.0, 0.36], [-0.6, 0.33], [-0.3, 0.28],
      [0, 0.235], [0.3, 0.22], [0.55, 0.225], [0.9, 0.19], [1.3, 0.13], [1.7, 0.07],
      [1.95, 0.02], [2.06, -0.07],
    ],
    lower: [
      [-2.06, -0.18], [-1.98, -0.22], [-1.86, -0.27], [-1.7, -0.3], [-1, -0.3], [0, -0.3],
      [1, -0.3], [1.62, -0.3], [1.82, -0.285], [1.92, -0.24], [2.06, -0.19],
    ],
    arches: [
      { z: 1.22, r: 0.425 },
      { z: -1.18, r: 0.44 },
    ],
  }
  addClosedHull(ctx, hull)
  const canopy: CanopySpec = {
    z0: -0.98,
    z1: 0.44,
    width: [
      [-0.98, 0.26], [-0.85, 0.38], [-0.6, 0.47], [-0.25, 0.52], [0.08, 0.535], [0.32, 0.52], [0.44, 0.48],
    ],
    top: [
      [-0.98, 0.4], [-0.86, 0.47], [-0.68, 0.545], [-0.45, 0.595], [-0.2, 0.615], [0.05, 0.6],
      [0.22, 0.555], [0.35, 0.475], [0.44, 0.38],
    ],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.7, z1: 0.08, inset: 0.75 })

  // Flying buttresses + louvred engine deck.
  const buttress: Array<[number, number]> = [
    [-0.6, 0.545], [-0.8, 0.505], [-1.05, 0.425], [-1.42, 0.39], [-1.42, 0.35],
    [-1.0, 0.36], [-0.7, 0.38], [-0.6, 0.4],
  ]
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(buttress, 0.08, 0.012), mats.paint, side * 0.405, 0, 0)
    ctx.add(extrudeSide([[-0.86, 0.5], [-1.05, 0.435], [-1.4, 0.4], [-1.4, 0.385], [-1.05, 0.42], [-0.88, 0.485]], 0.015, 0.004), mats.accent, side * 0.452, 0, 0, 0, 0, 0, 1, false)
  }
  louvres(ctx, 0, 0.385, -1.22, 0.52, 0.5, 6, -0.18)
  // Roof scoop feeding the mid engine.
  roofScoop(ctx, { zFront: -0.76, zRear: -1.28, yBase: 0.43, hFront: 0.1, hRear: 0.06, width: 0.3 })

  // Swan-neck rear wing.
  ctx.add(extrudeSide([[-1.84, 0.55], [-1.87, 0.62], [-2.08, 0.7], [-2.14, 0.7], [-2.12, 0.672], [-1.92, 0.595]], 1.74, 0.01), mats.carbon, 0, 0, 0)
  ctx.add(extrudeSide([[-2.04, 0.715], [-2.07, 0.76], [-2.22, 0.79], [-2.26, 0.78], [-2.24, 0.755], [-2.1, 0.73]], 1.74, 0.008), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide([[-1.78, 0.4], [-1.8, 0.76], [-2.16, 0.84], [-2.28, 0.78], [-2.28, 0.42], [-2.06, 0.34], [-1.86, 0.34]], 0.026, 0.006), mats.carbon, side * 0.882, 0, 0)
    ctx.add(roundedPlate(0.4, 0.075, 0.022, 0.025, 0.006), mats.accent, side * 0.902, 0.71, -2.03, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.902, 0.54, -2.02, (side * Math.PI) / 2, 0.1)
    ctx.tube(
      [
        [side * 0.3, 0.37, -1.52],
        [side * 0.3, 0.52, -1.76],
        [side * 0.3, 0.65, -1.94],
        [side * 0.3, 0.705, -2.03],
      ],
      0.023,
      mats.carbon,
      clampLod(ctx.lod, 8, 6, 4),
      clampLod(ctx.lod, 16, 10, 6),
    )
  }

  // Front: low nose, splitter with canards, blade lamps, hood vents.
  splitterCarbon(ctx, [
    [-0.86, 1.62], [-0.9, 1.9], [-0.78, 2.09], [-0.46, 2.13], [0.46, 2.13],
    [0.78, 2.09], [0.9, 1.9], [0.86, 1.62], [0.6, 1.56], [-0.6, 1.56],
  ], -0.265)
  ctx.add(roundedPlate(0.74, 0.12, 0.05, 0.05, 0.008), mats.matte, 0, -0.085, 2.07)
  ctx.add(roundedPlate(0.34, 0.14, 0.055, 0.04, 0.006), mats.accentAlt, 0, -0.08, 2.088)
  for (const side of [-1, 1] as const) {
    slimLamp(ctx, side, side * 0.62, 0.085, 1.855, 0.28, 0.02, 0.14, -side * 0.38)
    hoodVent(ctx, side, 0.23, curveValue(hull.center, 1.22) + 0.018, 1.22, 0.24, 0.38, 4, 0.14)
    // Dive planes on the bumper corners.
    ctx.add(new THREE.BoxGeometry(0.18, 0.014, 0.2), mats.accent, side * 0.78, -0.12, 1.98, 0.16, side * 0.22, side * 0.16)
    ctx.add(new THREE.BoxGeometry(0.15, 0.014, 0.18), mats.carbon, side * 0.79, -0.19, 1.96, 0.2, side * 0.22, side * 0.16)
    ctx.add(roundedPlate(0.22, 0.09, 0.04, 0.035, 0.006), mats.matte, side * 0.6, -0.1, 2.06, 0, -side * 0.32, 0)
  }
  ctx.add(topStripeGeometry(hull.center, 0.5, 2.0, [[0.55, 0.16], [1.4, 0.13], [1.95, 0.08]], 0.007), mats.accent)

  // Rear: mesh panel, slim lights, big diffuser, high twin exhausts.
  ctx.add(roundedPlate(1.34, 0.2, 0.04, 0.05, 0.006), mats.matte, 0, 0.33, -2.055, 0, Math.PI, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.44, 0.03, 0.016), mats.tail, side * 0.42, 0.36, -2.066, 0, 0, side * 0.06, 1, false)
    ctx.add(new THREE.BoxGeometry(0.08, 0.02, 0.014), mats.amber, side * 0.68, 0.355, -2.064, 0, 0, side * 0.1, 1, false)
  }
  for (let k = 0; k < 5; k++) {
    ctx.add(new THREE.BoxGeometry(0.78, 0.014, 0.02), mats.carbon, 0, 0.28 + k * 0.024, -2.062, 0, 0, 0, 1, false)
  }
  addDiffuser(ctx, { width: 1.46, y: -0.245, z: -1.98, length: 0.44, strakes: 6, tilt: 0.38, finDepth: 0.18 })
  addExhaustTips(ctx, ctx.exhausts, 0.06, 0.16)

  sideSkirts(ctx, hull, mats.accentAlt)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.97, 0.27, 0.28, true, 0.9)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.02) + 0.007), -0.02, 0.02, (side * Math.PI) / 2, 0.145)
    sideIntake(ctx, hull, side, -0.6, 0.13, 0.46, 0.2, mats.accent)
  }
}

// ---------------------------------------------------------------------------
// 4. Aurelia RS: GT3/GT2 homologation race coupe.
// ---------------------------------------------------------------------------
export function buildAureliaRs(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.06,
    zRear: -2.08,
    width: [
      [-2.08, 0.72], [-2.0, 0.83], [-1.85, 0.91], [-1.55, 0.95], [-1.25, 0.965], [-1.0, 0.955],
      [-0.7, 0.93], [-0.35, 0.9], [0, 0.885], [0.35, 0.875], [0.7, 0.885], [0.98, 0.915],
      [1.22, 0.93], [1.45, 0.915], [1.72, 0.86], [1.92, 0.77], [2.06, 0.6],
    ],
    fender: [
      [-2.08, 0.3], [-1.97, 0.37], [-1.78, 0.43], [-1.45, 0.46], [-1.15, 0.465], [-0.85, 0.4],
      [-0.55, 0.31], [-0.25, 0.26], [0.05, 0.24], [0.35, 0.245], [0.7, 0.27], [0.98, 0.32],
      [1.22, 0.35], [1.45, 0.26], [1.7, 0.14], [1.9, 0.065], [2.06, 0.02],
    ],
    center: [
      [-2.08, 0.25], [-1.9, 0.34], [-1.5, 0.36], [-1.05, 0.345], [-0.65, 0.31], [-0.3, 0.26],
      [0, 0.24], [0.35, 0.24], [0.55, 0.255], [0.9, 0.22], [1.3, 0.16], [1.65, 0.1],
      [1.9, 0.04], [2.06, -0.05],
    ],
    lower: [
      [-2.08, -0.17], [-2.0, -0.22], [-1.87, -0.28], [-1.7, -0.3], [-1, -0.3], [0, -0.3],
      [1, -0.3], [1.62, -0.3], [1.82, -0.28], [1.92, -0.24], [2.06, -0.19],
    ],
    arches: [
      { z: 1.22, r: 0.43 },
      { z: -1.18, r: 0.445 },
    ],
  }
  addClosedHull(ctx, hull)
  const canopy: CanopySpec = {
    z0: -1.05,
    z1: 0.5,
    width: [
      [-1.05, 0.28], [-0.9, 0.4], [-0.6, 0.49], [-0.25, 0.535], [0.1, 0.55], [0.35, 0.54], [0.5, 0.5],
    ],
    top: [
      [-1.05, 0.42], [-0.9, 0.5], [-0.65, 0.585], [-0.4, 0.62], [-0.15, 0.63], [0.1, 0.61],
      [0.28, 0.56], [0.42, 0.47], [0.5, 0.36],
    ],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.78, z1: 0.14, inset: 0.74 })
  ctx.add(topStripeGeometry(hull.center, 0.56, 2.0, [[0.6, 0.2], [1.4, 0.16], [2.0, 0.09]], 0.007), mats.accent)
  ctx.add(topStripeGeometry(canopy.top, -0.76, 0.12, [[-0.75, 0.11], [0.28, 0.08]], 0.015, 16), mats.accent)
  roofScoop(ctx, { zFront: -0.4, zRear: -1.0, yBase: 0.575, hFront: 0.11, hRear: 0.065, width: 0.3 })

  // Hood louvres (two banks) and vents.
  for (const side of [-1, 1] as const) {
    louvres(ctx, side * 0.27, curveValue(hull.center, 1.14) + 0.022, 1.14, 0.26, 0.46, 5, 0.1)
    hoodVent(ctx, side, 0.54, curveValue(hull.center, 1.0) + 0.02, 1.0, 0.14, 0.24, 3, 0.12)
  }

  // GT3 wing with uprights.
  ctx.add(extrudeSide([[-1.86, 0.62], [-1.89, 0.68], [-2.12, 0.77], [-2.18, 0.765], [-2.16, 0.74], [-1.94, 0.66]], 1.8, 0.012), mats.carbon, 0, 0, 0)
  ctx.add(extrudeSide([[-2.07, 0.785], [-2.1, 0.83], [-2.26, 0.865], [-2.3, 0.855], [-2.28, 0.83], [-2.13, 0.8]], 1.8, 0.01), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide([[-1.8, 0.42], [-1.82, 0.82], [-2.2, 0.9], [-2.34, 0.84], [-2.34, 0.44], [-2.1, 0.35], [-1.88, 0.35]], 0.028, 0.006), mats.accent, side * 0.912, 0, 0)
    ctx.addRoundel(side * 0.931, 0.62, -2.05, (side * Math.PI) / 2, 0.105)
    ctx.beam([side * 0.34, 0.35, -1.58], [side * 0.34, 0.64, -1.96], 0.028, mats.carbon, 0.1)
    ctx.beam([side * 0.34, 0.36, -1.7], [side * 0.34, 0.7, -2.06], 0.02, mats.carbon, 0.075)
    // Race canards.
    for (let k = 0; k < 2; k++) {
      ctx.add(new THREE.BoxGeometry(0.2, 0.015, 0.22), k === 0 ? mats.accentAlt : mats.carbon, side * 0.8, -0.07 - k * 0.075, 1.97, 0.16, side * 0.22, side * 0.14)
    }
    // Wide arch vents above the wheels.
    ctx.add(roundedPlate(0.34, 0.06, 0.03, 0.03, 0.005), mats.carbon, side * (hullWidthAt(hull, 1.22) * 0.9), 0.26, 1.05, -0.4, (side * Math.PI) / 2, 0, 1, false)
  }

  // Front: deep splitter with end fences, black grille, twin-strip lamps.
  splitterCarbon(ctx, [
    [-0.88, 1.6], [-0.92, 1.9], [-0.8, 2.1], [-0.46, 2.14], [0.46, 2.14],
    [0.8, 2.1], [0.92, 1.9], [0.88, 1.6], [0.6, 1.54], [-0.6, 1.54],
  ], -0.27)
  ctx.add(roundedPlate(0.86, 0.15, 0.055, 0.055, 0.008), mats.matte, 0, -0.08, 2.07)
  ctx.add(roundedPlate(0.28, 0.165, 0.06, 0.035, 0.006), mats.accent, 0, -0.075, 2.086)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.02, 0.14, 0.24), mats.carbon, side * 0.9, -0.24, 1.86, 0, 0, 0, 1, false)
    ctx.add(roundedPlate(0.3, 0.11, 0.05, 0.04, 0.006), mats.matte, side * 0.62, -0.085, 2.05, 0, -side * 0.3, 0)
    slimLamp(ctx, side, side * 0.62, 0.12, 1.86, 0.26, 0.024, 0.16, -side * 0.34)
    ctx.add(new THREE.BoxGeometry(0.026, 0.015, 0.28), mats.drl, side * 0.585, 0.142, 1.868, 0.16, -side * 0.34, side * 0.05, 1, false)
    ctx.add(new THREE.BoxGeometry(0.022, 0.013, 0.22), mats.drl, side * 0.63, 0.155, 1.862, 0.16, -side * 0.34, -side * 0.05, 1, false)
  }

  // Rear: dark fascia, light bar, diffuser, exhausts.
  ctx.add(roundedPlate(1.38, 0.16, 0.04, 0.045, 0.006), mats.matte, 0, 0.32, -2.075, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.16, 0.03, 0.016), mats.tail, 0, 0.33, -2.086, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.12, 0.03, 0.016), mats.tail, side * 0.68, 0.33, -2.082, 0, 0, side * 0.08, 1, false)
    ctx.add(new THREE.BoxGeometry(0.06, 0.02, 0.015), mats.amber, side * 0.76, 0.328, -2.078, 0, 0, side * 0.1, 1, false)
  }
  louvres(ctx, 0, 0.35, -1.35, 0.5, 0.34, 5, -0.32)
  addDiffuser(ctx, { width: 1.5, y: -0.24, z: -1.99, length: 0.44, strakes: 6, tilt: 0.38, finDepth: 0.18 })
  addExhaustTips(ctx, ctx.exhausts, 0.06, 0.17)

  sideSkirts(ctx, hull, mats.accentAlt)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.98, 0.27, 0.3, true, 0.85)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.08) + 0.007), -0.02, 0.08, (side * Math.PI) / 2, 0.15)
    sideIntake(ctx, hull, side, -0.62, 0.12, 0.46, 0.17, mats.carbon)
  }
}

// ---------------------------------------------------------------------------
// 5. Sovereign S: elite flagship GT / hypercar.
// ---------------------------------------------------------------------------
export function buildSovereignS(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.1,
    zRear: -2.1,
    width: [
      [-2.1, 0.68], [-2.02, 0.8], [-1.86, 0.89], [-1.55, 0.94], [-1.25, 0.965], [-1.0, 0.955],
      [-0.7, 0.93], [-0.35, 0.9], [0, 0.88], [0.35, 0.87], [0.7, 0.88], [0.98, 0.91],
      [1.22, 0.93], [1.45, 0.915], [1.72, 0.86], [1.95, 0.76], [2.1, 0.56],
    ],
    fender: [
      [-2.1, 0.28], [-2.0, 0.35], [-1.8, 0.42], [-1.45, 0.455], [-1.15, 0.46], [-0.85, 0.4],
      [-0.55, 0.3], [-0.25, 0.24], [0.05, 0.215], [0.35, 0.22], [0.7, 0.245], [0.98, 0.29],
      [1.22, 0.315], [1.45, 0.225], [1.7, 0.11], [1.92, 0.05], [2.1, 0.01],
    ],
    center: [
      [-2.1, 0.22], [-1.9, 0.32], [-1.5, 0.35], [-1.05, 0.33], [-0.65, 0.3], [-0.3, 0.25],
      [0, 0.22], [0.35, 0.215], [0.55, 0.22], [0.9, 0.18], [1.3, 0.125], [1.7, 0.06],
      [1.95, 0.005], [2.1, -0.075],
    ],
    lower: [
      [-2.1, -0.15], [-2.02, -0.2], [-1.88, -0.27], [-1.7, -0.3], [-1, -0.3], [0, -0.3],
      [1, -0.3], [1.62, -0.3], [1.85, -0.28], [1.96, -0.23], [2.1, -0.17],
    ],
    arches: [
      { z: 1.22, r: 0.43 },
      { z: -1.18, r: 0.445 },
    ],
  }
  addClosedHull(ctx, hull)
  const canopy: CanopySpec = {
    z0: -1.1,
    z1: 0.4,
    width: [
      [-1.1, 0.24], [-0.95, 0.37], [-0.68, 0.46], [-0.3, 0.51], [0.05, 0.52], [0.25, 0.5], [0.4, 0.45],
    ],
    top: [
      [-1.1, 0.38], [-0.95, 0.46], [-0.7, 0.53], [-0.4, 0.565], [-0.1, 0.575], [0.12, 0.55],
      [0.27, 0.49], [0.37, 0.4], [0.4, 0.34],
    ],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.78, z1: 0.1, inset: 0.74 })
  // Gold centre stripe over nose and roof, with a matching engine cover spine.
  ctx.add(topStripeGeometry(hull.center, 0.42, 2.04, [[0.5, 0.085], [1.4, 0.075], [2.0, 0.045]], 0.007), mats.accent)
  ctx.add(topStripeGeometry(canopy.top, -0.74, 0.08, [[-0.72, 0.06], [0.22, 0.05]], 0.015, 14), mats.accent)
  roofScoop(ctx, { zFront: -0.38, zRear: -0.95, yBase: 0.535, hFront: 0.1, hRear: 0.055, width: 0.27 })

  // Engine deck louvres.
  louvres(ctx, 0, 0.36, -1.35, 0.46, 0.56, 7, -0.16)
  for (const side of [-1, 1] as const) {
    hoodVent(ctx, side, 0.25, curveValue(hull.center, 1.2) + 0.018, 1.2, 0.22, 0.38, 4, 0.12)
    ctx.add(roundedPlate(0.26, 0.1, 0.04, 0.035, 0.006), mats.matte, side * 0.6, -0.08, 2.085, 0, -side * 0.34, 0)
    slimLamp(ctx, side, side * 0.64, 0.075, 1.9, 0.3, 0.018, 0.12, -side * 0.42)
    // Vertical daytime light blades at the bumper corners.
    ctx.add(new THREE.BoxGeometry(0.022, 0.12, 0.03), mats.drl, side * 0.74, 0.01, 1.98, 0.2, -side * 0.4, side * 0.2, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.014, 0.2), mats.accent, side * 0.76, -0.17, 1.9, 0.18, side * 0.24, side * 0.14)
  }

  // Active swan-neck rear wing (elite aero).
  ctx.add(extrudeSide([[-1.88, 0.55], [-1.9, 0.6], [-2.08, 0.66], [-2.12, 0.655], [-2.1, 0.635], [-1.93, 0.58]], 1.58, 0.01), mats.carbon, 0, 0, 0)
  ctx.add(extrudeSide([[-2.04, 0.67], [-2.06, 0.7], [-2.19, 0.725], [-2.22, 0.718], [-2.2, 0.7], [-2.08, 0.68]], 1.58, 0.008), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide([[-1.8, 0.4], [-1.82, 0.7], [-2.12, 0.77], [-2.24, 0.72], [-2.24, 0.42], [-2.04, 0.34], [-1.86, 0.34]], 0.024, 0.006), mats.carbon, side * 0.802, 0, 0)
    ctx.add(roundedPlate(0.36, 0.07, 0.022, 0.025, 0.006), mats.accent, side * 0.82, 0.685, -2.03, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.821, 0.535, -2.02, (side * Math.PI) / 2, 0.095)
    ctx.tube(
      [
        [side * 0.26, 0.36, -1.48],
        [side * 0.26, 0.5, -1.72],
        [side * 0.26, 0.62, -1.9],
        [side * 0.26, 0.665, -1.99],
      ],
      0.02,
      mats.accent,
      clampLod(ctx.lod, 8, 6, 4),
      clampLod(ctx.lod, 16, 10, 6),
    )
  }

  // Front: sharp splitter with fences.
  splitterCarbon(ctx, [
    [-0.88, 1.6], [-0.94, 1.92], [-0.8, 2.12], [-0.44, 2.16], [0.44, 2.16],
    [0.8, 2.12], [0.94, 1.92], [0.88, 1.6], [0.6, 1.54], [-0.6, 1.54],
  ], -0.27)
  ctx.add(roundedPlate(0.8, 0.11, 0.055, 0.045, 0.008), mats.matte, 0, -0.085, 2.1)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.02, 0.13, 0.22), mats.carbon, side * 0.92, -0.245, 1.9, 0, 0, 0, 1, false)
  }

  // Rear: full-width light blade, huge diffuser, high twin exhausts.
  ctx.add(roundedPlate(1.4, 0.14, 0.04, 0.045, 0.006), mats.matte, 0, 0.32, -2.095, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.24, 0.024, 0.016), mats.tail, 0, 0.325, -2.106, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.1, 0.024, 0.016), mats.tail, side * 0.7, 0.327, -2.1, 0, 0, side * 0.08, 1, false)
    ctx.add(new THREE.BoxGeometry(0.055, 0.02, 0.015), mats.amber, side * 0.77, 0.324, -2.094, 0, 0, side * 0.1, 1, false)
  }
  addDiffuser(ctx, { width: 1.6, y: -0.235, z: -2.0, length: 0.5, strakes: 7, tilt: 0.4, finDepth: 0.2 })
  addExhaustTips(ctx, ctx.exhausts, 0.062, 0.17)

  sideSkirts(ctx, hull, mats.accent)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.985, 0.26, 0.3, true, 0.85)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.06) + 0.007), -0.015, 0.06, (side * Math.PI) / 2, 0.15)
    sideIntake(ctx, hull, side, -0.62, 0.12, 0.52, 0.22, mats.accent)
  }
}

