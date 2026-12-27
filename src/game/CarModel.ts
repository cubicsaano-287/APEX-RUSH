import * as THREE from 'three'
import { CAR, PALETTE } from './config'
import { createRoundelTexture } from './textures'
import { createCarMaterials, type CarMaterialSet } from './vehicle/CarMaterials'
import { createWheelAssembly, releaseWheelAssembly } from './vehicle/WheelAssembly'
import { buildVehicleBody } from './vehicle/bodies'
import { beamMatrix, GeometryBatch, transformMatrix, type BodyContext, type CarLod, type Vec3 } from './vehicle/bodies/types'
import {
  applyImportedPaint,
  applyImportedWheelStyle,
  createImportedInstance,
  getImportedTemplate,
  type ImportedInstance,
} from './vehicle/ImportedCar'
import { DEFAULT_MODEL_ID, getVehicleModelSpec, type VehicleModelSpec } from './vehicle/models'
import type { WheelStyleId } from './vehicles/types'
import { CarDamageVisual, type CarDamageHit } from './damage/CarDamageVisual'
import type { DamageZones } from './damage/DamageState'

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

/**
 * Batched car model for every garage vehicle (built from the body builder
 * registry). Local axes: +Z forward, +Y up, +X left. Origin matches the Rapier
 * body center. The visual wheel hubs follow CAR.wheels and the suspension /
 * steering values of Vehicle.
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

  private readonly mats: CarMaterialSet | null = null
  /** Imported GLB model state. Null when the generated body is used. */
  private readonly imported: ImportedInstance | null = null
  private readonly tailMats: THREE.MeshStandardMaterial[] = []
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
  // --- Damage visuals (created on the first hit) ---
  private damageFx: CarDamageVisual | null = null
  private paintHex: number
  private readonly headlightDamage: [number, number] = [0, 0]
  private rearBodyDamage = 0

  constructor(anisotropy: number, options: CarModelOptions = {}) {
    this.anisotropy = anisotropy
    this.paintHex = options.paint ?? PALETTE.paint
    this.vehicleId = options.vehicleId ?? DEFAULT_MODEL_ID
    this.lod = options.lod ?? 'race'
    this.spec = getVehicleModelSpec(this.vehicleId)
    this.roundelNumber = options.number ?? '07'
    this.wheelStyle = options.wheels ?? 'classic'
    this.exhausts = this.spec.exhausts
    this.wheelWidth = this.spec.wheelWidth
    this.root.add(this.tilt)
    const template = getImportedTemplate(this.vehicleId)
    if (template) {
      // Imported open-wheel model: geometry is prepared and shared offline,
      // wheels are driven through the same hub/spin groups as the generated bodies.
      this.imported = createImportedInstance(template, this.lod, options.paint ?? PALETTE.paint, this.wheelStyle)
      this.tilt.add(this.imported.tilt)
      for (const hub of this.imported.hubs) this.root.add(hub)
      this.hubs.push(...this.imported.hubs)
      this.spins.push(...this.imported.spins)
      this.tailMats.push(...this.imported.tailMaterials)
      applyImportedPaint(this.imported, options.paint ?? PALETTE.paint)
    } else {
      this.mats = createCarMaterials(anisotropy, options.paint ?? PALETTE.paint, this.spec.accent, this.spec.accentAlt)
      this.tailMats.push(this.mats.tail)
      this.buildGeneratedBody()
      this.buildWheels()
    }
    if (options.spotlights !== false) this.buildHeadlights()
    this.updateWheels(0, [CAR.suspensionRest, CAR.suspensionRest, CAR.suspensionRest, CAR.suspensionRest], [0, 0, 0, 0])
  }

  /** Build the batched body from the body builder registry. */
  private buildGeneratedBody(): void {
    const bodyBatch = new GeometryBatch()
    const suspBatches: GeometryBatch[] = this.spec.suspension
      ? CAR.wheels.map(() => new GeometryBatch())
      : []
    const ctx: BodyContext = {
      mats: this.mats!,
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
      // Per-car clones of imported materials share their textures with the template.
      if (!mat.userData.keepTextures) (mat as THREE.Material & { map?: THREE.Texture | null }).map?.dispose()
      mat.dispose()
    }
    // Owned per-car materials that are no longer attached (for example after
    // the Time Trial ghost swapped them for ghost materials).
    if (this.imported) {
      for (const mat of this.imported.ownedMaterials) {
        if (!materials.has(mat)) mat.dispose()
      }
    }
    for (const key of this.wheelKeys) releaseWheelAssembly(key)
    this.wheelKeys.length = 0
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
    this.applyDamageLights()
  }

  /** Apply the headlight level scaled by per-side lamp damage (0 = intact). */
  private applyDamageLights(): void {
    const l = Math.max(0, this.headlightLevel)
    const [left, right] = this.headlightDamage
    if (this.mats) {
      const avg = (left + right) * 0.5
      this.mats.headGlow.emissiveIntensity = (0.3 + l * 7.5) * (1 - 0.7 * avg)
    }
    for (const spot of this.spots) {
      const side = spot.position.x >= 0 ? left : right
      spot.intensity = l * 140 * (1 - 0.88 * side)
    }
  }

  /** Localised visual hit from the damage system (marks, dents, loose trim). */
  applyDamageHit(hit: CarDamageHit, before: DamageZones, after: DamageZones): void {
    if (!this.damageFx) {
      this.damageFx = new CarDamageVisual({
        tilt: this.tilt,
        deform: this.lod === 'race',
        spots: this.spec.spots,
        lampCracks: this.spec.suspension !== true,
        trim: this.spec.suspension !== true,
        getPaintColor: () => this.paintHex,
      })
      this.damageFx.setHeadlightCracks(this.headlightDamage[0], this.headlightDamage[1])
    }
    this.damageFx.addHit(hit, before, after)
  }

  /** Sync lamp and tail-light output with the current visual damage. */
  setDamageLights(rearBody: number, headlightLeft: number, headlightRight: number): void {
    this.rearBodyDamage = Math.max(0, Math.min(1, rearBody))
    this.headlightDamage[0] = Math.max(0, Math.min(1, headlightLeft))
    this.headlightDamage[1] = Math.max(0, Math.min(1, headlightRight))
    this.applyDamageLights()
    this.damageFx?.setHeadlightCracks(this.headlightDamage[0], this.headlightDamage[1])
  }

  // --------------------------------------------------------------- wheels
  private buildWheels(): void {
    if (!this.mats) return
    CAR.wheels.forEach((w) => {
      const side: 1 | -1 = w.x >= 0 ? 1 : -1
      const wheel = createWheelAssembly(this.mats!, {
        radius: CAR.wheelRadius,
        width: w.front ? this.wheelWidth.front : this.wheelWidth.rear,
        side,
        style: this.wheelStyle,
        detail: this.lod === 'ai' ? 'low' : 'high',
        rimRatio: this.spec.rimRatio,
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
    this.paintHex = paintColor
    if (this.imported) {
      applyImportedPaint(this.imported, paintColor)
      return
    }
    this.mats?.paint.color.setHex(paintColor)
  }

  /** Change the side roundel number without rebuilding the model. */
  setNumber(numberText: string): void {
    if (numberText === this.roundelNumber) return
    this.roundelNumber = numberText
    // Imported models have no roundel decals; their numbers are part of the livery.
    if (this.imported) return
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
    this.wheelStyle = style
    if (this.imported) {
      // Imported wheels keep their own geometry; the garage style sets the rim finish.
      applyImportedWheelStyle(this.imported, style)
      return
    }
    for (const hub of this.hubs) this.root.remove(hub)
    this.hubs.length = 0
    this.spins.length = 0
    for (const key of this.wheelKeys) releaseWheelAssembly(key)
    this.wheelKeys.length = 0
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
    // Rear-end damage dims the tail lamps like a broken lamp cluster.
    const target = (active ? 2.5 : 0.7) * (1 - 0.7 * this.rearBodyDamage)
    for (const mat of this.tailMats) mat.emissiveIntensity += (target - mat.emissiveIntensity) * 0.35
  }
}
