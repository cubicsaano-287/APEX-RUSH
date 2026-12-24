import * as THREE from 'three'
import { curveValue, loftSurface, type Key, type LoftSection } from '../CarGeometry'
import { WHEEL_Y, WHEEL_ZF, WHEEL_ZR } from './kit'
import type { BodyContext, Vec3 } from './types'

/**
 * Shared parts for open-wheel builders (vortex-fw, apex-fw, apex-gp):
 * rounded tube sections, nose stripes, wheel layout and pushrod wishbones.
 */

export interface TubeSpec {
  z0: number
  z1: number
  w: Key[]
  bot: Key[]
  top: Key[]
}

/** Rounded radiator-style cross-section for tubs, sidepods and nose sections. */
export function tubRing(w: number, yB: number, yT: number): Array<[number, number]> {
  const h = Math.max(0.02, yT - yB)
  const left: Array<[number, number]> = [
    [0.5 * w, yB],
    [0.86 * w, yB + 0.03 * h],
    [w, yB + 0.3 * h],
    [0.99 * w, yB + 0.62 * h],
    [0.92 * w, yT - 0.12 * h],
    [0.72 * w, yT - 0.02 * h],
    [0.4 * w, yT],
    [0, yT + 0.004],
  ]
  const ring: Array<[number, number]> = left.slice()
  for (let i = left.length - 2; i >= 0; i--) ring.push([-left[i][0], left[i][1]])
  return ring
}

/** Loft a closed tube along Z; `offsetX` moves the whole tube sideways. */
export function tubeGeometry(spec: TubeSpec, stations: number, offsetX = 0): THREE.BufferGeometry {
  const sections: LoftSection[] = []
  for (let i = 0; i <= stations; i++) {
    const z = spec.z0 + (i / stations) * (spec.z1 - spec.z0)
    const w = Math.max(0.012, curveValue(spec.w, z))
    const yB = curveValue(spec.bot, z)
    const yT = Math.max(yB + 0.03, curveValue(spec.top, z))
    sections.push({ z, ring: tubRing(w, yB, yT).map(([x, y]) => [offsetX + x, y] as [number, number]) })
  }
  return loftSurface(sections, { capFront: true, capRear: true })
}

export function addTube(ctx: BodyContext, spec: TubeSpec, mat: THREE.Material, stations: number, offsetX = 0): void {
  ctx.add(tubeGeometry(spec, stations, offsetX), mat)
}

/** Narrow painted/accent stripe that lies on top of a tube (nose or cover livery). */
export function tubeStripeGeometry(spec: TubeSpec, widthFactor: number, lift: number, stations: number): THREE.BufferGeometry {
  const sections: LoftSection[] = []
  for (let i = 0; i <= stations; i++) {
    const z = spec.z0 + (i / stations) * (spec.z1 - spec.z0)
    const w = Math.max(0.012, curveValue(spec.w, z)) * widthFactor
    const yT = Math.max(curveValue(spec.bot, z) + 0.03, curveValue(spec.top, z)) + lift
    sections.push({
      z,
      ring: [
        [w, yT - 0.022],
        [w * 0.82, yT - 0.006],
        [w * 0.4, yT + 0.002],
        [0, yT + 0.004],
        [-w * 0.4, yT + 0.002],
        [-w * 0.82, yT - 0.006],
        [-w, yT - 0.022],
      ],
    })
  }
  return loftSurface(sections)
}

export function addTubeStripe(
  ctx: BodyContext,
  spec: TubeSpec,
  widthFactor: number,
  lift: number,
  mat: THREE.Material,
  stations: number,
): void {
  ctx.add(tubeStripeGeometry(spec, widthFactor, lift, stations), mat)
}

export interface WheelMount {
  x: number
  z: number
  front: boolean
}

/** Wheel centres shared by every open-wheel car in the garage. */
export const OPEN_WHEELS: readonly WheelMount[] = [
  { x: -0.78, z: WHEEL_ZF, front: true },
  { x: 0.78, z: WHEEL_ZF, front: true },
  { x: -0.78, z: WHEEL_ZR, front: false },
  { x: 0.78, z: WHEEL_ZR, front: false },
]

export interface WishboneTune {
  /** X of the outer ball joints at the hub. */
  hubArmX: number
  /** Chassis-side pick-up X for the front and rear axle. */
  pickX: readonly [number, number]
  upperY: readonly [number, number]
  lowerY: readonly [number, number]
  upperHubY: number
  lowerHubY: number
  arm: readonly [thick: number, depth: number]
  pushrod: { topX: readonly [number, number]; topY: number; thick: number; depth: number }
  trackRod: { topX: readonly [number, number]; thick: number }
  /** Brake cooling duct: box size and hub-local offset (x is inboard of the wheel). */
  duct: { size: readonly [number, number, number]; x: number; y: number; z: number }
  scoop: { size: readonly [number, number, number]; x: number; y: number; z: number }
}

/** Tune used by the classic open-wheel prototypes (vortex-fw, apex-fw). */
export const FW_WISHBONES: WishboneTune = {
  hubArmX: 0.665,
  pickX: [0.29, 0.23],
  upperY: [0.06, 0.04],
  lowerY: [-0.12, -0.14],
  upperHubY: -0.06,
  lowerHubY: -0.26,
  arm: [0.019, 0.034],
  pushrod: { topX: [0.27, 0.21], topY: 0.14, thick: 0.017, depth: 0.022 },
  trackRod: { topX: [0.28, 0.22], thick: 0.016 },
  duct: { size: [0.055, 0.16, 0.26], x: 0.175, y: 0.03, z: 0.02 },
  scoop: { size: [0.035, 0.09, 0.14], x: 0.2, y: 0.02, z: 0.14 },
}

/** Add pushrod wishbones, track rod and brake duct in hub-local coordinates. */
export function addWishboneSuspension(ctx: BodyContext, wheelIndex: number, w: WheelMount, tune: WishboneTune): void {
  const side = w.x >= 0 ? 1 : -1
  const axle = w.front ? 0 : 1
  const toLocal = (p: Vec3): Vec3 => [p[0] - w.x, p[1] - WHEEL_Y, p[2] - w.z]
  const hubX = side * tune.hubArmX
  const pickX = side * tune.pickX[axle]
  for (const dz of [0.15, -0.15]) {
    // The chassis pick-ups sweep wider than the hub joints, like a real wishbone.
    const zPick = w.z + dz * 1.12
    ctx.beamSuspension(wheelIndex, toLocal([hubX, tune.upperHubY, w.z + dz]), toLocal([pickX, tune.upperY[axle], zPick]), tune.arm[0], ctx.mats.matte, tune.arm[1])
    ctx.beamSuspension(wheelIndex, toLocal([hubX, tune.lowerHubY, w.z + dz]), toLocal([pickX, tune.lowerY[axle], zPick]), tune.arm[0], ctx.mats.matte, tune.arm[1])
  }
  // Pushrod from the lower hub to the top of the monocoque.
  ctx.beamSuspension(
    wheelIndex,
    toLocal([side * (tune.hubArmX - 0.01), -0.24, w.z + 0.02]),
    toLocal([side * tune.pushrod.topX[axle], tune.pushrod.topY, w.z - 0.04]),
    tune.pushrod.thick,
    ctx.mats.steel,
    tune.pushrod.depth,
  )
  // Track rod.
  ctx.beamSuspension(
    wheelIndex,
    toLocal([side * (tune.hubArmX - 0.015), -0.12, w.z - 0.17]),
    toLocal([side * tune.trackRod.topX[axle], -0.02, w.z - 0.16]),
    tune.trackRod.thick,
    ctx.mats.matte,
  )
  // Brake cooling duct inboard of the wheel.
  const { size: dSize, x: dx, y: dy, z: dz } = tune.duct
  ctx.addSuspension(wheelIndex, new THREE.BoxGeometry(dSize[0], dSize[1], dSize[2]), ctx.mats.carbon, -side * dx, dy, dz)
  if (ctx.detailed) {
    const { size: sSize, x: sx, y: sy, z: sz } = tune.scoop
    ctx.addSuspension(wheelIndex, new THREE.BoxGeometry(sSize[0], sSize[1], sSize[2]), ctx.mats.matte, -side * sx, sy, sz)
  }
}
