import * as THREE from 'three'
import { CAR, PALETTE } from './config'
import { createRoundelTexture } from './textures'
import { createCarMaterials, type CarMaterialSet } from './vehicle/CarMaterials'
import { curveValue, extrudePlan, extrudeSide, loftSurface, mergeAll, placed, roundedPlate } from './vehicle/CarGeometry'
import { createWheelAssembly, releaseWheelAssembly } from './vehicle/WheelAssembly'
import { buildVehicleBody } from './vehicle/bodies'
import { beamMatrix, GeometryBatch, transformMatrix, type BodyContext, type CarLod, type Vec3 } from './vehicle/bodies/types'
import { DEFAULT_MODEL_ID, getVehicleModelSpec, type VehicleModelSpec } from './vehicle/models'
import type { WheelStyleId } from './vehicles/types'

export interface CarModelOptions {
  /** Optional paint override for opponent cars and the showroom. */
  paint?: number
  /** Optional side roundel number (player default is 07). */
  number?: string
  /** Wheel style from the garage catalogue (default classic bronze). */
  wheels?: WheelStyleId
  /** Add real spotlights for the main car. Opponents use glow only. */
  spotlights?: boolean
  /** Garage vehicle id that selects the body model (default Kestrel 07). */
  vehicleId?: string
  /** Detail level: showroom, race (player) or ai (opponents). */
  lod?: CarLod
}

const WHEEL_Y = -0.16
const ARCH_F = { z: 1.22, r: 0.415 }
const ARCH_R = { z: -1.18, r: 0.435 }
const Z_FRONT = 2.02
const Z_REAR = -2.02

/** Body width (half width) along the car, z from rear (-2.02) to front (+2.02). */
const WIDTH_KEYS: ReadonlyArray<readonly [number, number]> = [
  [-2.02, 0.74], [-1.98, 0.8], [-1.85, 0.86], [-1.65, 0.895], [-1.42, 0.92],
  [-1.18, 0.925], [-0.88, 0.905], [-0.62, 0.885], [-0.35, 0.865], [0.0, 0.85],
  [0.35, 0.84], [0.72, 0.855], [0.98, 0.885], [1.22, 0.905], [1.45, 0.895],
  [1.72, 0.84], [1.92, 0.74], [2.02, 0.6],
]

/** Fender crown (outer shoulder) height. */
const FENDER_KEYS: ReadonlyArray<readonly [number, number]> = [
  [-2.02, 0.205], [-1.98, 0.225], [-1.85, 0.26], [-1.65, 0.31], [-1.42, 0.35],
  [-1.18, 0.36], [-0.88, 0.305], [-0.62, 0.26], [-0.35, 0.24], [0.0, 0.225],
  [0.35, 0.235], [0.72, 0.26], [0.98, 0.315], [1.22, 0.345], [1.5, 0.19],
  [1.72, 0.085], [1.9, 0.045], [2.02, 0.015],
]

/** Centre hood / deck / tonneau height. */
const CENTER_KEYS: ReadonlyArray<readonly [number, number]> = [
  [-2.02, 0.17], [-1.85, 0.245], [-1.55, 0.29], [-1.2, 0.3], [-0.9, 0.275],
  [-0.62, 0.24], [-0.35, 0.205], [0.0, 0.2], [0.3, 0.215], [0.58, 0.225],
  [1.0, 0.155], [1.35, 0.115], [1.65, 0.07], [1.9, 0.005], [2.02, -0.055],
]

/** Lower body edge (sills and bumper bottoms) before the wheel arches cut in. */
const LOWER_KEYS: ReadonlyArray<readonly [number, number]> = [
  [-2.02, -0.18], [-1.97, -0.22], [-1.86, -0.275], [-1.7, -0.3], [-1.0, -0.3],
  [0.0, -0.3], [1.0, -0.3], [1.62, -0.3], [1.82, -0.285], [1.92, -0.24], [2.02, -0.19],
]

/** Canopy (glass) half width and roof height. */
const CANOPY_W: ReadonlyArray<readonly [number, number]> = [
  [-1.04, 0.25], [-0.94, 0.34], [-0.78, 0.42], [-0.58, 0.475], [-0.35, 0.5],
  [-0.15, 0.515], [0.08, 0.52], [0.3, 0.54], [0.48, 0.555], [0.58, 0.55],
]
const CANOPY_TOP: ReadonlyArray<readonly [number, number]> = [
  [-1.04, 0.32], [-0.96, 0.395], [-0.86, 0.46], [-0.72, 0.52], [-0.58, 0.555],
  [-0.44, 0.585], [-0.3, 0.605], [-0.14, 0.618], [0.0, 0.612], [0.1, 0.59],
  [0.22, 0.55], [0.34, 0.485], [0.44, 0.405], [0.52, 0.315], [0.58, 0.235],
]

const hullWidth = (z: number): number => Math.max(0.3, curveValue(WIDTH_KEYS, z))

function archCurve(z: number, arch: { z: number; r: number }): number {
  const dz = z - arch.z
  if (Math.abs(dz) >= arch.r) return -Infinity
  return WHEEL_Y + Math.sqrt(arch.r * arch.r - dz * dz)
}

function lowerEdge(z: number): number {
  let y = curveValue(LOWER_KEYS, z)
  y = Math.max(y, archCurve(z, ARCH_F))
  y = Math.max(y, archCurve(z, ARCH_R))
  return y
}

function canopyBase(z: number): number {
  const top = curveValue(CANOPY_TOP, z)
  return Math.min(curveValue(CENTER_KEYS, z) + 0.018, top - 0.025)
}

function hullRing(z: number): Array<[number, number]> {
  const w = hullWidth(z)
  const yL = lowerEdge(z)
  let yF = curveValue(FENDER_KEYS, z)
  const yC = curveValue(CENTER_KEYS, z)
  yF = Math.max(yF, yC + 0.02, yL + 0.045)
  const h = yF - yL
  const yd = yF - yC
  const p3y = yL + 0.78 * h
  const left: Array<[number, number]> = [
    [0.93 * w, yL],
    [0.985 * w, yL + 0.16 * h],
    [w, yL + 0.46 * h],
    [0.995 * w, p3y],
    [0.965 * w, p3y + (yF - p3y) * 0.55],
    [0.86 * w, yF],
    [0.755 * w, yF - Math.max(0.3 * yd, 0.006)],
    [0.62 * w, yC + 0.32 * yd],
    [0.38 * w, yC + 0.12 * yd],
    [0.17 * w, yC + 0.03 * yd],
    [0, yC + 0.018 * yd],
  ]
  const ring: Array<[number, number]> = left.slice()
  for (let i = left.length - 2; i >= 0; i--) ring.push([-left[i][0], left[i][1]])
  return ring
}

function archCurvePoints(side: number, arch: { z: number; r: number }): Array<[number, number, number]> {
  const baseLow = curveValue(LOWER_KEYS, arch.z)
  const half = Math.sqrt(Math.max(0, arch.r * arch.r - (WHEEL_Y - baseLow) ** 2))
  const pts: Array<[number, number, number]> = []
  const n = 14
  for (let i = 0; i <= n; i++) {
    const z = arch.z - half + (i / n) * half * 2
    const y = archCurve(z, arch) + 0.006
    const x = side * (hullWidth(z) * 0.935 + 0.004)
    pts.push([x, y, z])
  }
  return pts
}

/**
 * Original D-tier sports roadster ("Kestrel 07"). Local axes: +Z forward,
 * +Y up, +X left. Origin matches the Rapier body center. The visual wheel
 * hubs follow CAR.wheels and the suspension / steering values of Vehicle.
 */
export class CarModel {
  readonly root = new THREE.Group()
  readonly tilt = new THREE.Group()
  /** Vehicle id used to select the body model. */
  readonly vehicleId: string
  /** Detail level of this model. */
  readonly lod: CarLod
  /** Exhaust tip positions in car space (shared with the nitro effects). */
  readonly exhausts: readonly Vec3[]

  private readonly mats: CarMaterialSet
  private readonly anisotropy: number
  private readonly spec: VehicleModelSpec
  private readonly wheelWidth: { front: number; rear: number }
  private readonly suspGroups: THREE.Group[] = []
  private readonly wheelKeys: string[] = []
  private roundelShared: THREE.MeshStandardMaterial | null = null
  private readonly hubs: THREE.Group[] = []
  private readonly spins: THREE.Group[] = []
  private roundelNumber: string
  private wheelStyle: WheelStyleId
  private readonly roundelMaterials: THREE.MeshStandardMaterial[] = []
  private readonly spots: THREE.SpotLight[] = []
  private headlightLevel = -1

  constructor(anisotropy: number, options: CarModelOptions = {}) {
    this.anisotropy = anisotropy
    this.vehicleId = options.vehicleId ?? DEFAULT_MODEL_ID
    this.lod = options.lod ?? 'race'
    this.spec = getVehicleModelSpec(this.vehicleId)
    this.roundelNumber = options.number ?? '07'
    this.wheelStyle = options.wheels ?? 'classic'
    this.exhausts = this.spec.exhausts
    this.wheelWidth = this.spec.wheelWidth
    this.mats = createCarMaterials(anisotropy, options.paint ?? PALETTE.paint, this.spec.accent, this.spec.accentAlt)
    this.root.add(this.tilt)
    if (this.spec.body === 'kestrel') {
      this.buildShell()
      this.buildCanopy()
      this.buildFront()
      if (options.spotlights !== false) this.buildHeadlights()
      this.buildSides()
      this.buildRear()
    } else {
      this.buildGeneratedBody()
      if (options.spotlights !== false) this.buildHeadlights()
    }
    this.buildWheels()
    this.updateWheels(0, [CAR.suspensionRest, CAR.suspensionRest, CAR.suspensionRest, CAR.suspensionRest], [0, 0, 0, 0])
  }

  /** Build a batched body from the new body builder registry. */
  private buildGeneratedBody(): void {
    const bodyBatch = new GeometryBatch()
    const suspBatches: GeometryBatch[] = this.spec.suspension
      ? CAR.wheels.map(() => new GeometryBatch())
      : []
    const ctx: BodyContext = {
      mats: this.mats,
      lod: this.lod,
      detailed: this.lod !== 'ai',
      exhausts: this.exhausts,
      anisotropy: this.anisotropy,
      add: (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, scale = 1, castShadow = true) => {
        bodyBatch.add(geo, mat, transformMatrix(x, y, z, rx, ry, rz, scale), castShadow)
      },
      addM: (geo, mat, matrix, castShadow = true) => {
        bodyBatch.add(geo, mat, matrix, castShadow)
      },
      beam: (a, b, thick, mat, depth = thick) => {
        bodyBatch.add(new THREE.BoxGeometry(1, 1, 1), mat, beamMatrix(a, b, thick, depth))
      },
      tube: (points, radius, mat, radial = 6, tubular = 16) => {
        const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
        bodyBatch.add(new THREE.TubeGeometry(curve, tubular, radius, radial, false), mat, new THREE.Matrix4())
      },
      addRoundel: (x, y, z, rotY, radius, rotX = 0, rotZ = 0, aspect = 1) => {
        this.addRoundelMesh(x, y, z, rotY, radius, rotX, rotZ, aspect)
      },
      addSuspension: (wheelIndex, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
        suspBatches[wheelIndex]?.add(geo, mat, transformMatrix(x, y, z, rx, ry, rz))
      },
      beamSuspension: (wheelIndex, a, b, thick, mat, depth = thick) => {
        suspBatches[wheelIndex]?.add(new THREE.BoxGeometry(1, 1, 1), mat, beamMatrix(a, b, thick, depth))
      },
    }
    buildVehicleBody(this.spec.body, ctx)
    bodyBatch.commit(this.tilt)
    for (const batch of suspBatches) {
      const group = new THREE.Group()
      batch.commit(group)
      this.root.add(group)
      this.suspGroups.push(group)
    }
  }

  /** Shared roundel material and mesh for generated bodies. */
  private addRoundelMesh(x: number, y: number, z: number, rotY: number, radius: number, rotX: number, rotZ: number, aspect: number): void {
    if (!this.roundelShared) {
      this.roundelShared = new THREE.MeshStandardMaterial({
        map: createRoundelTexture(this.anisotropy, this.roundelNumber),
        transparent: true,
        roughness: 0.55,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      this.roundelMaterials.push(this.roundelShared)
    }
    const seg = this.lod === 'showroom' ? 36 : this.lod === 'race' ? 24 : 12
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, seg), this.roundelShared)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rotX, rotY, rotZ)
    mesh.scale.set(1, aspect, 1)
    this.tilt.add(mesh)
  }

  /** Free the body geometry, materials and textures of this model. */
  dispose(): void {
    this.root.removeFromParent()
    const materials = new Set<THREE.Material>()
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      // Wheel geometry is shared through the wheel cache and released below.
      if (!mesh.userData.sharedGeometry) mesh.geometry?.dispose()
      const mat = mesh.material
      if (Array.isArray(mat)) mat.forEach((m) => materials.add(m))
      else if (mat) materials.add(mat)
    })
    for (const mat of materials) {
      // Shared rim materials stay alive until their last wheel is released.
      if (mat.userData.sharedMaterial) continue
      ;(mat as THREE.Material & { map?: THREE.Texture | null }).map?.dispose()
      mat.dispose()
    }
    for (const key of this.wheelKeys) releaseWheelAssembly(key)
    this.wheelKeys.length = 0
  }

  private add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true,
    parent: THREE.Object3D = this.tilt,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    mesh.castShadow = castShadow
    parent.add(mesh)
    return mesh
  }

  // ----------------------------------------------------------- main body
  private buildShell(): void {
    const sections = []
    const stations = 144
    for (let i = 0; i <= stations; i++) {
      const z = Z_REAR + (i / stations) * (Z_FRONT - Z_REAR)
      sections.push({ z, ring: hullRing(z) })
    }
    const hull = loftSurface(sections, { capFront: true, capRear: true })
    this.add(hull, this.mats.paint)

    // Dark flat undertray closes the visual gap under the body.
    this.add(new THREE.BoxGeometry(1.34, 0.035, 3.45), this.mats.matte, 0, -0.275, 0, 0, 0, 0, false)

    // Dark wheel-well discs and body-coloured arch lips.
    for (const side of [-1, 1] as const) {
      for (const arch of [ARCH_F, ARCH_R]) {
        const well = new THREE.CircleGeometry(arch.r - 0.028, 28)
        well.rotateY((side * Math.PI) / 2)
        this.add(well, this.mats.matte, side * 0.655, WHEEL_Y, arch.z, 0, 0, 0, false)
        // Arch lip: a thin painted tube following the opening edge.
        const raw = archCurvePoints(side, arch)
        const curve = new THREE.CatmullRomCurve3(raw.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
        const lip = new THREE.TubeGeometry(curve, 22, 0.014, 6, false)
        this.add(lip, this.mats.paint, 0, 0, 0, 0, 0, 0, true)
      }
    }
  }

  private buildCanopy(): void {
    // Glass canopy from the rear deck to the cowl.
    const glassSections = []
    const nz = 56
    const z0 = -1.06
    const z1 = 0.59
    for (let i = 0; i <= nz; i++) {
      const z = z0 + (i / nz) * (z1 - z0)
      const w = curveValue(CANOPY_W, z)
      const top = curveValue(CANOPY_TOP, z)
      const base = canopyBase(z)
      const ring: Array<[number, number]> = []
      const cols = 12
      for (let k = 0; k <= cols; k++) {
        const a = Math.PI / 2 - (k / cols) * Math.PI
        const x = Math.sin(a) * w
        const y = base + (top - base) * Math.pow(Math.max(0, Math.cos(a)), 0.7)
        ring.push([x, y])
      }
      glassSections.push({ z, ring })
    }
    this.add(loftSurface(glassSections), this.mats.glass)

    // Painted targa roof panel over the top of the canopy.
    const roofSections = []
    for (let i = 0; i <= 20; i++) {
      const z = -0.6 + (i / 20) * 0.74
      const w = curveValue(CANOPY_W, z) * 0.77
      const top = curveValue(CANOPY_TOP, z) + 0.012
      const base = top - 0.085
      const ring: Array<[number, number]> = []
      for (let k = 0; k <= 8; k++) {
        const a = Math.PI / 2 - (k / 8) * Math.PI
        ring.push([Math.sin(a) * w, base + (top - base) * Math.pow(Math.max(0, Math.cos(a)), 0.62)])
      }
      roofSections.push({ z, ring })
    }
    this.add(loftSurface(roofSections), this.mats.paint)

    // Carbon targa hoop behind the roof panel.
    {
      const z = -0.61
      const w = curveValue(CANOPY_W, z) + 0.012
      const top = curveValue(CANOPY_TOP, z) + 0.028
      const base = canopyBase(z) + 0.01
      const pts: THREE.Vector3[] = []
      for (let k = 0; k <= 12; k++) {
        const a = Math.PI / 2 - (k / 12) * Math.PI
        pts.push(new THREE.Vector3(Math.sin(a) * w, base + (top - base) * Math.pow(Math.max(0, Math.cos(a)), 0.65), z))
      }
      const curve = new THREE.CatmullRomCurve3(pts)
      this.add(new THREE.TubeGeometry(curve, 32, 0.027, 8, false), this.mats.carbon)
    }

    // Painted flying buttresses from the targa hoop to the rear haunches.
    const buttress: Array<[number, number]> = [
      [-0.58, 0.505], [-0.72, 0.515], [-0.9, 0.455], [-1.1, 0.382], [-1.28, 0.338], [-1.38, 0.32],
      [-1.38, 0.286], [-1.15, 0.275], [-0.9, 0.255], [-0.68, 0.235], [-0.58, 0.245],
    ]
    for (const side of [-1, 1] as const) {
      this.add(extrudeSide(buttress, 0.058, 0.012), this.mats.paint, side * 0.42, 0, 0)
    }

    // A-pillars, window belt trims and wipers.
    for (const side of [-1, 1] as const) {
      const pillar = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.545, 0.245, 0.55),
        new THREE.Vector3(side * 0.54, 0.34, 0.44),
        new THREE.Vector3(side * 0.505, 0.47, 0.3),
        new THREE.Vector3(side * 0.43, 0.585, 0.16),
        new THREE.Vector3(side * 0.39, curveValue(CANOPY_TOP, 0.13) + 0.004, 0.125),
      ])
      this.add(new THREE.TubeGeometry(pillar, 24, 0.021, 6, false), this.mats.matte, 0, 0, 0, 0, 0, 0, false)

      const beltPts: THREE.Vector3[] = []
      for (const z of [0.54, 0.36, 0.12, -0.14, -0.4, -0.62, -0.82, -0.96]) {
        beltPts.push(new THREE.Vector3(side * (curveValue(CANOPY_W, z) + 0.005), canopyBase(z) + 0.007, z))
      }
      const belt = new THREE.CatmullRomCurve3(beltPts)
      this.add(new THREE.TubeGeometry(belt, 28, 0.013, 6, false), this.mats.rubber, 0, 0, 0, 0, 0, 0, false)
    }
    this.add(new THREE.BoxGeometry(0.035, 0.012, 0.3), this.mats.matte, -0.24, canopyBase(0.52) + 0.022, 0.51, 0.02, 0.12, 0, false)
    this.add(new THREE.BoxGeometry(0.035, 0.012, 0.26), this.mats.matte, 0.08, canopyBase(0.52) + 0.026, 0.505, 0.02, 0.04, 0, false)

    // Third brake light at the top of the rear glass.
    this.add(new THREE.BoxGeometry(0.28, 0.011, 0.022), this.mats.tail, 0, 0.545, -0.665, -0.28, 0, 0, false)
  }

  // --------------------------------------------------------------- front
  private buildFront(): void {
    // Carbon splitter + lower air dam lip.
    const splitterPts: Array<[number, number]> = [
      [-0.82, 1.62], [-0.85, 1.88], [-0.74, 2.04], [-0.44, 2.09], [0.44, 2.09],
      [0.74, 2.04], [0.85, 1.88], [0.82, 1.62], [0.6, 1.56], [-0.6, 1.56],
    ]
    this.add(extrudePlan(splitterPts, 0.028, 0.008), this.mats.carbon, 0, -0.255, 0)
    this.add(new THREE.BoxGeometry(1.08, 0.085, 0.22), this.mats.carbon, 0, -0.225, 1.92)

    // Dark lower fascia band, split by a body-coloured centre blade, with
    // carbon vanes in the two outer intakes.
    this.add(roundedPlate(1.02, 0.135, 0.04, 0.05, 0.008), this.mats.matte, 0, -0.075, 2.03)
    this.add(roundedPlate(0.34, 0.158, 0.04, 0.035, 0.006), this.mats.paint, 0, -0.062, 2.048)
    this.add(roundedPlate(0.26, 0.03, 0.02, 0.012, 0.004), this.mats.carbon, 0, -0.13, 2.058, 0, 0, 0, false)
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < 2; k++) {
        this.add(new THREE.BoxGeometry(0.2, 0.012, 0.024), this.mats.carbon, side * 0.335, -0.048 - k * 0.044, 2.056, 0, -side * 0.1, 0, false)
      }
    }

    // Hood vents (two recessed carbon louvre panels).
    for (const side of [-1, 1] as const) {
      const y = curveValue(CENTER_KEYS, 1.28) + 0.019
      const g = new THREE.Group()
      g.position.set(side * 0.265, y, 1.28)
      g.rotation.x = 0.1
      this.tilt.add(g)
      this.add(roundedPlate(0.27, 0.37, 0.012, 0.03, 0.003), this.mats.matte, 0, 0, 0, -Math.PI / 2, 0, 0, false, g)
      for (let k = 0; k < 4; k++) {
        this.add(new THREE.BoxGeometry(0.2, 0.012, 0.032), this.mats.carbon, 0, 0.011, -0.12 + k * 0.08, -0.45, 0, 0, false, g)
      }
    }

    // Bonnet shut lines following the hood valley on both sides.
    for (const side of [-1, 1] as const) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 12; i++) {
        const z = 0.56 + (i / 12) * 1.3
        const w = hullWidth(z)
        const yC = curveValue(CENTER_KEYS, z)
        const yF = Math.max(curveValue(FENDER_KEYS, z), yC + 0.02, lowerEdge(z) + 0.045)
        const yd = yF - yC
        pts.push(new THREE.Vector3(side * (0.755 * w + 0.003), yF - Math.max(0.3 * yd, 0.006) + 0.004, z))
      }
      const seam = new THREE.CatmullRomCurve3(pts)
      this.add(new THREE.TubeGeometry(seam, 26, 0.0048, 5, false), this.mats.matte, 0, 0, 0, 0, 0, 0, false)
    }

    // Small diamond badge on the nose blade.
    const badge = new THREE.CircleGeometry(0.028, 4)
    badge.rotateZ(Math.PI / 4)
    this.add(badge, this.mats.bronze, 0, -0.05, 2.071, 0, 0, 0, false).scale.set(1, 0.72, 1)

    // Swept-back LED headlights.
    for (const side of [-1, 1] as const) {
      const g = new THREE.Group()
      g.position.set(side * 0.6, 0.08, 1.795)
      g.rotation.set(0.2, -side * 0.34, 0)
      this.tilt.add(g)
      const lens = new THREE.SphereGeometry(1, 24, 12)
      this.add(lens, this.mats.headlight, 0, 0, 0, 0, 0, 0, true, g).scale.set(0.095, 0.023, 0.235)
      const cover = new THREE.SphereGeometry(1, 24, 12)
      const cm = this.add(cover, this.mats.lens, 0, 0.003, 0, 0, 0, 0, false, g)
      cm.scale.set(0.105, 0.03, 0.252)
      cm.renderOrder = 2
      // Double slash daytime running light.
      this.add(new THREE.BoxGeometry(0.022, 0.01, 0.3), this.mats.drl, 0.04, 0.018, -0.01, 0, 0, 0.04, false, g)
      this.add(new THREE.BoxGeometry(0.018, 0.009, 0.2), this.mats.drl, -0.032, 0.019, 0.04, 0, 0, -0.04, false, g)
      // Projector lenses inside.
      const project = new THREE.CylinderGeometry(0.022, 0.028, 0.024, 16)
      project.rotateX(Math.PI / 2)
      this.add(project, this.mats.steel, 0.06, 0.0, 0.08, 0, 0, 0, false, g)
      this.add(project, this.mats.steel, -0.03, 0.0, 0.11, 0, 0, 0, false, g)
      // Warm emitter behind the lens; brightens at night and in rain.
      const glowGeo = new THREE.SphereGeometry(1, 16, 8)
      const glow = this.add(glowGeo, this.mats.headGlow, 0, 0.002, 0.035, 0, 0, 0, false, g)
      glow.scale.set(0.068, 0.016, 0.13)
    }
  }

  /** Forward spotlights that light the road at night and in dark rain. */
  private buildHeadlights(): void {
    for (const s of this.spec.spots) {
      const spot = new THREE.SpotLight(0xfff2d8, 0, 72, 0.5, 0.62, 1.5)
      spot.position.set(s.x, s.y, s.z)
      spot.target.position.set(s.tx, s.ty, s.tz)
      this.root.add(spot)
      this.root.add(spot.target)
      this.spots.push(spot)
    }
    this.setHeadlights(0)
  }

  /** 0 = off, 1 = full night beam. Also drives the lens glow for all cars. */
  setHeadlights(level: number): void {
    const l = Math.max(0, Math.min(1, level))
    if (Math.abs(l - this.headlightLevel) < 0.01) return
    this.headlightLevel = l
    this.mats.headGlow.emissiveIntensity = 0.3 + l * 7.5
    for (const spot of this.spots) spot.intensity = l * 140
  }

  // ---------------------------------------------------------------- sides
  private buildSides(): void {
    // Carbon side skirts with a small upswept end blade.
    for (const side of [-1, 1] as const) {
      const pts: Array<[number, number]> = [
        [side * 0.78, 0.7], [side * 0.89, 0.62], [side * 0.925, 0.2],
        [side * 0.925, -0.52], [side * 0.89, -0.72], [side * 0.78, -0.68],
        [side * 0.8, -0.2], [side * 0.8, 0.35],
      ]
      this.add(extrudePlan(pts, 0.026, 0.006), this.mats.carbon, 0, -0.305, 0)
      this.add(new THREE.BoxGeometry(0.018, 0.08, 0.16), this.mats.carbon, side * 0.905, -0.265, -0.66, 0, 0, 0, false)

      // Flush sculpted side intake ahead of the rear wheel.
      const intake: Array<[number, number]> = [
        [-0.38, 0.06], [-0.6, 0.125], [-0.69, 0.09], [-0.69, -0.03], [-0.5, -0.075], [-0.38, -0.035],
      ]
      this.add(extrudeSide(intake, 0.022, 0.006), this.mats.matte, side * 0.872, 0, 0)
      const blade: Array<[number, number]> = [
        [-0.36, 0.072], [-0.6, 0.138], [-0.69, 0.118], [-0.69, 0.098], [-0.57, 0.112], [-0.36, 0.05],
      ]
      this.add(extrudeSide(blade, 0.026, 0.005), this.mats.carbon, side * 0.89, 0, 0)
      this.add(new THREE.BoxGeometry(0.012, 0.011, 0.2), this.mats.carbon, side * 0.886, 0.0, -0.53, 0.28, 0, 0, false)
      this.add(new THREE.BoxGeometry(0.012, 0.011, 0.18), this.mats.carbon, side * 0.886, 0.035, -0.525, 0.28, 0, 0, false)

      // Door shut lines.
      for (const z of [0.67, -0.38]) {
        const pts3: THREE.Vector3[] = []
        for (let k = 0; k <= 8; k++) {
          const y = -0.255 + (k / 8) * 0.44
          const w = hullWidth(z) * (y > 0.12 ? 0.975 : y < -0.15 ? 0.965 : 0.995)
          pts3.push(new THREE.Vector3(side * (w + 0.002), y, z + (y > 0.1 ? -0.02 : 0)))
        }
        const curve = new THREE.CatmullRomCurve3(pts3)
        this.add(new THREE.TubeGeometry(curve, 10, 0.0045, 5, false), this.mats.matte, 0, 0, 0, 0, 0, 0, false)
      }

      // Door handle blade.
      this.add(new THREE.BoxGeometry(0.014, 0.022, 0.13), this.mats.cream, side * (hullWidth(-0.24) + 0.004), 0.09, -0.24, 0, 0, 0, false)

      // Mirrors: carbon stalk, painted housing, reflective glass face.
      const stalk = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.795, 0.215, 0.39),
        new THREE.Vector3(side * 0.87, 0.235, 0.35),
        new THREE.Vector3(side * 0.94, 0.25, 0.32),
      ])
      this.add(new THREE.TubeGeometry(stalk, 10, 0.014, 6, false), this.mats.carbon, 0, 0, 0, 0, 0, 0, false)
      const cap = new THREE.SphereGeometry(1, 20, 12)
      const hm = this.add(cap, this.mats.paint, side * 0.958, 0.255, 0.31, 0, -side * 0.18, 0)
      hm.scale.set(0.078, 0.052, 0.118)
      const mirror = new THREE.CircleGeometry(0.052, 20)
      mirror.scale(1, 0.78, 1)
      mirror.rotateY(Math.PI)
      this.add(mirror, this.mats.chrome, side * 0.955, 0.253, 0.196, 0, -side * 0.18, 0, false)

      // Door roundel.
      const roundelMat = new THREE.MeshStandardMaterial({
        map: createRoundelTexture(this.anisotropy, this.roundelNumber),
        transparent: true,
        roughness: 0.55,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      this.roundelMaterials.push(roundelMat)
      const roundel = new THREE.Mesh(new THREE.CircleGeometry(0.15, 36), roundelMat)
      roundel.position.set(side * (hullWidth(0.06) + 0.006), -0.015, 0.06)
      roundel.rotation.y = (side * Math.PI) / 2
      this.tilt.add(roundel)
    }

    // Machined fuel filler cap on the left rear quarter (single side).
    {
      const z = -0.84
      const y = 0.13
      const x = hullWidth(z) + 0.003
      const cap = new THREE.CircleGeometry(0.052, 24)
      cap.rotateY(Math.PI / 2)
      this.add(cap, this.mats.machined, x, y, z, 0, 0, 0, false)
      const capIn = new THREE.CircleGeometry(0.036, 20)
      capIn.rotateY(Math.PI / 2)
      this.add(capIn, this.mats.matte, x + 0.002, y, z, 0, 0, 0, false)
      const bolt = new THREE.CircleGeometry(0.01, 12)
      bolt.rotateY(Math.PI / 2)
      this.add(bolt, this.mats.chrome, x + 0.003, y, z, 0, 0, 0, false)
    }
  }

  // ----------------------------------------------------------------- rear
  private buildRear(): void {
    // Smoked rear fascia insert.
    this.add(roundedPlate(1.32, 0.23, 0.045, 0.06, 0.008), this.mats.matte, 0, -0.03, -2.027)
    // Tail light bezel.
    this.add(roundedPlate(1.36, 0.085, 0.03, 0.035, 0.006), this.mats.matte, 0, 0.075, -2.05, 0, Math.PI, 0, false)
    const tailY = 0.078
    const tailZ = -2.069
    for (const side of [-1, 1] as const) {
      this.add(new THREE.BoxGeometry(0.46, 0.022, 0.016), this.mats.tail, side * 0.38, tailY, tailZ, 0, 0, side * 0.075, false)
      this.add(new THREE.BoxGeometry(0.1, 0.014, 0.014), this.mats.amber, side * 0.645, tailY - 0.005, tailZ, 0, 0, side * 0.1, false)
    }
    this.add(new THREE.BoxGeometry(0.3, 0.012, 0.014), this.mats.tail, 0, tailY - 0.012, tailZ - 0.002, 0, 0, 0, false)
    // Small vertical end accents on the rear corners.
    for (const side of [-1, 1] as const) {
      this.add(new THREE.BoxGeometry(0.022, 0.07, 0.014), this.mats.tail, side * 0.64, 0.082, tailZ + 0.005, 0, 0, side * 0.06, false)
    }

    // Rear deck louvre panel between the buttresses.
    const ventY = curveValue(CENTER_KEYS, -1.25) + 0.015
    this.add(roundedPlate(0.56, 0.36, 0.012, 0.04, 0.004), this.mats.matte, 0, ventY, -1.25, -Math.PI / 2, 0, 0, false)
    for (let k = 0; k < 5; k++) {
      this.add(new THREE.BoxGeometry(0.46, 0.012, 0.032), this.mats.carbon, 0, ventY + 0.014, -1.4 + k * 0.075, -0.42, 0, 0, false)
    }

    // Carbon diffuser with strakes.
    const diff = new THREE.BoxGeometry(1.42, 0.032, 0.4)
    this.add(diff, this.mats.carbon, 0, -0.225, -1.93, 0.34, 0, 0)
    const fins: THREE.BufferGeometry[] = []
    for (const x of [-0.52, -0.26, 0, 0.26, 0.52]) {
      const fin = new THREE.BoxGeometry(0.022, 0.165, 0.34)
      fins.push(placed(fin, [x, -0.2, -1.94], [0.34, 0, 0]))
    }
    this.add(mergeAll(fins), this.mats.carbon, 0, 0, 0, 0, 0, 0, true)
    // Diffuser surround corners.
    for (const side of [-1, 1] as const) {
      this.add(new THREE.BoxGeometry(0.035, 0.17, 0.34), this.mats.matte, side * 0.66, -0.2, -1.95, 0.34, 0, 0, false)
    }

    // Twin round exhaust tips aligned with the nitro flame emitters.
    for (const side of [-1, 1] as const) {
      const pipe = new THREE.CylinderGeometry(0.06, 0.068, 0.17, 20, 1, true)
      pipe.rotateX(Math.PI / 2)
      this.add(pipe, this.mats.steel, side * 0.25, -0.175, -2.0)
      const inner = new THREE.CylinderGeometry(0.048, 0.052, 0.15, 18, 1, true)
      inner.rotateX(Math.PI / 2)
      this.add(inner, this.mats.matte, side * 0.25, -0.175, -2.0, 0, 0, 0, false)
      const rim = new THREE.TorusGeometry(0.063, 0.008, 8, 24)
      this.add(rim, this.mats.chrome, side * 0.25, -0.175, -2.085, 0, 0, 0, false)
    }

    // Low swan-neck rear wing.
    const airfoil: Array<[number, number]> = [
      [-1.55, 0.405], [-1.62, 0.432], [-1.72, 0.452], [-1.82, 0.463], [-1.905, 0.468],
      [-1.91, 0.45], [-1.82, 0.438], [-1.7, 0.418], [-1.6, 0.404],
    ]
    this.add(extrudeSide(airfoil, 1.46, 0.012), this.mats.carbon, 0, 0, 0)
    for (const side of [-1, 1] as const) {
      const strut = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.47, 0.283, -1.42),
        new THREE.Vector3(side * 0.47, 0.335, -1.51),
        new THREE.Vector3(side * 0.47, 0.405, -1.62),
        new THREE.Vector3(side * 0.47, 0.442, -1.71),
      ])
      this.add(new THREE.TubeGeometry(strut, 16, 0.021, 7, false), this.mats.carbon)
      const foot = roundedPlate(0.12, 0.14, 0.02, 0.025, 0.004)
      this.add(foot, this.mats.carbon, side * 0.47, 0.272, -1.43, -Math.PI / 2 + 0.12, 0, 0, false)
      const endplate: Array<[number, number]> = [
        [-1.57, 0.395], [-1.6, 0.472], [-1.84, 0.505], [-1.93, 0.475], [-1.925, 0.37], [-1.8, 0.372], [-1.64, 0.378],
      ]
      this.add(extrudeSide(endplate, 0.024, 0.008), this.mats.carbon, side * 0.738, 0, 0)
    }
  }

  // --------------------------------------------------------------- wheels
  private buildWheels(): void {
    CAR.wheels.forEach((w) => {
      const side: 1 | -1 = w.x >= 0 ? 1 : -1
      const wheel = createWheelAssembly(this.mats, {
        radius: CAR.wheelRadius,
        width: w.front ? this.wheelWidth.front : this.wheelWidth.rear,
        side,
        style: this.wheelStyle,
        detail: this.lod === 'ai' ? 'low' : 'high',
      })
      this.root.add(wheel.hub)
      this.hubs.push(wheel.hub)
      this.spins.push(wheel.spin)
      this.wheelKeys.push(wheel.cacheKey)
    })
  }

  // -------------------------------------------------------------- identity
  /** Change the body paint without rebuilding the model. */
  setPaint(paintColor: number): void {
    this.mats.paint.color.setHex(paintColor)
  }

  /** Change the side roundel number without rebuilding the model. */
  setNumber(numberText: string): void {
    if (numberText === this.roundelNumber) return
    this.roundelNumber = numberText
    const tex = createRoundelTexture(this.anisotropy, numberText)
    for (const mat of this.roundelMaterials) {
      const old = mat.map
      mat.map = tex
      mat.needsUpdate = true
      old?.dispose()
    }
  }

  /**
   * Swap the wheel style on an existing car (showroom customisation).
   * Rebuilds only the four wheel assemblies; geometry and rim materials are
   * shared from cache.
   */
  setWheels(style: WheelStyleId): void {
    if (style === this.wheelStyle) return
    for (const hub of this.hubs) this.root.remove(hub)
    this.hubs.length = 0
    this.spins.length = 0
    for (const key of this.wheelKeys) releaseWheelAssembly(key)
    this.wheelKeys.length = 0
    this.wheelStyle = style
    this.buildWheels()
    this.updateWheels(0, [CAR.suspensionRest, CAR.suspensionRest, CAR.suspensionRest, CAR.suspensionRest], [0, 0, 0, 0])
  }

  /** Recolour the body and side roundels for an opponent car. */
  applyIdentity(paintColor: number, numberText: string): void {
    this.setPaint(paintColor)
    this.setNumber(numberText)
  }

  /** Apply suspension travel, steering and spin reported by the physics controller. */
  updateWheels(steer: number, suspLengths: number[], rotations: number[]): void {
    for (let i = 0; i < CAR.wheels.length; i++) {
      const w = CAR.wheels[i]
      const hub = this.hubs[i]
      const hubY = CAR.wheelConnY - suspLengths[i]
      hub.position.set(w.x, hubY, w.z)
      hub.rotation.y = w.front ? steer : 0
      this.spins[i].rotation.x = rotations[i]
      const susp = this.suspGroups[i]
      if (susp) susp.position.set(w.x, hubY, w.z)
    }
  }

  /** Visual body roll and pitch for weight transfer. */
  setTilt(roll: number, pitch: number): void {
    this.tilt.rotation.z = roll
    this.tilt.rotation.x = pitch
  }

  setBraking(active: boolean): void {
    const target = active ? 2.5 : 0.7
    this.mats.tail.emissiveIntensity += (target - this.mats.tail.emissiveIntensity) * 0.35
  }
}
