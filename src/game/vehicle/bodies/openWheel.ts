import * as THREE from 'three'
import { curveValue, extrudeSide, loftSurface, roundedPlate, type Key, type LoftSection } from '../CarGeometry'
import { addDiffuser, addExhaustTips, clampLod, planPlate, WHEEL_Y, WHEEL_ZF, WHEEL_ZR } from './kit'
import type { BodyContext, Vec3 } from './types'

type Variant = 'vortexFw' | 'apexFw' | 'apexGp'

interface WingElement {
  profile: Array<[number, number]>
  span: number
  bevel?: number
}

interface OpenWheelSpec {
  nose: { z0: number; z1: number; w: Key[]; bot: Key[]; top: Key[] }
  frontWing: {
    elements: WingElement[]
    endplate: Array<[number, number]>
    endplateX: number
    endplateThick: number
    endplateMat: 'accent' | 'carbon' | 'accentAlt'
    fences?: boolean
  }
  rearWing: {
    elements: WingElement[]
    endplate: Array<[number, number]>
    endplateX: number
    endplateThick: number
    endplateMat: 'accent' | 'carbon' | 'accentAlt'
  }
  airbox: { top: number; zFront: number; zRear: number; w: number; blade?: boolean }
  halo: boolean
  fin: { z0: number; z1: number; y0: number; y1: number; mat: 'paint' | 'accent' | 'carbon' } | null
  sidepods: { z0: number; z1: number; w: Key[]; bot: Key[]; top: Key[]; inletW: number; inletH: number; inletX: number }
  floor: { edge: number; zFront: number; zRear: number; fences?: boolean }
  bargeboards: boolean
  numberZ: number
  numberRadius: number
  noseNumberZ: number
}

const SPECS: Record<Variant, OpenWheelSpec> = {
  vortexFw: {
    nose: {
      z0: 0.5,
      z1: 2.1,
      w: [
        [0.5, 0.3],
        [0.75, 0.265],
        [1.05, 0.21],
        [1.45, 0.15],
        [1.8, 0.105],
        [2.1, 0.075],
      ],
      top: [
        [0.5, 0.14],
        [0.75, 0.09],
        [1.05, 0.015],
        [1.45, -0.085],
        [1.8, -0.165],
        [2.1, -0.225],
      ],
      bot: [
        [0.5, -0.285],
        [1.5, -0.29],
        [2.0, -0.275],
        [2.1, -0.25],
      ],
    },
    frontWing: {
      elements: [
        { profile: [[1.95, -0.305], [2.14, -0.29], [2.16, -0.315], [1.98, -0.34]], span: 1.44 },
        { profile: [[2.02, -0.25], [2.17, -0.24], [2.18, -0.26], [2.03, -0.275]], span: 1.3 },
      ],
      endplate: [[1.92, -0.34], [1.93, -0.14], [2.07, -0.115], [2.2, -0.16], [2.21, -0.3], [2.17, -0.345]],
      endplateX: 0.735,
      endplateThick: 0.024,
      endplateMat: 'accent',
    },
    rearWing: {
      elements: [
        { profile: [[-1.8, 0.435], [-1.82, 0.475], [-1.98, 0.53], [-2.01, 0.525], [-2.0, 0.505], [-1.84, 0.45]], span: 1.06 },
        { profile: [[-1.95, 0.54], [-1.97, 0.572], [-2.1, 0.605], [-2.12, 0.6], [-2.11, 0.585], [-1.98, 0.552]], span: 1.06 },
      ],
      endplate: [[-1.77, 0.34], [-1.78, 0.58], [-2.06, 0.63], [-2.14, 0.6], [-2.14, 0.36], [-2.0, 0.3], [-1.84, 0.3]],
      endplateX: 0.542,
      endplateThick: 0.022,
      endplateMat: 'accent',
    },
    airbox: { top: 0.5, zFront: -0.02, zRear: -0.4, w: 0.1 },
    halo: false,
    fin: null,
    sidepods: {
      z0: -0.95,
      z1: 0.5,
      w: [
        [-0.95, 0.24],
        [-0.55, 0.44],
        [-0.1, 0.52],
        [0.32, 0.52],
        [0.5, 0.4],
      ],
      bot: [
        [-0.95, -0.27],
        [0.5, -0.27],
      ],
      top: [
        [-0.95, 0.05],
        [-0.55, 0.14],
        [-0.1, 0.18],
        [0.3, 0.18],
        [0.5, 0.12],
      ],
      inletW: 0.24,
      inletH: 0.22,
      inletX: 0.24,
    },
    floor: { edge: 0.46, zFront: 0.72, zRear: -1.55 },
    bargeboards: false,
    numberZ: -0.72,
    numberRadius: 0.125,
    noseNumberZ: 1.28,
  },
  apexFw: {
    nose: {
      z0: 0.48,
      z1: 2.22,
      w: [
        [0.48, 0.31],
        [0.78, 0.27],
        [1.1, 0.205],
        [1.5, 0.14],
        [1.9, 0.09],
        [2.22, 0.055],
      ],
      top: [
        [0.48, 0.15],
        [0.78, 0.095],
        [1.1, 0.015],
        [1.5, -0.09],
        [1.9, -0.18],
        [2.22, -0.245],
      ],
      bot: [
        [0.48, -0.285],
        [1.6, -0.29],
        [2.1, -0.272],
        [2.22, -0.24],
      ],
    },
    frontWing: {
      elements: [
        { profile: [[2.0, -0.32], [2.24, -0.3], [2.26, -0.325], [2.03, -0.35]], span: 1.6 },
        { profile: [[2.06, -0.275], [2.26, -0.26], [2.28, -0.282], [2.08, -0.297]], span: 1.5 },
        { profile: [[2.11, -0.235], [2.28, -0.222], [2.29, -0.24], [2.13, -0.254]], span: 1.4 },
      ],
      endplate: [[1.96, -0.36], [1.97, -0.06], [2.1, -0.02], [2.27, -0.09], [2.3, -0.28], [2.25, -0.36]],
      endplateX: 0.815,
      endplateThick: 0.026,
      endplateMat: 'accent',
      fences: true,
    },
    rearWing: {
      elements: [
        { profile: [[-1.82, 0.5], [-1.84, 0.545], [-2.02, 0.61], [-2.06, 0.605], [-2.05, 0.582], [-1.87, 0.516]], span: 1.2 },
        { profile: [[-1.98, 0.625], [-2.0, 0.66], [-2.15, 0.7], [-2.18, 0.692], [-2.16, 0.674], [-2.02, 0.64]], span: 1.2 },
      ],
      endplate: [[-1.78, 0.36], [-1.8, 0.68], [-2.12, 0.75], [-2.22, 0.7], [-2.22, 0.4], [-2.04, 0.32], [-1.86, 0.32]],
      endplateX: 0.612,
      endplateThick: 0.024,
      endplateMat: 'accent',
    },
    airbox: { top: 0.6, zFront: -0.02, zRear: -0.46, w: 0.105 },
    halo: true,
    fin: { z0: -0.4, z1: -1.5, y0: 0.4, y1: 0.14, mat: 'paint' },
    sidepods: {
      z0: -1.0,
      z1: 0.5,
      w: [
        [-1.0, 0.2],
        [-0.62, 0.42],
        [-0.1, 0.55],
        [0.34, 0.54],
        [0.5, 0.4],
      ],
      bot: [
        [-1.0, -0.27],
        [0.5, -0.27],
      ],
      top: [
        [-1.0, 0.04],
        [-0.62, 0.15],
        [-0.1, 0.2],
        [0.3, 0.2],
        [0.5, 0.13],
      ],
      inletW: 0.26,
      inletH: 0.24,
      inletX: 0.25,
    },
    floor: { edge: 0.55, zFront: 0.72, zRear: -1.6, fences: true },
    bargeboards: true,
    numberZ: -0.68,
    numberRadius: 0.13,
    noseNumberZ: 1.36,
  },
  apexGp: {
    nose: {
      z0: 0.46,
      z1: 2.3,
      w: [
        [0.46, 0.32],
        [0.78, 0.275],
        [1.12, 0.2],
        [1.55, 0.13],
        [2.0, 0.08],
        [2.3, 0.05],
      ],
      top: [
        [0.46, 0.15],
        [0.78, 0.09],
        [1.12, 0.005],
        [1.55, -0.1],
        [2.0, -0.195],
        [2.3, -0.25],
      ],
      bot: [
        [0.46, -0.285],
        [1.7, -0.29],
        [2.15, -0.27],
        [2.3, -0.235],
      ],
    },
    frontWing: {
      elements: [
        { profile: [[2.02, -0.33], [2.32, -0.305], [2.34, -0.33], [2.06, -0.356]], span: 1.68 },
        { profile: [[2.09, -0.288], [2.34, -0.266], [2.36, -0.288], [2.12, -0.308]], span: 1.58 },
        { profile: [[2.15, -0.248], [2.36, -0.23], [2.37, -0.25], [2.18, -0.266]], span: 1.48 },
        { profile: [[2.2, -0.21], [2.36, -0.196], [2.37, -0.214], [2.22, -0.228]], span: 1.38 },
      ],
      endplate: [[1.98, -0.37], [1.99, -0.02], [2.12, 0.02], [2.34, -0.06], [2.38, -0.3], [2.32, -0.37]],
      endplateX: 0.855,
      endplateThick: 0.028,
      endplateMat: 'accent',
      fences: true,
    },
    rearWing: {
      elements: [
        { profile: [[-1.84, 0.53], [-1.86, 0.58], [-2.06, 0.655], [-2.1, 0.65], [-2.09, 0.624], [-1.89, 0.548]], span: 1.26 },
        { profile: [[-2.02, 0.67], [-2.04, 0.71], [-2.2, 0.755], [-2.24, 0.746], [-2.22, 0.725], [-2.06, 0.686]], span: 1.26 },
      ],
      endplate: [[-1.8, 0.38], [-1.82, 0.72], [-2.16, 0.8], [-2.27, 0.745], [-2.27, 0.41], [-2.08, 0.32], [-1.88, 0.32]],
      endplateX: 0.642,
      endplateThick: 0.026,
      endplateMat: 'accent',
    },
    airbox: { top: 0.65, zFront: -0.02, zRear: -0.5, w: 0.1, blade: true },
    halo: true,
    fin: { z0: -0.44, z1: -1.56, y0: 0.44, y1: 0.12, mat: 'accent' },
    sidepods: {
      z0: -1.05,
      z1: 0.5,
      w: [
        [-1.05, 0.19],
        [-0.66, 0.42],
        [-0.1, 0.58],
        [0.34, 0.56],
        [0.5, 0.4],
      ],
      bot: [
        [-1.05, -0.27],
        [0.5, -0.27],
      ],
      top: [
        [-1.05, 0.04],
        [-0.66, 0.16],
        [-0.1, 0.22],
        [0.3, 0.22],
        [0.5, 0.14],
      ],
      inletW: 0.27,
      inletH: 0.25,
      inletX: 0.25,
    },
    floor: { edge: 0.58, zFront: 0.72, zRear: -1.62, fences: true },
    bargeboards: true,
    numberZ: -0.56,
    numberRadius: 0.135,
    noseNumberZ: 1.42,
  },
}

/** Rounded radiator-style cross-section for tubs, sidepods and nose sections. */
function tubRing(w: number, yB: number, yT: number): Array<[number, number]> {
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

interface TubeSpec {
  z0: number
  z1: number
  w: Key[]
  bot: Key[]
  top: Key[]
}

function tubeGeometry(spec: TubeSpec, stations: number): THREE.BufferGeometry {
  const sections: LoftSection[] = []
  for (let i = 0; i <= stations; i++) {
    const z = spec.z0 + (i / stations) * (spec.z1 - spec.z0)
    const w = Math.max(0.012, curveValue(spec.w, z))
    const yB = curveValue(spec.bot, z)
    const yT = Math.max(yB + 0.03, curveValue(spec.top, z))
    sections.push({ z, ring: tubRing(w, yB, yT) })
  }
  return loftSurface(sections, { capFront: true, capRear: true })
}

/** Narrow painted/accent stripe that lies on top of the nose cone. */
function noseStripeGeometry(spec: TubeSpec, widthFactor: number, lift: number, stations: number): THREE.BufferGeometry {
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

function buildWishbones(ctx: BodyContext, wheelIndex: number, w: { x: number; z: number; front: boolean }): void {
  const side = w.x >= 0 ? 1 : -1
  const hubY = WHEEL_Y
  const toLocal = (p: Vec3): Vec3 => [p[0] - w.x, p[1] - hubY, p[2] - w.z]
  const pickX = w.front ? 0.29 : 0.23
  const upperY = w.front ? 0.06 : 0.04
  const lowerY = w.front ? -0.12 : -0.14
  const armMat = ctx.mats.matte
  const hubArmX = side * 0.665
  const arms: Array<[Vec3, Vec3]> = []
  for (const dz of [0.15, -0.15]) {
    const z = w.z + dz
    arms.push([toLocal([hubArmX, -0.06, z]), toLocal([side * pickX, upperY, z + dz * 0.12])])
    arms.push([toLocal([hubArmX, -0.26, z]), toLocal([side * pickX, lowerY, z + dz * 0.12])])
  }
  for (const [a, b] of arms) ctx.beamSuspension(wheelIndex, a, b, 0.019, armMat, 0.034)
  // Pushrod from the lower hub to the top of the monocoque.
  ctx.beamSuspension(
    wheelIndex,
    toLocal([side * 0.655, -0.24, w.z + 0.02]),
    toLocal([side * (w.front ? 0.27 : 0.21), 0.14, w.z - 0.04]),
    0.017,
    ctx.mats.steel,
    0.022,
  )
  // Track rod.
  ctx.beamSuspension(
    wheelIndex,
    toLocal([side * 0.65, -0.12, w.z - 0.17]),
    toLocal([side * (w.front ? 0.28 : 0.22), -0.02, w.z - 0.16]),
    0.016,
    ctx.mats.matte,
  )
  // Brake cooling duct inboard of the wheel.
  const duct = new THREE.BoxGeometry(0.055, 0.16, 0.26)
  ctx.addSuspension(wheelIndex, duct, ctx.mats.carbon, -side * 0.175, 0.03, 0.02)
  if (ctx.detailed) {
    const scoop = new THREE.BoxGeometry(0.035, 0.09, 0.14)
    ctx.addSuspension(wheelIndex, scoop, ctx.mats.matte, -side * 0.2, 0.02, 0.14)
  }
}

function buildOpenWheel(ctx: BodyContext, variant: Variant): void {
  const spec = SPECS[variant]
  const mats = ctx.mats
  const lod = ctx.lod
  const stations = clampLod(lod, 48, 32, 14)
  const tubeStations = clampLod(lod, 36, 24, 10)

  // --- Floor and diffuser -------------------------------------------------
  const f = spec.floor
  const floorPts: Array<[number, number]> = [
    [-0.36, f.zFront],
    [0.36, f.zFront],
    [f.edge, f.zFront - 0.32],
    [f.edge, f.zRear + 0.55],
    [f.edge * 0.7, f.zRear],
    [-f.edge * 0.7, f.zRear],
    [-f.edge, f.zRear + 0.55],
    [-f.edge, f.zFront - 0.32],
  ]
  ctx.add(planPlate(floorPts, 0.028, 0.006), mats.carbon, 0, -0.305, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(0.02, 0.13, 1.15), mats.carbon, side * (f.edge + 0.004), -0.26, 0.0, 0, 0, 0, 1, false)
  }
  addDiffuser(ctx, { width: f.edge * 1.75, y: -0.295, z: f.zRear - 0.16, length: 0.46, strakes: 5, tilt: 0.44, finDepth: 0.15 })

  // --- Nose cone -----------------------------------------------------------
  const noseSpec: TubeSpec = { z0: spec.nose.z0, z1: spec.nose.z1, w: spec.nose.w, bot: spec.nose.bot, top: spec.nose.top }
  ctx.add(tubeGeometry(noseSpec, stations), mats.paint)
  ctx.add(noseStripeGeometry(noseSpec, 0.42, 0.006, tubeStations), mats.accent)
  // Nose tip cap accent.
  ctx.add(
    new THREE.SphereGeometry(0.055, clampLod(lod, 14, 10, 6), clampLod(lod, 10, 8, 5)),
    mats.accent,
    0,
    curveValue(spec.nose.top, spec.nose.z1) + 0.015,
    spec.nose.z1 - 0.01,
    0,
    0,
    0,
    [0.86, 0.72, 1.2],
  )

  // --- Monocoque / cockpit tub --------------------------------------------
  const tub: TubeSpec = {
    z0: -0.06,
    z1: 0.52,
    w: [
      [-0.06, 0.285],
      [0.2, 0.315],
      [0.4, 0.325],
      [0.52, 0.31],
    ],
    bot: [
      [-0.06, -0.285],
      [0.52, -0.285],
    ],
    top: [
      [-0.06, 0.2],
      [0.2, 0.21],
      [0.4, 0.19],
      [0.52, 0.15],
    ],
  }
  ctx.add(tubeGeometry(tub, tubeStations), mats.paint)
  // Cockpit opening: dark tray, padded headrest rim and driver.
  ctx.add(new THREE.CylinderGeometry(0.2, 0.22, 0.05, clampLod(lod, 20, 14, 8), 1, false), mats.matte, 0, 0.195, 0.24, 0, 0, 0, [1, 1, 1.16])
  ctx.add(new THREE.TorusGeometry(0.16, 0.036, clampLod(lod, 8, 6, 4), clampLod(lod, 22, 16, 8)), mats.accentAlt, 0, 0.225, 0.235, Math.PI / 2, 0, 0, [1, 1.18, 1])
  // Headrest bolster behind the helmet.
  ctx.add(new THREE.BoxGeometry(0.36, 0.14, 0.12), mats.matte, 0, 0.27, 0.04, 0.12, 0, 0)
  // Driver helmet and visor.
  ctx.add(new THREE.SphereGeometry(0.112, clampLod(lod, 18, 12, 8), clampLod(lod, 12, 9, 6)), mats.accent, 0, 0.315, 0.22)
  ctx.add(new THREE.SphereGeometry(0.085, clampLod(lod, 12, 8, 6), 6), mats.matte, 0, 0.335, 0.285, 0, 0, 0, [1, 0.36, 0.45])
  if (ctx.detailed) {
    ctx.add(new THREE.BoxGeometry(0.045, 0.018, 0.3), mats.accentAlt, 0, 0.428, 0.22, 0, 0, 0, 1, false)
  }
  // Cockpit side mirrors.
  for (const side of [-1, 1] as const) {
    ctx.beam([side * 0.3, 0.2, 0.34], [side * 0.47, 0.27, 0.43], 0.016, mats.carbon)
    ctx.add(new THREE.SphereGeometry(1, clampLod(lod, 14, 10, 6), clampLod(lod, 10, 7, 5)), mats.paint, side * 0.49, 0.275, 0.435, 0, 0, 0, [0.06, 0.042, 0.075])
    if (ctx.detailed) {
      ctx.add(new THREE.CircleGeometry(0.036, 14), mats.chrome, side * 0.49, 0.272, 0.372, 0, Math.PI, 0, [1, 0.78, 1], false)
    }
  }

  // --- Sidepods ------------------------------------------------------------
  const sp = spec.sidepods
  const sidepodSpec: TubeSpec = { z0: sp.z0, z1: sp.z1, w: sp.w, bot: sp.bot, top: sp.top }
  ctx.add(tubeGeometry(sidepodSpec, tubeStations), mats.paint)
  for (const side of [-1, 1] as const) {
    // Radiator inlet opening on the front face of each pod.
    ctx.add(
      new THREE.BoxGeometry(sp.inletW, sp.inletH, 0.03),
      mats.matte,
      side * sp.inletX,
      curveValue(sp.bot, sp.z1) + sp.inletH * 0.55,
      sp.z1 - 0.004,
      0,
      0,
      0,
      1,
      false,
    )
    // Accent livery band along the pod shoulder.
    ctx.add(
      roundedPlate(0.42, 0.05, 0.024, 0.02, 0.006),
      mats.accent,
      side * (curveValue(sp.w, 0.08) + 0.002),
      0.085,
      0.08,
      0,
      (side * Math.PI) / 2,
      0,
      1,
      false,
    )
    // Roundel number on each pod flank.
    ctx.addRoundel(side * (curveValue(sp.w, 0.08) + 0.01), 0.01, 0.08, (side * Math.PI) / 2, 0.12)
    // Sidepod undercut blade.
    ctx.add(new THREE.BoxGeometry(0.03, 0.02, 0.55), mats.carbon, side * (curveValue(sp.w, -0.35) + 0.004), -0.14, -0.35, 0, 0, side * 0.12, 1, false)
  }
  if (spec.bargeboards) {
    for (const side of [-1, 1] as const) {
      ctx.add(new THREE.BoxGeometry(0.018, 0.2, 0.34), mats.carbon, side * 0.47, -0.18, 0.62, 0.2, side * 0.22, 0)
      ctx.add(new THREE.BoxGeometry(0.012, 0.04, 0.28), mats.accent, side * 0.485, -0.105, 0.6, 0.2, side * 0.22, 0, 1, false)
      ctx.add(new THREE.BoxGeometry(0.3, 0.016, 0.2), mats.carbon, side * 0.44, -0.275, 0.58, 0, side * 0.1, side * 0.06)
    }
  }

  // --- Engine cover, airbox, fin -------------------------------------------
  const coverSpec: TubeSpec = {
    z0: -1.72,
    z1: -0.04,
    w: [
      [-1.72, 0.075],
      [-1.4, 0.12],
      [-0.95, 0.175],
      [-0.5, 0.25],
      [-0.1, 0.275],
      [-0.04, 0.27],
    ],
    bot: [
      [-1.72, -0.2],
      [-1.0, -0.25],
      [-0.04, -0.28],
    ],
    top: [
      [-1.72, 0.01],
      [-1.4, 0.05],
      [-0.95, 0.11],
      [-0.5, 0.18],
      [-0.1, 0.2],
      [-0.04, 0.2],
    ],
  }
  ctx.add(tubeGeometry(coverSpec, tubeStations), mats.paint)

  const ab = spec.airbox
  ctx.add(
    tubeGeometry(
      {
        z0: ab.zRear,
        z1: ab.zFront,
        w: [
          [ab.zRear, ab.w * 0.7],
          [(ab.zRear + ab.zFront) / 2, ab.w],
          [ab.zFront, ab.w * 0.92],
        ],
        bot: [
          [ab.zRear, ab.top - 0.34],
          [ab.zFront, ab.top - 0.26],
        ],
        top: [
          [ab.zRear, ab.top - 0.16],
          [(ab.zRear + ab.zFront) / 2, ab.top],
          [ab.zFront, ab.top - 0.02],
        ],
      },
      tubeStations,
    ),
    mats.paint,
  )
  // Airbox intake opening and livery band.
  ctx.add(new THREE.CircleGeometry(ab.w * 0.62, clampLod(lod, 16, 12, 8)), mats.matte, 0, ab.top - 0.13, ab.zFront + 0.008, 0, 0, 0, [1, ab.blade ? 0.85 : 1, 1], false)
  ctx.add(new THREE.BoxGeometry(ab.w * 1.72, 0.022, 0.13), mats.accent, 0, ab.top - 0.19, ab.zFront - 0.06)
  if (ctx.detailed) {
    // Roll hoop structure and T-cam.
    ctx.add(new THREE.BoxGeometry(0.18, 0.05, 0.09), mats.carbon, 0, ab.top + 0.012, ab.zFront - 0.12)
    ctx.add(new THREE.BoxGeometry(0.07, 0.03, 0.035), variant === 'apexGp' ? mats.accentAlt : mats.matte, 0, ab.top + 0.05, ab.zFront - 0.1)
  }

  if (spec.fin) {
    const fin = spec.fin
    const shape = new THREE.Shape()
    const yTop = fin.y0
    const yBot = fin.y1
    shape.moveTo(-fin.z0, yTop)
    shape.lineTo(-fin.z1, yBot)
    shape.lineTo(-fin.z1, yBot - 0.05)
    shape.lineTo(-fin.z0, yTop - 0.16)
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: false })
    geo.translate(0, 0, -0.009)
    geo.rotateY(Math.PI / 2)
    ctx.add(geo, fin.mat === 'accent' ? mats.accent : fin.mat === 'carbon' ? mats.carbon : mats.paint)
    if (ctx.detailed) {
      ctx.add(new THREE.BoxGeometry(0.022, 0.03, fin.z0 - fin.z1), mats.accentAlt, 0, (yTop + yBot) / 2 - 0.05, (fin.z0 + fin.z1) / 2, -0.01, 0, 0)
    }
  }

  // --- Halo -----------------------------------------------------------------
  if (spec.halo) {
    const hoop: Vec3[] = []
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI
      hoop.push([Math.sin(a) * 0.36, 0.2 + Math.cos(a) * 0.27, 0.1 + Math.cos(a) * 0.0])
    }
    ctx.tube(hoop, 0.032, mats.matte, clampLod(lod, 8, 6, 4), clampLod(lod, 22, 14, 8))
    ctx.tube(
      [
        [0, 0.2 + 0.27, 0.1],
        [0, 0.4, 0.3],
        [0, 0.42, 0.5],
      ],
      0.03,
      mats.matte,
      clampLod(lod, 8, 6, 4),
      clampLod(lod, 12, 8, 5),
    )
    if (ctx.detailed) {
      ctx.add(new THREE.BoxGeometry(0.075, 0.028, 0.22), variant === 'apexGp' ? mats.accentAlt : mats.accent, 0, 0.44, 0.44, 0.1, 0, 0)
    }
  }

  // --- Front wing -----------------------------------------------------------
  const fw = spec.frontWing
  for (const el of fw.elements) {
    ctx.add(extrudeSide(el.profile, el.span, el.bevel ?? 0.008), mats.carbon, 0, 0, 0)
  }
  const fwMat = fw.endplateMat === 'accent' ? mats.accent : fw.endplateMat === 'accentAlt' ? mats.accentAlt : mats.carbon
  for (const side of [-1, 1] as const) {
    ctx.add(
      extrudeSide(fw.endplate, fw.endplateThick, 0.005),
      fwMat,
      side * fw.endplateX,
      0,
      0,
    )
    if (fw.fences && ctx.detailed) {
      for (let k = 0; k < 2; k++) {
        ctx.add(new THREE.BoxGeometry(0.012, 0.1, 0.24), mats.carbon, side * (fw.endplateX - 0.035 - k * 0.035), -0.28, 2.12, 0.18, 0, 0, 1, false)
      }
    }
  }
  // Nose-mounted roundel.
  const noseTopY = curveValue(spec.nose.top, spec.noseNumberZ)
  ctx.addRoundel(0, noseTopY + 0.012, spec.noseNumberZ, 0, 0.09, -Math.PI / 2, 0, 1)
  // Front wing tip accent markers.
  if (ctx.detailed) {
    for (const side of [-1, 1] as const) {
      ctx.add(new THREE.BoxGeometry(0.05, 0.03, 0.16), mats.accentAlt, side * 0.52, -0.245, 2.18, 0, 0, side * 0.1, 1, false)
    }
  }

  // --- Rear wing ------------------------------------------------------------
  const rw = spec.rearWing
  for (const el of rw.elements) {
    ctx.add(extrudeSide(el.profile, el.span, el.bevel ?? 0.008), mats.carbon, 0, 0, 0)
  }
  const rwMat = rw.endplateMat === 'accent' ? mats.accent : rw.endplateMat === 'accentAlt' ? mats.accentAlt : mats.carbon
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(rw.endplate, rw.endplateThick, 0.005), rwMat, side * rw.endplateX, 0, 0)
    // Side number panel on the endplate.
    if (ctx.detailed) {
      ctx.addRoundel(side * (rw.endplateX + rw.endplateThick * 0.5 + 0.004), 0.53, -1.98, (side * Math.PI) / 2, 0.09)
    }
    // Main pylon.
    ctx.beam(
      [side * 0.07, 0.02, -1.66],
      [side * 0.07, rw.elements[0].profile[2][1] - 0.02, -1.94],
      0.024,
      mats.carbon,
      0.1,
    )
    if (ctx.detailed) {
      ctx.beam(
        [side * 0.07, 0.05, -1.72],
        [side * 0.07, rw.elements[0].profile[0][1] - 0.01, -1.86],
        0.018,
        mats.carbon,
        0.08,
      )
    }
  }
  // DRS actuator pod on the flagship wing.
  if (variant === 'apexGp' && ctx.detailed) {
    ctx.add(new THREE.BoxGeometry(0.07, 0.07, 0.14), mats.accentAlt, 0, rw.elements[1].profile[1][1] + 0.01, -2.08)
  }

  // --- Exhaust and tail ----------------------------------------------------
  addExhaustTips(ctx, ctx.exhausts, variant === 'apexGp' ? 0.05 : 0.045, 0.16)
  const exZ = ctx.exhausts[0][2]
  ctx.add(new THREE.BoxGeometry(0.16, 0.11, 0.34), mats.matte, 0, -0.07, exZ - 0.04, 0, 0, 0, 1, false)
  // Rain light on the rear crash structure.
  ctx.add(new THREE.BoxGeometry(0.055, 0.075, 0.02), mats.tail, 0, -0.09, exZ - 0.21, 0, 0, 0, 1, false)

  // --- Suspension arms (per wheel, in hub-local coordinates) ----------------
  const wheels: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.78, z: WHEEL_ZF, front: true },
    { x: 0.78, z: WHEEL_ZF, front: true },
    { x: -0.78, z: WHEEL_ZR, front: false },
    { x: 0.78, z: WHEEL_ZR, front: false },
  ]
  wheels.forEach((w, i) => buildWishbones(ctx, i, w))
}

export function buildVortexFw(ctx: BodyContext): void {
  buildOpenWheel(ctx, 'vortexFw')
}

export function buildApexFw(ctx: BodyContext): void {
  buildOpenWheel(ctx, 'apexFw')
}

export function buildApexGp(ctx: BodyContext): void {
  buildOpenWheel(ctx, 'apexGp')
}
