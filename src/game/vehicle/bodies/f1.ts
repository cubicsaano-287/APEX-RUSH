import * as THREE from 'three'
import { curveValue, extrudeSide, roundedPlate } from '../CarGeometry'
import { addDiffuser, addExhaustTips, clampLod, planPlate, topStripeGeometry } from './kit'
import {
  FW_WISHBONES,
  OPEN_WHEELS,
  addTube,
  addTubeStripe,
  addWishboneSuspension,
  type TubeSpec,
  type WishboneTune,
} from './formula'
import type { BodyContext, Vec3 } from './types'

// ---------------------------------------------------------------------------
// Modern ground-effect formula car, shared by all three open-wheel models.
// Each spec sets its own nose, airbox, sidepods, floor, wings and fin, so the
// junior car (vortex-fw), the aero prototype (apex-fw) and the grand prix car
// (apex-gp) stay clearly different. All use the shared F1 wheels
// (x +/-0.78, z 1.22 / -1.18) and hub-local pushrod wishbones.
// ---------------------------------------------------------------------------

type MatKey = 'paint' | 'accent' | 'accentAlt' | 'carbon' | 'matte'
type Profile = Array<[number, number]>

/** A box that is added once, or on both sides of the car when `side` is set. */
interface Extra {
  size: Vec3
  x: number
  y: number
  z: number
  rx?: number
  ry?: number
  rz?: number
  side?: boolean
  mat?: MatKey
}

function sym(size: Vec3, x: number, y: number, z: number, extra: Partial<Extra> = {}): Extra {
  return { size, x, y, z, ...extra, side: true }
}

interface WingSpec {
  elements: Array<{ profile: Profile; span: number }>
  endplate: Profile
  endplateX: number
  endplateMat: MatKey
  accentPlate: { profile: Profile; mat: MatKey } | null
  /** Race number on each endplate (x is the positive side). */
  roundel: { x: number; y: number; z: number; r: number } | null
}

interface FormulaSpec {
  floor: {
    outline: Profile
    y: number
    diffuser: { width: number; y: number; z: number; length: number; strakes: number; tilt: number; finDepth: number }
    edge: { x: number; y: number; len: number; z: number } | null
  }
  /** Carbon aero boxes: floor fences, turning vanes, bargeboards, wing fences. */
  extras: Extra[]
  nose: TubeSpec
  noseStripe: { w: number; lift: number; mat: MatKey } | null
  noseNumber: { z: number; r: number }
  noseTip: { mat: MatKey; r: number; lift: number; scale: Vec3 } | null
  cover: TubeSpec
  coverStripe: { z0: number; z1: number; keys: Array<[number, number]>; lift: number; stations: number; mat: MatKey } | null
  coverLouvres: { count: number; z0: number; dz: number } | null
  tail: { y: number; z: number; len: number; lightY: number; lightZ: number; exhaustThick: number; exhaustDepth: number }
  fin: { profile: Profile; stripe: Profile | null; mat: MatKey; stripeMat: MatKey; thick: number } | null
  pod: {
    tube: TubeSpec
    x: number
    inlet: { w: number; h: number; d: number; corner: number; y: number; z: number; ry: number }
    lip: { w: number; h: number; z: number; mat: MatKey } | null
    louvres: { count: number; z0: number; dz: number } | null
  }
  airbox: {
    tube: TubeSpec
    opening: { y: number; z: number; r: number; rx: number; scale: Vec3 }
    band: { w: number; h: number; len: number; y: number; z: number; rx: number; mat: MatKey } | null
    tcam: { mat: MatKey; size: Vec3; y: number; z: number } | null
    tcamSmall: { mat: MatKey; size: Vec3; y: number; z: number } | null
  }
  helmet: { mat: MatKey; scale: Vec3; y: number; z: number }
  haloPad: { mat: MatKey; w: number; h: number; len: number; y: number; z: number } | null
  fw: WingSpec
  fwPylons: { x: number; y: number; z: number; size: Vec3; rx: number }
  rw: WingSpec
  /** Rear wing supports: from/to are [y, z] at lateral offset x. */
  rwPylons: Array<{ x: number; from: [number, number]; to: [number, number]; thick: number; depth: number }>
  drsPod: { size: Vec3; y: number; z: number; mat: MatKey } | null
  wishbones: WishboneTune
}

const GP_WISHBONES: WishboneTune = {
  hubArmX: 0.66,
  pickX: [0.275, 0.2],
  upperY: [0.1, 0.05],
  lowerY: [-0.1, -0.14],
  upperHubY: -0.05,
  lowerHubY: -0.25,
  arm: [0.018, 0.032],
  pushrod: { topX: [0.26, 0.2], topY: 0.12, thick: 0.016, depth: 0.02 },
  trackRod: { topX: [0.26, 0.2], thick: 0.015 },
  duct: { size: [0.055, 0.15, 0.25], x: 0.17, y: 0.04, z: 0.02 },
  scoop: { size: [0.035, 0.085, 0.13], x: 0.195, y: 0.03, z: 0.13 },
}

// ------------------------------------------------------------------ apex-gp
const GP_NOSE: TubeSpec = {
  z0: 0.5,
  z1: 2.16,
  w: [[0.5, 0.27], [0.85, 0.25], [1.2, 0.2], [1.6, 0.14], [1.95, 0.11], [2.16, 0.085]],
  top: [[0.5, 0.25], [0.8, 0.23], [1.1, 0.17], [1.45, 0.08], [1.8, 0.01], [2.05, -0.05], [2.16, -0.08]],
  bot: [[0.5, -0.3], [1.3, -0.33], [1.9, -0.31], [2.1, -0.29], [2.16, -0.27]],
}

const GP_COVER: TubeSpec = {
  z0: -1.58,
  z1: 0.46,
  w: [[-1.58, 0.11], [-1.1, 0.24], [-0.6, 0.36], [-0.1, 0.42], [0.2, 0.44], [0.46, 0.42]],
  top: [[-1.58, -0.03], [-1.2, 0.05], [-0.8, 0.13], [-0.45, 0.2], [-0.2, 0.26], [0.1, 0.26], [0.46, 0.22]],
  bot: [[-1.58, -0.27], [-1.0, -0.33], [0.46, -0.33]],
}

const GP_AIRBOX: TubeSpec = {
  z0: -0.54,
  z1: 0.2,
  w: [[-0.54, 0.07], [-0.2, 0.105], [0.0, 0.12], [0.2, 0.1]],
  bot: [[-0.54, 0.2], [-0.2, 0.26], [0.2, 0.3]],
  top: [[-0.54, 0.32], [-0.15, 0.45], [0.0, 0.46], [0.2, 0.37]],
}

const GP_SIDEPOD: TubeSpec = {
  z0: -0.88,
  z1: 0.52,
  w: [[-0.88, 0.2], [-0.6, 0.28], [-0.2, 0.33], [0.2, 0.33], [0.52, 0.3]],
  bot: [[-0.88, -0.26], [0.52, -0.33]],
  top: [[-0.88, -0.1], [-0.6, -0.01], [-0.2, 0.08], [0.2, 0.09], [0.52, 0.02]],
}

const APEX_GP: FormulaSpec = {
  floor: {
    outline: [
      [-0.36, 0.6], [0.36, 0.6], [0.72, 0.28], [0.72, -1.2], [0.54, -1.62],
      [-0.54, -1.62], [-0.72, -1.2], [-0.72, 0.28],
    ],
    y: -0.378,
    diffuser: { width: 1.05, y: -0.375, z: -1.64, length: 0.4, strakes: 5, tilt: 0.46, finDepth: 0.1 },
    edge: { x: 0.716, y: -0.365, len: 1.46, z: -0.46 },
  },
  extras: [
    ...[0.22, -0.2, -0.62, -1.02].map((z) => sym([0.014, 0.1, 0.2], 0.72, -0.32, z, { ry: 0.1 })),
    // Under-nose turning vanes and bargeboards.
    sym([0.016, 0.1, 0.34], 0.34, -0.325, 1.48, { rx: 0.1, ry: 0.12 }),
    sym([0.016, 0.19, 0.24], 0.67, -0.255, 0.56, { rx: 0.16, ry: 0.2, rz: 0.14 }),
    sym([0.014, 0.13, 0.2], 0.6, -0.29, 0.8, { rx: 0.16, ry: 0.24, rz: 0.2 }),
    // Inner front wing fences.
    sym([0.012, 0.11, 0.26], 0.62, -0.32, 2.13, { rx: 0.2 }),
    sym([0.012, 0.1, 0.24], 0.36, -0.31, 2.14, { rx: 0.2 }),
  ],
  nose: GP_NOSE,
  noseStripe: { w: 0.44, lift: 0.006, mat: 'accent' },
  noseNumber: { z: 1.36, r: 0.085 },
  noseTip: null,
  cover: GP_COVER,
  coverStripe: { z0: -1.46, z1: -0.1, keys: [[-1.44, 0.05], [-0.6, 0.1], [-0.1, 0.12]], lift: 0.007, stations: 20, mat: 'accent' },
  coverLouvres: { count: 4, z0: -1.05, dz: 0.13 },
  tail: { y: -0.02, z: -1.62, len: 0.34, lightY: -0.02, lightZ: -1.8, exhaustThick: 0.05, exhaustDepth: 0.16 },
  fin: {
    profile: [[-0.5, 0.35], [-0.82, 0.29], [-1.2, 0.19], [-1.52, 0.13], [-1.52, 0.03], [-1.2, 0.0], [-0.82, 0.04], [-0.5, 0.12]],
    stripe: [[-0.56, 0.3], [-0.82, 0.25], [-1.2, 0.16], [-1.46, 0.11], [-1.46, 0.085], [-1.2, 0.13], [-0.82, 0.22], [-0.56, 0.27]],
    mat: 'paint',
    stripeMat: 'accent',
    thick: 0.022,
  },
  pod: {
    tube: GP_SIDEPOD,
    x: 0.47,
    inlet: { w: 0.3, h: 0.2, d: 0.05, corner: 0.07, y: -0.17, z: 0.53, ry: 0.05 },
    lip: { w: 0.31, h: 0.035, z: 0.535, mat: 'accent' },
    louvres: { count: 3, z0: -0.1, dz: 0.13 },
  },
  airbox: {
    tube: GP_AIRBOX,
    opening: { y: 0.335, z: 0.202, r: 0.072, rx: -0.15, scale: [1, 0.9, 1] },
    band: { w: 0.24, h: 0.024, len: 0.14, y: 0.42, z: 0.09, rx: 0.18, mat: 'accent' },
    tcam: { mat: 'carbon', size: [0.2, 0.045, 0.09], y: 0.462, z: -0.06 },
    tcamSmall: { mat: 'accentAlt', size: [0.07, 0.028, 0.035], y: 0.5, z: -0.06 },
  },
  helmet: { mat: 'accent', scale: [0.108, 0.115, 0.125], y: 0.3, z: 0.06 },
  haloPad: { mat: 'accentAlt', w: 0.07, h: 0.024, len: 0.24, y: 0.512, z: -0.07 },
  fw: {
    elements: [
      { profile: [[1.96, -0.37], [2.2, -0.35], [2.23, -0.375], [1.99, -0.4]], span: 1.9 },
      { profile: [[2.02, -0.335], [2.24, -0.315], [2.27, -0.338], [2.05, -0.36]], span: 1.9 },
      { profile: [[2.08, -0.295], [2.27, -0.278], [2.29, -0.298], [2.11, -0.318]], span: 1.9 },
      { profile: [[2.13, -0.255], [2.29, -0.24], [2.31, -0.258], [2.16, -0.276]], span: 1.9 },
    ],
    endplate: [[1.9, -0.385], [1.92, -0.18], [2.06, -0.13], [2.26, -0.17], [2.3, -0.31], [2.24, -0.39]],
    endplateX: 0.952,
    endplateMat: 'accent',
    accentPlate: { profile: [[1.98, -0.34], [1.99, -0.2], [2.08, -0.17], [2.19, -0.2], [2.21, -0.32], [2.17, -0.36]], mat: 'accentAlt' },
    roundel: null,
  },
  fwPylons: { x: 0.098, y: -0.315, z: 2.04, size: [0.026, 0.13, 0.12], rx: 0.2 },
  rw: {
    elements: [
      { profile: [[-1.72, 0.3], [-1.74, 0.34], [-1.94, 0.42], [-1.98, 0.412], [-1.96, 0.382], [-1.78, 0.315]], span: 1.04 },
      { profile: [[-1.9, 0.44], [-1.92, 0.47], [-2.06, 0.52], [-2.1, 0.512], [-2.08, 0.49], [-1.96, 0.455]], span: 1.04 },
      { profile: [[-1.68, 0.05], [-1.7, 0.09], [-1.9, 0.13], [-1.94, 0.122], [-1.92, 0.102], [-1.74, 0.065]], span: 1.04 },
    ],
    endplate: [[-1.68, 0.13], [-1.7, 0.43], [-2.0, 0.55], [-2.16, 0.5], [-2.16, 0.15], [-1.98, 0.06], [-1.8, 0.06]],
    endplateX: 0.52,
    endplateMat: 'accent',
    accentPlate: { profile: [[-1.74, 0.3], [-1.75, 0.42], [-2.0, 0.52], [-2.13, 0.48], [-2.13, 0.3], [-1.98, 0.18], [-1.82, 0.18]], mat: 'accentAlt' },
    roundel: { x: 0.54, y: 0.33, z: -1.95, r: 0.085 },
  },
  rwPylons: [{ x: 0, from: [0.06, -1.58], to: [0.39, -1.86], thick: 0.03, depth: 0.1 }],
  drsPod: { size: [0.06, 0.05, 0.13], y: 0.492, z: -1.98, mat: 'accentAlt' },
  wishbones: GP_WISHBONES,
}

// ------------------------------------------------------------------ apex-fw
// Aero prototype: rounder, higher nose, tall airbox, three-element front wing,
// cream endplates, single swan pylon and no DRS pod.
const AF_NOSE: TubeSpec = {
  z0: 0.5,
  z1: 2.08,
  w: [[0.5, 0.31], [0.85, 0.27], [1.2, 0.22], [1.6, 0.16], [1.9, 0.115], [2.08, 0.085]],
  top: [[0.5, 0.27], [0.8, 0.23], [1.1, 0.17], [1.45, 0.1], [1.75, 0.035], [1.95, -0.02], [2.08, -0.06]],
  bot: [[0.5, -0.3], [1.3, -0.335], [1.9, -0.32], [2.08, -0.28]],
}

const AF_COVER: TubeSpec = {
  z0: -1.56,
  z1: 0.46,
  w: [[-1.56, 0.12], [-1.1, 0.26], [-0.6, 0.37], [-0.1, 0.43], [0.2, 0.45], [0.46, 0.42]],
  top: [[-1.56, -0.02], [-1.2, 0.06], [-0.8, 0.14], [-0.45, 0.21], [-0.2, 0.27], [0.1, 0.27], [0.46, 0.23]],
  bot: [[-1.56, -0.27], [-1.0, -0.335], [0.46, -0.335]],
}

const AF_AIRBOX: TubeSpec = {
  z0: -0.56,
  z1: 0.2,
  w: [[-0.56, 0.075], [-0.2, 0.115], [0.0, 0.13], [0.2, 0.105]],
  bot: [[-0.56, 0.2], [-0.2, 0.27], [0.2, 0.3]],
  top: [[-0.56, 0.34], [-0.15, 0.49], [0.0, 0.5], [0.2, 0.38]],
}

const AF_SIDEPOD: TubeSpec = {
  z0: -0.9,
  z1: 0.52,
  w: [[-0.9, 0.22], [-0.62, 0.3], [-0.2, 0.36], [0.2, 0.36], [0.52, 0.32]],
  bot: [[-0.9, -0.26], [0.52, -0.335]],
  top: [[-0.9, -0.09], [-0.6, 0.0], [-0.2, 0.09], [0.2, 0.1], [0.52, 0.03]],
}

const APEX_FW: FormulaSpec = {
  floor: {
    outline: [
      [-0.36, 0.6], [0.36, 0.6], [0.7, 0.28], [0.7, -1.2], [0.52, -1.62],
      [-0.52, -1.62], [-0.7, -1.2], [-0.7, 0.28],
    ],
    y: -0.378,
    diffuser: { width: 1.02, y: -0.375, z: -1.64, length: 0.4, strakes: 5, tilt: 0.46, finDepth: 0.1 },
    edge: { x: 0.696, y: -0.365, len: 1.46, z: -0.46 },
  },
  extras: [
    ...[0.22, -0.2, -0.62, -1.02].map((z) => sym([0.014, 0.1, 0.2], 0.7, -0.32, z, { ry: 0.1 })),
    // Turning vanes and a tall, swept bargeboard pair.
    sym([0.016, 0.1, 0.34], 0.34, -0.325, 1.48, { rx: 0.1, ry: 0.12 }),
    sym([0.016, 0.21, 0.36], 0.68, -0.25, 0.54, { rx: 0.16, ry: 0.2, rz: 0.14 }),
    sym([0.014, 0.14, 0.22], 0.6, -0.29, 0.82, { rx: 0.16, ry: 0.24, rz: 0.2 }),
    sym([0.32, 0.016, 0.2], 0.45, -0.276, 0.57, { ry: 0.1, rz: 0.06 }),
    // Inner front wing fences.
    sym([0.012, 0.11, 0.26], 0.58, -0.32, 2.12, { rx: 0.2 }),
    sym([0.012, 0.1, 0.24], 0.33, -0.31, 2.13, { rx: 0.2 }),
  ],
  nose: AF_NOSE,
  noseStripe: { w: 0.5, lift: 0.006, mat: 'accentAlt' },
  noseNumber: { z: 1.34, r: 0.085 },
  noseTip: null,
  cover: AF_COVER,
  coverStripe: { z0: -1.44, z1: -0.08, keys: [[-1.42, 0.055], [-0.6, 0.11], [-0.1, 0.135]], lift: 0.007, stations: 20, mat: 'accentAlt' },
  coverLouvres: { count: 4, z0: -1.06, dz: 0.13 },
  tail: { y: 0.0, z: -1.71, len: 0.3, lightY: 0.0, lightZ: -1.8, exhaustThick: 0.05, exhaustDepth: 0.16 },
  fin: {
    profile: [[-0.52, 0.4], [-0.86, 0.34], [-1.24, 0.22], [-1.54, 0.15], [-1.54, 0.04], [-1.24, 0.01], [-0.86, 0.05], [-0.52, 0.13]],
    stripe: [[-0.58, 0.35], [-0.86, 0.3], [-1.24, 0.19], [-1.48, 0.13], [-1.48, 0.105], [-1.24, 0.16], [-0.86, 0.27], [-0.58, 0.32]],
    mat: 'paint',
    stripeMat: 'accentAlt',
    thick: 0.022,
  },
  pod: {
    tube: AF_SIDEPOD,
    x: 0.46,
    inlet: { w: 0.34, h: 0.25, d: 0.05, corner: 0.11, y: -0.18, z: 0.53, ry: 0.05 },
    lip: { w: 0.35, h: 0.036, z: 0.535, mat: 'accentAlt' },
    louvres: { count: 3, z0: -0.1, dz: 0.13 },
  },
  airbox: {
    tube: AF_AIRBOX,
    opening: { y: 0.365, z: 0.202, r: 0.08, rx: -0.15, scale: [1, 0.95, 1] },
    band: { w: 0.28, h: 0.026, len: 0.15, y: 0.445, z: 0.09, rx: 0.18, mat: 'accentAlt' },
    tcam: { mat: 'carbon', size: [0.2, 0.045, 0.09], y: 0.5, z: -0.06 },
    tcamSmall: { mat: 'accentAlt', size: [0.07, 0.028, 0.035], y: 0.538, z: -0.06 },
  },
  helmet: { mat: 'accentAlt', scale: [0.108, 0.115, 0.125], y: 0.3, z: 0.06 },
  haloPad: { mat: 'accent', w: 0.07, h: 0.024, len: 0.24, y: 0.512, z: -0.07 },
  fw: {
    elements: [
      { profile: [[1.9, -0.37], [2.16, -0.345], [2.19, -0.37], [1.93, -0.4]], span: 1.88 },
      { profile: [[1.96, -0.33], [2.2, -0.31], [2.23, -0.333], [1.99, -0.355]], span: 1.88 },
      { profile: [[2.03, -0.285], [2.24, -0.265], [2.26, -0.286], [2.06, -0.31]], span: 1.88 },
    ],
    endplate: [[1.84, -0.39], [1.86, -0.2], [2.01, -0.15], [2.23, -0.19], [2.27, -0.32], [2.2, -0.4]],
    endplateX: 0.952,
    endplateMat: 'accent',
    accentPlate: { profile: [[1.99, -0.325], [2.0, -0.225], [2.07, -0.19], [2.18, -0.215], [2.2, -0.3], [2.15, -0.345]], mat: 'accentAlt' },
    roundel: null,
  },
  fwPylons: { x: 0.098, y: -0.315, z: 1.97, size: [0.026, 0.13, 0.12], rx: 0.2 },
  rw: {
    elements: [
      { profile: [[-1.7, 0.31], [-1.72, 0.355], [-1.93, 0.445], [-1.98, 0.435], [-1.96, 0.4], [-1.76, 0.325]], span: 1.06 },
      { profile: [[-1.89, 0.465], [-1.915, 0.5], [-2.07, 0.555], [-2.11, 0.545], [-2.09, 0.52], [-1.95, 0.48]], span: 1.06 },
      { profile: [[-1.66, 0.05], [-1.68, 0.095], [-1.9, 0.14], [-1.95, 0.13], [-1.93, 0.105], [-1.72, 0.065]], span: 1.06 },
    ],
    endplate: [[-1.66, 0.13], [-1.68, 0.45], [-2.0, 0.58], [-2.17, 0.52], [-2.17, 0.15], [-1.97, 0.06], [-1.79, 0.06]],
    endplateX: 0.535,
    endplateMat: 'accent',
    accentPlate: { profile: [[-1.77, 0.31], [-1.78, 0.42], [-2.0, 0.51], [-2.11, 0.47], [-2.11, 0.32], [-1.97, 0.2], [-1.82, 0.2]], mat: 'accentAlt' },
    roundel: { x: 0.55, y: 0.34, z: -1.94, r: 0.085 },
  },
  rwPylons: [{ x: 0, from: [0.05, -1.56], to: [0.4, -1.86], thick: 0.03, depth: 0.1 }],
  drsPod: null,
  wishbones: FW_WISHBONES,
}

// ---------------------------------------------------------------- vortex-fw
// Junior formula car: short low nose with a cream tip, compact airbox and
// sidepods, small fin, two-element wings, straight twin rear wing pylons.
const VF_NOSE: TubeSpec = {
  z0: 0.5,
  z1: 2.0,
  w: [[0.5, 0.275], [0.8, 0.245], [1.15, 0.19], [1.55, 0.13], [1.8, 0.098], [2.0, 0.08]],
  top: [[0.5, 0.2], [0.8, 0.165], [1.15, 0.09], [1.5, 0.0], [1.75, -0.065], [1.92, -0.1], [2.0, -0.11]],
  bot: [[0.5, -0.3], [1.3, -0.33], [1.85, -0.31], [2.0, -0.27]],
}

const VF_COVER: TubeSpec = {
  z0: -1.4,
  z1: 0.46,
  w: [[-1.4, 0.115], [-1.0, 0.22], [-0.55, 0.33], [-0.1, 0.4], [0.2, 0.42], [0.46, 0.4]],
  top: [[-1.4, 0.0], [-1.1, 0.07], [-0.75, 0.145], [-0.42, 0.21], [-0.2, 0.25], [0.1, 0.25], [0.46, 0.2]],
  bot: [[-1.4, -0.26], [-0.9, -0.32], [0.46, -0.32]],
}

const VF_AIRBOX: TubeSpec = {
  z0: -0.48,
  z1: 0.2,
  w: [[-0.48, 0.065], [-0.18, 0.1], [0.0, 0.11], [0.2, 0.09]],
  bot: [[-0.48, 0.19], [-0.18, 0.24], [0.2, 0.27]],
  top: [[-0.48, 0.29], [-0.15, 0.4], [0.0, 0.41], [0.2, 0.33]],
}

const VF_SIDEPOD: TubeSpec = {
  z0: -0.82,
  z1: 0.5,
  w: [[-0.82, 0.2], [-0.56, 0.27], [-0.18, 0.31], [0.2, 0.31], [0.5, 0.28]],
  bot: [[-0.82, -0.25], [0.5, -0.32]],
  top: [[-0.82, -0.08], [-0.56, 0.0], [-0.18, 0.075], [0.2, 0.08], [0.5, 0.015]],
}

const VORTEX_FW: FormulaSpec = {
  floor: {
    outline: [
      [-0.34, 0.58], [0.34, 0.58], [0.64, 0.28], [0.64, -1.16], [0.48, -1.56],
      [-0.48, -1.56], [-0.64, -1.16], [-0.64, 0.28],
    ],
    y: -0.372,
    diffuser: { width: 0.95, y: -0.37, z: -1.58, length: 0.38, strakes: 4, tilt: 0.46, finDepth: 0.09 },
    edge: { x: 0.636, y: -0.36, len: 1.4, z: -0.46 },
  },
  extras: [
    ...[0.2, -0.24, -0.68].map((z) => sym([0.014, 0.095, 0.2], 0.64, -0.315, z, { ry: 0.1 })),
    // Small turning vanes and junior bargeboards.
    sym([0.016, 0.09, 0.3], 0.32, -0.32, 1.44, { rx: 0.1, ry: 0.12 }),
    sym([0.014, 0.15, 0.26], 0.62, -0.27, 0.56, { rx: 0.16, ry: 0.22, rz: 0.14 }),
    sym([0.26, 0.014, 0.16], 0.43, -0.288, 0.58, { ry: 0.1, rz: 0.06 }),
  ],
  nose: VF_NOSE,
  noseStripe: { w: 0.46, lift: 0.006, mat: 'accent' },
  noseNumber: { z: 1.3, r: 0.08 },
  noseTip: { mat: 'accent', r: 0.05, lift: 0.012, scale: [0.86, 0.72, 1.2] },
  cover: VF_COVER,
  coverStripe: { z0: -1.28, z1: -0.1, keys: [[-1.26, 0.05], [-0.6, 0.095], [-0.1, 0.11]], lift: 0.007, stations: 18, mat: 'accent' },
  coverLouvres: { count: 3, z0: -0.95, dz: 0.13 },
  tail: { y: -0.02, z: -1.58, len: 0.3, lightY: -0.02, lightZ: -1.72, exhaustThick: 0.045, exhaustDepth: 0.15 },
  fin: {
    profile: [[-0.44, 0.31], [-0.72, 0.26], [-1.02, 0.17], [-1.26, 0.12], [-1.26, 0.05], [-1.02, 0.02], [-0.72, 0.06], [-0.44, 0.12]],
    stripe: null,
    mat: 'paint',
    stripeMat: 'accent',
    thick: 0.02,
  },
  pod: {
    tube: VF_SIDEPOD,
    x: 0.45,
    inlet: { w: 0.29, h: 0.2, d: 0.05, corner: 0.075, y: -0.165, z: 0.51, ry: 0.05 },
    lip: { w: 0.3, h: 0.034, z: 0.515, mat: 'accent' },
    louvres: { count: 2, z0: -0.12, dz: 0.14 },
  },
  airbox: {
    tube: VF_AIRBOX,
    opening: { y: 0.29, z: 0.202, r: 0.066, rx: -0.15, scale: [1, 0.9, 1] },
    band: { w: 0.22, h: 0.022, len: 0.13, y: 0.365, z: 0.09, rx: 0.18, mat: 'accent' },
    tcam: { mat: 'carbon', size: [0.18, 0.04, 0.08], y: 0.41, z: -0.06 },
    tcamSmall: { mat: 'accentAlt', size: [0.06, 0.026, 0.032], y: 0.445, z: -0.06 },
  },
  helmet: { mat: 'accent', scale: [0.106, 0.113, 0.122], y: 0.295, z: 0.06 },
  haloPad: { mat: 'accent', w: 0.07, h: 0.024, len: 0.22, y: 0.512, z: -0.07 },
  fw: {
    elements: [
      { profile: [[1.82, -0.34], [2.04, -0.32], [2.06, -0.345], [1.85, -0.365]], span: 1.62 },
      { profile: [[1.9, -0.295], [2.08, -0.28], [2.1, -0.302], [1.93, -0.32]], span: 1.62 },
    ],
    endplate: [[1.78, -0.36], [1.8, -0.16], [1.94, -0.12], [2.1, -0.16], [2.12, -0.3], [2.06, -0.37]],
    endplateX: 0.812,
    endplateMat: 'accent',
    accentPlate: null,
    roundel: null,
  },
  fwPylons: { x: 0.094, y: -0.3, z: 1.93, size: [0.026, 0.12, 0.12], rx: 0.2 },
  rw: {
    elements: [
      { profile: [[-1.68, 0.33], [-1.7, 0.375], [-1.88, 0.46], [-1.93, 0.45], [-1.91, 0.417], [-1.74, 0.345]], span: 0.9 },
      { profile: [[-1.85, 0.48], [-1.875, 0.515], [-2.02, 0.565], [-2.06, 0.555], [-2.04, 0.53], [-1.91, 0.495]], span: 0.9 },
    ],
    endplate: [[-1.64, 0.19], [-1.66, 0.43], [-1.95, 0.54], [-2.12, 0.48], [-2.12, 0.22], [-1.94, 0.13], [-1.77, 0.13]],
    endplateX: 0.46,
    endplateMat: 'accent',
    accentPlate: null,
    roundel: { x: 0.474, y: 0.35, z: -1.9, r: 0.078 },
  },
  rwPylons: [
    { x: -0.15, from: [0.12, -1.44], to: [0.355, -1.72], thick: 0.022, depth: 0.09 },
    { x: 0.15, from: [0.12, -1.44], to: [0.355, -1.72], thick: 0.022, depth: 0.09 },
  ],
  drsPod: null,
  wishbones: FW_WISHBONES,
}

// ------------------------------------------------------------------ builder
function buildFormula(ctx: BodyContext, spec: FormulaSpec): void {
  const mats = ctx.mats
  const lod = ctx.lod
  const stations = clampLod(lod, 44, 28, 12)

  // --- Floor, edge lip, aero boxes and diffuser -----------------------------
  ctx.add(planPlate(spec.floor.outline, 0.028, 0.006), mats.carbon, 0, spec.floor.y, 0)
  if (spec.floor.edge) {
    const e = spec.floor.edge
    for (const side of [-1, 1] as const) {
      ctx.add(new THREE.BoxGeometry(0.018, 0.075, e.len), mats.carbon, side * e.x, e.y, e.z, 0, 0, 0, 1, false)
    }
  }
  addDiffuser(ctx, spec.floor.diffuser)
  for (const e of spec.extras) {
    for (const side of e.side ? ([-1, 1] as const) : ([1] as const)) {
      ctx.add(
        new THREE.BoxGeometry(e.size[0], e.size[1], e.size[2]),
        mats[e.mat ?? 'carbon'],
        side * e.x,
        e.y,
        e.z,
        e.rx ?? 0,
        side * (e.ry ?? 0),
        side * (e.rz ?? 0),
        1,
        false,
      )
    }
  }

  // --- Nose, monocoque and engine cover --------------------------------------
  addTube(ctx, spec.nose, mats.paint, stations)
  if (spec.noseStripe) addTubeStripe(ctx, spec.nose, spec.noseStripe.w, spec.noseStripe.lift, mats[spec.noseStripe.mat], stations)
  ctx.addRoundel(0, curveValue(spec.nose.top, spec.noseNumber.z) + 0.012, spec.noseNumber.z, 0, spec.noseNumber.r, -Math.PI / 2)
  if (spec.noseTip) {
    const t = spec.noseTip
    ctx.add(
      new THREE.SphereGeometry(t.r, clampLod(lod, 14, 10, 6), clampLod(lod, 10, 8, 5)),
      mats[t.mat],
      0,
      curveValue(spec.nose.top, spec.nose.z1) + t.lift,
      spec.nose.z1 - 0.01,
      0,
      0,
      0,
      t.scale,
    )
  }
  addTube(ctx, spec.cover, mats.paint, stations)
  if (spec.coverStripe) {
    const s = spec.coverStripe
    ctx.add(topStripeGeometry(spec.cover.top, s.z0, s.z1, s.keys, s.lift, s.stations), mats[s.mat])
  }
  if (spec.coverLouvres) {
    const l = spec.coverLouvres
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < l.count; k++) {
        const z = l.z0 - k * l.dz
        ctx.add(new THREE.BoxGeometry(0.08, 0.012, 0.05), mats.carbon, side * 0.11, curveValue(spec.cover.top, z) + 0.026, z, 0.42, 0, side * 0.42, 1, false)
      }
    }
  }
  // Exhaust tail and rain light.
  const tail = spec.tail
  ctx.add(new THREE.BoxGeometry(0.14, 0.1, tail.len), mats.matte, 0, tail.y, tail.z, 0, 0, 0, 1, false)
  ctx.add(new THREE.BoxGeometry(0.06, 0.08, 0.02), mats.tail, 0, tail.lightY, tail.lightZ, 0, 0, 0, 1, false)
  addExhaustTips(ctx, ctx.exhausts, tail.exhaustThick, tail.exhaustDepth)

  // --- Shark fin ------------------------------------------------------------
  if (spec.fin) {
    const f = spec.fin
    ctx.add(extrudeSide(f.profile, f.thick, 0.004), mats[f.mat], 0, 0, 0)
    if (f.stripe && ctx.detailed) {
      ctx.add(extrudeSide(f.stripe, f.thick + 0.004, 0.004), mats[f.stripeMat], 0, 0, 0, 0, 0, 0, 1, false)
    }
  }

  // --- Sidepods and inlets ---------------------------------------------------
  const pod = spec.pod
  for (const side of [-1, 1] as const) {
    addTube(ctx, pod.tube, mats.paint, stations, side * pod.x)
    const p = pod.inlet
    ctx.add(roundedPlate(p.w, p.h, p.d, p.corner, 0.008), mats.matte, side * pod.x, p.y, p.z, 0, side * p.ry, 0)
    if (pod.lip) {
      ctx.add(roundedPlate(pod.lip.w, pod.lip.h, p.d + 0.01, 0.015, 0.005), mats[pod.lip.mat], side * pod.x, p.y + p.h * 0.56, pod.lip.z, 0, side * p.ry, 0, 1, false)
    }
    if (pod.louvres) {
      for (let k = 0; k < pod.louvres.count; k++) {
        const z = pod.louvres.z0 - k * pod.louvres.dz
        ctx.add(new THREE.BoxGeometry(0.12, 0.012, 0.05), mats.carbon, side * pod.x, curveValue(pod.tube.top, z) + 0.018, z, 0.1, 0, 0, 1, false)
      }
    }
  }

  // --- Airbox, cockpit and halo ----------------------------------------------
  const ab = spec.airbox
  addTube(ctx, ab.tube, mats.paint, clampLod(lod, 28, 18, 8))
  ctx.add(new THREE.CircleGeometry(ab.opening.r, clampLod(lod, 16, 12, 8)), mats.matte, 0, ab.opening.y, ab.opening.z, ab.opening.rx, 0, 0, ab.opening.scale, false)
  if (ab.band) {
    ctx.add(new THREE.BoxGeometry(ab.band.w, ab.band.h, ab.band.len), mats[ab.band.mat], 0, ab.band.y, ab.band.z, ab.band.rx, 0, 0, 1, false)
  }
  if (ctx.detailed) {
    if (ab.tcam) ctx.add(new THREE.BoxGeometry(ab.tcam.size[0], ab.tcam.size[1], ab.tcam.size[2]), mats[ab.tcam.mat], 0, ab.tcam.y, ab.tcam.z)
    if (ab.tcamSmall) ctx.add(new THREE.BoxGeometry(ab.tcamSmall.size[0], ab.tcamSmall.size[1], ab.tcamSmall.size[2]), mats[ab.tcamSmall.mat], 0, ab.tcamSmall.y, ab.tcamSmall.z)
  }
  // Driver helmet and headrest.
  const hm = spec.helmet
  ctx.add(new THREE.SphereGeometry(1, clampLod(lod, 18, 12, 8), clampLod(lod, 12, 8, 6)), mats[hm.mat], 0, hm.y, hm.z, 0, 0, 0, hm.scale)
  ctx.add(new THREE.BoxGeometry(0.16, 0.045, 0.09), mats.matte, 0, 0.325, 0.13, 0.12, 0, 0, 1, false)
  ctx.add(new THREE.BoxGeometry(0.36, 0.12, 0.16), mats.carbon, 0, 0.19, -0.08, 0, 0, 0, 1, false)
  // Halo hoop, front pillar and centre pad.
  const hoop: Vec3[] = [
    [-0.34, 0.2, 0.02], [-0.35, 0.33, -0.04], [-0.24, 0.45, -0.07], [0, 0.5, -0.07],
    [0.24, 0.45, -0.07], [0.35, 0.33, -0.04], [0.34, 0.2, 0.02],
  ]
  ctx.tube(hoop, 0.03, mats.matte, clampLod(lod, 8, 6, 4), clampLod(lod, 24, 14, 8))
  ctx.tube(
    [[0, 0.47, -0.06], [0, 0.44, 0.12], [0, 0.35, 0.32], [0, 0.29, 0.42]],
    0.027,
    mats.matte,
    clampLod(lod, 8, 6, 4),
    clampLod(lod, 12, 8, 5),
  )
  if (ctx.detailed && spec.haloPad) {
    const pad = spec.haloPad
    ctx.add(new THREE.BoxGeometry(pad.w, pad.h, pad.len), mats[pad.mat], 0, pad.y, pad.z)
  }

  // --- Front wing -------------------------------------------------------------
  const fw = spec.fw
  for (const el of fw.elements) ctx.add(extrudeSide(el.profile, el.span, 0.008), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(fw.endplate, 0.024, 0.005), mats[fw.endplateMat], side * fw.endplateX, 0, 0)
    if (ctx.detailed && fw.accentPlate) {
      ctx.add(extrudeSide(fw.accentPlate.profile, 0.028, 0.004), mats[fw.accentPlate.mat], side * (fw.endplateX + 0.004), 0, 0, 0, 0, 0, 1, false)
    }
  }
  // Nose pylons joining the monocoque to the front wing.
  const fp = spec.fwPylons
  for (const side of [-1, 1] as const) {
    ctx.add(new THREE.BoxGeometry(fp.size[0], fp.size[1], fp.size[2]), mats.carbon, side * fp.x, fp.y, fp.z, fp.rx, 0, 0)
  }

  // --- Rear wing --------------------------------------------------------------
  const rw = spec.rw
  for (const el of rw.elements) ctx.add(extrudeSide(el.profile, el.span, 0.008), mats.carbon, 0, 0, 0)
  for (const side of [-1, 1] as const) {
    ctx.add(extrudeSide(rw.endplate, 0.024, 0.005), mats[rw.endplateMat], side * rw.endplateX, 0, 0)
    if (ctx.detailed) {
      if (rw.accentPlate) {
        ctx.add(extrudeSide(rw.accentPlate.profile, 0.028, 0.004), mats[rw.accentPlate.mat], side * (rw.endplateX + 0.004), 0, 0, 0, 0, 0, 1, false)
      }
      if (rw.roundel) {
        ctx.addRoundel(side * rw.roundel.x, rw.roundel.y, rw.roundel.z, (side * Math.PI) / 2, rw.roundel.r)
      }
    }
  }
  for (const p of spec.rwPylons) {
    ctx.beam([p.x, p.from[0], p.from[1]], [p.x, p.to[0], p.to[1]], p.thick, mats.carbon, p.depth)
  }
  if (ctx.detailed && spec.drsPod) {
    const d = spec.drsPod
    ctx.add(new THREE.BoxGeometry(d.size[0], d.size[1], d.size[2]), mats[d.mat], 0, d.y, d.z)
  }

  // --- Suspension (hub-local, moves with each wheel) --------------------------
  OPEN_WHEELS.forEach((w, i) => addWishboneSuspension(ctx, i, w, spec.wishbones))
}

export function buildApexGp(ctx: BodyContext): void {
  buildFormula(ctx, APEX_GP)
}

export function buildApexFw(ctx: BodyContext): void {
  buildFormula(ctx, APEX_FW)
}

export function buildVortexFw(ctx: BodyContext): void {
  buildFormula(ctx, VORTEX_FW)
}
