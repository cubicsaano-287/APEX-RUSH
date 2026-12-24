import * as THREE from 'three'
import { curveValue, extrudeSide } from '../CarGeometry'
import {
  addClosedHull,
  addDiffuser,
  addExhaustTips,
  clampLod,
  hullWidthAt,
  topStripeGeometry,
  type CanopySpec,
  type HullSpec,
} from './kit'
import { glasshouse, hoodVent, louvres, mirror, offsetKeys, roofScoop, roundLamp, sideIntake, sideSkirts, splitterCarbon } from './gt'
import type { BodyContext } from './types'

/** Closed-cockpit endurance prototypes: low fender humps, bubble canopy, shark fin, big wing. */

function fin(ctx: BodyContext, zFront: number, zRear: number, yFront: number, yRear: number, mat: THREE.Material, stripe?: THREE.Material): void {
  const shape = new THREE.Shape()
  shape.moveTo(-zFront, yFront)
  shape.lineTo(-zRear, yRear)
  shape.lineTo(-zRear, yRear - 0.045)
  shape.lineTo(-zFront, yFront - 0.17)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 })
  geo.translate(0, 0, -0.012)
  geo.rotateY(Math.PI / 2)
  ctx.add(geo, mat)
  if (stripe && ctx.detailed) {
    const z0 = zFront - 0.02
    const z1 = zRear + 0.02
    const y0 = yFront - 0.1
    const y1 = yRear - 0.02
    const s = new THREE.Shape()
    s.moveTo(-z0, y0)
    s.lineTo(-z1, y1)
    s.lineTo(-z1, y1 - 0.035)
    s.lineTo(-z0, y0 - 0.03)
    s.closePath()
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false })
    g.translate(0, 0, -0.015)
    g.rotateY(Math.PI / 2)
    ctx.add(g, stripe)
  }
}

function wingPylon(ctx: BodyContext, side: 1 | -1, x: number, zDeck: number, yDeck: number, zWing: number, yWing: number): void {
  ctx.beam([side * x, yDeck, zDeck], [side * x, yWing - 0.02, zWing], 0.026, ctx.mats.carbon, 0.11)
}

function headlightStrip(ctx: BodyContext, side: 1 | -1, x: number, y: number, z: number, len: number, height: number): void {
  const mats = ctx.mats
  const n = clampLod(ctx.lod, 18, 12, 8)
  ctx.add(new THREE.SphereGeometry(1, n, 8), mats.headlight, x, y, z, 0.18, -side * 0.3, 0, [height * 1.3, height, len])
  ctx.add(new THREE.SphereGeometry(1, n, 8), mats.lens, x, y + 0.004, z, 0.18, -side * 0.3, 0, [height * 1.45, height * 1.25, len * 1.06], false)
  ctx.add(new THREE.SphereGeometry(1, 12, 6), mats.headGlow, x, y + 0.004, z + 0.012, 0.18, -side * 0.3, 0, [height * 1.0, height * 0.7, len * 0.62], false)
  if (ctx.detailed) {
    ctx.add(new THREE.BoxGeometry(0.022, 0.012, len * 1.16), mats.drl, x, y + height * 0.95, z + 0.005, 0.18, -side * 0.3, 0, 1, false)
  }
}

// ---------------------------------------------------------------------------
// Talon R: B-tier endurance bruiser prototype.
// ---------------------------------------------------------------------------
export function buildTalonR(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.1,
    zRear: -2.12,
    width: [
      [-2.12, 0.72], [-2.04, 0.83], [-1.88, 0.91], [-1.6, 0.945], [-1.3, 0.955], [-1.05, 0.95],
      [-0.75, 0.925], [-0.4, 0.895], [-0.05, 0.875], [0.3, 0.865], [0.65, 0.875], [0.95, 0.905],
      [1.22, 0.93], [1.48, 0.915], [1.75, 0.86], [1.95, 0.78], [2.1, 0.62],
    ],
    fender: [
      [-2.12, 0.3], [-2.0, 0.36], [-1.8, 0.42], [-1.45, 0.455], [-1.15, 0.46], [-0.88, 0.42],
      [-0.6, 0.33], [-0.3, 0.25], [0, 0.2], [0.25, 0.21], [0.45, 0.26], [0.72, 0.24],
      [0.98, 0.33], [1.22, 0.365], [1.45, 0.32], [1.65, 0.2], [1.85, 0.1], [2.0, 0.045], [2.1, 0.01],
    ],
    center: [
      [-2.12, 0.22], [-1.9, 0.32], [-1.5, 0.36], [-1.05, 0.35], [-0.65, 0.32], [-0.3, 0.27],
      [0, 0.24], [0.3, 0.2], [0.55, 0.17], [0.9, 0.13], [1.3, 0.09], [1.7, 0.06], [1.95, 0.03], [2.1, -0.03],
    ],
    lower: [
      [-2.12, -0.16], [-2.04, -0.21], [-1.9, -0.27], [-1.72, -0.3], [-1, -0.3], [0, -0.3],
      [1, -0.3], [1.62, -0.3], [1.85, -0.28], [1.96, -0.23], [2.1, -0.18],
    ],
    arches: [
      { z: 1.22, r: 0.43 },
      { z: -1.18, r: 0.445 },
    ],
  }
  addClosedHull(ctx, hull)
  const canopy: CanopySpec = {
    z0: -1.02,
    z1: 0.34,
    width: [[-1.02, 0.3], [-0.88, 0.41], [-0.6, 0.48], [-0.25, 0.515], [0.05, 0.52], [0.22, 0.5], [0.34, 0.46]],
    top: [[-1.02, 0.44], [-0.88, 0.51], [-0.65, 0.57], [-0.4, 0.61], [-0.12, 0.62], [0.1, 0.6], [0.22, 0.55], [0.34, 0.42]],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.72, z1: 0.08, inset: 0.76 })
  ctx.add(topStripeGeometry(hull.center, 0.36, 2.02, [[0.45, 0.2], [1.4, 0.17], [2.0, 0.09]], 0.007), mats.accent)
  ctx.add(topStripeGeometry(canopy.top, -0.7, 0.06, [[-0.68, 0.11], [0.24, 0.085]], 0.015, 14), mats.accent)
  roofScoop(ctx, { zFront: -0.72, zRear: -1.36, yBase: 0.4, hFront: 0.16, hRear: 0.09, width: 0.3 })
  fin(ctx, -0.95, -1.92, 0.55, 0.3, mats.accent, mats.accentAlt)

  // Front fender vents and headlights.
  for (const side of [-1, 1] as const) {
    const fx = side * (hullWidthAt(hull, 1.22) * 0.82)
    ctx.add(new THREE.BoxGeometry(0.3, 0.028, 0.5), mats.matte, fx, curveValue(hull.fender, 1.2) + 0.012, 1.2, 0.08, 0, side * 0.16, 1, false)
    if (ctx.detailed) {
      for (let k = 0; k < 5; k++) {
        ctx.add(new THREE.BoxGeometry(0.24, 0.014, 0.035), mats.carbon, fx, curveValue(hull.fender, 1.2) + 0.028, 0.98 + k * 0.085, 0.05, 0, side * 0.16, 1, false)
      }
    }
    roundLamp(ctx, side * 0.64, 0.17, 1.86, 0.078)
    hoodVent(ctx, side, 0.24, curveValue(hull.center, 1.5) + 0.016, 1.5, 0.2, 0.3, 4, 0.08)
    headlightStrip(ctx, side, side * 0.5, 0.06, 1.98, 0.2, 0.018)
  }

  // Front splitter with end fences and dive planes.
  splitterCarbon(ctx, [
    [-0.9, 1.6], [-0.95, 1.92], [-0.82, 2.14], [-0.46, 2.18], [0.46, 2.18],
    [0.82, 2.14], [0.95, 1.92], [0.9, 1.6], [0.6, 1.54], [-0.6, 1.54],
  ], -0.27)
  ctx.add(new THREE.BoxGeometry(0.86, 0.1, 0.05), mats.matte, 0, -0.08, 2.105, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.022, 0.15, 0.26), mats.carbon, side * 0.935, -0.235, 1.92)
    ctx.add(new THREE.BoxGeometry(0.2, 0.016, 0.22), mats.accent, side * 0.8, -0.09, 2.0, 0.16, side * 0.24, side * 0.16)
    ctx.add(new THREE.BoxGeometry(0.17, 0.016, 0.2), mats.carbon, side * 0.81, -0.17, 1.97, 0.2, side * 0.24, side * 0.16)
  }

  // Big endurance rear wing.
  ctx.add(extrudeSide([[-1.84, 0.58], [-1.87, 0.65], [-2.1, 0.73], [-2.16, 0.725], [-2.14, 0.7], [-1.92, 0.62]], 1.72, 0.012), mats.carbon, 0, 0, 0)
  ctx.add(extrudeSide([[-2.05, 0.745], [-2.08, 0.795], [-2.25, 0.83], [-2.3, 0.82], [-2.28, 0.79], [-2.12, 0.76]], 1.72, 0.01), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide([[-1.8, 0.4], [-1.82, 0.78], [-2.2, 0.86], [-2.34, 0.8], [-2.34, 0.42], [-2.1, 0.34], [-1.88, 0.34]], 0.028, 0.006), mats.accent, side * 0.872, 0, 0)
    ctx.addRoundel(side * 0.891, 0.58, -2.05, (side * Math.PI) / 2, 0.1)
    wingPylon(ctx, side, 0.28, -1.66, 0.33, -1.98, 0.64)
    ctx.beam([side * 0.28, 0.34, -1.74], [side * 0.28, 0.72, -2.06], 0.018, mats.carbon, 0.085)
  }

  // Rear fascia, diffuser, exhausts.
  ctx.add(new THREE.BoxGeometry(1.3, 0.1, 0.03), mats.matte, 0, 0.37, -2.12, 0, 0, 0, 1, false)
  ctx.add(new THREE.BoxGeometry(1.1, 0.024, 0.016), mats.tail, 0, 0.37, -2.135, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.14, 0.026, 0.016), mats.tail, side * 0.63, 0.372, -2.13, 0, 0, side * 0.09, 1, false)
    ctx.add(new THREE.BoxGeometry(0.055, 0.02, 0.015), mats.amber, side * 0.72, 0.368, -2.124, 0, 0, side * 0.12, 1, false)
  }
  addDiffuser(ctx, { width: 1.52, y: -0.24, z: -2.0, length: 0.48, strakes: 6, tilt: 0.4, finDepth: 0.19 })
  addExhaustTips(ctx, ctx.exhausts, 0.06, 0.17)
  louvres(ctx, 0, 0.385, -1.62, 0.42, 0.3, 4, -0.2)

  sideSkirts(ctx, hull, mats.accentAlt)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.96, 0.29, 0.24, true, 0.85)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.08) + 0.007), -0.01, 0.08, (side * Math.PI) / 2, 0.15)
    sideIntake(ctx, hull, side, -0.64, 0.13, 0.5, 0.18, mats.accent)
    // Rear fender top vent.
    const rx = side * (hullWidthAt(hull, -1.18) * 0.82)
    ctx.add(new THREE.BoxGeometry(0.28, 0.028, 0.4), mats.matte, rx, curveValue(hull.fender, -1.18) + 0.012, -1.18, -0.08, 0, -side * 0.16, 1, false)
  }
}

// ---------------------------------------------------------------------------
// Sovereign 24: S-tier 24-hour prototype.
// ---------------------------------------------------------------------------
export function buildSovereign24(ctx: BodyContext): void {
  const mats = ctx.mats
  const hull: HullSpec = {
    zFront: 2.12,
    zRear: -2.14,
    width: [
      [-2.14, 0.72], [-2.06, 0.84], [-1.9, 0.92], [-1.62, 0.955], [-1.3, 0.965], [-1.05, 0.96],
      [-0.75, 0.94], [-0.4, 0.91], [-0.05, 0.89], [0.3, 0.88], [0.65, 0.89], [0.95, 0.92],
      [1.22, 0.945], [1.48, 0.93], [1.75, 0.875], [1.98, 0.79], [2.12, 0.62],
    ],
    fender: [
      [-2.14, 0.3], [-2.02, 0.37], [-1.82, 0.44], [-1.45, 0.475], [-1.15, 0.48], [-0.88, 0.44],
      [-0.6, 0.34], [-0.3, 0.25], [0, 0.19], [0.25, 0.2], [0.45, 0.27], [0.72, 0.22],
      [0.98, 0.34], [1.22, 0.385], [1.45, 0.34], [1.65, 0.21], [1.88, 0.1], [2.02, 0.045], [2.12, 0.01],
    ],
    center: [
      [-2.14, 0.22], [-1.92, 0.33], [-1.5, 0.37], [-1.05, 0.36], [-0.65, 0.33], [-0.3, 0.27],
      [0, 0.23], [0.3, 0.19], [0.55, 0.16], [0.9, 0.12], [1.3, 0.085], [1.7, 0.055], [1.98, 0.025], [2.12, -0.035],
    ],
    lower: [
      [-2.14, -0.15], [-2.06, -0.2], [-1.92, -0.27], [-1.74, -0.3], [-1, -0.3], [0, -0.3],
      [1, -0.3], [1.62, -0.3], [1.88, -0.28], [1.98, -0.23], [2.12, -0.17],
    ],
    arches: [
      { z: 1.22, r: 0.435 },
      { z: -1.18, r: 0.45 },
    ],
  }
  addClosedHull(ctx, hull)
  const canopy: CanopySpec = {
    z0: -1.04,
    z1: 0.38,
    width: [[-1.04, 0.3], [-0.9, 0.42], [-0.62, 0.49], [-0.25, 0.525], [0.05, 0.53], [0.24, 0.505], [0.38, 0.45]],
    top: [[-1.04, 0.46], [-0.9, 0.54], [-0.65, 0.61], [-0.4, 0.65], [-0.1, 0.66], [0.12, 0.63], [0.25, 0.57], [0.38, 0.42]],
    base: offsetKeys(hull.center, 0.02),
  }
  glasshouse(ctx, canopy, { z0: -0.74, z1: 0.1, inset: 0.76 })
  ctx.add(topStripeGeometry(hull.center, 0.34, 2.04, [[0.42, 0.2], [1.4, 0.16], [2.02, 0.085]], 0.007), mats.accent)
  ctx.add(topStripeGeometry(canopy.top, -0.72, 0.08, [[-0.7, 0.12], [0.26, 0.085]], 0.015, 14), mats.accent)
  roofScoop(ctx, { zFront: -0.74, zRear: -1.42, yBase: 0.42, hFront: 0.18, hRear: 0.1, width: 0.32 })
  fin(ctx, -1.0, -1.98, 0.6, 0.34, mats.accent, mats.accentAlt)

  // Fender vents, headlights, nose details.
  for (const side of [-1, 1] as const) {
    const fx = side * (hullWidthAt(hull, 1.22) * 0.82)
    ctx.add(new THREE.BoxGeometry(0.32, 0.028, 0.54), mats.matte, fx, curveValue(hull.fender, 1.2) + 0.014, 1.22, 0.1, 0, side * 0.18, 1, false)
    if (ctx.detailed) {
      for (let k = 0; k < 6; k++) {
        ctx.add(new THREE.BoxGeometry(0.26, 0.014, 0.035), mats.carbon, fx, curveValue(hull.fender, 1.2) + 0.032, 0.99 + k * 0.082, 0.06, 0, side * 0.18, 1, false)
      }
    }
    roundLamp(ctx, side * 0.66, 0.18, 1.88, 0.08)
    hoodVent(ctx, side, 0.24, curveValue(hull.center, 1.5) + 0.016, 1.5, 0.2, 0.32, 4, 0.07)
    headlightStrip(ctx, side, side * 0.52, 0.055, 2.0, 0.2, 0.018)
    // Dive planes and corner fences.
    ctx.add(new THREE.BoxGeometry(0.22, 0.016, 0.24), mats.accentAlt, side * 0.82, -0.08, 2.02, 0.16, side * 0.24, side * 0.16)
    ctx.add(new THREE.BoxGeometry(0.18, 0.016, 0.2), mats.carbon, side * 0.83, -0.17, 1.98, 0.2, side * 0.24, side * 0.16)
    ctx.add(new THREE.BoxGeometry(0.024, 0.16, 0.3), mats.carbon, side * 0.96, -0.23, 1.9)
  }

  splitterCarbon(ctx, [
    [-0.94, 1.58], [-1.0, 1.92], [-0.86, 2.16], [-0.46, 2.2], [0.46, 2.2],
    [0.86, 2.16], [1.0, 1.92], [0.94, 1.58], [0.6, 1.52], [-0.6, 1.52],
  ], -0.275)
  ctx.add(new THREE.BoxGeometry(0.88, 0.095, 0.05), mats.matte, 0, -0.085, 2.125, 0, 0, 0, 1, false)
  // Roof number roundel + nose roundel.
  ctx.addRoundel(0, curveValue(hull.center, 0.55) + 0.014, 0.55, 0, 0.1, -Math.PI / 2)

  // Flagship rear wing with orange endplates.
  ctx.add(extrudeSide([[-1.86, 0.62], [-1.89, 0.69], [-2.12, 0.78], [-2.18, 0.775], [-2.16, 0.748], [-1.94, 0.66]], 1.82, 0.012), mats.carbon, 0, 0, 0)
  ctx.add(extrudeSide([[-2.08, 0.795], [-2.11, 0.845], [-2.28, 0.885], [-2.33, 0.875], [-2.31, 0.842], [-2.14, 0.81]], 1.82, 0.01), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide([[-1.8, 0.42], [-1.82, 0.84], [-2.2, 0.92], [-2.38, 0.86], [-2.38, 0.44], [-2.12, 0.34], [-1.88, 0.34]], 0.03, 0.007), mats.accentAlt, side * 0.922, 0, 0)
    ctx.addRoundel(side * 0.943, 0.62, -2.06, (side * Math.PI) / 2, 0.105)
    wingPylon(ctx, side, 0.3, -1.68, 0.37, -2.0, 0.68)
    ctx.beam([side * 0.3, 0.38, -1.76], [side * 0.3, 0.76, -2.08], 0.018, mats.carbon, 0.09)
  }

  // Rear fascia, large diffuser, single centre exhaust.
  ctx.add(new THREE.BoxGeometry(1.34, 0.1, 0.03), mats.matte, 0, 0.39, -2.14, 0, 0, 0, 1, false)
  ctx.add(new THREE.BoxGeometry(1.14, 0.024, 0.016), mats.tail, 0, 0.39, -2.155, 0, 0, 0, 1, false)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.13, 0.026, 0.016), mats.tail, side * 0.65, 0.392, -2.15, 0, 0, side * 0.09, 1, false)
    ctx.add(new THREE.BoxGeometry(0.055, 0.02, 0.015), mats.amber, side * 0.74, 0.388, -2.144, 0, 0, side * 0.12, 1, false)
  }
  addDiffuser(ctx, { width: 1.58, y: -0.24, z: -2.02, length: 0.5, strakes: 7, tilt: 0.42, finDepth: 0.2 })
  addExhaustTips(ctx, ctx.exhausts, 0.065, 0.18)
  louvres(ctx, 0, 0.4, -1.66, 0.44, 0.3, 4, -0.2)

  sideSkirts(ctx, hull, mats.accentAlt)
  for (const side of [-1, 1] as const) {
    mirror(ctx, side, 0.975, 0.3, 0.24, true, 0.85)
    ctx.addRoundel(side * (hullWidthAt(hull, 0.06) + 0.007), -0.01, 0.06, (side * Math.PI) / 2, 0.15)
    sideIntake(ctx, hull, side, -0.66, 0.13, 0.54, 0.2, mats.accentAlt)
    const rx = side * (hullWidthAt(hull, -1.18) * 0.82)
    ctx.add(new THREE.BoxGeometry(0.3, 0.028, 0.44), mats.matte, rx, curveValue(hull.fender, -1.18) + 0.012, -1.18, -0.08, 0, -side * 0.16, 1, false)
  }
  // Fin number roundel on both sides.
  for (const side of [-1, 1] as const) {
    ctx.addRoundel(side * 0.02, 0.42, -1.56, (side * Math.PI) / 2, 0.07)
  }
}
