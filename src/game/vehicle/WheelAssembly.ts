import * as THREE from 'three'
import type { CarMaterialSet } from './CarMaterials'
import { mergeAll } from './CarGeometry'
import { getWheelOption } from '../vehicles/definitions'
import type { WheelStyleId } from '../vehicles/types'

export interface WheelOptions {
  /** Tire outer radius (m). */
  radius: number
  /** Tire section width (m). */
  width: number
  /** +1 for the left (+X) side of the car, -1 for the right side. */
  side: 1 | -1
  /** Rim style from the garage catalogue. Defaults to classic bronze. */
  style?: WheelStyleId
  /** Low detail is used for AI opponents (fewer segments, fewer meshes). */
  detail?: 'high' | 'low'
}

export interface WheelAssembly {
  /** Steering / suspension pivot. */
  hub: THREE.Group
  /** Rolling part (tire, rim, spokes, disc). */
  spin: THREE.Group
  /** Brake caliper (stays with the upright). */
  caliper: THREE.Mesh
  /** Cache key; pass to releaseWheelAssembly when the car using this wheel is disposed. */
  cacheKey: string
}

interface WheelGeometries {
  tire: THREE.BufferGeometry
  barrel: THREE.BufferGeometry
  lip: THREE.BufferGeometry
  spokes: THREE.BufferGeometry
  lugs: THREE.BufferGeometry
  cap: THREE.BufferGeometry
  disc: THREE.BufferGeometry
  discGroove: THREE.BufferGeometry
  discHat: THREE.BufferGeometry
  caliper: THREE.BufferGeometry
}

interface CachedWheel {
  geos: WheelGeometries
  style: WheelStyleId
  users: number
}

/** Shared wheel geometry; each entry counts the wheel assemblies that use it. */
const geometryCache = new Map<string, CachedWheel>()
const rimMaterialCache = new Map<string, THREE.MeshStandardMaterial>()

/** Shared rim finish material for a wheel style. */
function rimMaterial(style: WheelStyleId): THREE.MeshStandardMaterial {
  const option = getWheelOption(style)
  let mat = rimMaterialCache.get(option.id)
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: option.color,
      metalness: option.metalness,
      roughness: option.roughness,
      envMapIntensity: 1.5,
    })
    rimMaterialCache.set(option.id, mat)
  }
  return mat
}

function buildWheelGeometries(radius: number, width: number, side: 1 | -1, spokeCount: number, detail: 'high' | 'low' = 'high'): WheelGeometries {
  const half = width / 2
  const rimR = radius * 0.716
  const faceX = side * (half - 0.038)
  const lathe = detail === 'low' ? 18 : 44
  const radial = detail === 'low' ? 20 : 36

  // Tire: lathe a rounded section (bead, sidewall, shoulder, tread crown).
  const bead = rimR + 0.003
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(bead, -half + 0.018),
    new THREE.Vector2(bead + 0.038, -half),
    new THREE.Vector2(rimR + 0.07, -half + 0.02),
    new THREE.Vector2(radius - 0.014, -half + 0.048),
    new THREE.Vector2(radius, -half * 0.46),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, half * 0.46),
    new THREE.Vector2(radius - 0.014, half - 0.048),
    new THREE.Vector2(rimR + 0.07, half - 0.02),
    new THREE.Vector2(bead + 0.038, half),
    new THREE.Vector2(bead, half - 0.018),
  ]
  const tire = new THREE.LatheGeometry(profile, lathe)
  tire.rotateZ(-Math.PI / 2)

  // Rim barrel (slightly tapered, open ends).
  const barrel = new THREE.CylinderGeometry(rimR - 0.005, rimR - 0.012, width * 0.82, radial, 1, true)
  barrel.rotateZ(Math.PI / 2)
  barrel.translate(-side * 0.012, 0, 0)

  // Machined outer lip.
  const lip = new THREE.TorusGeometry(rimR, 0.0135, detail === 'low' ? 5 : 8, lathe)
  lip.rotateY(Math.PI / 2)
  lip.translate(faceX + side * 0.016, 0, 0)

  // Sculpted Y-spokes, merged into one geometry around the hub.
  const depth = 0.026
  const spokeShape = new THREE.Shape()
  const pts: Array<[number, number]> = [
    [-0.038, 0.052],
    [-0.031, 0.108],
    [-0.098, 0.222],
    [-0.084, 0.243],
    [-0.047, 0.243],
    [-0.011, 0.162],
    [0.0, 0.144],
    [0.011, 0.162],
    [0.047, 0.243],
    [0.084, 0.243],
    [0.098, 0.222],
    [0.031, 0.108],
    [0.038, 0.052],
    [0.02, 0.04],
    [-0.02, 0.04],
  ]
  pts.forEach((p, i) => (i === 0 ? spokeShape.moveTo(p[0], p[1]) : spokeShape.lineTo(p[0], p[1])))
  spokeShape.closePath()
  const spokeBase = new THREE.ExtrudeGeometry(spokeShape, {
    depth,
    bevelEnabled: detail !== 'low',
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  })
  spokeBase.translate(0, 0, -depth / 2)
  const spokeParts: THREE.BufferGeometry[] = []
  for (let k = 0; k < spokeCount; k++) {
    const m = new THREE.Matrix4()
      .makeTranslation(faceX, 0, 0)
      .multiply(new THREE.Matrix4().makeRotationX((k * Math.PI * 2) / spokeCount))
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))
    spokeParts.push(spokeBase.clone().applyMatrix4(m))
  }
  const spokes = mergeAll(spokeParts)

  // Wheel lug nuts (merged) and centre cap.
  const lugParts: THREE.BufferGeometry[] = []
  const lugBase = new THREE.CylinderGeometry(0.011, 0.011, 0.024, 6)
  lugBase.rotateZ(Math.PI / 2)
  for (let k = 0; k < 5; k++) {
    const a = (k * Math.PI * 2) / 5
    lugParts.push(lugBase.clone().translate(faceX + side * 0.018, Math.sin(a) * 0.048, Math.cos(a) * 0.048))
  }
  const lugs = mergeAll(lugParts)
  const cap = new THREE.CylinderGeometry(0.033, 0.036, 0.022, 20)
  cap.rotateZ(Math.PI / 2)
  cap.translate(faceX + side * 0.021, 0, 0)

  // Brake disc, groove and hat sit inboard of the spokes.
  const discX = faceX - side * 0.042
  const disc = new THREE.CylinderGeometry(0.195, 0.195, 0.024, radial)
  disc.rotateZ(Math.PI / 2)
  disc.translate(discX, 0, 0)
  const discGroove = new THREE.TorusGeometry(0.148, 0.0035, 6, 40)
  discGroove.rotateY(Math.PI / 2)
  discGroove.translate(discX + side * 0.013, 0, 0)
  const discHat = new THREE.CylinderGeometry(0.075, 0.082, 0.046, 24)
  discHat.rotateZ(Math.PI / 2)
  discHat.translate(discX + side * 0.018, 0, 0)

  // Caliper: a thick arc that hugs the front-top edge of the disc.
  const caliper = new THREE.TorusGeometry(0.172, 0.034, 8, 14, 1.08)
  caliper.rotateY(Math.PI / 2)
  caliper.rotateX(2.06)
  caliper.translate(discX + side * 0.008, 0, 0)

  return { tire, barrel, lip, spokes, lugs, cap, disc, discGroove, discHat, caliper }
}

/** Build one complete wheel. Reuses cached geometry for same-size wheels. */
export function createWheelAssembly(mats: CarMaterialSet, opts: WheelOptions): WheelAssembly {
  const style = getWheelOption(opts.style)
  const detail = opts.detail ?? 'high'
  const key = `${opts.radius.toFixed(3)}|${opts.width.toFixed(3)}|${opts.side}|${style.id}|${detail}`
  let cached = geometryCache.get(key)
  if (cached) {
    cached.users++
  } else {
    cached = { geos: buildWheelGeometries(opts.radius, opts.width, opts.side, style.spokes, detail), style: style.id, users: 1 }
    geometryCache.set(key, cached)
  }
  const geos = cached.geos
  const hub = new THREE.Group()
  const spin = new THREE.Group()
  hub.add(spin)

  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow = true,
    parent: THREE.Object3D = spin,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = castShadow
    // Wheel geometry is cached and shared by every car using the same size.
    m.userData.sharedGeometry = true
    parent.add(m)
    return m
  }
  mesh(geos.tire, mats.tire)
  mesh(geos.barrel, mats.rimDark)
  if (detail !== 'low') mesh(geos.lip, mats.machined)
  const spokes = mesh(geos.spokes, rimMaterial(style.id))
  spokes.userData.sharedMaterial = true
  if (detail !== 'low') {
    mesh(geos.lugs, mats.chrome, false)
    mesh(geos.cap, mats.machined, false)
  }
  mesh(geos.disc, mats.disc, false)
  if (detail !== 'low') {
    mesh(geos.discGroove, mats.steel, false)
    mesh(geos.discHat, mats.steel, false)
  }
  const caliper = mesh(geos.caliper, mats.caliper, false, hub)
  return { hub, spin, caliper, cacheKey: key }
}

/**
 * Drop one user of a cached wheel. When the last car releases it, the shared
 * geometry and rim material are disposed and removed from the cache.
 */
export function releaseWheelAssembly(key: string): void {
  const cached = geometryCache.get(key)
  if (!cached) return
  cached.users--
  if (cached.users > 0) return
  geometryCache.delete(key)
  for (const geo of Object.values(cached.geos)) geo.dispose()
  for (const other of geometryCache.values()) {
    if (other.style === cached.style) return
  }
  rimMaterialCache.get(cached.style)?.dispose()
  rimMaterialCache.delete(cached.style)
}

