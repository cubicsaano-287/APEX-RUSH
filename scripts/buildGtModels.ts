// Build the A-tier GT (Aurelia RS) and S-tier GT (Sovereign S) GLB models from the
// supplied Solid Edge STL files.
//
//   bun scripts/buildGtModels.ts --a <A-tier-gt.stl> --s <S-tier-gt.stl> [--art <dir>] [--out <dir>]
//
// What it does
// - Converts STL (X length with the NOSE at -X, Y lateral, Z up, metres*4) to the game's
//   car space: +Z forward, +Y up, +X left. The previous files had +X rear mapped to +Z,
//   which made the car face backwards; here z = -x_stl fixes the orientation.
// - Splits the four wheel clusters from the body and writes them as wheel_0..wheel_3
//   (FL, FR, RL, RR), each split into a rubber "tire" material and a re-colourable "rim"
//   material (rim follows the garage wheel style).
// - Keeps the body as a single "paint" mesh (garage paint) and adds a thin "livery"
//   overlay (same triangles lifted 2.5 mm along the normal) mapped with five box-projected
//   views (left, right, top, front, rear). The PNG livery artwork lives in --art as
//   livery-left.png etc.; white/opaque parts become vinyl graphics, transparent parts
//   show the paint underneath. No labels are exported when the PNGs are missing.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'

// ---------------------------------------------------------------- arguments
const args = process.argv.slice(2)
function arg(name: string): string | undefined {
  const i = args.indexOf('--' + name)
  return i >= 0 ? args[i + 1] : undefined
}
const OUT_DIR = arg('out') ?? 'C:/Users/cubicsaano7832/Desktop/APEX-RUSH/public/models/cars'
const ART_DIR = arg('art')
const EPS = 0.012 // model units (STL units are ~4x the real car); ~3 mm after the game warp

const BOUNDS = { xMin: -4.5, xMax: 4.5, yMin: 0, yMax: 4.6, zMin: -9.5, zMax: 9.6 }
const VIEW_SIZE: Record<View, [number, number]> = {
  left: [2048, 512],
  right: [2048, 512],
  top: [2048, 960],
  front: [1024, 520],
  rear: [1024, 520],
}
type View = 'left' | 'right' | 'top' | 'front' | 'rear'
const VIEWS: View[] = ['left', 'right', 'top', 'front', 'rear']

// STL (x, y, z) -> car space (x = left, y = up, z = forward). Nose is at x_stl = min.
const toCar = (x: number, y: number, z: number): [number, number, number] => [y, z, -x]

// UV for a car-space point on a given view. glTF/three texture origin: top-left.
function viewUv(view: View, x: number, y: number, z: number): [number, number] {
  const { xMin, xMax, yMin, yMax, zMin, zMax } = BOUNDS
  switch (view) {
    case 'left':
      return [(z - zMin) / (zMax - zMin), 1 - (y - yMin) / (yMax - yMin)]
    case 'right':
      return [(zMax - z) / (zMax - zMin), 1 - (y - yMin) / (yMax - yMin)]
    case 'top':
      return [(z - zMin) / (zMax - zMin), 1 - (x - xMin) / (xMax - xMin)]
    case 'front':
      return [(x - xMin) / (xMax - xMin), 1 - (y - yMin) / (yMax - yMin)]
    case 'rear':
      return [(xMax - x) / (xMax - xMin), 1 - (y - yMin) / (yMax - yMin)]
  }
}

// ---------------------------------------------------------------- STL input
interface RawTri { p: [number, number, number][]; n: [number, number, number] }

function loadStl(path: string): RawTri[] {
  const buf = readFileSync(path)
  const count = buf.readUInt32LE(80)
  const out: RawTri[] = []
  for (let i = 0; i < count; i++) {
    const o = 84 + i * 50
    let nx = buf.readFloatLE(o + 12 + 9), ny = buf.readFloatLE(o + 12 + 10), nz = buf.readFloatLE(o + 12 + 11)
    // convert the facet normal to car space as well (x = y, y = z, z = -x)
    const n: [number, number, number] = [-ny, -nz, nx]
    const p: [number, number, number][] = []
    for (let k of [0, 2, 1]) {
      // The STL triangles are wound clockwise (signed volume is negative), so the
      // winding is reversed here to make the face normals point outwards.
      const s = o + 12 + k * 12
      p.push(toCar(buf.readFloatLE(s), buf.readFloatLE(s + 4), buf.readFloatLE(s + 8)))
    }
    void nx; void ny; void nz
    out.push({ p, n })
  }
  return out
}

// ---------------------------------------------------------------- geometry helpers
const vkey = (p: [number, number, number]) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`

function faceNormal(p: [number, number, number][]): [number, number, number] {
  const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2]
  const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2]
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
  const l = Math.hypot(nx, ny, nz) || 1
  return [nx / l, ny / l, nz / l]
}

/** Weld vertices, find connected components (triangles sharing a welded vertex). */
function components(tris: RawTri[]): { triIndex: number[]; tris: RawTri[] }[] {
  const ids = new Map<string, number>()
  const parent: number[] = []
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  const tv: number[][] = []
  for (const t of tris) {
    const v = t.p.map((p) => {
      const k = vkey(p)
      let id = ids.get(k)
      if (id === undefined) { id = parent.length; ids.set(k, id); parent.push(id) }
      return id
    })
    tv.push(v)
    for (let k = 1; k < 3; k++) { const a = find(v[0]), b = find(v[k]); if (a !== b) parent[a] = b }
  }
  const map = new Map<number, number[]>()
  tv.forEach((v, i) => {
    const r = find(v[0])
    const arr = map.get(r) ?? map.set(r, []).get(r)!
    arr.push(i)
  })
  return [...map.values()].map((triIndex) => ({ triIndex, tris: triIndex.map((i) => tris[i]) })).sort((a, b) => b.triIndex.length - a.triIndex.length)
}

function bbox(tris: RawTri[]): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const t of tris) for (const p of t.p) for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], p[a]); max[a] = Math.max(max[a], p[a])
  }
  return { min, max }
}

/**
 * Crease-aware smooth normals: a vertex is shared by faces until their normals differ
 * by more than 42 degrees. Returns one position/normal per (vertex, normal group).
 */
class MeshBuilder {
  positions: number[] = []
  normals: number[] = []
  uvs: number[] | null = null
  indices: number[] = []
  private lookup = new Map<string, number>()
  private count = 0

  addTriangle(p: [number, number, number][], n: [number, number, number][], uv?: [number, number][], offset = 0): void {
    for (let k = 0; k < 3; k++) {
      const pos = p[k]
      const nrm = n[k]
      const q = (v: number) => Math.round(v * 10) // quantise the normal so faces in one smooth group share a vertex
      const key = `${vkey(pos)}|${q(nrm[0])},${q(nrm[1])},${q(nrm[2])}`
      let idx = this.lookup.get(key)
      if (idx === undefined) {
        idx = this.count++
        this.lookup.set(key, idx)
        this.positions.push(pos[0], pos[1] + 0, pos[2])
        this.normals.push(nrm[0], nrm[1], nrm[2])
        if (this.uvs) this.uvs.push(uv![k][0], uv![k][1])
      }
      this.indices.push(idx)
    }
  }
}

/**
 * Low-poly family look: flat face normals (one normal per triangle, no smoothing).
 * The vertex positions do not change; only the shading becomes faceted, like the
 * Poly Molly palette cars.
 */
function flatNormals(tris: RawTri[]): [number, number, number][][] {
  return tris.map((t) => {
    const n = faceNormal(t.p)
    return [n, n, n]
  })
}

/** Per-corner normals: area-weighted average of adjacent faces that are within 42 degrees. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function smoothNormals(tris: RawTri[]): [number, number, number][][] {
  interface Face { n: [number, number, number]; area: number; w: string[] }
  const faces: Face[] = tris.map((t) => {
    const n = faceNormal(t.p)
    const ax = t.p[1][0] - t.p[0][0], ay = t.p[1][1] - t.p[0][1], az = t.p[1][2] - t.p[0][2]
    const bx = t.p[2][0] - t.p[0][0], by = t.p[2][1] - t.p[0][1], bz = t.p[2][2] - t.p[0][2]
    const area = 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)
    return { n, area, w: t.p.map(vkey) }
  })
  const byVertex = new Map<string, number[]>()
  faces.forEach((f, i) => {
    for (const w of f.w) {
      const arr = byVertex.get(w) ?? byVertex.set(w, []).get(w)!
      if (!arr.includes(i)) arr.push(i)
    }
  })
  const COS = Math.cos((42 * Math.PI) / 180)
  const e1: [number, number, number] = [1, 0, 0]
  const e2: [number, number, number] = [0, 1, 0]
  return tris.map((t) =>
    t.p.map((p, k) => {
      const fn = faces[faces.indexOf(faces[0])].n // placeholder (replaced below)
      void fn
      const own = faceNormal(t.p)
      let nx = 0, ny = 0, nz = 0
      for (const fi of byVertex.get(t.p.map(vkey)[k])!) {
        const f = faces[fi]
        if (f.n[0] * own[0] + f.n[1] * own[1] + f.n[2] * own[2] >= COS) {
          nx += f.n[0] * f.area; ny += f.n[1] * f.area; nz += f.n[2] * f.area
        }
      }
      const l = Math.hypot(nx, ny, nz)
      if (l < 1e-9) return own
      return [nx / l, ny / l, nz / l]
    }),
  )
  void e1; void e2
}

// ---------------------------------------------------------------- GLB writer
interface Prim { mat: string; positions: Float32Array; normals: Float32Array; indices: Uint32Array; uvs?: Float32Array }

interface GlbInput {
  body: Prim[]
  wheels: { name: string; centre: [number, number, number]; prims: Prim[] }[]
  paintParams: { metal: number; rough: number; clearcoat: number; clearcoatRough: number }
  liveryTextures: Partial<Record<View, Uint8Array>>
}

function writeGlb(path: string, input: GlbInput, generator: string): void {
  const chunks: Uint8Array[] = []
  let byteLength = 0
  const bufferViews: any[] = []
  const accessors: any[] = []
  const pad4 = () => {
    const rem = byteLength % 4
    if (rem) { const p = new Uint8Array(4 - rem); chunks.push(p); byteLength += p.length }
  }
  const addView = (arr: Uint8Array, target?: number): number => {
    pad4()
    const copy = new Uint8Array(arr.length)
    copy.set(arr)
    chunks.push(copy)
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: copy.length, ...(target ? { target } : {}) })
    byteLength += copy.length
    return bufferViews.length - 1
  }
  const addFloatAccessor = (arr: Float32Array, type: 'VEC3' | 'VEC2', target: number, minmax = false): number => {
    const idx = accessors.length
    const acc: any = { bufferView: addView(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), target), componentType: 5126, count: arr.length / (type === 'VEC3' ? 3 : 2), type }
    if (minmax) {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], arr[i + k]); mx[k] = Math.max(mx[k], arr[i + k]) }
      acc.min = mn; acc.max = mx
    }
    accessors.push(acc)
    return idx
  }
  const addIndexAccessor = (arr: Uint32Array): number => {
    const idx = accessors.length
    const use32 = arr.length > 0 && Math.max(...arr) > 65535
    // keep Uint32 for simplicity (well supported)
    void use32
    accessors.push({ bufferView: addView(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), 34963), componentType: 5125, count: arr.length, type: 'SCALAR' })
    return idx
  }

  // images / textures / materials
  const images: any[] = []
  const textures: any[] = []
  const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }]
  const textureIndex: Partial<Record<View, number>> = {}
  for (const v of VIEWS) {
    const png = input.liveryTextures[v]
    if (!png) continue
    const image = images.length
    images.push({ bufferView: addView(png), mimeType: 'image/png' })
    textureIndex[v] = textures.length
    textures.push({ sampler: 0, source: image })
  }

  const materials: any[] = []
  const matIndex = new Map<string, number>()
  const addMaterial = (name: string, def: any) => { matIndex.set(name, materials.length); materials.push({ name, ...def }) }
  addMaterial('paint', {
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: input.paintParams.metal, roughnessFactor: input.paintParams.rough },
    doubleSided: true,
    extensions: { KHR_materials_clearcoat: { clearcoatFactor: input.paintParams.clearcoat, clearcoatRoughnessFactor: input.paintParams.clearcoatRough } },
  })
  addMaterial('tire', {
    pbrMetallicRoughness: { baseColorFactor: [0.006, 0.006, 0.007, 1], metallicFactor: 0.0, roughnessFactor: 0.92 },
    doubleSided: true,
  })
  addMaterial('rim', {
    pbrMetallicRoughness: { baseColorFactor: [0.72, 0.73, 0.75, 1], metallicFactor: 1.0, roughnessFactor: 0.26 },
  })
  for (const v of VIEWS) {
    if (textureIndex[v] === undefined) continue
    addMaterial(`livery_${v}`, {
      // Vinyl wrap: fairly metallic so the very bright showroom light does not
      // wash the graphic colours out (the same trick as the paint material).
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: textureIndex[v] }, metallicFactor: 0.5, roughnessFactor: 0.3 },
      alphaMode: 'MASK',
      alphaCutoff: 0.5,
      doubleSided: true,
      extensions: { KHR_materials_clearcoat: { clearcoatFactor: 0.6, clearcoatRoughnessFactor: 0.1 } },
    })
  }

  const meshes: any[] = []
  const nodes: any[] = []
  const rootChildren: number[] = []
  const addPrim = (prim: Prim): any => {
    const attributes: any = {
      POSITION: addFloatAccessor(prim.positions, 'VEC3', 34962, true),
      NORMAL: addFloatAccessor(prim.normals, 'VEC3', 34962),
    }
    if (prim.uvs) attributes.TEXCOORD_0 = addFloatAccessor(prim.uvs, 'VEC2', 34962)
    return { attributes, indices: addIndexAccessor(prim.indices), material: matIndex.get(prim.mat), mode: 4 }
  }
  // body
  meshes.push({ name: 'body', primitives: input.body.map(addPrim) })
  nodes.push({ name: 'body', mesh: 0 })
  rootChildren.push(nodes.length - 1)
  // wheels
  for (const w of input.wheels) {
    meshes.push({ name: w.name, primitives: w.prims.map(addPrim) })
    nodes.push({ name: w.name, mesh: meshes.length - 1, translation: w.centre })
    rootChildren.push(nodes.length - 1)
  }
  nodes.push({ name: 'car', children: rootChildren })
  const sceneRoot = nodes.length - 1

  pad4()
  const bin = new Uint8Array(byteLength)
  let off = 0
  for (const c of chunks) { bin.set(c, off); off += c.length }

  const extUsed = ['KHR_materials_clearcoat']
  const gltf: any = {
    asset: { version: '2.0', generator },
    scene: 0,
    scenes: [{ name: 'car', nodes: [sceneRoot] }],
    nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength }],
    extensionsUsed: extUsed,
  }
  if (images.length) { gltf.images = images; gltf.textures = textures; gltf.samplers = samplers }
  let jsonText = JSON.stringify(gltf)
  while (jsonText.length % 4 !== 0) jsonText += ' '
  const jb = new TextEncoder().encode(jsonText)
  const total = 12 + 8 + jb.length + 8 + bin.length
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true)
  dv.setUint32(12, jb.length, true); dv.setUint32(16, 0x4e4f534a, true)
  out.set(jb, 20)
  let p = 20 + jb.length
  dv.setUint32(p, bin.length, true); dv.setUint32(p + 4, 0x004e4942, true)
  out.set(bin, p + 8)
  writeFileSync(path, out)
  const tris = gltf.meshes.reduce((s: number, m: any) => s + m.primitives.reduce((q: number, pr: any) => q + accessors[pr.indices].count / 3, 0), 0)
  console.log(`  wrote ${path.slice(path.lastIndexOf('/') + 1)}: ${(total / 1024).toFixed(0)} kB, ${tris} tris, materials: ${materials.map((m) => m.name).join(', ')}`)
}

// ---------------------------------------------------------------- build one car
interface CarSpec {
  name: string
  stl: string
  out: string
  paintParams: GlbInput['paintParams']
}

function buildCar(spec: CarSpec): void {
  console.log(`\n${spec.name}`)
  const tris = loadStl(spec.stl)
  const comps = components(tris)
  // Wheel clusters: bbox about 1.3 x 2.55 x 2.55.
  const wheelComps: { comp: (typeof comps)[number]; centre: [number, number, number]; radius: number; halfWidth: number }[] = []
  const bodyTris: RawTri[] = []
  for (const c of comps) {
    const bb = bbox(c.tris)
    const dx = bb.max[0] - bb.min[0], dy = bb.max[1] - bb.min[1], dz = bb.max[2] - bb.min[2]
    if (c.tris.length > 500 && c.tris.length < 4000 && Math.abs(dx - dy * 0.5) < 0.3 && Math.abs(dy - dz) < 0.2) {
      wheelComps.push({
        comp: c,
        centre: [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, (bb.min[2] + bb.max[2]) / 2],
        radius: dy / 2,
        halfWidth: dx / 2,
      })
    } else {
      bodyTris.push(...c.tris)
    }
  }
  if (wheelComps.length !== 4) throw new Error(`${spec.name}: expected 4 wheel clusters, found ${wheelComps.length}`)
  // Name corners by the physics convention: index 0..3 = FL, FR, RL, RR (front z > 0, left x < 0).
  const names = ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3']
  wheelComps.sort((a, b) => {
    const ai = (a.centre[2] > 0 ? 0 : 2) + (a.centre[0] < 0 ? 0 : 1)
    const bi = (b.centre[2] > 0 ? 0 : 2) + (b.centre[0] < 0 ? 0 : 1)
    return ai - bi
  })

  // ---- body
  const bodyN = flatNormals(bodyTris)
  const paint = new MeshBuilder()
  bodyTris.forEach((t, i) => paint.addTriangle(t.p, bodyN[i]))

  const liveryTextures: Partial<Record<View, Uint8Array>> = {}
  for (const v of VIEWS) {
    if (!ART_DIR) continue
    const f = `${ART_DIR}/livery-${v}.png`
    if (existsSync(f)) liveryTextures[v] = new Uint8Array(readFileSync(f))
  }
  const haveArt = VIEWS.some((v) => liveryTextures[v] !== undefined)

  const bodyPrims: Prim[] = [{
    mat: 'paint',
    positions: new Float32Array(paint.positions),
    normals: new Float32Array(paint.normals),
    indices: new Uint32Array(paint.indices),
  }]

  if (haveArt) {
    // Livery overlay: same triangles lifted a little along their smooth normal, one
    // primitive per projection view.
    const builders: Record<View, MeshBuilder> = { left: new MeshBuilder(), right: new MeshBuilder(), top: new MeshBuilder(), front: new MeshBuilder(), rear: new MeshBuilder() }
    for (const v of VIEWS) builders[v].uvs = []
    bodyTris.forEach((t, i) => {
      const fn = faceNormal(t.p)
      const ax = Math.abs(fn[0]), ay = Math.abs(fn[1]), az = Math.abs(fn[2])
      let view: View | null
      if (ax >= ay && ax >= az) view = fn[0] < 0 ? 'left' : 'right'
      else if (ay >= az) view = fn[1] > 0 ? 'top' : null
      else view = fn[2] > 0 ? 'front' : 'rear'
      if (!view || !liveryTextures[view]) return
      const p = t.p.map((q, k): [number, number, number] => [q[0] + bodyN[i][k][0] * EPS, q[1] + bodyN[i][k][1] * EPS, q[2] + bodyN[i][k][2] * EPS])
      const uv = p.map((q): [number, number] => viewUv(view!, q[0], q[1], q[2]))
      builders[view].addTriangle(p, bodyN[i], uv)
    })
    for (const v of VIEWS) {
      const b = builders[v]
      if (b.indices.length === 0) continue
      bodyPrims.push({ mat: `livery_${v}`, positions: new Float32Array(b.positions), normals: new Float32Array(b.normals), uvs: new Float32Array(b.uvs!), indices: new Uint32Array(b.indices) })
    }
  }

  // ---- wheels
  const wheels: GlbInput['wheels'] = wheelComps.map((w, i) => {
    const [cx, cy, cz] = w.centre
    const wn = flatNormals(w.comp.tris)
    const tire = new MeshBuilder()
    const rim = new MeshBuilder()
    let rimTris = 0
    w.comp.tris.forEach((t, ti) => {
      // local coordinates relative to the wheel centre (axle along X)
      const fn = faceNormal(t.p)
      const lp = t.p.map((q): [number, number, number] => [q[0] - cx, q[1] - cy, q[2] - cz])
      // rim rule: inside the tyre radius and on the outboard face
      const radial = lp.map((q) => Math.hypot(q[1], q[2]) / w.radius)
      const axial = lp.map((q) => Math.abs(q[0]) / w.halfWidth)
      const cRad = (radial[0] + radial[1] + radial[2]) / 3
      const cAx = (axial[0] + axial[1] + axial[2]) / 3
      const isRim = cRad < 0.74 && Math.max(...radial) < 0.82 && cAx > 0.18
      if (isRim) rimTris++
      ;(isRim ? rim : tire).addTriangle(lp, wn[ti])
      void fn
    })
    return {
      name: names[i],
      centre: w.centre,
      prims: [
        { mat: 'tire', positions: new Float32Array(tire.positions), normals: new Float32Array(tire.normals), indices: new Uint32Array(tire.indices) },
        ...(rimTris > 0 ? [{ mat: 'rim', positions: new Float32Array(rim.positions), normals: new Float32Array(rim.normals), indices: new Uint32Array(rim.indices) }] : []),
      ] as Prim[],
    }
  })
  console.log(`  body tris=${bodyTris.length} livery=${haveArt ? 'yes' : 'no'} wheels: ${wheels.map((w) => `${w.name}@(${w.centre.map((v) => v.toFixed(2)).join(',')}) ${w.prims.find((p) => p.mat === 'rim') ? `${w.prims.find((p) => p.mat === 'rim')!.indices.length / 3} rim tris` : 'no rim'}`).join('; ')}`)

  writeGlb(spec.out, {
    body: bodyPrims,
    wheels,
    paintParams: spec.paintParams,
    liveryTextures,
  }, 'APEX RUSH Solid Edge STL -> GLB (scripts/buildGtModels.ts)')
}

mkdirSync(OUT_DIR, { recursive: true })
const aStl = arg('a')
const sStl = arg('s')
if (aStl) {
  buildCar({
    name: 'A-tier GT (Aurelia RS)',
    stl: aStl,
    out: `${OUT_DIR}/a-tier-gt.glb`,
    paintParams: { metal: 0.35, rough: 0.32, clearcoat: 0.8, clearcoatRough: 0.06 },
  })
}
if (sStl) {
  buildCar({
    name: 'S-tier GT (Sovereign S)',
    stl: sStl,
    out: `${OUT_DIR}/s-tier-gt.glb`,
    paintParams: { metal: 0.55, rough: 0.28, clearcoat: 0.9, clearcoatRough: 0.05 },
  })
}
