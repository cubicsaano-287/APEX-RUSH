/**
 * Low-poly family restyle of the two open-wheel models, keeping their shapes.
 *
 *   public/models/formula/s-open-wheel.glb -> public/models/formula/apex-gp.glb
 *   public/models/formula/f3.glb          -> public/models/formula/vortex-fw.glb
 *
 * The source files stay untouched. The new files keep every vertex position,
 * node, wheel rig and triangle: the shape does NOT change. Only the design:
 *   - flat (per-face) normals -> faceted low-poly look like the Poly Molly cars
 *   - colours / gloss follow the family style: garage paint body, cream accent
 *     (front wing, rear wing on APEX GP), flat carbon instead of photo textures,
 *     garage wheel style rims, metallic accents
 *   - rounded-square number plates ("11" APEX GP, "27" VORTEX FW) from the
 *     original artwork in scripts/openwheel-livery/ (same plate shape and
 *     font as the other cars)
 *
 * Usage: bun scripts/buildOpenWheelModels.ts
 */

import { readFileSync, writeFileSync } from 'node:fs'

const SRC_APEX = 'public/models/formula/s-open-wheel.glb'
const OUT_APEX = 'public/models/formula/apex-gp.glb'
const SRC_VORTEX = 'public/models/formula/f3.glb'
const OUT_VORTEX = 'public/models/formula/vortex-fw.glb'
const ART_APEX = 'scripts/openwheel-livery/apex-gp-decal.png'
const ART_VORTEX = 'scripts/openwheel-livery/vortex-fw-decal.png'

// ------------------------------------------------------------------ glTF io

interface Gltf {
  asset?: Record<string, unknown>
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: Record<string, unknown>[]
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; material?: number; indices?: number; mode?: number }[] }[]
  materials?: { name?: string; [k: string]: unknown }[]
  textures?: { sampler?: number; source?: number }[]
  images?: Record<string, unknown>[]
  samplers?: Record<string, unknown>[]
  accessors?: Record<string, unknown>[]
  bufferViews?: Record<string, unknown>[]
  buffers?: { byteLength: number }[]
  [k: string]: unknown
}

function readGlb(path: string): { gltf: Gltf; bin: Buffer } {
  const buf = readFileSync(path)
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Gltf
  const p = 20 + jsonLen
  const binLen = buf.readUInt32LE(p)
  return { gltf, bin: buf.subarray(p + 8, p + 8 + binLen) }
}

function viewBytes(g: { gltf: Gltf; bin: Buffer }, viewIndex: number): Buffer {
  const bv = g.gltf.bufferViews![viewIndex] as { byteOffset?: number; byteLength: number }
  const off = bv.byteOffset ?? 0
  return g.bin.subarray(off, off + bv.byteLength)
}

/** Read an accessor as numbers: flat array for SCALAR, rows for VEC2/VEC3. */
function readAccessor(g: { gltf: Gltf; bin: Buffer }, ai: number): number[] {
  const a = g.gltf.accessors![ai] as { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }
  const bv = g.gltf.bufferViews![a.bufferView] as { byteOffset?: number; byteStride?: number }
  const n = a.type === 'SCALAR' ? 1 : a.type === 'VEC2' ? 2 : a.type === 'VEC3' ? 3 : a.type === 'VEC4' ? 4 : 0
  if (!n) throw new Error('unsupported accessor type ' + a.type)
  const data = viewBytes(g, a.bufferView)
  const size = a.componentType === 5126 ? 4 : a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1
  const stride = bv.byteStride ?? n * size
  const base = a.byteOffset ?? 0
  const out = new Array<number>(a.count * n)
  for (let i = 0; i < a.count; i++) {
    for (let k = 0; k < n; k++) {
      const o = base + i * stride + k * size
      out[i * n + k] =
        a.componentType === 5126 ? data.readFloatLE(o) : a.componentType === 5125 ? data.readUInt32LE(o) : a.componentType === 5123 ? data.readUInt16LE(o) : data.readUInt8(o)
    }
  }
  return out
}

// ------------------------------------------------------------- glb writer

class OutGlb {
  chunks: Buffer[] = []
  len = 0
  bufferViews: Record<string, unknown>[] = []
  accessors: Record<string, unknown>[] = []
  images: Record<string, unknown>[] = []
  textures: Record<string, unknown>[] = []
  materials: Record<string, unknown>[] = []
  meshes: { name: string; prims: { material: number; positions: number[]; normals: number[]; uvs: number[] | null; indices: number[] }[] }[] = []
  nodes: Record<string, unknown>[] = []

  push(data: Buffer): { byteOffset: number; byteLength: number } {
    const pad = (4 - (this.len % 4)) % 4
    if (pad) {
      this.chunks.push(Buffer.alloc(pad))
      this.len += pad
    }
    const off = this.len
    this.chunks.push(data)
    this.len += data.length
    return { byteOffset: off, byteLength: data.length }
  }

  addView(data: Buffer, target?: number): number {
    const v = { buffer: 0, ...this.push(data), ...(target ? { target } : {}) }
    this.bufferViews.push(v)
    return this.bufferViews.length - 1
  }

  addAccessor(arr: number[], type: 'VEC3' | 'VEC2' | 'SCALAR', target: number, minmax = false): number {
    const isIndex = type === 'SCALAR'
    const use32 = isIndex && arr.some((v) => v > 65535)
    let data: Buffer
    let componentType: number
    if (isIndex) {
      componentType = use32 ? 5125 : 5123
      data = Buffer.alloc(arr.length * (use32 ? 4 : 2))
      arr.forEach((v, i) => (use32 ? data.writeUInt32LE(v, i * 4) : data.writeUInt16LE(v, i * 2)))
    } else {
      componentType = 5126
      data = Buffer.alloc(arr.length * 4)
      arr.forEach((v, i) => data.writeFloatLE(v, i * 4))
    }
    const acc: Record<string, unknown> = { bufferView: this.addView(data, target), componentType, count: isIndex ? arr.length : arr.length / (type === 'VEC3' ? 3 : 2), type }
    if (minmax) {
      const min = [Infinity, Infinity, Infinity]
      const max = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], arr[i + k]); max[k] = Math.max(max[k], arr[i + k]) }
      acc.min = min
      acc.max = max
    }
    this.accessors.push(acc)
    return this.accessors.length - 1
  }

  addTexture(png: Buffer): number {
    const v = this.addView(png)
    this.images.push({ bufferView: v, mimeType: 'image/png' })
    this.textures.push({ sampler: 0, source: this.images.length - 1 })
    return this.textures.length - 1
  }

  addMaterial(name: string, def: Record<string, unknown>): number {
    this.materials.push({ name, ...def })
    return this.materials.length - 1
  }

  meshIndex(name: string): number {
    return this.meshes.findIndex((m) => m.name === name)
  }

  addPrim(meshIndex: number, material: number, positions: number[], normals: number[], uvs: number[] | null, indices: number[]): void {
    this.meshes[meshIndex].prims.push({ material, positions, normals, uvs, indices })
  }

  write(path: string, generator: string, rootNameLast = true): void {
    const sceneNodes = this.nodes.length // set by caller through finish()
    void rootNameLast
    void sceneNodes
    // meshes
    const gltfMeshes = this.meshes.map((m) => ({
      name: m.name,
      primitives: m.prims.map((p) => {
        const attributes: Record<string, number> = {
          POSITION: this.addAccessor(p.positions, 'VEC3', 34962, true),
          NORMAL: this.addAccessor(p.normals, 'VEC3', 34962),
        }
        if (p.uvs) attributes.TEXCOORD_0 = this.addAccessor(p.uvs, 'VEC2', 34962)
        return { attributes, indices: this.addAccessor(p.indices, 'SCALAR', 34963), material: p.material, mode: 4 }
      }),
    }))
    const gltf: Record<string, unknown> = {
      asset: { version: '2.0', generator },
      scene: this.sceneIndex,
      scenes: [{ name: 'car', nodes: [this.rootNode] }],
      nodes: this.nodes,
      meshes: gltfMeshes,
      materials: this.materials,
      accessors: this.accessors,
      bufferViews: this.bufferViews,
      buffers: [{ byteLength: this.len }],
    }
    if (this.images.length) {
      gltf.images = this.images
      gltf.textures = this.textures
      gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }]
    }
    const bin = Buffer.concat(this.chunks, this.len)
    let json = Buffer.from(JSON.stringify(gltf), 'utf8')
    const jpad = (4 - (json.length % 4)) % 4
    if (jpad) json = Buffer.concat([json, Buffer.alloc(jpad, 0x20)])
    const bpad = (4 - (bin.length % 4)) % 4
    const binOut = bpad ? Buffer.concat([bin, Buffer.alloc(bpad)]) : bin
    const total = 12 + 8 + json.length + 8 + binOut.length
    const head = Buffer.alloc(12)
    head.write('glTF', 0, 'ascii')
    head.writeUInt32LE(2, 4)
    head.writeUInt32LE(total, 8)
    const jh = Buffer.alloc(8)
    jh.writeUInt32LE(json.length, 0)
    jh.write('JSON', 4, 'ascii')
    const bh = Buffer.alloc(8)
    bh.writeUInt32LE(binOut.length, 0)
    bh.write('BIN\0', 4, 'ascii')
    writeFileSync(path, Buffer.concat([head, jh, json, bh, binOut]))
    console.log(`  wrote ${path.slice(path.lastIndexOf('/') + 1)} (${(total / 1024).toFixed(0)} kB)`)
  }

  sceneIndex = 0
  rootNode = 0
}

// ------------------------------------------------------------- colour tools

function lin(hex: string): [number, number, number, number] {
  const h = hex.replace('#', '')
  const f = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return [f(parseInt(h.slice(0, 2), 16)), f(parseInt(h.slice(2, 4), 16)), f(parseInt(h.slice(4, 6), 16)), 1]
}

function pbr(color: [number, number, number, number], metal: number, rough: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: metal, roughnessFactor: rough }, ...extra }
}

// ------------------------------------------------------------- flat shading

interface FlatPrim {
  positions: number[]
  normals: number[]
  uvs: number[] | null
  indices: number[]
  /** face centroid, one entry per triangle (for region splits) */
  centroids: [number, number, number][]
}

/** Copy one source primitive with per-face (flat) normals. Vertex positions are unchanged. */
function flatPrim(g: { gltf: Gltf; bin: Buffer }, prim: { attributes: Record<string, number>; indices?: number }, only?: (cx: number, cy: number, cz: number) => boolean): FlatPrim {
  const pos = readAccessor(g, prim.attributes.POSITION)
  const uv = prim.attributes.TEXCOORD_0 !== undefined ? readAccessor(g, prim.attributes.TEXCOORD_0) : null
  const idx = prim.indices !== undefined ? readAccessor(g, prim.indices) : pos.map((_, i) => i)
  const out: FlatPrim = { positions: [], normals: [], uvs: uv ? [] : null, indices: [], centroids: [] }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2]
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2]
    const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2]
    const cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2]
    const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3
    if (only && !only(mx, my, mz)) continue
    // face normal (the source is CCW outward)
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay)
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l; ny /= l; nz /= l
    const base = out.positions.length / 3
    for (const v of [a, b, c]) {
      out.positions.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])
      out.normals.push(nx, ny, nz)
      if (uv) out.uvs!.push(uv[v * 2], uv[v * 2 + 1])
    }
    out.indices.push(base, base + 1, base + 2)
    out.centroids.push([mx, my, mz])
  }
  return out
}

// --------------------------------------------------------------- plate quads

type Pt = [number, number, number]
const add = (a: Pt, b: Pt, s = 1): Pt => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]

/** Flat quad (bl, br, tr, tl) with UVs 0/1, wound so the normal points along N. */
function quad(bl: Pt, br: Pt, tr: Pt, tl: Pt, N: Pt, positions: number[], normals: number[], uvs: number[], indices: number[]): void {
  const corners: { p: Pt; uv: [number, number] }[] = [
    { p: bl, uv: [0, 1] },
    { p: br, uv: [1, 1] },
    { p: tr, uv: [1, 0] },
    { p: tl, uv: [0, 0] },
  ]
  const tri = (i0: number, i1: number, i2: number) => {
    const a = corners[i0], b = corners[i1], c = corners[i2]
    const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2]
    const vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2]
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx
    const flip = fx * N[0] + fy * N[1] + fz * N[2] < 0
    const order = flip ? [a, c, b] : [a, b, c]
    for (const k of order) {
      positions.push(k.p[0], k.p[1], k.p[2])
      normals.push(N[0], N[1], N[2])
      uvs.push(k.uv[0], k.uv[1])
      indices.push(indices.length)
    }
  }
  tri(0, 1, 2)
  tri(0, 2, 3)
}

// ------------------------------------------------------------- APEX GP build

function buildApex(): void {
  console.log('\nAPEX GP (apex-gp.glb) <- s-open-wheel.glb')
  const g = readGlb(SRC_APEX)
  const src = g.gltf
  const out = new OutGlb()
  const decalTex = out.addTexture(readFileSync(ART_APEX))

  // Family palette: garage paint shell, cream front + rear wing, carbon, gold.
  const m: Record<string, number> = {}
  m.Body = out.addMaterial('Body', pbr([1, 1, 1, 1], 0.6, 0.28))
  m.Front_Wing = out.addMaterial('Front_Wing', pbr(lin('#ece5d6'), 0.45, 0.3))
  m.Accent = out.addMaterial('Accent', pbr(lin('#ece5d6'), 0.45, 0.3))
  m.Dark = out.addMaterial('Dark', pbr(lin('#0e1013'), 0, 0.8))
  m.Dark_2 = out.addMaterial('Dark_2', pbr(lin('#121418'), 0.2, 0.65))
  m.Seat = out.addMaterial('Seat', pbr(lin('#121418'), 0, 0.9))
  m.Exhaust = out.addMaterial('Exhaust', pbr(lin('#6f6a64'), 0.95, 0.3))
  m.Mirror = out.addMaterial('Mirror', pbr(lin('#c9cdd2'), 1, 0.08))
  m.Brakelamp = out.addMaterial('Brakelamp', { ...pbr(lin('#8a1119'), 0, 0.25), emissiveFactor: [1, 0.04, 0.02] })
  m.Brakelamp_Glass = out.addMaterial('Brakelamp_Glass', { ...pbr(lin('#8a1119'), 0, 0.1), emissiveFactor: [1, 0.05, 0.03] })
  m.Caliper = out.addMaterial('Caliper', pbr(lin('#b4202a'), 0.35, 0.36))
  m.Caliper_2 = out.addMaterial('Caliper_2', pbr(lin('#121418'), 0, 0.8))
  m.Caliper_3 = out.addMaterial('Caliper_3', pbr(lin('#d6a84a'), 0.3, 0.3))
  m.Tyres = out.addMaterial('Tyres', pbr(lin('#141416'), 0, 0.92))
  m.Rims = out.addMaterial('Rims', pbr(lin('#d7dde2'), 1, 0.24))
  m.Decal = out.addMaterial('Decal', {
    pbrMetallicRoughness: { baseColorTexture: { index: decalTex }, metallicFactor: 0, roughnessFactor: 0.5 },
    alphaMode: 'MASK',
    alphaCutoff: 0.5,
    doubleSided: true,
  })

  // Same node layout and names as the source (wheel_0..3 are used by the game).
  out.nodes = JSON.parse(JSON.stringify(src.nodes))
  const rootIndex = (src.scenes?.[0]?.nodes ?? [0])[0]
  out.rootNode = rootIndex
  out.sceneIndex = 0

  for (const sm of src.meshes!) {
    out.meshes.push({ name: sm.name ?? '', prims: [] })
    const mi = out.meshes.length - 1
    for (const prim of sm.primitives) {
      const matName = src.materials![prim.material!].name!
      const flat = flatPrim(g, prim)
      if (matName === 'Body') {
        // Rear wing (behind the rear axle, above the gearbox): cream accent colour.
        const wing = flatPrim(g, prim, (_x, y, z) => z < -3.25 && y > 0.95)
        const body = flatPrim(g, prim, (_x, y, z) => !(z < -3.25 && y > 0.95))
        out.addPrim(mi, m.Body, body.positions, body.normals, null, body.indices)
        out.addPrim(mi, m.Accent, wing.positions, wing.normals, null, wing.indices)
        console.log(`  Body split: paint ${body.indices.length / 3} tris, rear wing accent ${wing.indices.length / 3} tris`)
        continue
      }
      out.addPrim(mi, m[matName], flat.positions, flat.normals, null, flat.indices)
    }
  }

  // Number plates: nose top + both rear wing endplate outer faces.
  const bodyMesh = out.meshIndex('f2_body')
  const p: number[] = []
  const n: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  // Nose plate: tilted with the nose (surface drops ~0.22 per unit z toward the front).
  const h = 0.24
  const X: Pt = [1, 0, 0]
  const Zt: Pt = [0, -0.2147, 0.9767]
  const Nose: Pt = [0, 0.9767, 0.2147]
  const C: Pt = [0, 1.062, 2.82]
  // read from the front: image left is +x, image top is the far (-z) edge
  const tl = add(add(C, Zt, -h), X, h)
  const tr = add(add(C, Zt, -h), X, -h)
  const br = add(add(C, Zt, h), X, -h)
  const bl = add(add(C, Zt, h), X, h)
  quad(bl, br, tr, tl, Nose, p, n, uv, idx)
  // Rear wing endplates (outer faces at |x| = 0.921), plates 4 mm proud.
  for (const side of [1, -1] as const) {
    const x = side * 0.925
    const yc = 1.31
    const zc = -3.86
    const N: Pt = [side, 0, 0]
    if (side > 0) {
      quad([x, yc - h, zc + h], [x, yc - h, zc - h], [x, yc + h, zc - h], [x, yc + h, zc + h], N, p, n, uv, idx)
    } else {
      quad([x, yc - h, zc - h], [x, yc - h, zc + h], [x, yc + h, zc + h], [x, yc + h, zc - h], N, p, n, uv, idx)
    }
  }
  out.addPrim(bodyMesh, m.Decal, p, n, uv, idx)
  console.log(`  number plates: ${idx.length / 3} tris (nose + 2 rear endplates)`)
  out.write(OUT_APEX, 'APEX RUSH low-poly restyle of s-open-wheel.glb (scripts/buildOpenWheelModels.ts)')
}

// ----------------------------------------------------------- VORTEX FW build

function buildVortex(): void {
  console.log('\nVORTEX FW (vortex-fw.glb) <- f3.glb')
  const g = readGlb(SRC_VORTEX)
  const src = g.gltf
  const out = new OutGlb()
  const decalTex = out.addTexture(readFileSync(ART_VORTEX))

  // Same material names as the source (ImportedCar looks them up by name).
  const m: Record<string, number> = {}
  m.Paint_Red = out.addMaterial('Paint_Red', pbr([0.5457, 0.006, 0.0116, 1], 0.45, 0.3))
  m.Paint_White = out.addMaterial('Paint_White', pbr(lin('#ece5d6'), 0.45, 0.3))
  m.Paint_Black = out.addMaterial('Paint_Black', pbr(lin('#15181c'), 0.45, 0.3))
  m.Carbon = out.addMaterial('Carbon', pbr(lin('#121418'), 0.3, 0.55))
  m.Tyre = out.addMaterial('Tyre', pbr(lin('#141416'), 0, 0.92))
  m.Tyre_Mark_Yellow = out.addMaterial('Tyre_Mark_Yellow', pbr(lin('#d6a84a'), 0, 0.6))
  m.Rim_Black = out.addMaterial('Rim_Black', pbr(lin('#23272d'), 1, 0.26))
  m.Carbon_Disc = out.addMaterial('Carbon_Disc', pbr(lin('#1c1e22'), 0.2, 0.6))
  m.Caliper_Gold = out.addMaterial('Caliper_Gold', pbr(lin('#d6a84a'), 0.8, 0.3))
  m.Steel = out.addMaterial('Steel', pbr(lin('#7a828c'), 0.8, 0.35))
  m.Titanium = out.addMaterial('Titanium', pbr(lin('#8a8078'), 0.8, 0.3))
  m.Dark = out.addMaterial('Dark', pbr(lin('#0e1013'), 0, 0.6))
  m.Intake = out.addMaterial('Intake', pbr(lin('#08090b'), 0, 0.9))
  m.Seat = out.addMaterial('Seat', pbr(lin('#1a1c20'), 0, 0.9))
  m.Rubber = out.addMaterial('Rubber', pbr(lin('#151517'), 0, 0.95))
  m.Mirror = out.addMaterial('Mirror', pbr(lin('#a9b4c4'), 1, 0.08))
  m.Lamp_Red = out.addMaterial('Lamp_Red', { ...pbr(lin('#a3120f'), 0, 0.25), emissiveFactor: [1, 0.05, 0.03] })
  m.Screen = out.addMaterial('Screen', pbr(lin('#0b1119'), 0, 0.2))
  m.Decal = out.addMaterial('Decal', {
    pbrMetallicRoughness: { baseColorTexture: { index: decalTex }, metallicFactor: 0, roughnessFactor: 0.5 },
    alphaMode: 'MASK',
    alphaCutoff: 0.5,
    doubleSided: true,
  })

  // Same node layout and names as the source (Wheel_FL/FR/RL/RR + Steering_Wheel + Rear_Wing_Flap).
  out.nodes = JSON.parse(JSON.stringify(src.nodes))
  // The source root node is node 0 ("Body" with the children).
  out.rootNode = 0
  out.sceneIndex = 0

  for (const sm of src.meshes!) {
    out.meshes.push({ name: sm.name ?? '', prims: [] })
    const mi = out.meshes.length - 1
    for (const prim of sm.primitives) {
      const matName = src.materials![prim.material!].name!
      const flat = flatPrim(g, prim)
      out.addPrim(mi, m[matName], flat.positions, flat.normals, flat.uvs, flat.indices)
    }
  }
  out.write(OUT_VORTEX, 'APEX RUSH low-poly restyle of f3.glb (scripts/buildOpenWheelModels.ts)')
}

buildApex()
buildVortex()
