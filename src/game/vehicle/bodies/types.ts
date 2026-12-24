import * as THREE from 'three'
import type { CarMaterialSet } from '../CarMaterials'
import { mergeAll } from '../CarGeometry'

/** Detail level for a car model. */
export type CarLod = 'showroom' | 'race' | 'ai'

export type Vec3 = readonly [number, number, number]

/**
 * Drawing surface passed to a body builder. Static parts are batched per
 * material and merged into one mesh per material, so a whole body costs
 * about a dozen draw calls instead of one per trim piece.
 */
export interface BodyContext {
  readonly mats: CarMaterialSet
  readonly lod: CarLod
  /** Small aesthetic details (seams, badges, wipers, small vents). */
  readonly detailed: boolean
  readonly exhausts: readonly Vec3[]
  readonly anisotropy: number

  /** Add a part to the body batch. Rotation is XYZ Euler, scale may be a number or tuple. */
  add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x?: number,
    y?: number,
    z?: number,
    rx?: number,
    ry?: number,
    rz?: number,
    scale?: number | Vec3,
    castShadow?: boolean,
  ): void

  /** Add a part with a full transform matrix. */
  addM(geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.Matrix4, castShadow?: boolean): void

  /** Thin structural beam between two points (suspension arms, struts, braces). */
  beam(a: Vec3, b: Vec3, thick: number, mat: THREE.Material, depth?: number): void

  /** Smooth tube through a list of points. */
  tube(points: readonly Vec3[], radius: number, mat: THREE.Material, radial?: number, tubular?: number): void

  /** Number roundel (uses the shared number texture; updated by setNumber). */
  addRoundel(
    x: number,
    y: number,
    z: number,
    rotY: number,
    radius: number,
    rotX?: number,
    rotZ?: number,
    aspect?: number,
  ): void

  /** Add a part to a wheel's suspension group (coordinates relative to the wheel hub). */
  addSuspension(
    wheelIndex: number,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x?: number,
    y?: number,
    z?: number,
    rx?: number,
    ry?: number,
    rz?: number,
  ): void

  /** Suspension beam in hub-local coordinates. */
  beamSuspension(wheelIndex: number, a: Vec3, b: Vec3, thick: number, mat: THREE.Material, depth?: number): void
}

interface Bucket {
  geos: THREE.BufferGeometry[]
  cast: boolean
}

/** Collects transformed geometry per material and merges it on commit. */
export class GeometryBatch {
  private readonly buckets = new Map<THREE.Material, Bucket>()

  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.Matrix4, castShadow = true): void {
    const placed = geo.clone().applyMatrix4(matrix)
    let bucket = this.buckets.get(mat)
    if (!bucket) {
      bucket = { geos: [], cast: castShadow }
      this.buckets.set(mat, bucket)
    } else if (castShadow) {
      bucket.cast = true
    }
    bucket.geos.push(placed)
  }

  /** Merge every material bucket into one mesh and attach the meshes to parent. */
  commit(parent: THREE.Object3D): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = []
    for (const [mat, bucket] of this.buckets) {
      const geo = bucket.geos.length === 1 ? bucket.geos[0] : mergeAll(bucket.geos)
      const mesh = new THREE.Mesh(geo, mat)
      const transparent = (mat as THREE.Material & { transparent?: boolean }).transparent === true
      mesh.castShadow = bucket.cast && !transparent
      mesh.receiveShadow = false
      parent.add(mesh)
      meshes.push(mesh)
      if (bucket.geos.length > 1) for (const g of bucket.geos) g.dispose()
    }
    this.buckets.clear()
    return meshes
  }
}

/** Compose a transform matrix from position, XYZ Euler rotation and scale. */
export function transformMatrix(
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  scale: number | Vec3 = 1,
): THREE.Matrix4 {
  const sx = typeof scale === 'number' ? scale : scale[0]
  const sy = typeof scale === 'number' ? scale : scale[1]
  const sz = typeof scale === 'number' ? scale : scale[2]
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  )
}

/** Matrix that maps a unit box (1x1x1, centred) onto a beam from a to b. */
export function beamMatrix(a: Vec3, b: Vec3, thick: number, depth = thick): THREE.Matrix4 {
  const av = new THREE.Vector3(a[0], a[1], a[2])
  const bv = new THREE.Vector3(b[0], b[1], b[2])
  const dir = bv.clone().sub(av)
  const len = Math.max(0.001, dir.length())
  const mid = av.clone().add(bv).multiplyScalar(0.5)
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  return new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(thick, len, depth))
}
