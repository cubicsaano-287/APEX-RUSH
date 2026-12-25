// Convert "Formula 2 Car High Poly" OBJ + MTL into the APEX RUSH GLB layout.
// Usage: bun convertF2.ts <dir with obj/mtl> <out.glb>
// Converts Blender OBJ (X forward, Y up, Z right) to GLB (+Z forward, +Y up),
// splits the two wheel objects into wheel_0..3 nodes, maps MTL materials to PBR.
import { readFileSync, writeFileSync } from 'node:fs'

const srcDir = process.argv[2]
const outFile = process.argv[3]
const objText = readFileSync(srcDir + '/Formula 2 Car High Poly.obj', 'utf8')
const mtlText = readFileSync(srcDir + '/Formula 2 Car High Poly.mtl', 'utf8')

// --- materials
interface MatDef {
  name: string
  base: [number, number, number]
  metal: number
  rough: number
  emissive?: [number, number, number]
  emissiveStrength?: number
  doubleSided?: boolean
  clearcoat?: number
  clearcoatRough?: number
  transmission?: number
}
const MAT_DEFS: MatDef[] = [
  { name: 'Body', base: [1, 1, 1], metal: 0.78, rough: 0.28, clearcoat: 0.85, clearcoatRough: 0.06 },
  { name: 'Front_Wing', base: [0.0025, 0.0027, 0.003], metal: 0.0, rough: 0.72, doubleSided: true },
  { name: 'Dark', base: [0.0015, 0.0015, 0.0018], metal: 0.0, rough: 0.85, doubleSided: true },
  { name: 'Dark_2', base: [0.0025, 0.0027, 0.0032], metal: 0.0, rough: 0.76, doubleSided: true },
  { name: 'Seat', base: [0.002, 0.002, 0.0024], metal: 0.0, rough: 0.92, doubleSided: true },
  { name: 'Exhaust', base: [0.38, 0.35, 0.32], metal: 0.95, rough: 0.3, doubleSided: true },
  { name: 'Mirror', base: [0.78, 0.8, 0.84], metal: 1.0, rough: 0.08, doubleSided: true },
  { name: 'Brakelamp', base: [0.1, 0.004, 0.004], metal: 0.0, rough: 0.25, emissive: [1, 0.04, 0.02], emissiveStrength: 1.6 },
  { name: 'Brakelamp_Glass', base: [0.08, 0.006, 0.006], metal: 0.0, rough: 0.1, emissive: [1, 0.05, 0.03], emissiveStrength: 1.2 },
  { name: 'Caliper', base: [0.72, 0.05, 0.03], metal: 0.35, rough: 0.36 },
  { name: 'Caliper_2', base: [0.004, 0.0042, 0.0046], metal: 0.0, rough: 0.8, doubleSided: true },
  { name: 'Caliper_3', base: [0.85, 0.6, 0.08], metal: 0.3, rough: 0.3 },
  { name: 'Tyres', base: [0.006, 0.006, 0.0068], metal: 0.0, rough: 0.95 },
  { name: 'Rims', base: [0.55, 0.57, 0.6], metal: 1.0, rough: 0.24 },
]
const matIndex = new Map(MAT_DEFS.map((m, i) => [m.name, i]))
// Sanity: every newmtl in the MTL must have a PBR mapping.
for (const m of mtlText.matchAll(/^newmtl (.+)$/gm)) {
  if (!matIndex.has(m[1].trim())) throw new Error('Unmapped MTL material: ' + m[1])
}

// --- parse OBJ
const v: number[][] = []
const vn: number[][] = []
interface Face { mat: string; corners: { v: number; n: number }[] }
const objects: { name: string; faces: Face[] }[] = []
let curObj: { name: string; faces: Face[] } | null = null
let curMat = ''
for (const raw of objText.split('\n')) {
  if (raw.startsWith('v ')) {
    const p = raw.trim().split(/\s+/)
    v.push([+p[1], +p[2], +p[3]])
  } else if (raw.startsWith('vn ')) {
    const p = raw.trim().split(/\s+/)
    vn.push([+p[1], +p[2], +p[3]])
  } else if (raw.startsWith('o ')) {
    curObj = { name: raw.slice(2).trim(), faces: [] }
    objects.push(curObj)
  } else if (raw.startsWith('usemtl ')) {
    curMat = raw.slice(7).trim()
  } else if (raw.startsWith('f ')) {
    if (!curObj) throw new Error('face before object')
    const parts = raw.trim().split(/\s+/).slice(1)
    const corners = parts.map((t) => {
      const [vi, , ni] = t.split('/')
      return { v: parseInt(vi, 10) - 1, n: ni ? parseInt(ni, 10) - 1 : -1 }
    })
    // Fan-triangulate (all Blender OBJ faces here are triangles).
    for (let k = 1; k + 1 < corners.length; k++) {
      curObj.faces.push({ mat: curMat, corners: [corners[0], corners[k], corners[k + 1]] })
    }
  }
}

// OBJ (x forward, y up, z right) -> GLB (x left?, y up, z forward).
// Rotation by -90 deg about Y: glb.x = -obj.z, glb.y = obj.y, glb.z = obj.x.
const toGlb = (p: number[]): [number, number, number] => [-p[2], p[1], p[0]]

interface TriGroup {
  positions: number[]
  normals: number[]
  indices: number[]
  vcount: number
  /** (obj vertex | normal) -> group-local vertex index. Must be per group. */
  keyMap: Map<string, number>
}
const newGroup = (): TriGroup => ({ positions: [], normals: [], indices: [], vcount: 0, keyMap: new Map() })
function addFace(group: TriGroup, face: Face, origin?: [number, number, number]): void {
  for (const c of face.corners) {
    if (c.v < 0 || c.v >= v.length) throw new Error('Bad vertex index ' + c.v)
    const p = toGlb(v[c.v])
    if (origin) { p[0] -= origin[0]; p[1] -= origin[1]; p[2] -= origin[2] }
    const n = c.n >= 0 && c.n < vn.length ? toGlb(vn[c.n]) : [0, 1, 0]
    const key = `${c.v}|${c.n}`
    let idx = group.keyMap.get(key)
    if (idx === undefined) {
      idx = group.vcount++
      group.keyMap.set(key, idx)
      group.positions.push(p[0], p[1], p[2])
      group.normals.push(n[0], n[1], n[2])
    }
    group.indices.push(idx)
  }
}

// --- split wheel objects into 4 wheels by connected component
function components(faces: Face[]): Face[][] {
  const parent = new Map<number, number>()
  const find = (x: number): number => {
    let r = x
    while (parent.get(r) !== r) r = parent.get(r)!
    while (parent.get(x) !== r) { const nx = parent.get(x)!; parent.set(x, r); x = nx }
    return r
  }
  for (const f of faces) for (const c of f.corners) if (!parent.has(c.v)) parent.set(c.v, c.v)
  for (const f of faces) for (let k = 1; k < f.corners.length; k++) {
    const a = find(f.corners[0].v), b = find(f.corners[k].v)
    if (a !== b) parent.set(a, b)
  }
  const map = new Map<number, Face[]>()
  for (const f of faces) {
    const r = find(f.corners[0].v)
    const arr = map.get(r) ?? map.set(r, []).get(r)!
    arr.push(f)
  }
  return [...map.values()]
}

const bodyFaces: Face[] = []
type WheelData = { faces: Face[]; centreObj: [number, number, number] }
const wheels: Record<'FL' | 'FR' | 'RL' | 'RR', WheelData> = {
  FL: { faces: [], centreObj: [0, 0, 0] },
  FR: { faces: [], centreObj: [0, 0, 0] },
  RL: { faces: [], centreObj: [0, 0, 0] },
  RR: { faces: [], centreObj: [0, 0, 0] },
}
for (const o of objects) {
  if (o.name.toLowerCase() === 'cube') {
    bodyFaces.push(...o.faces)
    continue
  }
  // Wheel / axle object: split into connected components; each is one wheel.
  const comps = components(o.faces)
  if (comps.length !== 2) throw new Error(`Expected 2 wheels in ${o.name}, got ${comps.length}`)
  for (const comp of comps) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const f of comp) for (const c of f.corners) {
      const p = v[c.v]
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0])
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1])
      minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2])
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2
    const front = cx > 0
    const left = cz > 0 // obj +Z maps to glb -X (left)
    const name = (front ? 'F' : 'R') + (left ? 'L' : 'R') as 'FL' | 'FR' | 'RL' | 'RR'
    wheels[name].faces.push(...comp)
    wheels[name].centreObj = [cx, cy, cz]
  }
}

// --- build primitive groups (body by material, wheels by material)
const bodyGroups = new Map<string, TriGroup>()
for (const f of bodyFaces) {
  let g = bodyGroups.get(f.mat)
  if (!g) { g = newGroup(); bodyGroups.set(f.mat, g) }
  addFace(g, f)
}
const wheelGroups: Record<string, Map<string, TriGroup>> = {}
for (const name of ['FL', 'FR', 'RL', 'RR'] as const) {
  const m = new Map<string, TriGroup>()
  wheelGroups[name] = m
  const w = wheels[name]
  const cGlb = toGlb(w.centreObj)
  for (const f of w.faces) {
    let g = m.get(f.mat)
    if (!g) { g = newGroup(); m.set(f.mat, g) }
    addFace(g, f, cGlb)
  }
}

// --- assemble binary buffer + JSON
const chunks: Uint8Array[] = []
let byteLength = 0
const bufferViews: any[] = []
const accessors: any[] = []
function pad4(): void {
  const rem = byteLength % 4
  if (rem) { const p = new Uint8Array(4 - rem); chunks.push(p); byteLength += p.length }
}
function addView(arr: Float32Array | Uint16Array | Uint32Array, target: number): number {
  pad4()
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
  const copy = new Uint8Array(bytes.length)
  copy.set(bytes)
  chunks.push(copy)
  bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: copy.length, target })
  byteLength += copy.length
  return bufferViews.length - 1
}
function addPrimitive(g: TriGroup, matName: string): any {
  const pos = new Float32Array(g.positions)
  const nrm = new Float32Array(g.normals)
  const use32 = g.vcount > 65535
  const idx = use32 ? new Uint32Array(g.indices) : new Uint16Array(g.indices)
  const posMin = [Infinity, Infinity, Infinity], posMax = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    posMin[k] = Math.min(posMin[k], pos[i + k]); posMax[k] = Math.max(posMax[k], pos[i + k])
  }
  const aPos = accessors.length
  accessors.push({ bufferView: addView(pos, 34962), componentType: 5126, count: g.vcount, type: 'VEC3', min: posMin, max: posMax })
  const aNrm = accessors.length
  accessors.push({ bufferView: addView(nrm, 34962), componentType: 5126, count: g.vcount, type: 'VEC3' })
  const aIdx = accessors.length
  accessors.push({ bufferView: addView(idx, 34963), componentType: use32 ? 5125 : 5123, count: g.indices.length, type: 'SCALAR' })
  return { attributes: { POSITION: aPos, NORMAL: aNrm }, indices: aIdx, material: matIndex.get(matName), mode: 4 }
}

const materials = MAT_DEFS.map((m) => {
  const out: any = {
    name: m.name,
    pbrMetallicRoughness: { baseColorFactor: [...m.base, 1], metallicFactor: m.metal, roughnessFactor: m.rough },
    doubleSided: !!m.doubleSided,
  }
  if (m.emissive) {
    out.emissiveFactor = m.emissive
    if (m.emissiveStrength && m.emissiveStrength !== 1) out.extensions = { KHR_materials_emissive_strength: { emissiveStrength: m.emissiveStrength } }
  }
  if (m.clearcoat !== undefined) {
    out.extensions = { ...(out.extensions ?? {}), KHR_materials_clearcoat: { clearcoatFactor: m.clearcoat, clearcoatRoughnessFactor: m.clearcoatRough ?? 0.05 } }
  }
  return out
})

const meshes: any[] = []
const nodes: any[] = []
const rootChildren: number[] = []

// Body: one node, one mesh with a primitive per material (sorted by MAT_DEFS order).
const bodyPrims = MAT_DEFS.filter((m) => bodyGroups.has(m.name)).map((m) => addPrimitive(bodyGroups.get(m.name)!, m.name))
meshes.push({ name: 'f2_body', primitives: bodyPrims })
nodes.push({ name: 'body', mesh: 0 })
rootChildren.push(nodes.length - 1)

// Wheels: node at the wheel centre, mesh geometry local to the wheel centre.
const wheelNodeNames: Record<string, string> = { FL: 'wheel_0', FR: 'wheel_1', RL: 'wheel_2', RR: 'wheel_3' }
for (const name of ['FL', 'FR', 'RL', 'RR'] as const) {
  const centre = toGlb(wheels[name].centreObj)
  const prims = MAT_DEFS.filter((m) => wheelGroups[name].has(m.name)).map((m) => addPrimitive(wheelGroups[name].get(m.name)!, m.name))
  meshes.push({ name: `f2_wheel_${name}`, primitives: prims })
  nodes.push({ name: wheelNodeNames[name], mesh: meshes.length - 1, translation: centre })
  rootChildren.push(nodes.length - 1)
}
// Root node
nodes.push({ name: 'formula2_car', children: rootChildren })
const sceneRoot = nodes.length - 1

pad4()
const bin = new Uint8Array(byteLength)
let off = 0
for (const c of chunks) { bin.set(c, off); off += c.length }

const gltf: any = {
  asset: { version: '2.0', generator: 'APEX RUSH OBJ to GLB converter (scripts/convertFormula2Car.ts)' },
  scene: 0,
  scenes: [{ name: 'Formula2Car', nodes: [sceneRoot] }],
  nodes,
  meshes,
  materials,
  accessors,
  bufferViews,
  buffers: [{ byteLength }],
  extensionsUsed: ['KHR_materials_clearcoat', 'KHR_materials_emissive_strength'],
}
let jsonText = JSON.stringify(gltf)
while (jsonText.length % 4 !== 0) jsonText += ' '
const jsonBytes = new TextEncoder().encode(jsonText)
const total = 12 + 8 + jsonBytes.length + 8 + bin.length
const out = new Uint8Array(total)
const dv = new DataView(out.buffer)
dv.setUint32(0, 0x46546c67, true) // glTF
dv.setUint32(4, 2, true)
dv.setUint32(8, total, true)
dv.setUint32(12, jsonBytes.length, true)
dv.setUint32(16, 0x4e4f534a, true) // JSON
out.set(jsonBytes, 20)
let p = 20 + jsonBytes.length
dv.setUint32(p, bin.length, true)
dv.setUint32(p + 4, 0x004e4942, true) // BIN
out.set(bin, p + 8)
writeFileSync(outFile, out)

let tris = 0, verts = 0
for (const m of meshes) for (const pr of m.primitives) { tris += accessors[pr.indices].count / 3; verts += accessors[pr.attributes.POSITION].count }
console.log(`Wrote ${outFile}: ${(total / 1024).toFixed(1)} kB, ${tris} tris, ${verts} verts, ${materials.length} materials`)
for (const name of ['FL', 'FR', 'RL', 'RR'] as const) {
  console.log(`  ${wheelNodeNames[name]} centre(glb)=${JSON.stringify(toGlb(wheels[name].centreObj).map((n) => +n.toFixed(3)))} tris=${wheels[name].faces.length}`)
}
