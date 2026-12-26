/**
 * Build the Kestrel 07, Kestrel Enduro, Talon GT, Talon R and Vesper GT car
 * models from the supplied "car models.zip" GLBs (Poly Molly palette-texture
 * models).
 *
 *   Kestrel 07     (D-tier starter GT)   <- B-tier-gt.glb
 *   Kestrel Enduro (D-tier endurance)    <- S-tier-endurance.glb
 *   Vesper GT      (C-tier sprint GT)    <- B-tier-gt.glb (Kestrel 07 base, restyled)
 *   Talon GT       (B-tier GT)           <- B-tier-gt.glb
 *   Talon R        (B-tier endurance)    <- S-tier-endurance.glb
 *
 * The supplied GLBs stay untouched (Sovereign 24 still uses
 * S-tier-endurance.glb). Each output keeps the supplied geometry, node
 * names and UV layout, and changes only the two palette images:
 *   - a new colour strip (per-vehicle colour scheme),
 *   - a new ORM strip (glossier paint, satin rims, smooth glass),
 *   - 8x larger textures (4096x128) so racing numbers stay sharp,
 *   - two unused strip swatches per car hold the racing-number decals;
 *     the existing roundel / wing-endplate UVs are remapped onto them.
 * No geometry is added, removed or moved for Kestrel 07, Kestrel Enduro,
 * Talon GT and Talon R. Vesper GT also has a `morphs` list (existing
 * vertices moved to reshape the wing, splitter, canards, diffuser, lamps
 * and fenders) and a `parts` list (new fin and rear light bar faces), so it
 * has its own body shape on the Kestrel 07 base model.
 *
 * Usage (from the project root):
 *   bun scripts/buildDerivedModels.ts \
 *     --zip .cloud-attachments/f2063223...zip
 * (or pass --src-bgt <glb> and --src-send <glb> for already extracted files)
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { inflateSync, deflateSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { dirname } from 'node:path'

const SCALE = 8 // palette texels are 16 px wide in the source; x8 = 128 px
const SRC_SWATCHES = 512
const SRC_ROWS = 16

// ------------------------------------------------------------------ PNG io

interface Bitmap {
  width: number
  height: number
  bpp: number
  data: Buffer
}

function decodePng(buf: Buffer): Bitmap {
  let p = 8
  let width = 0
  let height = 0
  let colorType = 0
  const idat: Buffer[] = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const type = buf.toString('ascii', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      colorType = data[9]
    } else if (type === 'IDAT') idat.push(data)
    p += 12 + len
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0
  if (!bpp) throw new Error('Unsupported PNG colour type ' + colorType)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * bpp
  const out = Buffer.alloc(height * stride)
  let prev = Buffer.alloc(stride)
  let q = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[q++]
    const row = raw.subarray(q, q + stride)
    q += stride
    const cur = Buffer.alloc(stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0
      const b = prev[x]
      const c = x >= bpp ? prev[x - bpp] : 0
      let v = row[x]
      if (filter === 1) v += a
      else if (filter === 2) v += b
      else if (filter === 3) v += (a + b) >> 1
      else if (filter === 4) {
        const pa = Math.abs(b - c)
        const pb = Math.abs(a - c)
        const pc = Math.abs(a + b - 2 * c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[x] = v & 255
    }
    cur.copy(out, y * stride)
    prev = cur
  }
  return { width, height, bpp, data: out }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

function encodePngRgb(width: number, height: number, rgb: Buffer): Buffer {
  const stride = width * 3 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    rgb.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

// ------------------------------------------------------------------- colour

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

// 5x7 digit font (rows top to bottom, 1 = ink).
const DIGITS: Record<string, string[]> = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
}

/** Draw text centred in a square bitmap block (top-left corner px, py). */
function drawDigits(
  rgb: Buffer,
  width: number,
  px: number,
  py: number,
  size: number,
  text: string,
  fg: [number, number, number],
  unit: number,
): void {
  const gapCells = 1 // one font cell between digits
  const totalW = (text.length * 5 + (text.length - 1) * gapCells) * unit
  const totalH = 7 * unit
  let x0 = px + Math.round((size - totalW) / 2)
  const y0 = py + Math.round((size - totalH) / 2)
  for (const ch of text) {
    const glyph = DIGITS[ch]
    if (!glyph) throw new Error('no glyph for ' + ch)
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue
        for (let dy = 0; dy < unit; dy++) {
          for (let dx = 0; dx < unit; dx++) {
            const o = ((y0 + r * unit + dy) * width + (x0 + c * unit + dx)) * 3
            rgb[o] = fg[0]
            rgb[o + 1] = fg[1]
            rgb[o + 2] = fg[2]
          }
        }
      }
    }
    x0 += (5 + gapCells) * unit
  }
}

// ------------------------------------------------------------- GLB handling

interface Gltf {
  asset?: { generator?: string; version?: string }
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: { name?: string; mesh?: number; children?: number[] }[]
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; material?: number; indices?: number }[] }[]
  materials?: { name?: string }[]
  textures?: { name?: string; source?: number }[]
  images?: { name?: string; mimeType?: string; bufferView?: number }[]
  accessors?: {
    bufferView?: number
    byteOffset?: number
    componentType: number
    count: number
    type: string
    min?: number[]
    max?: number[]
  }[]
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number }[]
  buffers?: { byteLength: number }[]
}

interface Glb {
  gltf: Gltf
  bin: Buffer
}

function readGlb(buf: Buffer): Glb {
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Gltf
  let p = 20 + jsonLen
  const binLen = buf.readUInt32LE(p)
  const bin = buf.subarray(p + 8, p + 8 + binLen)
  return { gltf, bin }
}

function viewBytes(g: Glb, viewIndex: number): Buffer {
  const bv = g.gltf.bufferViews![viewIndex]
  const off = bv.byteOffset ?? 0
  return g.bin.subarray(off, off + bv.byteLength)
}

/** Assemble a GLB from a glTF JSON object and one binary buffer. */
function writeGlb(gltf: Gltf, bin: Buffer): Buffer {
  gltf.buffers![0].byteLength = bin.length
  let json = Buffer.from(JSON.stringify(gltf), 'utf8')
  const pad = (4 - (json.length % 4)) % 4
  if (pad) json = Buffer.concat([json, Buffer.alloc(pad, 0x20)])
  const binPad = (4 - (bin.length % 4)) % 4
  const binOut = binPad ? Buffer.concat([bin, Buffer.alloc(binPad)]) : bin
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
  return Buffer.concat([head, jh, json, bh, binOut])
}

// Growable binary buffer builder.
class BinBuilder {
  g: Gltf
  chunks: Buffer[] = []
  len = 0
  constructor(g: Gltf, first: Buffer) {
    this.g = g
    this.push(first)
  }
  push(data: Buffer): number {
    const pad = (4 - (this.len % 4)) % 4
    if (pad) {
      this.chunks.push(Buffer.alloc(pad))
      this.len += pad
    }
    const off = this.len
    this.chunks.push(data)
    this.len += data.length
    return off
  }
  done(): Buffer {
    return Buffer.concat(this.chunks, this.len)
  }
}

// -------------------------------------------------------------- UV remapping

interface Remap {
  mesh: string
  /** Source UV window in 512x16 texel space: [tx0, tx1, ty0, ty1]. */
  window: [number, number, number, number]
  toSwatch: number
  /** Which side of the car the faces are on (+X is the left side in this game). */
  filter: 'all' | 'xPos' | 'xNeg'
  /** Mirror U (the left-hand panels are read from the other side). */
  flipU?: boolean
  /** Mirror V (the wing-endplate UV window has V the other way round). */
  flipV?: boolean
  /** Optional |x| range (world units) to split the two faces of a thin plate
   *  (outer face |x| larger, inner face |x| smaller) that share one UV window. */
  absXMin?: number
  absXMax?: number
}

// ------------------------------------------------------ geometry reshaping

interface VertexSelect {
  /** Palette swatch (x bin, multiple of 16) the vertex samples. */
  swatch?: number | readonly number[]
  /** Vertex box in car space (node translation added). */
  absX?: readonly [number, number]
  y?: readonly [number, number]
  z?: readonly [number, number]
}

interface Morph {
  mesh: string
  select: VertexSelect
  /** New vertex position from the current one (car space). */
  map: (x: number, y: number, z: number) => [number, number, number]
}

interface NewPart {
  mesh: string
  /** Palette swatch of the new faces. */
  swatch: number
  /** Points in car space; every 3 points make one triangle, CCW from outside. */
  points: readonly (readonly [number, number, number])[]
}

// ------------------------------------------------------------------ schemes

interface VehicleScheme {
  out: string
  srcName: string
  palette: Record<number, string>
  orm: Record<number, [number, number]>
  decals: { swatch: number; bg: string; fg: string; text: string }[]
  remaps: Remap[]
  /** Optional body reshape: move existing vertices (car space). */
  morphs?: Morph[]
  /** Optional new faces appended to existing meshes (car space). */
  parts?: NewPart[]
}

const KESTREL_07: VehicleScheme = {
  out: 'public/models/cars/kestrel-07.glb',
  srcName: 'car models/B-tier-gt.glb',
  // Kestrel Racing: garage-paint body, cream stripes, carbon aero, bronze accents.
  palette: {
    0: '#1b1b1c', // tyre rubber
    16: '#b9bcc0', // rim ring (garage wheel style range)
    32: '#3c3f44', // wheel spoke well
    48: '#c9a24a', // wheel hub (garage wheel style range)
    64: '#15171a', // carbon floor, sills, vents
    80: '#2e7a5d', // paint (main body)
    96: '#2b2e32', // dark trim
    112: '#202226', // dark trim
    128: '#2e7a5d', // paint (right side)
    144: '#2e7a5d', // paint (left rear)
    160: '#16181b', // carbon aero (splitter, wing, sills)
    176: '#2b3842', // tinted cabin glass
    192: '#35414b', // slate cabin trim
    208: '#2e7a5d', // paint (doors, bonnet, rear)
    224: '#f2ead6', // cream stripe
    240: '#f2ead6', // roundel / lamp strip cream
    256: '#93a4ae', // side glass (semi-transparent material)
    272: '#dcd3ba', // stripe inner
    288: '#23262a', // wing struts
    304: '#c69b3f', // bronze accents (mirrors, wing trim)
    320: '#b9c0c4', // headlight lens
    336: '#8c1712', // tail lamp red
    352: '#4d5760', // steel details
    368: '#6f6c68', // warm grey details (exhaust)
    384: '#202226', // unused strip tail
    400: '#f2ead6', // decal block (roundel "07")
    416: '#202226',
    448: '#202226',
    480: '#202226',
  },
  // [roughness, metalness] per swatch. Paint is fairly metallic (like the
  // generated bodies) so the showroom light does not wash the colour out.
  orm: {
    0: [0xe6, 0x00], // tyres: matte rubber
    16: [0x42, 0xb0], // rims: bright metal (garage wheel style range)
    32: [0x55, 0x55],
    48: [0x42, 0xb0],
    64: [0x70, 0x05], // carbon
    80: [0x4d, 0x85], // gloss metallic paint
    96: [0x60, 0x00],
    112: [0x60, 0x00],
    128: [0x4d, 0x85],
    144: [0x4d, 0x85],
    160: [0x55, 0x05], // satin carbon aero
    176: [0x20, 0x60], // dark glossy glass
    192: [0x55, 0x15],
    208: [0x4d, 0x85],
    224: [0x55, 0x40], // cream stripe
    240: [0x55, 0x40],
    256: [0x16, 0x70], // side glass: smooth, reflective
    272: [0x58, 0x35],
    288: [0x60, 0x00],
    304: [0x40, 0xc0], // bronze accents
    320: [0x1c, 0x40], // headlight lens
    336: [0x38, 0x00], // tail lamp
    352: [0x45, 0x70],
    368: [0x45, 0xa0],
    384: [0x60, 0x00],
    400: [0x55, 0x30],
    416: [0x60, 0x00],
    448: [0x60, 0x00],
    480: [0x60, 0x00],
  },
  decals: [{ swatch: 400, bg: '#f2ead6', fg: '#156b51', text: '07' }],
  // Door number plates (the square face inside the cream swatch 240).
  remaps: [
    { mesh: 'door_l', window: [247.2, 249.76, 7.52, 10.08], toSwatch: 400, filter: 'xPos', flipU: true },
    { mesh: 'door_r', window: [247.2, 249.76, 7.52, 10.08], toSwatch: 400, filter: 'xNeg' },
  ],
}

const TALON_R: VehicleScheme = {
  out: 'public/models/cars/talon-r.glb',
  srcName: 'car models/S-tier-endurance.glb',
  // Talon Endurance: garage-paint body, carbon wing and floor, cream endplates, gold lip.
  palette: {
    0: '#1b1b1c', // tyre rubber
    16: '#2a2c2f', // rim outer (garage wheel style range)
    32: '#b3b7bb', // rim face (garage wheel style range)
    48: '#17191c', // carbon floor and sill
    64: '#1c1f23', // carbon splitter, lamp housings
    80: '#8a1a20', // paint
    96: '#8a1a20', // paint
    112: '#202327', // dark trim
    128: '#8a1a20', // paint
    144: '#8a1a20', // paint
    160: '#191b1f', // carbon rear wing
    176: '#d9a425', // gold accents (front lip, mirrors, fin trim)
    192: '#8a1a20', // paint
    208: '#8a1a20', // paint
    224: '#8a1a20', // paint
    240: '#f2ead6', // cream wing endplates
    256: '#efe6cf', // cream front lip
    272: '#1d2024', // dark canopy roof
    288: '#2e3d49', // windscreen glass
    304: '#55687a', // glass highlight
    320: '#d9a425', // gold sill plates and wing pylons
    336: '#2a2d30', // headlight housing
    352: '#9c1712', // tail light bar
    368: '#6a6e72', // exhaust / diffuser details
    384: '#23262a', // engine-cover fittings
    400: '#f2ead6', // decal block (endplate "62")
    416: '#23262a',
    448: '#23262a',
    480: '#23262a',
  },
  orm: {
    0: [0xe6, 0x00], // tyres
    16: [0x42, 0xb0], // rims (garage wheel style range)
    32: [0x42, 0xb0],
    48: [0x66, 0x05],
    64: [0x55, 0x08],
    80: [0x4d, 0x85], // gloss metallic paint
    96: [0x4d, 0x85],
    112: [0x60, 0x00],
    128: [0x4d, 0x85],
    144: [0x4d, 0x85],
    160: [0x52, 0x08], // satin carbon wing
    176: [0x3a, 0xd0], // gold accents
    192: [0x4d, 0x85],
    208: [0x4d, 0x85],
    224: [0x4d, 0x85],
    240: [0x55, 0x40], // cream endplates
    256: [0x55, 0x40],
    272: [0x30, 0x20], // dark canopy roof
    288: [0x12, 0x70], // glossy reflective glass
    304: [0x14, 0x60],
    320: [0x3a, 0xd0],
    336: [0x1a, 0x30],
    352: [0x38, 0x00], // tail light bar
    368: [0x45, 0xa0],
    384: [0x55, 0x08],
    400: [0x55, 0x40], // endplate decal
    416: [0x55, 0x08],
    448: [0x55, 0x08],
    480: [0x55, 0x08],
  },
  decals: [{ swatch: 400, bg: '#f2ead6', fg: '#8a1a20', text: '62' }],
  // Rear wing endplate outer faces (inside cream swatch 240).
  remaps: [
    { mesh: 'aero', window: [249.184, 249.696, 6.176, 6.304], toSwatch: 400, filter: 'xPos', flipV: true, absXMin: 0.98 },
    { mesh: 'aero', window: [249.184, 249.696, 6.176, 6.304], toSwatch: 400, filter: 'xNeg', flipU: true, flipV: true, absXMin: 0.98 },
  ],
}

const TALON_GT: VehicleScheme = {
  out: 'public/models/cars/talon-gt.glb',
  srcName: 'car models/B-tier-gt.glb',
  // Talon Racing: garage-paint body (default orange), silver-white stripes,
  // carbon aero, gold accents, black door digits on white plates.
  palette: {
    0: '#1a1a1b', // tyre rubber
    16: '#b9bcc0', // rim ring (garage wheel style range)
    32: '#34373c', // wheel spoke well
    48: '#c9a24a', // wheel hub (garage wheel style range)
    64: '#131416', // carbon floor, sills, vents
    80: '#e2702a', // paint (main body)
    96: '#26282c', // dark trim
    112: '#1c1e22', // dark trim
    128: '#e2702a', // paint (right side)
    144: '#e2702a', // paint (left rear)
    160: '#15171a', // carbon aero (splitter, wing, sills)
    176: '#23252a', // tinted cabin glass
    192: '#30333a', // slate cabin trim
    208: '#e2702a', // paint (doors, bonnet, rear)
    224: '#eceef0', // silver-white stripe
    240: '#eceef0', // roundel / lamp strip white
    256: '#8f9ba3', // side glass (semi-transparent material)
    272: '#c9ccd0', // stripe inner
    288: '#1f2226', // wing struts
    304: '#d9a425', // gold accents (mirrors, wing trim)
    320: '#b9c0c4', // headlight lens
    336: '#8c1712', // tail lamp red
    352: '#4a525a', // steel details
    368: '#6c6965', // warm grey details (exhaust)
    384: '#1c1e22', // unused strip tail
    400: '#eceef0', // decal block (roundel "44")
    416: '#1c1e22',
    448: '#1c1e22',
    480: '#1c1e22',
  },
  orm: {
    0: [0xe6, 0x00], // tyres: matte rubber
    16: [0x42, 0xb0], // rims: bright metal (garage wheel style range)
    32: [0x55, 0x55],
    48: [0x42, 0xb0],
    64: [0x70, 0x05], // carbon
    80: [0x4d, 0x85], // gloss metallic paint
    96: [0x60, 0x00],
    112: [0x60, 0x00],
    128: [0x4d, 0x85],
    144: [0x4d, 0x85],
    160: [0x55, 0x05], // satin carbon aero
    176: [0x20, 0x60], // dark glossy glass
    192: [0x55, 0x15],
    208: [0x4d, 0x85],
    224: [0x50, 0x45], // silver-white stripe
    240: [0x50, 0x45],
    256: [0x16, 0x70], // side glass: smooth, reflective
    272: [0x54, 0x38],
    288: [0x60, 0x00],
    304: [0x38, 0xd0], // gold accents
    320: [0x1c, 0x40], // headlight lens
    336: [0x38, 0x00], // tail lamp
    352: [0x45, 0x70],
    368: [0x45, 0xa0],
    384: [0x60, 0x00],
    400: [0x50, 0x45],
    416: [0x60, 0x00],
    448: [0x60, 0x00],
    480: [0x60, 0x00],
  },
  decals: [{ swatch: 400, bg: '#eceef0', fg: '#17181b', text: '44' }],
  // Door number plates (the square face inside the white swatch 240).
  remaps: [
    { mesh: 'door_l', window: [247.2, 249.76, 7.52, 10.08], toSwatch: 400, filter: 'xPos', flipU: true },
    { mesh: 'door_r', window: [247.2, 249.76, 7.52, 10.08], toSwatch: 400, filter: 'xNeg' },
  ],
}

const KESTREL_ENDURO: VehicleScheme = {
  out: 'public/models/cars/kestrel-enduro.glb',
  srcName: 'car models/S-tier-endurance.glb',
  // Kestrel Endurance: garage-paint body (default midnight), carbon wing and
  // floor, cream wing endplates, bronze lip / mirrors / pylons, green digits.
  palette: {
    0: '#1a1a1b', // tyre rubber
    16: '#2a2c2f', // rim outer (garage wheel style range)
    32: '#b3b7bb', // rim face (garage wheel style range)
    48: '#15171a', // carbon floor and sill
    64: '#1b1e22', // carbon splitter, lamp housings
    80: '#162234', // paint
    96: '#162234', // paint
    112: '#1e2126', // dark trim
    128: '#162234', // paint
    144: '#162234', // paint
    160: '#17191d', // carbon rear wing
    176: '#c69b3f', // bronze accents (front lip, mirrors, fin trim)
    192: '#162234', // paint
    208: '#162234', // paint
    224: '#162234', // paint
    240: '#f2ead6', // cream wing endplates
    256: '#efe6cf', // cream front lip
    272: '#1b1e22', // dark canopy roof
    288: '#2b3a46', // windscreen glass
    304: '#4f6272', // glass highlight
    320: '#c69b3f', // bronze sill plates and wing pylons
    336: '#26292c', // headlight housing
    352: '#9c1712', // tail light bar
    368: '#666a6e', // exhaust / diffuser details
    384: '#1f2226', // engine-cover fittings
    400: '#f2ead6', // decal block (endplate "12")
    416: '#1f2226',
    448: '#1f2226',
    480: '#1f2226',
  },
  orm: {
    0: [0xe6, 0x00], // tyres
    16: [0x42, 0xb0], // rims (garage wheel style range)
    32: [0x42, 0xb0],
    48: [0x66, 0x05],
    64: [0x55, 0x08],
    80: [0x4d, 0x85], // gloss metallic paint
    96: [0x4d, 0x85],
    112: [0x60, 0x00],
    128: [0x4d, 0x85],
    144: [0x4d, 0x85],
    160: [0x52, 0x08], // satin carbon wing
    176: [0x40, 0xc0], // bronze accents
    192: [0x4d, 0x85],
    208: [0x4d, 0x85],
    224: [0x4d, 0x85],
    240: [0x55, 0x40], // cream endplates
    256: [0x55, 0x40],
    272: [0x30, 0x20], // dark canopy roof
    288: [0x12, 0x70], // glossy reflective glass
    304: [0x14, 0x60],
    320: [0x40, 0xc0],
    336: [0x1a, 0x30],
    352: [0x38, 0x00], // tail light bar
    368: [0x45, 0xa0],
    384: [0x55, 0x08],
    400: [0x55, 0x40], // endplate decal
    416: [0x55, 0x08],
    448: [0x55, 0x08],
    480: [0x55, 0x08],
  },
  decals: [{ swatch: 400, bg: '#f2ead6', fg: '#156b51', text: '12' }],
  // Rear wing endplate faces (inside cream swatch 240): outer faces (|x| 0.985)
  // and inner faces (|x| 0.973, own UV window). The inner face of one plate is
  // seen from the other side of the car, so it needs the opposite U flip.
  remaps: [
    { mesh: 'aero', window: [249.184, 249.696, 6.176, 6.304], toSwatch: 400, filter: 'xPos', flipV: true, absXMin: 0.98 },
    { mesh: 'aero', window: [249.184, 249.696, 6.176, 6.304], toSwatch: 400, filter: 'xNeg', flipU: true, flipV: true, absXMin: 0.98 },
    { mesh: 'aero', window: [250.08, 251.136, 6.176, 6.304], toSwatch: 400, filter: 'xPos', flipV: true, absXMax: 0.98 },
    { mesh: 'aero', window: [250.08, 251.136, 6.176, 6.304], toSwatch: 400, filter: 'xNeg', flipU: true, flipV: true, absXMax: 0.98 },
  ],
}

const VESPER_GT: VehicleScheme = {
  out: 'public/models/cars/vesper-gt.glb',
  srcName: 'car models/B-tier-gt.glb',
  // Vesper Racing: Kestrel 07 base model with its own livery and shape.
  // Garage-paint body (default cobalt), pearl-white stripes, carbon aero,
  // copper accents, ice-white lamps, "21" (blue digits) on white door plates.
  palette: {
    0: '#1a1a1b', // tyre rubber
    16: '#c3c7cb', // rim ring (garage wheel style range)
    32: '#1a1d21', // wheel spoke well, bonnet vent slats
    48: '#d5d8db', // wheel hub (garage wheel style range)
    64: '#121418', // carbon floor, sills, vents
    80: '#1f5fbf', // paint (main body)
    96: '#23262b', // dark trim
    112: '#181a1e', // dark trim
    128: '#1f5fbf', // paint (right side)
    144: '#1f5fbf', // paint (left rear)
    160: '#181b20', // carbon aero (splitter, wing, sills)
    176: '#1c2634', // tinted cabin glass
    192: '#2a3342', // slate cabin trim
    208: '#1f5fbf', // paint (doors, bonnet, rear, fin)
    224: '#f4f5f7', // pearl-white stripe (roof, engine cover)
    240: '#f4f5f7', // roundel / lamp strip white
    256: '#8c9db2', // side glass (semi-transparent material)
    272: '#e3e7ec', // stripe inner (bonnet)
    288: '#1d2025', // wing struts, canards, front slats
    304: '#c98052', // copper accents (mirrors, wing endplates, trim)
    320: '#d8e9f4', // ice-white headlight lens
    336: '#a3140f', // tail lamp red
    352: '#4b545e', // steel details
    368: '#6f7074', // warm grey details (exhaust)
    384: '#1b1d21', // unused strip tail
    400: '#f4f5f7', // decal block (roundel "21")
    416: '#1b1d21',
    448: '#1b1d21',
    480: '#1b1d21',
  },
  orm: {
    0: [0xe6, 0x00], // tyres: matte rubber
    16: [0x42, 0xb0], // rims: bright metal (garage wheel style range)
    32: [0x55, 0x55],
    48: [0x42, 0xb0],
    64: [0x70, 0x05], // carbon
    80: [0x4d, 0x85], // gloss metallic paint
    96: [0x60, 0x00],
    112: [0x60, 0x00],
    128: [0x4d, 0x85],
    144: [0x4d, 0x85],
    160: [0x55, 0x05], // satin carbon aero
    176: [0x20, 0x60], // dark glossy glass
    192: [0x55, 0x15],
    208: [0x4d, 0x85],
    224: [0x50, 0x45], // pearl-white stripe
    240: [0x50, 0x45],
    256: [0x16, 0x70], // side glass: smooth, reflective
    272: [0x54, 0x38],
    288: [0x60, 0x00],
    304: [0x38, 0xd0], // copper accents
    320: [0x1c, 0x40], // ice-white headlight lens
    336: [0x38, 0x00], // tail lamp
    352: [0x45, 0x70],
    368: [0x45, 0xa0],
    384: [0x60, 0x00],
    400: [0x50, 0x45], // door plates
    416: [0x60, 0x00],
    448: [0x60, 0x00],
    480: [0x60, 0x00],
  },
  decals: [{ swatch: 400, bg: '#f4f5f7', fg: '#1f5fbf', text: '21' }],
  // Door number plates (the square face inside the white swatch 240).
  remaps: [
    { mesh: 'door_l', window: [247.2, 249.76, 7.52, 10.08], toSwatch: 400, filter: 'xPos', flipU: true },
    { mesh: 'door_r', window: [247.2, 249.76, 7.52, 10.08], toSwatch: 400, filter: 'xNeg' },
  ],
  // Body shape, taken from the Kestrel 07 base and changed for Vesper GT:
  // higher, wider rear wing with taller endplates and longer struts; longer,
  // wider splitter; bigger front canards; longer diffuser fins; slimmer and
  // wider headlamps; wider front fenders and rear haunches ("wide body").
  morphs: [
    // Rear wing blade (carbon swatch 160, behind the rear axle, above the deck).
    { mesh: 'aero', select: { swatch: 160, z: [-2.6, -1.9], y: [1.0, 1.4] }, map: (x, y, z) => [x * 1.07, y + 0.085, -2.04 + (z + 2.04) * 1.25] },
    // Rear wing endplates (copper swatch 304): taller, longer, moved outward with the blade.
    { mesh: 'aero', select: { swatch: 304 }, map: (x, y, z) => [Math.sign(x) * (Math.abs(x) + 0.085), 0.93 + (y - 1.01) * 1.913, -2.47 + (z + 2.40) * 1.2558] },
    // Wing struts (swatch 112): taller and leaning back to carry the higher wing.
    { mesh: 'aero', select: { swatch: 112 }, map: (x, y, z) => [x, 0.82 + (y - 0.82) * 1.19, -1.91 + (z + 1.91) * 1.12] },
    // Front splitter (carbon swatch 160, ahead of the front axle).
    { mesh: 'aero', select: { swatch: 160, z: [2.0, 2.6] }, map: (x, y, z) => [x * 1.06, y - 0.012, 2.05 + (z - 2.05) * 1.2] },
    // Front canards (swatch 288): larger dive planes, wider and further forward.
    { mesh: 'aero', select: { swatch: 288 }, map: (x, y, z) => [Math.sign(x) * (0.78 + (Math.abs(x) - 0.78) * 1.28), 0.31 + (y - 0.31) * 1.4, 2.26 + (z - 2.26) * 1.4] },
    // Diffuser fins (carbon swatch 160, under the rear): longer and deeper.
    { mesh: 'aero', select: { swatch: 160, z: [-2.5, -2.0], y: [0, 0.4] }, map: (x, y, z) => [x, 0.28 + (y - 0.28) * 1.25, -2.06 + (z + 2.06) * 1.25] },
    // Headlamps (housings 112, dark inner 160, lens 320): slimmer, wider lamps.
    { mesh: 'lamps', select: { swatch: [112, 160, 320], z: [2.1, 2.4] }, map: (x, y, z) => [Math.sign(x) * (0.65 + (Math.abs(x) - 0.65) * 1.1), 0.44 + (y - 0.44) * 0.75, z] },
    // Rear haunches (paint 80 / 144, carbon 64): wide-body flare.
    { mesh: 'body', select: { swatch: [80, 144, 64], absX: [0.605, 1.1], z: [-2.4, -0.65] }, map: (x, y, z) => [Math.sign(x) * (0.6 + (Math.abs(x) - 0.6) * 1.07), y, z] },
    // Front fenders (paint 80 / 128, carbon 64): wide-body flare.
    { mesh: 'body', select: { swatch: [80, 128, 64], absX: [0.605, 1.1], z: [0.7, 2.4] }, map: (x, y, z) => [Math.sign(x) * (0.6 + (Math.abs(x) - 0.6) * 1.045), y, z] },
  ],
  parts: [
    // Shark fin on the engine cover (paint swatch 208), centre line.
    {
      mesh: 'details',
      swatch: 208,
      points: (() => {
        const t = 0.016
        // Profile in the z-y plane: base y 0.78 (inside the deck), rear z -2.32,
        // front z -1.76 (base of the rear window).
        const L = (y: number, z: number): [number, number, number] => [-t, y, z]
        const R = (y: number, z: number): [number, number, number] => [t, y, z]
        const pts: [number, number, number][] = []
        const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => pts.push(a, b, c)
        // Left face (-X)
        tri(L(0.78, -2.32), L(0.78, -1.76), L(1.06, -1.76)); tri(L(0.78, -2.32), L(1.06, -1.76), L(0.93, -2.32))
        // Right face (+X)
        tri(R(0.78, -2.32), R(0.93, -2.32), R(1.06, -1.76)); tri(R(0.78, -2.32), R(1.06, -1.76), R(0.78, -1.76))
        // Rear face (-Z)
        tri(L(0.78, -2.32), R(0.93, -2.32), R(0.78, -2.32)); tri(L(0.78, -2.32), L(0.93, -2.32), R(0.93, -2.32))
        // Front face (+Z)
        tri(L(0.78, -1.76), R(1.06, -1.76), R(0.78, -1.76)); tri(L(0.78, -1.76), L(1.06, -1.76), R(1.06, -1.76))
        // Top face (slanted up to the front)
        tri(L(0.93, -2.32), L(1.06, -1.76), R(0.93, -2.32)); tri(L(1.06, -1.76), R(1.06, -1.76), R(0.93, -2.32))
        return pts
      })(),
    },
    // Full-width rear light bar (tail lamp red swatch 336) between the two lamps.
    { mesh: 'lamps', swatch: 336, points: boxPoints(-0.68, 0.68, 0.66, 0.70, -2.345, -2.32) },
  ],
}

/** 12 triangles of an axis-aligned box, CCW seen from outside. */
function boxPoints(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): [number, number, number][] {
  const A: [number, number, number] = [x0, y0, z0]
  const B: [number, number, number] = [x1, y0, z0]
  const C: [number, number, number] = [x1, y1, z0]
  const D: [number, number, number] = [x0, y1, z0]
  const E: [number, number, number] = [x0, y0, z1]
  const F: [number, number, number] = [x1, y0, z1]
  const G: [number, number, number] = [x1, y1, z1]
  const H: [number, number, number] = [x0, y1, z1]
  return [A, C, B, A, D, C, E, F, G, E, G, H, A, B, F, A, F, E, D, H, G, D, G, C, A, E, H, A, H, D, B, C, G, B, G, F]
}

// ------------------------------------------------------------------- build

function buildVehicle(srcBuf: Buffer, scheme: VehicleScheme): Buffer {
  const g = readGlb(srcBuf)
  const gltf = g.gltf
  const nSwatch = SRC_SWATCHES // swatches are indexed in 512-space
  const W = nSwatch * SCALE
  const H = SRC_ROWS * SCALE

  // --- read the supplied images (0 = palette colour, 1 = palette ORM)
  const paletteView = gltf.images![0].bufferView!
  const ormView = gltf.images![1].bufferView!
  const srcPal = decodePng(viewFromBuffer(g, paletteView))
  const srcOrm = decodePng(viewFromBuffer(g, ormView))
  if (srcPal.width !== SRC_SWATCHES || srcPal.height !== SRC_ROWS) {
    throw new Error(`Unexpected palette size ${srcPal.width}x${srcPal.height}`)
  }

  // --- new colour strip
  const rgb = Buffer.alloc(W * H * 3)
  for (let b = 0; b < SRC_SWATCHES / 16; b++) {
    const key = b * 16
    const override = scheme.palette[key]
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < SCALE * 16; x++) {
        const o = (y * W + b * SCALE * 16 + x) * 3
        if (override) {
          const c = hexRgb(override)
          rgb[o] = c[0]
          rgb[o + 1] = c[1]
          rgb[o + 2] = c[2]
        } else {
          const s = (Math.min(SRC_ROWS - 1, Math.floor(y / SCALE)) * srcPal.width + key + 8) * srcPal.bpp
          rgb[o] = srcPal.data[s]
          rgb[o + 1] = srcPal.data[s + 1]
          rgb[o + 2] = srcPal.data[s + 2]
        }
      }
    }
  }
  for (const d of scheme.decals) {
    const px = d.swatch * SCALE
    const size = 16 * SCALE
    const bg = hexRgb(d.bg)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const o = (y * W + px + x) * 3
        rgb[o] = bg[0]
        rgb[o + 1] = bg[1]
        rgb[o + 2] = bg[2]
      }
    }
    drawDigits(rgb, W, px, 0, size, d.text, hexRgb(d.fg), 10)
  }

  // --- new ORM strip (R = occlusion, G = roughness, B = metalness)
  const orm = Buffer.alloc(W * H * 3)
  for (let b = 0; b < SRC_SWATCHES / 16; b++) {
    const key = b * 16
    const override = scheme.orm[key]
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < SCALE * 16; x++) {
        const o = (y * W + b * SCALE * 16 + x) * 3
        if (override) {
          orm[o] = 255
          orm[o + 1] = override[0]
          orm[o + 2] = override[1]
        } else {
          const s = (Math.min(SRC_ROWS - 1, Math.floor(y / SCALE)) * srcOrm.width + key + 8) * srcOrm.bpp
          orm[o] = srcOrm.data[s]
          orm[o + 1] = srcOrm.data[s + 1]
          orm[o + 2] = srcOrm.data[s + 2]
        }
      }
    }
  }

  // --- remap the roundel / endplate UVs onto the decal swatches (read from the
  //     original buffer, before view offsets are rebuilt below)
  const uvWork = new Map<number, Float32Array>()
  const uvPatches: { accIndex: number; data: Buffer }[] = []
  for (const remap of scheme.remaps) {
    const meshIndex = gltf.meshes!.findIndex((m) => m.name === remap.mesh)
    if (meshIndex < 0) throw new Error('mesh not found: ' + remap.mesh)
    let matched = 0
    for (const prim of gltf.meshes![meshIndex].primitives) {
      const accIndex = prim.attributes.TEXCOORD_0
      if (accIndex === undefined || prim.attributes.POSITION === undefined) continue
      const acc = gltf.accessors![accIndex]
      if (acc.componentType !== 5126 || acc.type !== 'VEC2') throw new Error('unsupported UV accessor')
      const srcView = gltf.bufferViews![acc.bufferView!]
      const srcOff = srcView.byteOffset ?? 0
      const stride = srcView.byteStride ?? 8
      const accOff = acc.byteOffset ?? 0
      // One working UV array per accessor, so several remaps on the same mesh
      // add up instead of the last one replacing the others.
      let uv = uvWork.get(accIndex)
      if (!uv) {
        uv = new Float32Array(acc.count * 2)
        for (let i = 0; i < acc.count; i++) {
          uv[i * 2] = g.bin.readFloatLE(srcOff + accOff + i * stride)
          uv[i * 2 + 1] = g.bin.readFloatLE(srcOff + accOff + i * stride + 4)
        }
        uvWork.set(accIndex, uv)
      }
      const posAcc = gltf.accessors![prim.attributes.POSITION]
      const posView = gltf.bufferViews![posAcc.bufferView!]
      const posOff = (posView.byteOffset ?? 0) + (posAcc.byteOffset ?? 0)
      const posStride = posView.byteStride ?? 12
      const pos = {
        count: posAcc.count,
        data: Array.from({ length: posAcc.count }, (_, i) => g.bin.readFloatLE(posOff + i * posStride)),
      }
      const [x0, x1, y0, y1] = remap.window
      const eps = 0.002
      const sel: number[] = []
      for (let i = 0; i < acc.count; i++) {
        const tx = uv[i * 2] * SRC_SWATCHES
        const ty = (1 - uv[i * 2 + 1]) * SRC_ROWS
        if (tx < x0 - eps || tx > x1 + eps || ty < y0 - eps || ty > y1 + eps) continue
        const px = pos.data[i]
        if (remap.filter === 'xPos' && px <= 0) continue
        if (remap.filter === 'xNeg' && px >= 0) continue
        const ax = Math.abs(px)
        if (remap.absXMin !== undefined && ax < remap.absXMin) continue
        if (remap.absXMax !== undefined && ax > remap.absXMax) continue
        sel.push(i)
      }
      if (sel.length === 0) continue
      matched++
      console.log(`  remap ${remap.mesh} [${remap.filter}]: ${sel.length} verts in tx ${x0}..${x1} ty ${y0}..${y1} -> swatch ${remap.toSwatch}${remap.flipU ? ' (mirrored)' : ''}`)
      for (const i of sel) {
        const tx = uv[i * 2] * SRC_SWATCHES
        const ty = (1 - uv[i * 2 + 1]) * SRC_ROWS
        let nx = (tx - x0) / (x1 - x0)
        if (remap.flipU) nx = 1 - nx
        let ny = (ty - y0) / (y1 - y0)
        if (remap.flipV) ny = 1 - ny
        uv[i * 2] = (remap.toSwatch + nx * 16) / SRC_SWATCHES
        uv[i * 2 + 1] = 1 - ny
      }
      const patchData = Buffer.from(uv.buffer.slice(uv.byteOffset, uv.byteOffset + uv.byteLength))
      const existing = uvPatches.find((p) => p.accIndex === accIndex)
      if (existing) existing.data = patchData
      else uvPatches.push({ accIndex, data: patchData })
    }
    if (matched === 0) throw new Error(`no UVs in window [${remap.window.join(', ')}] of ${remap.mesh}`)
  }

  // --- geometry reshaping (optional): move selected vertices, then rebuild
  //     their normals, and append new faces to existing meshes
  const viewReplace = new Map<number, Buffer>()
  const f32ToBuf = (arr: Float32Array): Buffer => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)
  const readF32 = (viewIdx: number): Float32Array => {
    const data = viewFromBuffer(g, viewIdx)
    const out = new Float32Array(data.length / 4)
    for (let i = 0; i < out.length; i++) out[i] = data.readFloatLE(i * 4)
    return out
  }
  const meshNodeT = (meshIndex: number): [number, number, number] => {
    const node = gltf.nodes!.find((n) => n.mesh === meshIndex)
    const t = (node as { translation?: number[] } | undefined)?.translation
    return t ? [t[0] ?? 0, t[1] ?? 0, t[2] ?? 0] : [0, 0, 0]
  }
  const morphTouched = new Set<number>()
  const morphWork = new Map<number, Float32Array>()
  for (const morph of scheme.morphs ?? []) {
    const meshIndex = gltf.meshes!.findIndex((m) => m.name === morph.mesh)
    if (meshIndex < 0) throw new Error('mesh not found: ' + morph.mesh)
    const [tx, ty, tz] = meshNodeT(meshIndex)
    let matched = 0
    for (const prim of gltf.meshes![meshIndex].primitives) {
      const posAccIndex = prim.attributes.POSITION
      const uvAccIndex = prim.attributes.TEXCOORD_0
      if (posAccIndex === undefined || uvAccIndex === undefined) continue
      const posAcc = gltf.accessors![posAccIndex]
      const uvAcc = gltf.accessors![uvAccIndex]
      let pos = morphWork.get(posAccIndex)
      if (!pos) {
        pos = readF32(posAcc.bufferView!)
        morphWork.set(posAccIndex, pos)
      }
      const uv = readF32(uvAcc.bufferView!)
      const sel = morph.select
      const swatches = sel.swatch === undefined ? null : Array.isArray(sel.swatch) ? sel.swatch : [sel.swatch]
      const inRange = (v: number, r: readonly [number, number] | undefined) => r === undefined || (v >= r[0] && v <= r[1])
      for (let i = 0; i < posAcc.count; i++) {
        const sw = Math.floor((uv[i * 2] * SRC_SWATCHES) / 16) * 16
        if (swatches && !swatches.includes(sw)) continue
        const x = pos[i * 3] + tx
        const y = pos[i * 3 + 1] + ty
        const z = pos[i * 3 + 2] + tz
        if (!inRange(Math.abs(x), sel.absX) || !inRange(y, sel.y) || !inRange(z, sel.z)) continue
        const [nx, ny, nz] = morph.map(x, y, z)
        pos[i * 3] = nx - tx
        pos[i * 3 + 1] = ny - ty
        pos[i * 3 + 2] = nz - tz
        matched++
      }
      if (matched > 0) morphTouched.add(posAccIndex)
    }
    if (matched === 0) throw new Error(`morph of ${morph.mesh} selected no vertices`)
    console.log(`  morph ${morph.mesh}: moved ${matched} verts`)
  }
  // Rebuild the sunken normals from faces for every morphed position accessor
  // (area-weighted, so flat panels stay flat and curved parts stay smooth).
  for (const posAccIndex of morphTouched) {
    const posAcc = gltf.accessors![posAccIndex]
    const pos = morphWork.get(posAccIndex)!
    let min = [Infinity, Infinity, Infinity]
    let max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < posAcc.count; i++) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], pos[i * 3 + k])
        max[k] = Math.max(max[k], pos[i * 3 + k])
      }
    }
    posAcc.min = min
    posAcc.max = max
    viewReplace.set(posAcc.bufferView!, f32ToBuf(pos))
    // find the primitive that uses this position accessor
    for (const mesh of gltf.meshes!) {
      for (const prim of mesh.primitives) {
        if (prim.attributes.POSITION !== posAccIndex || prim.attributes.NORMAL === undefined) continue
        const nrmAcc = gltf.accessors![prim.attributes.NORMAL]
        const nrm = new Float32Array(posAcc.count * 3)
        if (prim.indices !== undefined) {
          const idxAcc = gltf.accessors![prim.indices]
          const idxData = viewFromBuffer(g, idxAcc.bufferView!)
          const readIdx = (k: number) => (idxAcc.componentType === 5123 ? idxData.readUInt16LE(k * 2) : idxData.readUInt32LE(k * 4))
          for (let t = 0; t < idxAcc.count; t += 3) {
            const a = readIdx(t)
            const b = readIdx(t + 1)
            const c = readIdx(t + 2)
            const ux = pos[b * 3] - pos[a * 3]
            const uy = pos[b * 3 + 1] - pos[a * 3 + 1]
            const uz = pos[b * 3 + 2] - pos[a * 3 + 2]
            const vx = pos[c * 3] - pos[a * 3]
            const vy = pos[c * 3 + 1] - pos[a * 3 + 1]
            const vz = pos[c * 3 + 2] - pos[a * 3 + 2]
            const fx = uy * vz - uz * vy
            const fy = uz * vx - ux * vz
            const fz = ux * vy - uy * vx
            for (const v of [a, b, c]) {
              nrm[v * 3] += fx
              nrm[v * 3 + 1] += fy
              nrm[v * 3 + 2] += fz
            }
          }
        }
        for (let i = 0; i < posAcc.count; i++) {
          const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2])
          if (l > 1e-12) {
            nrm[i * 3] /= l
            nrm[i * 3 + 1] /= l
            nrm[i * 3 + 2] /= l
          } else {
            nrm[i * 3] = 0
            nrm[i * 3 + 1] = 1
            nrm[i * 3 + 2] = 0
          }
        }
        viewReplace.set(nrmAcc.bufferView!, f32ToBuf(nrm))
      }
    }
  }
  // New faces: one extra primitive per part, same material as the target mesh.
  const addView = (type: 'pos' | 'nrm' | 'uv' | 'idx', data: Buffer, target?: number): number => {
    const vi = gltf.bufferViews!.length
    gltf.bufferViews!.push({ buffer: 0, byteOffset: 0, byteLength: data.length, ...(target ? { target } : {}) })
    viewReplace.set(vi, data)
    return vi
  }
  for (const part of scheme.parts ?? []) {
    const meshIndex = gltf.meshes!.findIndex((m) => m.name === part.mesh)
    if (meshIndex < 0) throw new Error('mesh not found: ' + part.mesh)
    const mesh = gltf.meshes![meshIndex]
    const material = mesh.primitives[0].material ?? 0
    const count = part.points.length
    if (count === 0 || count % 3 !== 0) throw new Error(`part of ${part.mesh}: points must be whole triangles`)
    const pos = new Float32Array(count * 3)
    const nrm = new Float32Array(count * 3)
    const uv = new Float32Array(count * 2)
    const u0 = (part.swatch + 8) / SRC_SWATCHES
    for (let t = 0; t < count; t += 3) {
      const a = part.points[t]
      const b = part.points[t + 1]
      const c = part.points[t + 2]
      const ux = b[0] - a[0]
      const uy = b[1] - a[1]
      const uz = b[2] - a[2]
      const vx = c[0] - a[0]
      const vy = c[1] - a[1]
      const vz = c[2] - a[2]
      let fx = uy * vz - uz * vy
      let fy = uz * vx - ux * vz
      let fz = ux * vy - uy * vx
      const l = Math.hypot(fx, fy, fz) || 1
      fx /= l
      fy /= l
      fz /= l
      for (let k = 0; k < 3; k++) {
        const p = part.points[t + k]
        pos[(t + k) * 3] = p[0]
        pos[(t + k) * 3 + 1] = p[1]
        pos[(t + k) * 3 + 2] = p[2]
        nrm[(t + k) * 3] = fx
        nrm[(t + k) * 3 + 1] = fy
        nrm[(t + k) * 3 + 2] = fz
        uv[(t + k) * 2] = u0
        uv[(t + k) * 2 + 1] = 0.5
      }
    }
    const indices = new Uint16Array(count)
    for (let i = 0; i < count; i++) indices[i] = i
    const posView = addView('pos', f32ToBuf(pos), 34962)
    const nrmView = addView('nrm', f32ToBuf(nrm), 34962)
    const uvView = addView('uv', f32ToBuf(uv), 34962)
    const idxView = addView('idx', Buffer.from(indices.buffer), 34963)
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], pos[i * 3 + k])
        max[k] = Math.max(max[k], pos[i * 3 + k])
      }
    }
    const acc = (bufferView: number, componentType: number, n: number, type: string, extra: object = {}) => {
      gltf.accessors!.push({ bufferView, componentType, count: n, type, ...extra })
      return gltf.accessors!.length - 1
    }
    const posAccIndex = acc(posView, 5126, count, 'VEC3', { min, max })
    const nrmAccIndex = acc(nrmView, 5126, count, 'VEC3')
    const uvAccIndex = acc(uvView, 5126, count, 'VEC2')
    const idxAccIndex = acc(idxView, 5123, count, 'SCALAR')
    mesh.primitives.push({
      attributes: { POSITION: posAccIndex, NORMAL: nrmAccIndex, TEXCOORD_0: uvAccIndex },
      material,
      indices: idxAccIndex,
    })
    console.log(`  part added to ${part.mesh}: ${count / 3} tris, swatch ${part.swatch}`)
  }

  // --- rebuild binary buffer: copy original views, swap the two images,
  //     append the patched UV accessors
  const b = new BinBuilder(gltf, Buffer.alloc(0))
  const palPng = encodePngRgb(W, H, rgb)
  const ormPng = encodePngRgb(W, H, orm)
  for (let i = 0; i < gltf.bufferViews!.length; i++) {
    const bv = gltf.bufferViews![i]
    const data = viewReplace.get(i) ?? (i === paletteView ? palPng : i === ormView ? ormPng : viewFromBuffer(g, i))
    bv.byteOffset = b.push(data)
    bv.byteLength = data.length
    if (i === paletteView || i === ormView) delete bv.byteStride
  }
  for (const patch of uvPatches) {
    const viewIndex = gltf.bufferViews!.length
    gltf.bufferViews!.push({ buffer: 0, byteOffset: b.push(patch.data), byteLength: patch.data.length })
    const acc = gltf.accessors![patch.accIndex]
    acc.bufferView = viewIndex
    acc.byteOffset = 0
  }

  const bin = b.done()
  gltf.buffers = [{ byteLength: bin.length }]
  return writeGlb(gltf, bin)
}

function viewFromBuffer(g: Glb, viewIndex: number): Buffer {
  const bv = g.gltf.bufferViews![viewIndex]
  const off = bv.byteOffset ?? 0
  return Buffer.from(g.bin.subarray(off, off + bv.byteLength))
}

// --------------------------------------------------------------------- main

function arg(name: string): string | undefined {
  const i = process.argv.indexOf('--' + name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const zip = arg('zip')
const srcBgt = arg('src-bgt')
const srcSend = arg('src-send')
if (!zip && (!srcBgt || !srcSend)) {
  console.log('usage: bun scripts/buildDerivedModels.ts --zip <car models.zip> | --src-bgt <glb> --src-send <glb>')
  process.exit(1)
}

function member(memberName: string): Buffer {
  const r = spawnSync('unzip', ['-p', zip!, memberName], { maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) throw new Error('unzip failed for ' + memberName + ': ' + r.stderr.toString())
  return r.stdout as Buffer
}

const srcs: Record<string, Buffer> = {}
if (srcBgt) srcs['car models/B-tier-gt.glb'] = readFileSync(srcBgt)
if (srcSend) srcs['car models/S-tier-endurance.glb'] = readFileSync(srcSend)

for (const scheme of [KESTREL_07, TALON_R, TALON_GT, KESTREL_ENDURO, VESPER_GT]) {
  console.log(`\n${scheme.out} <- ${scheme.srcName}`)
  const src = srcs[scheme.srcName] ?? member(scheme.srcName)
  const out = buildVehicle(src, scheme)
  mkdirSync(dirname(scheme.out), { recursive: true })
  writeFileSync(scheme.out, out)
  console.log(`  wrote ${scheme.out} (${out.length} bytes)`)
}
