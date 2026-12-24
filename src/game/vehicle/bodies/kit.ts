import * as THREE from 'three'
import {
  curveValue,
  extrudePlan,
  loftSurface,
  mergeAll,
  placed,
  roundedPlate,
  type Key,
  type LoftSection,
} from '../CarGeometry'
import type { BodyContext, CarLod, Vec3 } from './types'

/** Shared geometry kit for the closed-body vehicle builders. */

export const WHEEL_Y = -0.16
export const WHEEL_ZF = 1.22
export const WHEEL_ZR = -1.18

export const clampLod = (lod: CarLod, full: number, race: number, ai: number): number =>
  lod === 'showroom' ? full : lod === 'race' ? race : ai

export interface Arch {
  z: number
  r: number
}

export interface HullSpec {
  zFront: number
  zRear: number
  /** Body half width along the car (z from rear to front). */
  width: readonly Key[]
  /** Fender crown (outer shoulder) height. */
  fender: readonly Key[]
  /** Centre hood / deck height. */
  center: readonly Key[]
  /** Lower body edge (sills and bumper bottoms) before arches cut in. */
  lower: readonly Key[]
  arches?: readonly Arch[]
  stations?: number
}

export function archCurve(z: number, arch: Arch, wheelY = WHEEL_Y): number {
  const dz = z - arch.z
  if (Math.abs(dz) >= arch.r) return -Infinity
  return wheelY + Math.sqrt(arch.r * arch.r - dz * dz)
}

export function hullWidthAt(spec: HullSpec, z: number): number {
  return Math.max(0.2, curveValue(spec.width, z))
}

export interface LoftedHullOpts {
  hull: HullSpec
  /** Body cross-section ring for a given z. */
  ringFor: (z: number) => Array<[number, number]>
  /** Station counts for showroom / race / AI. */
  stations?: readonly [number, number, number]
  /** Dark undertray box under the shell. */
  tray: { width: number; length: number; y: number }
  /** Painted arch lip tube; omit for no lip. */
  lip?: { radius: number; stations: readonly [number, number, number]; samples: readonly [number, number, number] }
  /** Inboard X of the dark wheel-well liners. */
  wellX?: number
}

/**
 * Loft a body shell from custom cross-sections, with dark undertray, wheel-well
 * liners and painted arch lips. Used by the GT3 and LMH builders whose rings
 * differ from the generic closed-hull shape.
 */
export function addLoftedHull(ctx: BodyContext, opts: LoftedHullOpts): void {
  const { hull } = opts
  const st = opts.stations ?? [136, 84, 36]
  const count = clampLod(ctx.lod, st[0], st[1], st[2])
  const sections: LoftSection[] = []
  for (let i = 0; i <= count; i++) {
    const z = hull.zRear + (i / count) * (hull.zFront - hull.zRear)
    sections.push({ z, ring: opts.ringFor(z) })
  }
  ctx.add(loftSurface(sections, { capFront: true, capRear: true }), ctx.mats.paint)
  ctx.add(new THREE.BoxGeometry(opts.tray.width, 0.035, opts.tray.length), ctx.mats.matte, 0, opts.tray.y, 0, 0, 0, 0, 1, false)

  if (!hull.arches) return
  const wellX = opts.wellX ?? 0.9
  const wellSeg = clampLod(ctx.lod, 36, 24, 12)
  const lip = opts.lip
  for (const side of [-1, 1] as const) {
    for (const arch of hull.arches) {
      // Dark liner filling the narrow gap above the tyre.
      const well = new THREE.CircleGeometry(arch.r - 0.004, wellSeg, 0, Math.PI)
      well.rotateY((side * Math.PI) / 2)
      ctx.add(well, ctx.mats.matte, side * wellX, WHEEL_Y, arch.z, 0, 0, 0, 1, false)
      if (!lip) continue
      // Painted arch lip that follows the wheel opening.
      const baseLow = curveValue(hull.lower, arch.z)
      const half = Math.sqrt(Math.max(0, arch.r * arch.r - (WHEEL_Y - baseLow) ** 2))
      const pts: Vec3[] = []
      const samples = clampLod(ctx.lod, lip.samples[0], lip.samples[1], lip.samples[2])
      for (let i = 0; i <= samples; i++) {
        const z = arch.z - half + (i / samples) * half * 2
        pts.push([side * (curveValue(hull.width, z) * 0.985 + 0.002), archCurve(z, arch) + 0.008, z])
      }
      ctx.tube(pts, lip.radius, ctx.mats.paint, clampLod(ctx.lod, 7, 5, 4), clampLod(ctx.lod, lip.stations[0], lip.stations[1], lip.stations[2]))
    }
  }
}

export interface CanopySpec {
  z0: number
  z1: number
  width: readonly Key[]
  top: readonly Key[]
  base: readonly Key[]
  stations?: number
  columns?: number
  power?: number
}

/** Glazed canopy from a rear z to a front z. */
export function canopyGeometry(spec: CanopySpec, lod: CarLod = 'showroom'): THREE.BufferGeometry {
  const sections: LoftSection[] = []
  const nz = spec.stations ?? clampLod(lod, 56, 36, 16)
  const cols = spec.columns ?? clampLod(lod, 12, 10, 6)
  const power = spec.power ?? 0.7
  for (let i = 0; i <= nz; i++) {
    const z = spec.z0 + (i / nz) * (spec.z1 - spec.z0)
    const w = curveValue(spec.width, z)
    const top = curveValue(spec.top, z)
    const base = Math.min(curveValue(spec.base, z), top - 0.025)
    const ring: Array<[number, number]> = []
    for (let k = 0; k <= cols; k++) {
      const a = Math.PI / 2 - (k / cols) * Math.PI
      const x = Math.sin(a) * w
      const y = base + (top - base) * Math.pow(Math.max(0, Math.cos(a)), power)
      ring.push([x, y])
    }
    sections.push({ z, ring })
  }
  return loftSurface(sections)
}

/** Painted roof panel that hugs the top of a canopy. */
export function roofPanelGeometry(
  spec: CanopySpec,
  opts: { z0: number; z1: number; inset?: number; lift?: number; steps?: number },
  lod: CarLod = 'showroom',
): THREE.BufferGeometry {
  const sections: LoftSection[] = []
  const nz = opts.steps ?? clampLod(lod, 18, 12, 6)
  const cols = clampLod(lod, 8, 7, 4)
  const power = spec.power ?? 0.7
  const lift = opts.lift ?? 0.012
  const inset = opts.inset ?? 0.77
  for (let i = 0; i <= nz; i++) {
    const z = opts.z0 + (i / nz) * (opts.z1 - opts.z0)
    const w = curveValue(spec.width, z) * inset
    const top = curveValue(spec.top, z) + lift
    const base = top - 0.085
    const ring: Array<[number, number]> = []
    for (let k = 0; k <= cols; k++) {
      const a = Math.PI / 2 - (k / cols) * Math.PI
      ring.push([Math.sin(a) * w, base + (top - base) * Math.pow(Math.max(0, Math.cos(a)), power * 0.9)])
    }
    sections.push({ z, ring })
  }
  return loftSurface(sections)
}

/** Flat plan-view plate (splitter, floor, sill) centred on Y = 0 with the given thickness. */
export function planPlate(pointsXZ: Array<[number, number]>, height: number, bevel = 0.006): THREE.BufferGeometry {
  return extrudePlan(pointsXZ, height, bevel)
}

/** Rounded XY plate at the given position. */
export function plate(
  ctx: BodyContext,
  w: number,
  h: number,
  depth: number,
  radius: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true,
): void {
  ctx.add(roundedPlate(w, h, depth, radius, Math.min(0.006, depth * 0.3)), mat, x, y, z, rx, ry, rz, 1, castShadow)
}

/** Single exhaust tip pointing back, aligned with the nitro flame positions. */
export function addExhaustTips(
  ctx: BodyContext,
  tips: readonly Vec3[],
  radius: number,
  length = 0.17,
): void {
  const n = clampLod(ctx.lod, 20, 14, 8)
  for (const [x, y, z] of tips) {
    const pipe = new THREE.CylinderGeometry(radius, radius * 1.12, length, n, 1, true)
    pipe.rotateX(Math.PI / 2)
    ctx.add(pipe, ctx.mats.steel, x, y, z + length * 0.35)
    const inner = new THREE.CylinderGeometry(radius * 0.8, radius * 0.86, length * 0.9, n, 1, true)
    inner.rotateX(Math.PI / 2)
    ctx.add(inner, ctx.mats.matte, x, y, z + length * 0.35, 0, 0, 0, 1, false)
    if (ctx.detailed) {
      const rim = new THREE.TorusGeometry(radius * 1.04, radius * 0.12, 6, n)
      ctx.add(rim, ctx.mats.chrome, x, y, z + length * 0.35 - length * 0.5, 0, 0, 0, 1, false)
    }
  }
}

/** Narrow stripe lying on the top centre line of a hull or canopy (livery stripe). */
export function topStripeGeometry(
  yKeys: readonly Key[],
  z0: number,
  z1: number,
  halfWidth: number | readonly Key[],
  lift = 0.006,
  stations = 24,
): THREE.BufferGeometry {
  const sections: LoftSection[] = []
  for (let i = 0; i <= stations; i++) {
    const z = z0 + (i / stations) * (z1 - z0)
    const w = typeof halfWidth === 'number' ? halfWidth : Math.max(0.01, curveValue(halfWidth, z))
    const yT = curveValue(yKeys, z) + lift
    sections.push({
      z,
      ring: [
        [w, yT - 0.024],
        [w * 0.82, yT - 0.007],
        [w * 0.4, yT + 0.002],
        [0, yT + 0.004],
        [-w * 0.4, yT + 0.002],
        [-w * 0.82, yT - 0.007],
        [-w, yT - 0.024],
      ],
    })
  }
  return loftSurface(sections)
}

/** Carbon rear diffuser with strakes. */
export function addDiffuser(
  ctx: BodyContext,
  opts: { width: number; y: number; z: number; length: number; strakes: number; tilt?: number; finDepth?: number },
): void {
  const tilt = opts.tilt ?? 0.34
  ctx.add(new THREE.BoxGeometry(opts.width, 0.03, opts.length), ctx.mats.carbon, 0, opts.y, opts.z, tilt, 0, 0)
  const fins: THREE.BufferGeometry[] = []
  const finDepth = opts.finDepth ?? 0.16
  for (let i = 0; i < opts.strakes; i++) {
    const x = opts.strakes === 1 ? 0 : -opts.width * 0.42 + (i / (opts.strakes - 1)) * opts.width * 0.84
    fins.push(placed(new THREE.BoxGeometry(0.022, finDepth, opts.length * 0.86), [x, opts.y + 0.025, opts.z], [tilt, 0, 0]))
  }
  ctx.add(mergeAll(fins), ctx.mats.carbon)
}
