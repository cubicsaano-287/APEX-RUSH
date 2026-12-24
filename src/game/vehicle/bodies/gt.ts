import * as THREE from 'three'
import { curveValue, extrudePlan, extrudeSide, roundedPlate, type Key } from '../CarGeometry'
import {
  canopyGeometry,
  clampLod,
  hullWidthAt,
  roofPanelGeometry,
  type CanopySpec,
  type HullSpec,
} from './kit'
import { transformMatrix, type BodyContext, type Vec3 } from './types'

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

/** Painted A-pillars that follow the curved side edge of a canopy. */
export function paintPillars(
  ctx: BodyContext,
  spec: CanopySpec,
  opts: { zFront: number; span: number; radius: number; offset?: number; steps?: number },
): void {
  const offset = opts.offset ?? 0.014
  const steps = opts.steps ?? 5
  for (const side of [-1, 1] as const) {
    const pts: Vec3[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const z = opts.zFront - t * opts.span
      const w = curveValue(spec.width, z)
      const base = Math.min(curveValue(spec.base, z), curveValue(spec.top, z) - 0.02)
      const top = curveValue(spec.top, z)
      const f = 0.06 + 0.8 * t
      // Follow the canopy surface: x = w * sin(a) where cos(a) is the height fraction.
      const sinA = Math.sqrt(Math.max(0, 1 - Math.pow(f, 2 / (spec.power ?? 0.7))))
      pts.push([side * (w * sinA + offset), base + (top - base) * f, z])
    }
    ctx.tube(pts, opts.radius, ctx.mats.paint, clampLod(ctx.lod, 7, 5, 4), clampLod(ctx.lod, 18, 10, 6))
  }
}

/** Recessed headlamp pod: housing, glass lens, lit element, DRL strips and projectors. */
export interface LampPodSpec {
  /** Pod centre in car space. */
  x: number
  y: number
  z: number
  /** Pod rotation: pitch, yaw, roll. */
  rx: number
  ry: number
  rz?: number
  housing: { w: number; h: number; depth: number; corner: number }
  lens: { w: number; h: number; depth: number; corner: number; lift: number; dx?: number }
  glow: { w: number; h: number; depth: number; corner: number; lift: number; dx?: number }
  /** Upper DRL strip on the glass. */
  drl: { w: number; thick: number; depth: number; y: number; z: number; rz: number; rx?: number }
  /** Short angled marker strip at the outer lower corner. */
  marker: { w: number; thick: number; depth: number; x: number; y: number; z: number; rz: number }
  /** Round projector lenses behind the glass. */
  projectors?: Array<{ x: number; y: number; z: number; r: number }>
  housingMat?: 'matte' | 'carbon'
}

/** Add a headlamp pod from a LampPodSpec, all parts local to the pod transform. */
export function lampPod(ctx: BodyContext, spec: LampPodSpec): void {
  const mats = ctx.mats
  const m = transformMatrix(spec.x, spec.y, spec.z, spec.rx, spec.ry, spec.rz ?? 0)
  const local = (x: number, y: number, z: number, rz = 0, rx = 0): THREE.Matrix4 =>
    new THREE.Matrix4().multiplyMatrices(m, transformMatrix(x, y, z, rx, 0, rz))
  const { housing, lens, glow, drl, marker } = spec
  ctx.addM(roundedPlate(housing.w, housing.h, housing.depth, housing.corner, 0.008), spec.housingMat === 'matte' ? mats.matte : mats.carbon, m)
  ctx.addM(roundedPlate(lens.w, lens.h, lens.depth, lens.corner, 0.004), mats.headlight, local(lens.dx ?? 0, 0, lens.lift))
  ctx.addM(roundedPlate(glow.w, glow.h, glow.depth, glow.corner, 0.003), mats.headGlow, local(glow.dx ?? 0, 0, glow.lift), false)
  if (!ctx.detailed) return
  ctx.addM(new THREE.BoxGeometry(drl.w, drl.thick, drl.depth), mats.drl, local(0, drl.y, drl.z, drl.rz, drl.rx ?? 0), false)
  ctx.addM(new THREE.BoxGeometry(marker.w, marker.thick, marker.depth), mats.drl, local(marker.x, marker.y, marker.z, marker.rz), false)
  for (const p of spec.projectors ?? []) {
    const proj = new THREE.CylinderGeometry(p.r * 0.93, p.r * 1.07, 0.03, 12)
    proj.rotateX(Math.PI / 2)
    ctx.addM(proj, mats.steel, local(p.x, p.y, p.z), false)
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

/** Carbon side skirt that follows a custom waisted body plan, with accent bars. */
export function curvedSideSkirts(
  ctx: BodyContext,
  hull: HullSpec,
  opts: { y: number; bars: { z: readonly [number, number]; y: number; h: number; len: number; mat: THREE.Material } },
): void {
  const zs = [0.86, 0.62, 0.3, 0, -0.3, -0.55, -0.79]
  const { bars } = opts
  for (const side of [-1, 1] as const) {
    const outline: Array<[number, number]> = []
    for (const z of zs) outline.push([side * curveValue(hull.width, z) * 0.905, z])
    for (const z of zs.slice().reverse()) outline.push([side * curveValue(hull.width, z) * 0.78, z])
    ctx.add(extrudePlan(outline, 0.028, 0.008), ctx.mats.carbon, 0, opts.y, 0)
    for (const z of bars.z) {
      ctx.add(new THREE.BoxGeometry(0.022, bars.h, bars.len), bars.mat, side * (hullWidthAt(hull, z) * 0.914 + 0.005), bars.y, z, 0, 0, 0, 1, false)
    }
  }
}

export interface FlushIntakeSpec {
  z: number
  /** Dark intake recess. */
  panel: { y: number; w: number; h: number; depth: number; corner: number }
  /** Carbon scoop lip above the recess. */
  lip: { y: number; w: number; h: number; depth: number; corner: number; dz?: number; out?: number }
  /** Carbon lower blade under the recess. */
  blade: { y: number; w: number; h: number; depth: number; corner: number; dz?: number; out?: number }
  /** Extra carbon vanes inside the recess. */
  vanes?: (ctx: BodyContext, x: number, side: 1 | -1, rotY: number, z: number) => void
}

/** Flush side intake ahead of the rear wheel: dark recess, scoop lip and lower blade. */
export function flushSideIntake(ctx: BodyContext, hull: HullSpec, side: 1 | -1, spec: FlushIntakeSpec): void {
  const { z, panel, lip, blade } = spec
  const x = side * (hullWidthAt(hull, z) * 0.975 + 0.012)
  const rotY = (side * Math.PI) / 2
  ctx.add(roundedPlate(panel.w, panel.h, panel.depth, panel.corner, 0.008), ctx.mats.matte, x, panel.y, z, 0, rotY, 0)
  ctx.add(roundedPlate(lip.w, lip.h, lip.depth, lip.corner, 0.008), ctx.mats.carbon, x + side * (lip.out ?? 0.006), lip.y, z + (lip.dz ?? 0), 0, rotY, 0)
  ctx.add(roundedPlate(blade.w, blade.h, blade.depth, blade.corner, 0.005), ctx.mats.carbon, x + side * (blade.out ?? 0.006), blade.y, z + (blade.dz ?? 0), 0, rotY, 0, 1, false)
  if (spec.vanes) spec.vanes(ctx, x, side, rotY, z)
}
