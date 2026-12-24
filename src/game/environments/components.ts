import * as THREE from 'three'
import { clamp, seededRandom } from '../utils'
import type { ClimateFrame } from '../weather/types'
import { createSignTexture } from '../textures'
import type { SceneryContext } from './types'
import { TUNNEL_LENGTH } from './tunnels'
import {
  createFacadeTextures,
  createNeonAtlas,
  createRockTexture,
  createWaterMaps,
} from './textures'

const UP = new THREE.Vector3(0, 1, 0)
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)

type Rng = () => number

interface Point2 {
  x: number
  z: number
}

function center(ctx: SceneryContext): { x: number; z: number } {
  const b = ctx.data.bounds
  return { x: (b.min.x + b.max.x) / 2, z: (b.min.y + b.max.y) / 2 }
}

function seaAngle(ctx: SceneryContext): number {
  const sea = ctx.env.terrain.sea
  if (!sea) return 0
  return Math.atan2(sea.direction[0], sea.direction[1])
}

function onLand(ctx: SceneryContext, x: number, z: number): boolean {
  const sea = ctx.env.terrain.sea
  if (!sea) return true
  return ctx.terrainHeight(x, z) > sea.level + 0.9
}

interface ScatterOptions {
  count: number
  minTrackDist: number
  zoneMargin?: number
  range?: number
  groves?: boolean
  accept?: (x: number, z: number) => boolean
}

/** Place points around the track, avoiding the racing corridor and venue zones. */
function scatter(ctx: SceneryContext, rng: Rng, opts: ScatterOptions): Point2[] {
  const b = ctx.data.bounds
  const range = opts.range ?? 150
  const minX = b.min.x - range
  const maxX = b.max.x + range
  const minZ = b.min.y - range
  const maxZ = b.max.y + range
  const zoneMargin = opts.zoneMargin ?? 0
  const out: Point2[] = []
  let grove: Point2 | null = null
  let attempts = 0
  const maxAttempts = opts.count * 36 + 300
  while (out.length < opts.count && attempts < maxAttempts) {
    attempts++
    let x: number
    let z: number
    if (opts.groves && attempts % 5 !== 0) {
      if (!grove || rng() < 0.06) {
        const gx = minX + rng() * (maxX - minX)
        const gz = minZ + rng() * (maxZ - minZ)
        grove = ctx.canPlace(gx, gz, opts.minTrackDist + 4, zoneMargin + 6) ? { x: gx, z: gz } : null
      }
      if (grove) {
        const a = rng() * Math.PI * 2
        const rr = 4 + rng() * 22
        x = grove.x + Math.cos(a) * rr
        z = grove.z + Math.sin(a) * rr
      } else {
        x = minX + rng() * (maxX - minX)
        z = minZ + rng() * (maxZ - minZ)
      }
    } else {
      x = minX + rng() * (maxX - minX)
      z = minZ + rng() * (maxZ - minZ)
    }
    if (!ctx.canPlace(x, z, opts.minTrackDist, zoneMargin)) continue
    if (opts.accept && !opts.accept(x, z)) continue
    out.push({ x, z })
  }
  return out
}

// ------------------------------------------------------------------ backdrop

/** Layered ridge rings. An optional gap keeps the sea horizon open. */
export function buildRidgeBackdrop(ctx: SceneryContext): void {
  const { env } = ctx
  if (env.hills.length === 0) return
  const { x: cx, z: cz } = center(ctx)
  const gap = env.terrain.sea ? seaAngle(ctx) : null
  const gapHalf = env.id === 'tropical' ? 1.06 : env.id === 'coastal' ? 0.96 : 0
  for (const layer of env.hills) {
    const rng = seededRandom(layer.seed)
    const phases = [rng(), rng(), rng(), rng()].map((p) => p * Math.PI * 2)
    const segs = layer.segs
    const radii = [
      layer.r0,
      layer.r0 + (layer.rMid - layer.r0) * 0.55,
      layer.rMid,
      layer.r1,
    ]
    const pos: number[] = []
    const idx: number[] = []
    const inGap = (a: number): boolean => {
      if (gap === null || gapHalf <= 0) return false
      let d = a - gap
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      return Math.abs(d) < gapHalf
    }
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * Math.PI * 2
      const n =
        0.5 +
        0.5 *
          (0.5 * Math.sin(3 * a + phases[0]) +
            0.28 * Math.sin(7 * a + phases[1]) +
            0.14 * Math.sin(13 * a + phases[2]) +
            0.08 * Math.sin(23 * a + phases[3]))
      const shaped = Math.pow(Math.max(0.08, n), layer.sharp)
      const h = layer.base + layer.amp * shaped
      for (let j = 0; j < 4; j++) {
        const y = j === 0 || j === 3 ? -10 : j === 1 ? h * 0.42 : h
        pos.push(cx + Math.sin(a) * radii[j], y, cz + Math.cos(a) * radii[j])
      }
    }
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI * 2
      const a1 = ((k + 1) / segs) * Math.PI * 2
      if (inGap(a0) && inGap(a1)) continue
      for (let j = 0; j < 3; j++) {
        const a = k * 4 + j
        const b = (k + 1) * 4 + j
        idx.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
    if (idx.length === 0) continue
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: layer.color,
        roughness: 1,
        metalness: 0,
        flatShading: true,
        side: THREE.DoubleSide,
        envMapIntensity: 0.12,
      }),
    )
    ctx.group.add(mesh)
  }
}

// --------------------------------------------------------------------- water

/** Ocean or lagoon plane with animated wave maps. */
export function buildWater(ctx: SceneryContext): (dt: number) => void {
  const sea = ctx.env.terrain.sea
  if (!sea) return () => {}
  const { map, bumpMap } = createWaterMaps(ctx.anisotropy)
  map.repeat.set(120, 120)
  bumpMap.repeat.set(140, 140)
  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: sea.bump,
    color: sea.color,
    roughness: sea.roughness,
    metalness: 0.0,
    envMapIntensity: 0.35,
  })
  const geo = new THREE.PlaneGeometry(5200, 5200)
  geo.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geo, mat)
  const c = center(ctx)
  mesh.position.set(c.x, sea.level, c.z)
  ctx.group.add(mesh)
  return (dt: number) => {
    const step = Math.min(dt, 0.05)
    map.offset.x += step * 0.0045
    map.offset.y += step * 0.0026
    bumpMap.offset.x -= step * 0.0062
    bumpMap.offset.y += step * 0.004
  }
}

/** Low rock or green islands far out at sea. */
export function buildIslands(ctx: SceneryContext, rng: Rng): void {
  const sea = ctx.env.terrain.sea
  const count = ctx.env.scenery.islands
  if (!sea || count <= 0) return
  const c = center(ctx)
  const dir = new THREE.Vector2(sea.direction[0], sea.direction[1]).normalize()
  const perp = new THREE.Vector2(-dir.y, dir.x)
  const geo = new THREE.DodecahedronGeometry(1, 1)
  const tropical = ctx.env.id === 'tropical'
  const palette = tropical ? [0x2f6d54, 0x3a7c5e, 0x28604a] : [0x4f6466, 0x43595e, 0x5e7273]
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    flatShading: true,
    envMapIntensity: 0.15,
  })
  const mesh = new THREE.InstancedMesh(geo, mat, count)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const along = ctx.seaStart + 90 + rng() * 360
    const side = (rng() - 0.5) * 520
    const x = c.x + dir.x * along + perp.x * side
    const z = c.z + dir.y * along + perp.y * side
    const radius = 38 + rng() * 55
    const height = 16 + rng() * 26
    dummy.position.set(x, sea.level + height * 0.42 - 2.4, z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(radius, height * 0.55, radius * (0.65 + rng() * 0.35))
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setHex(palette[i % palette.length]))
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  ctx.group.add(mesh)
}

/** Small sailing boats anchored offshore. */
export function buildBoats(ctx: SceneryContext, rng: Rng): void {
  const sea = ctx.env.terrain.sea
  const count = ctx.env.scenery.boats
  if (!sea || count <= 0) return
  const c = center(ctx)
  const dir = new THREE.Vector2(sea.direction[0], sea.direction[1]).normalize()
  const perp = new THREE.Vector2(-dir.y, dir.x)
  const spots: Array<{ x: number; z: number; yaw: number; s: number }> = []
  let attempts = 0
  while (spots.length < count && attempts < 80) {
    attempts++
    const along = ctx.seaStart + 40 + rng() * 340
    const side = (rng() - 0.5) * 480
    const x = c.x + dir.x * along + perp.x * side
    const z = c.z + dir.y * along + perp.y * side
    if (ctx.terrainHeight(x, z) > sea.level - 1.2) continue
    spots.push({ x, z, yaw: rng() * Math.PI * 2, s: 0.8 + rng() * 0.7 })
  }
  if (spots.length === 0) return
  const hullGeo = new THREE.BoxGeometry(1.4, 0.62, 4.2)
  hullGeo.translate(0, 0.31, 0)
  const hulls = new THREE.InstancedMesh(
    hullGeo,
    new THREE.MeshStandardMaterial({ color: 0xf2eee4, roughness: 0.55, metalness: 0.08 }),
    spots.length,
  )
  const mastGeo = new THREE.CylinderGeometry(0.05, 0.07, 5.4, 5)
  mastGeo.translate(0, 2.7, 0)
  const masts = new THREE.InstancedMesh(
    mastGeo,
    new THREE.MeshStandardMaterial({ color: 0x3c3a36, roughness: 0.6, metalness: 0.3 }),
    spots.length,
  )
  const sailGeo = new THREE.BufferGeometry()
  sailGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0.5, 0.15, 0, 5.2, 0.15, 0, 0.7, -2.1], 3),
  )
  sailGeo.setIndex([0, 1, 2])
  sailGeo.computeVertexNormals()
  const sails = new THREE.InstancedMesh(
    sailGeo,
    new THREE.MeshStandardMaterial({
      color: 0xfbf7ec,
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
      emissive: 0x554433,
      emissiveIntensity: 0.08,
    }),
    spots.length,
  )
  const dummy = new THREE.Object3D()
  spots.forEach((b, i) => {
    dummy.position.set(b.x, sea.level + 0.12, b.z)
    dummy.rotation.set(0, b.yaw, 0)
    dummy.scale.setScalar(b.s)
    dummy.updateMatrix()
    hulls.setMatrixAt(i, dummy.matrix)
    masts.setMatrixAt(i, dummy.matrix)
    sails.setMatrixAt(i, dummy.matrix)
  })
  for (const m of [hulls, masts, sails]) {
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
    ctx.group.add(m)
  }
}

/** White lighthouse with a red band on a coastal headland. */
export function buildLighthouse(ctx: SceneryContext, rng: Rng): void {
  const sea = ctx.env.terrain.sea
  if (!sea) return
  const c = center(ctx)
  const dir = new THREE.Vector2(sea.direction[0], sea.direction[1]).normalize()
  const perp = new THREE.Vector2(-dir.y, dir.x)
  let found: Point2 | null = null
  for (let i = 0; i < 40 && !found; i++) {
    const along = ctx.seaStart - 26 + rng() * 30
    const side = (rng() - 0.5) * 380
    const x = c.x + dir.x * along + perp.x * side
    const z = c.z + dir.y * along + perp.y * side
    if (ctx.terrainHeight(x, z) < sea.level + 1.2) continue
    if (!ctx.canPlace(x, z, 42, 10)) continue
    found = { x, z }
  }
  if (!found) return
  const group = new THREE.Group()
  const groundY = ctx.terrainHeight(found.x, found.z)
  group.position.set(found.x, groundY, found.z)
  const white = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.7, metalness: 0.04 })
  const red = new THREE.MeshStandardMaterial({ color: 0xb9322c, roughness: 0.6, metalness: 0.05 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.5, metalness: 0.4 })
  const lamp = new THREE.MeshStandardMaterial({
    color: 0xfff3c8,
    emissive: 0xffd27a,
    emissiveIntensity: 2.6,
    roughness: 0.35,
  })
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, cast = true): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat)
    m.position.y = y
    m.castShadow = cast
    group.add(m)
    return m
  }
  add(new THREE.CylinderGeometry(2.2, 2.6, 1.4, 10), dark, 0.7)
  add(new THREE.CylinderGeometry(1.15, 1.85, 9.2, 12), white, 5.3)
  add(new THREE.CylinderGeometry(1.24, 1.38, 1.0, 12), red, 3.6, false)
  add(new THREE.CylinderGeometry(1.0, 1.14, 1.0, 12), red, 7.3, false)
  add(new THREE.CylinderGeometry(1.55, 1.55, 0.28, 12), dark, 9.95)
  add(new THREE.CylinderGeometry(0.85, 0.85, 1.15, 10), lamp, 10.65, false)
  add(new THREE.ConeGeometry(1.2, 1.3, 12), dark, 11.85)
  ctx.group.add(group)
  ctx.addNoTreeZone(found.x, found.z, 14)
}

// ---------------------------------------------------------------- vegetation

interface TreeOptions {
  conifers: number
  broadleaf: number
  bushes: number
  coniferScale: [number, number]
  broadleafScale: [number, number]
  coniferColor: [number, number, number, number, number] // h, sMin, sRange, lMin, lRange
  broadleafColor: [number, number, number, number, number]
  warmChance: number
  warmColor: [number, number, number, number, number]
  bushColor: [number, number, number, number, number]
  minTrackDist: number
  bushTrackDist: number
  range: number
  /** Keep trees this many meters back from the coastline (0 = right to the cliff). */
  coastMargin?: number
}

/** Instanced conifers, broadleaf trees and low bushes for the surrounding land. */
export function buildTrees(ctx: SceneryContext, rng: Rng, o: TreeOptions): void {
  const sea = ctx.env.terrain.sea
  const margin = o.coastMargin ?? 0
  let seaCx = 0
  let seaCz = 0
  let seaDx = 0
  let seaDz = 0
  if (sea) {
    seaCx = center(ctx).x
    seaCz = center(ctx).z
    const len = Math.hypot(sea.direction[0], sea.direction[1]) || 1
    seaDx = sea.direction[0] / len
    seaDz = sea.direction[1] / len
  }
  const accept = (x: number, z: number): boolean => {
    if (!onLand(ctx, x, z)) return false
    if (sea && margin > 0) {
      const s = (x - seaCx) * seaDx + (z - seaCz) * seaDz
      if (s > ctx.seaStart - margin) return false
    }
    return true
  }
  const coniferSpots = scatter(ctx, rng, {
    count: o.conifers,
    minTrackDist: o.minTrackDist,
    zoneMargin: 1.5,
    range: o.range,
    groves: true,
    accept,
  })
  const broadleafSpots = scatter(ctx, rng, {
    count: o.broadleaf,
    minTrackDist: o.minTrackDist,
    zoneMargin: 1.5,
    range: o.range,
    groves: true,
    accept,
  })
  const bushSpots = scatter(ctx, rng, {
    count: o.bushes,
    minTrackDist: o.bushTrackDist,
    zoneMargin: 0,
    range: Math.min(o.range, 110),
    accept,
  })
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const [ch, cs0, csr, cl0, clr] = o.coniferColor
  const [bh, bs0, bsr, bl0, blr] = o.broadleafColor
  const [wh, ws0, wsr, wl0, wlr] = o.warmColor
  const [uh, us0, usr, ul0, ulr] = o.bushColor

  // Trunks for all trees.
  const totalTrees = coniferSpots.length + broadleafSpots.length
  if (totalTrees > 0) {
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.31, 3.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a3628, roughness: 0.95 }),
      totalTrees,
    )
    let ti = 0
    const addTrunk = (sp: Point2, s: number, rot: number): void => {
      dummy.position.set(sp.x, ctx.terrainHeight(sp.x, sp.z) + 1.5 * s, sp.z)
      dummy.rotation.set(0, rot, 0)
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      trunks.setMatrixAt(ti++, dummy.matrix)
    }
    const coniferStates: Array<{ sp: Point2; s: number; rot: number }> = []
    for (const sp of coniferSpots) {
      const s = o.coniferScale[0] + rng() * (o.coniferScale[1] - o.coniferScale[0])
      const rot = rng() * Math.PI * 2
      coniferStates.push({ sp, s, rot })
      addTrunk(sp, s, rot)
    }
    const broadStates: Array<{ sp: Point2; s: number; rot: number }> = []
    for (const sp of broadleafSpots) {
      const s = o.broadleafScale[0] + rng() * (o.broadleafScale[1] - o.broadleafScale[0])
      const rot = rng() * Math.PI * 2
      broadStates.push({ sp, s, rot })
      addTrunk(sp, s, rot)
    }
    trunks.castShadow = true
    trunks.receiveShadow = true
    trunks.instanceMatrix.needsUpdate = true
    trunks.computeBoundingSphere()
    ctx.group.add(trunks)

    if (coniferStates.length > 0) {
      const coneMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        flatShading: true,
        envMapIntensity: 0.2,
      })
      const lowerGeo = new THREE.ConeGeometry(1.8, 4.2, 8)
      lowerGeo.translate(0, 3.3, 0)
      const upperGeo = new THREE.ConeGeometry(1.25, 3.3, 8)
      upperGeo.translate(0, 5.75, 0)
      const low = new THREE.InstancedMesh(lowerGeo, coneMat, coniferStates.length)
      const high = new THREE.InstancedMesh(upperGeo, coneMat, coniferStates.length)
      coniferStates.forEach((t, i) => {
        const y = ctx.terrainHeight(t.sp.x, t.sp.z)
        const w = 0.86 + rng() * 0.26
        dummy.position.set(t.sp.x, y, t.sp.z)
        dummy.rotation.set(0, t.rot, 0)
        dummy.scale.set(t.s * w, t.s, t.s * w)
        dummy.updateMatrix()
        low.setMatrixAt(i, dummy.matrix)
        high.setMatrixAt(i, dummy.matrix)
        color.setHSL(ch + rng() * 0.04, cs0 + rng() * csr, cl0 + rng() * clr)
        low.setColorAt(i, color)
        color.offsetHSL(0, 0.01, 0.035)
        high.setColorAt(i, color)
      })
      for (const m of [low, high]) {
        m.castShadow = true
        m.receiveShadow = true
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
        m.computeBoundingSphere()
        ctx.group.add(m)
      }
    }

    if (broadStates.length > 0) {
      const blobMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.94,
        flatShading: true,
        envMapIntensity: 0.2,
      })
      const a = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.1, 1), blobMat, broadStates.length)
      const b = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.45, 0), blobMat, broadStates.length)
      broadStates.forEach((t, i) => {
        const y = ctx.terrainHeight(t.sp.x, t.sp.z)
        const warm = rng() < o.warmChance
        dummy.position.set(t.sp.x, y + 3.5 * t.s, t.sp.z)
        dummy.rotation.set(0, t.rot, 0)
        dummy.scale.set(t.s * (0.9 + rng() * 0.22), t.s * (0.82 + rng() * 0.22), t.s * (0.9 + rng() * 0.22))
        dummy.updateMatrix()
        a.setMatrixAt(i, dummy.matrix)
        dummy.position.set(
          t.sp.x + Math.cos(t.rot) * 1.3 * t.s,
          y + 3.0 * t.s,
          t.sp.z + Math.sin(t.rot) * 1.3 * t.s,
        )
        dummy.rotation.set(0, t.rot * 1.7, 0)
        dummy.scale.set(t.s * (0.8 + rng() * 0.25), t.s * (0.75 + rng() * 0.22), t.s * (0.8 + rng() * 0.25))
        dummy.updateMatrix()
        b.setMatrixAt(i, dummy.matrix)
        if (warm) color.setHSL(wh + rng() * 0.04, ws0 + rng() * wsr, wl0 + rng() * wlr)
        else color.setHSL(bh + rng() * 0.08, bs0 + rng() * bsr, bl0 + rng() * blr)
        a.setColorAt(i, color)
        color.offsetHSL(0, -0.02, -0.03)
        b.setColorAt(i, color)
      })
      for (const m of [a, b]) {
        m.castShadow = true
        m.receiveShadow = true
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
        m.computeBoundingSphere()
        ctx.group.add(m)
      }
    }
  }

  if (bushSpots.length > 0) {
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      flatShading: true,
      envMapIntensity: 0.15,
    })
    const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.85, 0), bushMat, bushSpots.length)
    bushSpots.forEach((sp, i) => {
      const s = 0.7 + rng() * 1.1
      const y = ctx.terrainHeight(sp.x, sp.z)
      dummy.position.set(sp.x, y + 0.42 * s, sp.z)
      dummy.rotation.set(0, rng() * Math.PI * 2, 0)
      dummy.scale.set(s * (0.9 + rng() * 0.35), s * (0.62 + rng() * 0.3), s * (0.9 + rng() * 0.35))
      dummy.updateMatrix()
      bushes.setMatrixAt(i, dummy.matrix)
      color.setHSL(uh + rng() * 0.1, us0 + rng() * usr, ul0 + rng() * ulr)
      bushes.setColorAt(i, color)
    })
    bushes.instanceMatrix.needsUpdate = true
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true
    bushes.computeBoundingSphere()
    ctx.group.add(bushes)
  }
}

/** One curved palm frond crown: nine creased fronds around the trunk top. */
function createPalmCrownGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const fronds = 9
  const rings = 7
  const cols = 3
  const length = 3.25
  for (let f = 0; f < fronds; f++) {
    const yaw = (f / fronds) * Math.PI * 2 + (f % 2 === 0 ? 0.08 : -0.08)
    const cosY = Math.cos(yaw)
    const sinY = Math.sin(yaw)
    const droop = 0.75 + (f % 3) * 0.16
    const lift = 0.35 + (f % 2) * 0.22
    const base = pos.length / 3
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1)
      const radius = 0.22 + t * length
      const y = lift + Math.sin(t * 1.85) * 0.95 - droop * 2.05 * t * t - (f % 2) * 0.12 * t
      const halfW = 0.62 * Math.sin(Math.PI * Math.min(1, t * 1.04)) + 0.045
      // Three columns across the frond: drooping edges and a raised midrib.
      for (let c = 0; c < cols; c++) {
        const side = c === 0 ? -1 : c === 2 ? 1 : 0
        const lx = radius + (c === 1 ? 0.04 : 0)
        const ly = y + (c === 1 ? 0.14 : -Math.abs(side) * 0.13 * (0.25 + t))
        const x = cosY * lx - sinY * side * halfW
        const z = sinY * lx + cosY * side * halfW
        pos.push(x, ly, z)
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = base + r * cols + c
        const b = a + 1
        const d = a + cols
        const e = d + 1
        idx.push(a, d, b, b, d, e)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/** Instanced tropical palms with leaning trunks and curved frond crowns. */
export function buildPalms(ctx: SceneryContext, rng: Rng): void {
  const count = ctx.env.scenery.palms
  if (count <= 0) return
  const spots = scatter(ctx, rng, {
    count,
    minTrackDist: 17.5,
    zoneMargin: 2.5,
    range: 125,
    groves: true,
    accept: (x, z) => onLand(ctx, x, z),
  })
  if (spots.length === 0) return
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.27, 1, 7)
  trunkGeo.translate(0, 0.5, 0)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x9b8464, roughness: 0.92, metalness: 0 })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length)
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.25,
  })
  const crowns = new THREE.InstancedMesh(createPalmCrownGeometry(), crownMat, spots.length)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const top = new THREE.Vector3()
  const euler = new THREE.Euler()
  spots.forEach((sp, i) => {
    const baseY = ctx.terrainHeight(sp.x, sp.z)
    const height = 4.8 + rng() * 4.0
    const leanAmount = rng() * 0.16
    const leanDir = rng() * Math.PI * 2
    const rx = Math.sin(leanDir) * leanAmount
    const rz = Math.cos(leanDir) * leanAmount
    const yaw = rng() * Math.PI * 2
    const scale = 0.85 + rng() * 0.35
    dummy.position.set(sp.x, baseY, sp.z)
    dummy.rotation.set(rx, yaw, rz)
    dummy.scale.set(scale, height, scale)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    euler.set(rx, yaw, rz)
    top.set(0, height, 0).applyEuler(euler)
    dummy.position.set(sp.x + top.x, baseY + top.y - 0.1, sp.z + top.z)
    dummy.rotation.set(0, yaw + rng() * 0.8, 0)
    dummy.scale.setScalar(scale * (0.85 + rng() * 0.25))
    dummy.updateMatrix()
    crowns.setMatrixAt(i, dummy.matrix)
    color.setHSL(0.29 + rng() * 0.05, 0.42 + rng() * 0.14, 0.2 + rng() * 0.08)
    crowns.setColorAt(i, color)
  })
  trunks.castShadow = true
  trunks.receiveShadow = true
  crowns.castShadow = true
  crowns.receiveShadow = true
  trunks.instanceMatrix.needsUpdate = true
  crowns.instanceMatrix.needsUpdate = true
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
  trunks.computeBoundingSphere()
  crowns.computeBoundingSphere()
  ctx.group.add(trunks, crowns)
}

/** Instanced saguaro cacti plus low barrel cacti for the desert. */
export function buildCacti(ctx: SceneryContext, rng: Rng): void {
  const count = ctx.env.scenery.cacti
  if (count <= 0) return
  const spots = scatter(ctx, rng, {
    count,
    minTrackDist: 18,
    zoneMargin: 2,
    range: 130,
    accept: (x, z) => onLand(ctx, x, z),
  })
  if (spots.length === 0) return
  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0,
    envMapIntensity: 0.18,
  })
  const trunkGeo = new THREE.CylinderGeometry(0.82, 1.0, 1, 7)
  trunkGeo.translate(0, 0.5, 0)
  const trunks = new THREE.InstancedMesh(trunkGeo, cactusMat, spots.length)
  const armGeo = new THREE.CylinderGeometry(0.82, 1, 1, 6)
  armGeo.translate(0, 0.5, 0)
  const arms = new THREE.InstancedMesh(armGeo, cactusMat, spots.length * 2)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  let ai = 0
  spots.forEach((sp, i) => {
    const baseY = ctx.terrainHeight(sp.x, sp.z)
    const radius = 0.24 + rng() * 0.1
    const height = 2.2 + rng() * 2.8
    const yaw = rng() * Math.PI * 2
    dummy.position.set(sp.x, baseY - 0.08, sp.z)
    dummy.rotation.set(0, yaw, 0)
    dummy.scale.set(radius, height, radius)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    color.setHSL(0.29 + rng() * 0.04, 0.34 + rng() * 0.1, 0.23 + rng() * 0.06)
    trunks.setColorAt(i, color)
    const armCount = rng() < 0.72 ? 2 : 1
    for (let k = 0; k < armCount; k++) {
      const side = k === 0 ? 1 : -1
      const tilt = (0.72 + rng() * 0.28) * side
      const armLen = 0.85 + rng() * 0.75
      const armY = height * (0.42 + k * 0.1 + rng() * 0.06)
      const localX = -side * radius * 0.75
      const lx = localX * Math.cos(yaw)
      const lz = -localX * Math.sin(yaw)
      dummy.position.set(sp.x + lx, baseY + armY, sp.z + lz)
      dummy.rotation.set(0, yaw, tilt)
      dummy.scale.set(0.15, armLen, 0.15)
      dummy.updateMatrix()
      arms.setMatrixAt(ai, dummy.matrix)
      arms.setColorAt(ai, color)
      ai++
    }
  })
  arms.count = ai
  for (const m of [trunks, arms]) {
    m.castShadow = true
    m.receiveShadow = true
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
    ctx.group.add(m)
  }
  // Low round barrel cacti scattered between the tall ones.
  const barrelCount = Math.max(8, Math.round(spots.length * 0.4))
  const barrels = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6), cactusMat, barrelCount)
  for (let i = 0; i < barrelCount; i++) {
    const sp = spots[Math.floor(rng() * spots.length)]
    const x = sp.x + (rng() - 0.5) * 7
    const z = sp.z + (rng() - 0.5) * 7
    const y = ctx.terrainHeight(x, z)
    const s = 0.7 + rng() * 0.6
    dummy.position.set(x, y + 0.26 * s, z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(s, s * 0.9, s)
    dummy.updateMatrix()
    barrels.setMatrixAt(i, dummy.matrix)
    color.setHSL(0.3, 0.36, 0.24 + rng() * 0.06)
    barrels.setColorAt(i, color)
  }
  barrels.instanceMatrix.needsUpdate = true
  if (barrels.instanceColor) barrels.instanceColor.needsUpdate = true
  barrels.computeBoundingSphere()
  ctx.group.add(barrels)
}

/** Dry desert scrub, sage and grass tufts (instanced, no shadows). */
export function buildScrub(ctx: SceneryContext, rng: Rng): void {
  const count = ctx.env.scenery.scrub
  if (count <= 0) return
  const spots = scatter(ctx, rng, {
    count,
    minTrackDist: 16.2,
    range: 115,
    accept: (x, z) => onLand(ctx, x, z),
  })
  if (spots.length === 0) return
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.97,
    flatShading: true,
    envMapIntensity: 0.12,
  })
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.72, 0), mat, spots.length)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  spots.forEach((sp, i) => {
    const s = 0.55 + rng() * 1.0
    const y = ctx.terrainHeight(sp.x, sp.z)
    dummy.position.set(sp.x, y + 0.28 * s, sp.z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(s * (0.9 + rng() * 0.4), s * (0.5 + rng() * 0.25), s * (0.9 + rng() * 0.4))
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    color.setHSL(0.15 + rng() * 0.1, 0.26 + rng() * 0.14, 0.26 + rng() * 0.1)
    mesh.setColorAt(i, color)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  ctx.group.add(mesh)
}

/** Bright flowering shrubs for the tropical venue. */
export function buildFlowers(ctx: SceneryContext, rng: Rng): void {
  const count = ctx.env.scenery.flowers
  if (count <= 0) return
  const spots = scatter(ctx, rng, {
    count,
    minTrackDist: 16.8,
    range: 100,
    accept: (x, z) => onLand(ctx, x, z),
  })
  if (spots.length === 0) return
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    flatShading: true,
    envMapIntensity: 0.2,
    emissive: 0x221008,
    emissiveIntensity: 0.15,
  })
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.62, 0), mat, spots.length)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const palette = [0xff4f8a, 0xff7a3c, 0xffd24a, 0xf25a4a, 0xf7e6c8, 0xd954e6]
  spots.forEach((sp, i) => {
    const s = 0.8 + rng() * 0.9
    const y = ctx.terrainHeight(sp.x, sp.z)
    dummy.position.set(sp.x, y + 0.44 * s, sp.z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(s * 1.1, s * 0.75, s * 1.1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setHex(palette[Math.floor(rng() * palette.length)]))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  ctx.group.add(mesh)
}

// --------------------------------------------------------------------- rocks

interface RockOptions {
  count: number
  minTrackDist: number
  range: number
  size: [number, number]
  heightScale?: number
  colors: number[]
  groves?: boolean
  castShadow?: boolean
}

/** Instanced boulders and rock outcrops, partially sunk into the terrain. */
export function buildRockField(ctx: SceneryContext, rng: Rng, o: RockOptions): void {
  if (o.count <= 0) return
  const spots = scatter(ctx, rng, {
    count: o.count,
    minTrackDist: o.minTrackDist,
    zoneMargin: 1,
    range: o.range,
    groves: o.groves ?? false,
    accept: (x, z) => onLand(ctx, x, z),
  })
  if (spots.length === 0) return
  const rockTex = createRockTexture(ctx.anisotropy)
  rockTex.repeat.set(2, 2)
  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.16,
  })
  const half = Math.ceil(spots.length / 2)
  const geoA = new THREE.DodecahedronGeometry(1, 0)
  const geoB = new THREE.IcosahedronGeometry(1, 0)
  const meshA = new THREE.InstancedMesh(geoA, mat, half)
  const meshB = new THREE.InstancedMesh(geoB, mat, Math.max(1, spots.length - half))
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  let ia = 0
  let ib = 0
  spots.forEach((sp, i) => {
    const size = o.size[0] + rng() * (o.size[1] - o.size[0])
    const sy = size * (o.heightScale ?? 0.8) * (0.75 + rng() * 0.5)
    const y = ctx.terrainHeight(sp.x, sp.z)
    dummy.position.set(sp.x, y + sy * 0.24, sp.z)
    dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.4)
    dummy.scale.set(size * (0.8 + rng() * 0.5), sy, size * (0.8 + rng() * 0.5))
    dummy.updateMatrix()
    color.setHex(o.colors[Math.floor(rng() * o.colors.length)])
    const target = i < half ? meshA : meshB
    const index = i < half ? ia++ : ib++
    target.setMatrixAt(index, dummy.matrix)
    target.setColorAt(index, color)
  })
  meshB.count = ib
  for (const m of [meshA, meshB]) {
    m.castShadow = o.castShadow ?? true
    m.receiveShadow = true
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
    if (m.count > 0) ctx.group.add(m)
  }
}

/** Large flat-topped sandstone mesas for the desert horizon. */
export function buildMesas(ctx: SceneryContext, rng: Rng): void {
  const count = ctx.env.scenery.mesas
  if (count <= 0) return
  const c = center(ctx)
  const rockTex = createRockTexture(ctx.anisotropy)
  rockTex.repeat.set(3, 2)
  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0xffffff,
    roughness: 0.97,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.12,
  })
  const geo = new THREE.CylinderGeometry(0.86, 1.42, 1, 9, 3)
  geo.translate(0, 0.5, 0)
  const mesh = new THREE.InstancedMesh(geo, mat, count)
  const capGeo = new THREE.CylinderGeometry(0.7, 0.88, 1, 8, 1)
  capGeo.translate(0, 0.5, 0)
  const caps = new THREE.InstancedMesh(capGeo, mat, count)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const colors = [0xb5673f, 0xc07a4c, 0xa85c3a, 0xca8a5a, 0x9d5a3e]
  const placed: Point2[] = []
  let attempts = 0
  let i = 0
  while (i < count && attempts < count * 40) {
    attempts++
    const a = rng() * Math.PI * 2
    const radius = 178 + rng() * 270
    const x = c.x + Math.sin(a) * radius
    const z = c.z + Math.cos(a) * radius
    if (!ctx.canPlace(x, z, 60, 20)) continue
    let tooClose = false
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < 55) tooClose = true
    if (tooClose) continue
    placed.push({ x, z })
    const w = 13 + rng() * 20
    const h = 11 + rng() * 22
    const baseY = ctx.terrainHeight(x, z) - 1
    dummy.position.set(x, baseY, z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(w, h, w * (0.65 + rng() * 0.45))
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setHex(colors[i % colors.length]))
    // Paler caprock slab.
    dummy.position.set(x, baseY + h * 0.9, z)
    dummy.scale.set(w * 0.72, h * 0.16, w * 0.72 * (0.65 + rng() * 0.3))
    dummy.updateMatrix()
    caps.setMatrixAt(i, dummy.matrix)
    caps.setColorAt(i, color.setHex(0xd49a6a))
    i++
  }
  mesh.count = i
  caps.count = i
  for (const m of [mesh, caps]) {
    m.receiveShadow = true
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
    if (m.count > 0) ctx.group.add(m)
  }
}

/** Rock cliffs and sea stacks along the coastline. */
export function buildCoastCliffs(ctx: SceneryContext, rng: Rng): void {
  const sea = ctx.env.terrain.sea
  if (!sea) return
  const c = center(ctx)
  const dir = new THREE.Vector2(sea.direction[0], sea.direction[1]).normalize()
  const perp = new THREE.Vector2(-dir.y, dir.x)
  const rockTex = createRockTexture(ctx.anisotropy)
  rockTex.repeat.set(2, 2)
  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0xffffff,
    roughness: 0.97,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.14,
  })
  const geoA = new THREE.DodecahedronGeometry(1, 0)
  const geoB = new THREE.IcosahedronGeometry(1, 1)
  const coastalColors = ctx.env.id === 'tropical' ? [0x5d6a58, 0x6b7562, 0x4e5c50] : [0x6c7168, 0x7c7e72, 0x5b605c, 0x878373]
  const placements: Array<{ x: number; z: number; y: number; sx: number; sy: number; sz: number; ry: number }> = []
  // Cliff chunks along the shoreline, both above and just below the edge.
  let attempts = 0
  while (placements.length < 48 && attempts < 400) {
    attempts++
    const side = (rng() - 0.5) * 620
    const along = ctx.seaStart - 5 + rng() * 22
    const x = c.x + dir.x * along + perp.x * side
    const z = c.z + dir.y * along + perp.y * side
    if (!ctx.canPlace(x, z, 34, 5)) continue
    const y = ctx.terrainHeight(x, z)
    const s = 1.8 + rng() * 4.2
    const sy = s * (0.5 + rng() * 0.55)
    placements.push({
      x,
      z,
      y: Math.max(y, sea.level - 1.2) + sy * 0.2,
      sx: s * (1.0 + rng() * 0.7),
      sy,
      sz: s * (1.0 + rng() * 0.7),
      ry: rng() * Math.PI * 2,
    })
  }
  // Broad sea stacks standing in open water.
  for (let i = 0; i < 8; i++) {
    const side = (rng() - 0.5) * 420
    const along = ctx.seaStart + 36 + rng() * 150
    const x = c.x + dir.x * along + perp.x * side
    const z = c.z + dir.y * along + perp.y * side
    const w = 5 + rng() * 6
    const sy = 4 + rng() * 5.5
    placements.push({
      x,
      z,
      y: sea.level + sy * 0.35,
      sx: w,
      sy,
      sz: w * (0.8 + rng() * 0.45),
      ry: rng() * Math.PI * 2,
    })
  }
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const split = Math.ceil(placements.length / 2)
  const meshA = new THREE.InstancedMesh(geoA, mat, split)
  const meshB = new THREE.InstancedMesh(geoB, mat, placements.length - split)
  let ia = 0
  let ib = 0
  placements.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z)
    dummy.rotation.set(0, p.ry, 0)
    dummy.scale.set(p.sx, p.sy, p.sz)
    dummy.updateMatrix()
    color.setHex(coastalColors[Math.floor(rng() * coastalColors.length)])
    if (i < split) {
      meshA.setMatrixAt(ia, dummy.matrix)
      meshA.setColorAt(ia++, color)
    } else {
      meshB.setMatrixAt(ib, dummy.matrix)
      meshB.setColorAt(ib++, color)
    }
  })
  for (const m of [meshA, meshB]) {
    m.receiveShadow = true
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
    ctx.group.add(m)
  }
}

// ---------------------------------------------------------------------- city

interface Building {
  x: number
  z: number
  w: number
  d: number
  h: number
  near: boolean
  tint: number
}

/** Night city: instanced lit towers, far skyline, neon signs and roof beacons. */
export function buildCity(
  ctx: SceneryContext,
  rng: Rng,
): { update: (dt: number) => void; applyClimate: (frame: ClimateFrame) => void } {
  const { data } = ctx
  const n = data.count
  const c = center(ctx)
  const nearCount = ctx.env.scenery.buildingsNear
  const farCount = ctx.env.scenery.buildingsFar
  const tints = [0xffffff, 0xc9d9ff, 0xffd0ea, 0xc9fff4, 0xffe2bd, 0xd7c8ff]
  const placed: Building[] = []
  const fits = (x: number, z: number, r: number): boolean => {
    for (const b of placed) {
      const br = Math.hypot(b.w, b.d) * 0.5
      if (Math.hypot(b.x - x, b.z - z) < (r + br) * 1.02) return false
    }
    return true
  }

  // Mid-rise blocks hugging the circuit.
  let attempts = 0
  while (placed.length < nearCount && attempts < nearCount * 90) {
    attempts++
    const idx = Math.floor(rng() * n)
    const side = rng() < 0.5 ? 1 : -1
    const off = ctx.wallOffset(idx, side) + 21 + rng() * 46
    const p = data.point(idx, side * off, 0, new THREE.Vector3())
    const tangent = data.tangents[idx]
    const x = p.x + tangent.x * (rng() - 0.5) * 12 + (rng() - 0.5) * 5
    const z = p.z + tangent.z * (rng() - 0.5) * 12 + (rng() - 0.5) * 5
    const w = (rng() < 0.5 ? 9 : 12) + rng() * 9
    const d = (rng() < 0.5 ? 9 : 12) + rng() * 9
    const radius = Math.hypot(w, d) * 0.5
    if (!ctx.canPlace(x, z, radius + 15, radius + 2)) continue
    if (!fits(x, z, radius)) continue
    const h = 17 + Math.pow(rng(), 1.55) * 46
    placed.push({ x, z, w, d, h, near: true, tint: tints[Math.floor(rng() * tints.length)] })
  }

  // Towering skyline ring outside the venue.
  const farStart = placed.length
  attempts = 0
  while (placed.length - farStart < farCount && attempts < farCount * 40) {
    attempts++
    const a = rng() * Math.PI * 2
    const radius = 238 + Math.pow(rng(), 0.85) * 360
    const x = c.x + Math.sin(a) * radius
    const z = c.z + Math.cos(a) * radius
    const w = 18 + rng() * 24
    const d = 18 + rng() * 24
    const foot = Math.hypot(w, d) * 0.5
    if (!ctx.canPlace(x, z, foot + 46, 4)) continue
    if (!fits(x, z, foot * 0.72)) continue
    const h = 42 + Math.pow(rng(), 1.3) * 132
    placed.push({ x, z, w, d, h, near: false, tint: tints[Math.floor(rng() * tints.length)] })
  }

  const facadeTex = createFacadeTextures(ctx.anisotropy)
  const facadeMat = new THREE.MeshStandardMaterial({
    map: facadeTex.day,
    emissive: 0xffffff,
    emissiveMap: facadeTex.day,
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.35,
    envMapIntensity: 0.7,
  })
  const boxGeo = new THREE.BoxGeometry(1, 1, 1)
  boxGeo.translate(0, 0.5, 0)
  const buckets: Building[][] = [[], [], []]
  for (const b of placed) {
    const bi = b.h < 28 ? 0 : b.h < 58 ? 1 : 2
    buckets[bi].push(b)
  }
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  for (const list of buckets) {
    if (list.length === 0) continue
    const mesh = new THREE.InstancedMesh(boxGeo, facadeMat, list.length)
    list.forEach((b, i) => {
      dummy.position.set(b.x, -0.05, b.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(b.w, b.h, b.d)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, color.setHex(b.tint))
    })
    mesh.receiveShadow = true
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    ctx.group.add(mesh)
  }

  // Rooftop antennas and red aircraft beacons on the skyline.
  const tall = placed.filter((b) => !b.near && b.h > 92).slice(0, 34)
  let beaconMat: THREE.MeshStandardMaterial | null = null
  if (tall.length > 0) {
    const mastGeo = new THREE.CylinderGeometry(0.12, 0.28, 1, 5)
    mastGeo.translate(0, 0.5, 0)
    const masts = new THREE.InstancedMesh(
      mastGeo,
      new THREE.MeshStandardMaterial({ color: 0x3c4460, roughness: 0.5, metalness: 0.5 }),
      tall.length,
    )
    beaconMat = new THREE.MeshStandardMaterial({
      color: 0x2a0202,
      emissive: 0xff3524,
      emissiveIntensity: 5.5,
      roughness: 0.4,
    })
    const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 7, 5), beaconMat, tall.length)
    tall.forEach((b, i) => {
      const mh = 5 + rng() * 12
      dummy.position.set(b.x, b.h - 0.05, b.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, mh, 1)
      dummy.updateMatrix()
      masts.setMatrixAt(i, dummy.matrix)
      dummy.position.set(b.x, b.h + mh, b.z)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      beacons.setMatrixAt(i, dummy.matrix)
    })
    for (const m of [masts, beacons]) {
      m.instanceMatrix.needsUpdate = true
      m.computeBoundingSphere()
      ctx.group.add(m)
    }
  }

  // Merged neon sign atlas panels on near and tall far towers.
  const atlas = createNeonAtlas(ctx.anisotropy)
  const signMat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissiveMap: atlas.map,
    emissive: 0xffffff,
    emissiveIntensity: 1.9,
    roughness: 0.38,
    metalness: 0.05,
    side: THREE.DoubleSide,
  })
  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const right = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const target = new THREE.Vector3()
  let signCount = 0
  const addSign = (b: Building, towardX: number, towardZ: number, width: number, height: number, row: number, brand: number): void => {
    dir.set(towardX - b.x, 0, towardZ - b.z)
    if (dir.lengthSq() < 1) return
    dir.normalize()
    const faceDist = (Math.abs(dir.x) * b.w + Math.abs(dir.z) * b.d) * 0.5 + 0.35
    target.set(b.x + dir.x * faceDist, Math.max(6, Math.min(b.h * 0.55, (row + 1) * height + 3 + row * 2)), b.z + dir.z * faceDist)
    // Keep the panel inside the tower silhouette.
    if (Math.abs(dir.x) * (b.w / 2) < width / 2 && Math.abs(dir.z) * (b.d / 2) < width / 2) {
      // Narrow tower: reduce width to match the facing side.
      width = Math.max(4.5, Math.min(width, Math.abs(dir.x) > Math.abs(dir.z) ? b.d * 0.86 : b.w * 0.86))
      height = width / 4
    }
    right.crossVectors(UP, dir).normalize()
    const [u0, v0, u1, v1] = atlas.uv(brand)
    const base = pos.length / 3
    const corners: Array<[number, number, number, number]> = [
      [-1, -1, u0, v0],
      [1, -1, u1, v0],
      [1, 1, u1, v1],
      [-1, 1, u0, v1],
    ]
    for (const [sx, sy, u, v] of corners) {
      const x = target.x + right.x * ((sx * width) / 2)
      const y = target.y + (sy * height) / 2
      const z = target.z + right.z * ((sx * width) / 2)
      pos.push(x, y, z)
      uv.push(u, v)
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
    signCount++
  }
  const near = placed.filter((b) => b.near)
  const nearShuffled = near.slice().sort(() => rng() - 0.5).slice(0, 16)
  nearShuffled.forEach((b, i) => {
    const ti = data.nearestIndex(b.x, b.z)
    const tp = data.points[ti]
    const width = Math.min(Math.max(6.5, Math.min(b.w, b.d) * 0.82), 12.5)
    addSign(b, tp.x, tp.z, width, width / 4, 0, i % 8)
    if (b.h > 34 && i < 6) addSign(b, tp.x, tp.z, width * 0.8, (width * 0.8) / 4, 1, (i + 4) % 8)
  })
  placed
    .filter((b) => !b.near && b.h > 76)
    .sort((a, b) => b.h - a.h)
    .slice(0, 11)
    .forEach((b, i) => {
      const width = Math.min(22, Math.max(11, Math.min(b.w, b.d) * 0.62))
      addSign(b, c.x, c.z, width, width / 4, 0, (i + 2) % 8)
    })
  if (signCount > 0) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(index)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, signMat)
    ctx.group.add(mesh)
  }

  let time = 0
  let signGlow = 1
  const applyClimate = (frame: ClimateFrame): void => {
    // Lights rises at night, at sunset and in heavy rain. Windows and neon dim by day.
    const glow = clamp(frame.lights, 0, 1)
    const map = glow >= 0.5 ? facadeTex.night : facadeTex.day
    if (facadeMat.map !== map) {
      facadeMat.map = map
      facadeMat.emissiveMap = map
      facadeMat.needsUpdate = true
    }
    facadeMat.emissiveIntensity = 1.55 * glow
    if (beaconMat) beaconMat.emissiveIntensity = 0.35 + 5.15 * glow
    const signLevel = 0.2 + 0.8 * glow
    signMat.color.setScalar(signLevel)
    signGlow = 0.25 + 0.75 * glow
    signMat.emissiveIntensity = (1.82 + 0.13 * Math.sin(time * 2.4) + 0.05 * Math.sin(time * 9.7)) * signGlow
  }
  return {
    update(dt: number) {
      time += Math.min(dt, 0.05)
      const pulse = 1.82 + 0.13 * Math.sin(time * 2.4) + 0.05 * Math.sin(time * 9.7)
      signMat.emissiveIntensity = pulse * signGlow
    },
    applyClimate,
  }
}

// ------------------------------------------------------------------- tunnels

/** Stone portal gateways with short lit tunnel sections for the mountain pass. */
export function buildTunnels(ctx: SceneryContext): void {
  const { data, anisotropy, env } = ctx
  const sites = data.tunnelIndices.slice(0, env.scenery.tunnels).map((idx) => ({
    idx,
    label: `TUNNEL • SECTOR ${String(Math.floor((idx / data.count) * 12) + 1).padStart(2, '0')}`,
  }))
  if (sites.length === 0) return
  const rockTex = createRockTexture(anisotropy)
  rockTex.repeat.set(2, 2)
  const stone = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: env.materials.concrete,
    roughness: 0.94,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.18,
  })
  const darkStone = new THREE.MeshStandardMaterial({
    color: env.materials.dark,
    roughness: 0.86,
    metalness: 0.05,
    envMapIntensity: 0.2,
  })
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff2d2,
    emissive: 0xffdfa4,
    emissiveIntensity: 3.0,
    roughness: 0.4,
  })
  const L = TUNNEL_LENGTH
  for (let si = 0; si < sites.length; si++) {
    const site = sites[si]
    const idx = site.idx
    const framePos = data.points[idx]
    const l = data.lefts[idx]
    const t = data.tangents[idx]
    const group = new THREE.Group()
    group.position.copy(framePos)
    group.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(l, UP.clone(), t),
    )
    const add = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = false): void => {
      const mesh = new THREE.Mesh(UNIT_BOX, mat)
      mesh.position.set(x, y, z)
      mesh.scale.set(w, h, d)
      mesh.castShadow = cast
      mesh.receiveShadow = true
      group.add(mesh)
    }
    const xL = ctx.wallOffset(idx, 1) + 1.55
    const xR = -(ctx.wallOffset(idx, -1) + 1.55)
    const outerL = xL + 1.25
    const outerR = xR - 1.25
    const roofW = outerL - outerR
    // Side walls and roof (no shadows so the road keeps its daylight).
    for (const sx of [xL, xR]) add(darkStone, 2.1, 6.6, L, sx, 3.3, 0)
    add(darkStone, roofW, 0.55, L + 0.6, (xL + xR) / 2, 6.85, 0)
    // Portal arches at both ends with stepped lintels.
    for (const zEnd of [-L / 2 - 0.4, L / 2 + 0.4]) {
      for (const sx of [xL + 0.15, xR - 0.15]) {
        add(stone, 3.3, 7.4, 2.0, sx, 3.7, zEnd, true)
        add(stone, 2.4, 1.2, 2.1, sx * 0.96, 8.2, zEnd, true)
      }
      const lintelW = outerL - outerR + 2.0
      add(stone, lintelW, 1.7, 2.2, (xL + xR) / 2, 7.65, zEnd, true)
      add(stone, lintelW - 3.2, 1.2, 1.9, (xL + xR) / 2, 8.95, zEnd, true)
      add(ctx.orangeMat, 3.2, 0.44, 2.34, (xL + xR) / 2, 8.95, zEnd, false)
    }
    // Ceiling strip lights and side marker lights.
    const lights = 5
    for (let k = 0; k < lights; k++) {
      const z = -L / 2 + 1.9 + (k * (L - 3.8)) / (lights - 1)
      add(lampMat, 3.2, 0.07, 0.34, (xL + xR) / 2, 6.53, z)
    }
    for (const sx of [xL - 0.96, xR + 0.96]) add(lampMat, 0.07, 0.1, L - 2.6, sx, 4.4, 0)
    // Name board above the approach portal (local -Z faces approaching cars).
    const signTex = createSignTexture(anisotropy, 'MOUNTAIN PASS', site.label, {
      bg: '#13201c',
      bg2: '#0a1210',
      fg: '#f1ead9',
      accent: '#ffb257',
      width: 1024,
      height: 160,
    })
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 1.25),
      new THREE.MeshStandardMaterial({
        map: signTex,
        roughness: 0.5,
        metalness: 0.1,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.45,
      }),
    )
    sign.position.set((xL + xR) / 2, 7.7, -L / 2 - 1.55)
    sign.rotation.y = Math.PI
    group.add(sign)
    ctx.group.add(group)
    ctx.addNoTreeZone(framePos.x, framePos.z, 15)
  }
}
