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
import { curvedSideSkirts, flushSideIntake, glasshouse, hoodVent, lampPod, louvres, mirror, offsetKeys, paintPillars } from './gt'
import type { BodyContext } from './types'

// ---------------------------------------------------------------------------
// Sovereign 24: Le Mans Hypercar-style endurance prototype. Low narrow nose
// between tall front fender peaks, tiny cockpit canopy with roof airbox, shark
// fin, very wide rear haunches, big swan-neck wing and a deep diffuser.
// Chassis points (wheel centres x +/-0.78, z 1.22 / -1.18) match the game car.
// ---------------------------------------------------------------------------

const Z_FRONT = 2.12
const Z_REAR = -2.15

const WIDTH: readonly Key[] = [
  [-2.15, 0.72], [-2.1, 0.82], [-1.98, 0.915], [-1.78, 0.96], [-1.5, 0.98], [-1.3, 0.985],
  [-1.18, 0.985], [-1.0, 0.975], [-0.8, 0.945], [-0.5, 0.9], [-0.2, 0.865], [0.1, 0.855],
  [0.4, 0.86], [0.7, 0.89], [0.95, 0.93], [1.12, 0.955], [1.22, 0.965], [1.35, 0.955],
  [1.5, 0.93], [1.68, 0.9], [1.85, 0.84], [2.0, 0.74], [2.12, 0.58],
]

/** Fender crests: tall front fenders and a high rear deck over the wheels. */
const SHOULDER: readonly Key[] = [
  [-2.15, 0.3], [-2.08, 0.35], [-1.95, 0.4], [-1.75, 0.43], [-1.5, 0.44], [-1.25, 0.445],
  [-1.05, 0.43], [-0.85, 0.39], [-0.6, 0.32], [-0.35, 0.27], [-0.05, 0.25], [0.25, 0.25],
  [0.5, 0.27], [0.75, 0.305], [0.95, 0.335], [1.15, 0.35], [1.22, 0.35], [1.36, 0.335],
  [1.52, 0.28], [1.68, 0.21], [1.85, 0.135], [2.0, 0.07], [2.12, 0.015],
]

/** Low nose centre line falling away between the front fenders. */
const CENTER: readonly Key[] = [
  [-2.15, 0.2], [-2.05, 0.27], [-1.85, 0.32], [-1.5, 0.33], [-1.15, 0.31], [-0.85, 0.28],
  [-0.55, 0.26], [-0.25, 0.26], [0.05, 0.27], [0.35, 0.255], [0.65, 0.205], [0.95, 0.14],
  [1.25, 0.1], [1.55, 0.062], [1.8, 0.032], [2.0, 0.005], [2.12, -0.05],
]

const LOWER: readonly Key[] = [
  [-2.15, -0.16], [-2.08, -0.21], [-1.95, -0.28], [-1.78, -0.33], [-1.0, -0.34], [0, -0.34],
  [1.0, -0.34], [1.65, -0.34], [1.88, -0.34], [2.0, -0.32], [2.12, -0.27],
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

function ring(z: number): Array<[number, number]> {
  const w = Math.max(0.2, curveValue(WIDTH, z))
  let yL = curveValue(LOWER, z)
  for (const a of [ARCH_F, ARCH_R]) yL = Math.max(yL, archCurve(z, a))
  const yC = curveValue(CENTER, z)
  const yF = Math.max(curveValue(SHOULDER, z), yC + 0.03, yL + 0.05)
  const h = yF - yL
  const yd = yF - yC
  const left: Array<[number, number]> = [
    [0.86 * w, yL],
    [0.945 * w, yL + 0.08 * h],
    [0.985 * w, yL + 0.32 * h],
    [w, yL + 0.6 * h],
    [0.992 * w, yL + 0.83 * h],
    [0.955 * w, yF - 0.018],
    [0.87 * w, yF],
    // Deep channel between the fender crest and the low nose / engine deck.
    [0.76 * w, yF - 0.42 * yd],
    [0.6 * w, yC + 0.16 * yd],
    [0.36 * w, yC + 0.06 * yd],
    [0.16 * w, yC + 0.015 * yd],
    [0, yC],
  ]
  const out = left.slice()
  for (let i = left.length - 2; i >= 0; i--) out.push([-left[i][0], left[i][1]])
  return out
}

const CANOPY: CanopySpec = {
  z0: -0.92,
  z1: 0.55,
  width: [
    [-0.92, 0.2], [-0.75, 0.36], [-0.45, 0.43], [-0.1, 0.46], [0.2, 0.45], [0.42, 0.4],
    [0.55, 0.34],
  ],
  top: [
    [-0.92, 0.36], [-0.75, 0.46], [-0.5, 0.53], [-0.2, 0.57], [0.05, 0.575], [0.25, 0.54],
    [0.42, 0.46], [0.55, 0.31],
  ],
  base: offsetKeys(CENTER, 0.02),
}

export function buildSovereign24(ctx: BodyContext): void {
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
    tray: { width: 1.44, length: 3.5, y: -0.33 },
    lip: { radius: 0.021, stations: [24, 14, 8], samples: [16, 12, 6] },
  })
}

// ---------------------------------------------------------------- front
function buildFront(ctx: BodyContext): void {
  const mats = ctx.mats
  const zF = Z_FRONT
  // Deep front splitter with end fences and dive planes.
  ctx.add(
    extrudePlan(
      [
        [-0.86, 1.55], [-0.94, 1.9], [-0.84, zF], [-0.62, zF + 0.07], [0.62, zF + 0.07],
        [0.84, zF], [0.94, 1.9], [0.86, 1.55], [0.66, 1.48], [-0.66, 1.48],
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
    ctx.add(new THREE.BoxGeometry(0.018, 0.11, 0.34), mats.carbon, side * 0.92, -0.3, 1.92, 0, 0, 0, 1, false)
    // Carbon dive planes with an accent leading edge on the bumper corner.
    ctx.add(new THREE.BoxGeometry(0.17, 0.014, 0.18), mats.carbon, side * 0.855, -0.17, 1.99, 0.2, side * 0.26, side * 0.18)
    ctx.add(new THREE.BoxGeometry(0.17, 0.016, 0.035), mats.accentAlt, side * 0.855, -0.17, 2.075, 0.2, side * 0.26, side * 0.18, 1, false)
    ctx.add(new THREE.BoxGeometry(0.16, 0.014, 0.18), mats.carbon, side * 0.86, -0.235, 1.97, 0.22, side * 0.26, side * 0.18)
  }

  // Low nose intake.
  ctx.add(roundedPlate(0.76, 0.13, 0.05, 0.045, 0.008), mats.matte, 0, -0.115, 2.115)
  ctx.add(roundedPlate(0.8, 0.024, 0.05, 0.012, 0.004), mats.accentAlt, 0, -0.042, 2.125, 0, 0, 0, 1, false)
  if (ctx.detailed) {
    for (const y of [-0.15, -0.115, -0.08]) {
      ctx.add(new THREE.BoxGeometry(0.68, 0.014, 0.024), mats.carbon, 0, y, 2.14, 0, 0, 0, 1, false)
    }
  }

  for (const side of [-1, 1] as const) {
    // Lamp pod set into the leading edge of each front fender.
    lampPod(ctx, {
      x: side * 0.72,
      y: 0.155,
      z: 1.86,
      rx: -0.36,
      ry: side * 0.5,
      rz: side * 0.1,
      housing: { w: 0.32, h: 0.105, depth: 0.06, corner: 0.04 },
      lens: { w: 0.28, h: 0.078, depth: 0.028, corner: 0.03, lift: 0.026 },
      glow: { w: 0.24, h: 0.052, depth: 0.014, corner: 0.02, lift: 0.036 },
      drl: { w: 0.26, thick: 0.016, depth: 0.012, y: 0.034, z: 0.042, rz: side * 0.06 },
      marker: { w: 0.075, thick: 0.013, depth: 0.012, x: -side * 0.085, y: -0.03, z: 0.042, rz: side * 0.5 },
    })
    // Big carbon extractor on the fender peak.
    louvres(ctx, side * 0.62, curveValue(SHOULDER, 1.12) - 0.002, 1.12, 0.28, 0.46, 5, 0.08)
    // Nose-top vent between fender and centre.
    hoodVent(ctx, side, 0.3, curveValue(CENTER, 1.58) + 0.03, 1.58, 0.15, 0.3, 4, 0.18)
    // Front fender dive plane on the bumper corner.
    ctx.add(new THREE.BoxGeometry(0.16, 0.014, 0.22), mats.carbon, side * 0.86, -0.1, 1.74, 0.16, side * 0.2, side * 0.12)
  }
}

// ---------------------------------------------------------------- cabin
function buildCabin(ctx: BodyContext): void {
  const mats = ctx.mats
  glasshouse(ctx, CANOPY, { z0: -0.62, z1: 0.12, inset: 0.79, lift: 0.014 }, { pillars: false })

  // Painted A-pillars and door mirrors.
  paintPillars(ctx, CANOPY, { zFront: 0.545, span: 0.28, radius: 0.026, offset: 0.012 })
  for (const side of [-1, 1] as const) mirror(ctx, side, 0.72, 0.36, 0.34, true, 0.85)

  // Roof airbox / engine intake.
  const air: Array<[number, number]> = [
    [0.16, 0.545], [0.1, 0.655], [-0.08, 0.7], [-0.46, 0.62], [-0.46, 0.54],
  ]
  ctx.add(extrudeSide(air, 0.26, 0.03), mats.paint)
  ctx.add(
    new THREE.SphereGeometry(1, clampLod(ctx.lod, 18, 12, 8), clampLod(ctx.lod, 10, 8, 6)),
    mats.matte,
    0,
    0.632,
    0.135,
    0,
    0,
    0,
    [0.088, 0.046, 0.03],
    false,
  )
  ctx.add(new THREE.BoxGeometry(0.27, 0.024, 0.16), mats.accentAlt, 0, 0.685, -0.04, 0.12, 0, 0, 1, false)

  // Shark fin from the airbox down to the engine cover and back to the wing.
  const fin: Array<[number, number]> = [
    [-0.42, 0.64], [-0.7, 0.6], [-1.05, 0.555], [-1.68, 0.49], [-1.7, 0.305],
    [-1.05, 0.298], [-0.7, 0.272], [-0.42, 0.27],
  ]
  ctx.add(extrudeSide(fin, 0.03, 0.006), mats.accentAlt, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.addRoundel(side * 0.022, 0.46, -1.36, (side * Math.PI) / 2, 0.068)
  }

  // Stripe over nose and roof.
  ctx.add(topStripeGeometry(CENTER, 0.6, 2.06, [[0.6, 0.15], [1.4, 0.12], [2.05, 0.06]], 0.008), mats.accentAlt)
  ctx.add(topStripeGeometry(CANOPY.top, -0.6, 0.16, [[-0.58, 0.07], [0.2, 0.06]], 0.016, 14), mats.accent)
}

// ---------------------------------------------------------------- rear
function buildRear(ctx: BodyContext): void {
  const mats = ctx.mats
  const zRear = Z_REAR

  // Engine-cover louvres under the fin.
  louvres(ctx, 0, curveValue(CENTER, -1.16) + 0.02, -1.16, 0.44, 0.36, 5, -0.3)

  // Twin-element swan-neck rear wing with tall endplates.
  ctx.add(
    extrudeSide([[-1.86, 0.6], [-1.89, 0.66], [-2.12, 0.73], [-2.18, 0.725], [-2.16, 0.7], [-1.94, 0.63]], 1.86, 0.012),
    mats.carbon,
    0,
    0,
    0,
  )
  ctx.add(
    extrudeSide([[-2.06, 0.75], [-2.09, 0.79], [-2.27, 0.83], [-2.32, 0.82], [-2.3, 0.79], [-2.13, 0.762]], 1.86, 0.01),
    mats.carbon,
    0,
    0,
    0,
  )
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide([[-1.82, 0.42], [-1.84, 0.84], [-2.2, 0.92], [-2.36, 0.86], [-2.36, 0.46], [-2.1, 0.36], [-1.9, 0.36]], 0.03, 0.007),
      mats.carbon,
      side * 0.948,
      0,
      0,
    )
    ctx.add(roundedPlate(0.42, 0.07, 0.022, 0.025, 0.006), mats.accentAlt, side * 0.968, 0.77, -2.07, 0, (side * Math.PI) / 2, 0)
    ctx.addRoundel(side * 0.969, 0.62, -2.05, (side * Math.PI) / 2, 0.11)
    ctx.tube(
      [
        [side * 0.3, 0.365, -1.64],
        [side * 0.3, 0.52, -1.8],
        [side * 0.3, 0.65, -1.92],
        [side * 0.3, 0.72, -2.0],
      ],
      0.026,
      mats.carbon,
      clampLod(ctx.lod, 8, 6, 4),
      clampLod(ctx.lod, 18, 12, 6),
    )
    // End-fence and tail lamp corners.
    ctx.add(new THREE.BoxGeometry(0.14, 0.03, 0.02), mats.tail, side * 0.7, 0.3, zRear - 0.018, 0, 0, side * 0.12, 1, false)
    ctx.add(new THREE.BoxGeometry(0.05, 0.024, 0.018), mats.amber, side * 0.79, 0.305, zRear - 0.014, 0, 0, side * 0.12, 1, false)
  }

  // Tail fascia: dark mesh band with a thin light blade, centre exhaust, diffuser.
  ctx.add(roundedPlate(1.36, 0.075, 0.03, 0.03, 0.006), mats.matte, 0, 0.3, zRear + 0.012, 0, Math.PI, 0)
  ctx.add(new THREE.BoxGeometry(1.22, 0.03, 0.02), mats.tail, 0, 0.3, zRear - 0.014, 0, 0, 0, 1, false)
  ctx.add(roundedPlate(1.16, 0.3, 0.04, 0.05, 0.006), mats.matte, 0, 0.125, zRear + 0.006, 0, Math.PI, 0)
  if (ctx.detailed) {
    for (const y of [0.22, 0.19, 0.16]) {
      ctx.add(new THREE.BoxGeometry(0.7, 0.016, 0.02), mats.carbon, 0, y, zRear - 0.02, 0, 0, 0, 1, false)
    }
  }
  addDiffuser(ctx, { width: 1.6, y: -0.3, z: -2.03, length: 0.46, strakes: 7, tilt: 0.34, finDepth: 0.17 })
  addExhaustTips(ctx, ctx.exhausts, 0.06, 0.18)
}

// ---------------------------------------------------------------- sides
function buildSides(ctx: BodyContext): void {
  const mats = ctx.mats
  // Carbon side skirt with two accent bars.
  curvedSideSkirts(ctx, HULL, { y: -0.335, bars: { z: [0.18, -0.36], y: -0.3, h: 0.042, len: 0.44, mat: mats.accentAlt } })

  for (const side of [-1, 1] as const) {
    // Deep side intake ahead of the rear wheel, with two carbon splitters.
    flushSideIntake(ctx, HULL, side, {
      z: -0.5,
      panel: { y: 0.13, w: 0.5, h: 0.19, depth: 0.03, corner: 0.085 },
      lip: { y: 0.252, w: 0.56, h: 0.06, depth: 0.04, corner: 0.035, dz: 0.02 },
      blade: { y: 0.022, w: 0.46, h: 0.028, depth: 0.035, corner: 0.015, dz: -0.01 },
      vanes: (c, x, dir, rotY, z) => {
        if (!c.detailed) return
        c.add(roundedPlate(0.026, 0.21, 0.04, 0.011, 0.004), c.mats.carbon, x + dir * 0.01, 0.14, z - 0.15, 0, rotY, 0, 1, false)
        c.add(roundedPlate(0.026, 0.2, 0.04, 0.011, 0.004), c.mats.carbon, x + dir * 0.01, 0.14, z + 0.13, 0, rotY, 0, 1, false)
      },
    })

    // Door roundel.
    ctx.addRoundel(side * (hullWidthAt(HULL, 0.06) * 0.998 + 0.008), -0.02, 0.06, (side * Math.PI) / 2, 0.16)
  }
}
