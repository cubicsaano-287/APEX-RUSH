import * as THREE from 'three'
import { seededRandom } from './utils'

/** Procedural canvas textures. All are generated at runtime (no asset files). */

/** Fictional circuit partners used on barriers, boards and the bridge. */
export interface CircuitBrand {
  title: string
  sub: string
  bg: string
  bg2: string
  fg: string
  accent: string
}

export const CIRCUIT_BRANDS: ReadonlyArray<CircuitBrand> = [
  { title: 'APEX RUSH', sub: 'FEEL THE LIMIT', bg: '#101820', bg2: '#080d12', fg: '#f4ecda', accent: '#ff9a3c' },
  { title: 'KESTREL TYRES', sub: 'GRIP FOR EVERY CORNER', bg: '#161c23', bg2: '#0b0f14', fg: '#f2e9d6', accent: '#e9c98d' },
  { title: 'VANTA', sub: 'HIGH PERFORMANCE LUBRICANTS', bg: '#0f4a44', bg2: '#072824', fg: '#f2ecd8', accent: '#ffb257' },
  { title: 'NORTHLINE', sub: 'PRECISION ENGINEERING', bg: '#ece6d9', bg2: '#d5cbb8', fg: '#152024', accent: '#c4271d' },
  { title: 'HELIX OIL', sub: 'ENGINEERED FOR THE LIMIT', bg: '#102742', bg2: '#081522', fg: '#eef3f7', accent: '#5fc7e8' },
  { title: 'VOLT', sub: 'CHARGE THE GRID', bg: '#131518', bg2: '#060708', fg: '#f5f1e6', accent: '#f2d33c' },
  { title: 'MOTEO', sub: 'BUILT TO MOVE', bg: '#e9dfcc', bg2: '#cec2a8', fg: '#1c2933', accent: '#e2702a' },
  { title: 'BRUME', sub: 'RACE DAY READY', bg: '#3b1321', bg2: '#1b0810', fg: '#f6ead8', accent: '#f0a43a' },
]

const DISPLAY_FONT = '"Arial Black", Impact, "Segoe UI", sans-serif'
const TEXT_FONT = '"Segoe UI", Arial, sans-serif'

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

function finish(c: HTMLCanvasElement, anisotropy: number, repeat = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c)
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = anisotropy
  return tex
}

/** Linear data texture for bump / roughness maps (no colour space conversion). */
function finishData(c: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = anisotropy
  return tex
}

export function createCarbonTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128
  const [c, ctx] = canvas(size, size)
  const cell = 8
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const band = Math.floor((x + y * 2) / cell) % 4
      const light = band < 2
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell)
      if (light) {
        g.addColorStop(0, '#242b30')
        g.addColorStop(0.5, '#151a1e')
        g.addColorStop(1, '#0b0e11')
      } else {
        g.addColorStop(0, '#0c0f12')
        g.addColorStop(0.5, '#171c20')
        g.addColorStop(1, '#252c31')
      }
      ctx.fillStyle = g
      ctx.fillRect(x, y, cell, cell)
      ctx.fillStyle = 'rgba(255,255,255,0.045)'
      ctx.fillRect(x, y, cell, 1)
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      ctx.fillRect(x + cell - 1, y, 1, cell)
    }
  }
  const tex = finish(c, anisotropy, true)
  tex.repeat.set(2, 2)
  return tex
}

export interface AsphaltMaps {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
}

/** Asphalt colour, micro-bump and roughness variation (three 512 canvases). */
export function createAsphaltMaps(anisotropy: number): AsphaltMaps {
  const size = 512
  const rng = seededRandom(11)
  const [c, ctx] = canvas(size, size)
  ctx.fillStyle = '#3a3e44'
  ctx.fillRect(0, 0, size, size)

  // Broad tonal patches: old and new tarmac, light wear and oil staining.
  for (let i = 0; i < 95; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 28 + rng() * 90
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const kind = rng()
    const shade = kind < 0.45 ? 0 : 255
    const alpha = kind > 0.85 ? 0.05 : 0.03
    g.addColorStop(0, `rgba(${shade},${shade},${shade},${alpha})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  // Fine aggregate noise.
  const img = ctx.getImageData(0, 0, size, size)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 26
    d[i] = Math.max(0, Math.min(255, d[i] + n))
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n))
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n))
  }
  ctx.putImageData(img, 0, 0)

  // Stone chips, one darker and one lighter set.
  for (let i = 0; i < 4200; i++) {
    const light = rng() > 0.45
    const v = light ? 130 + rng() * 70 : 28 + rng() * 34
    ctx.fillStyle = `rgba(${v},${v},${v + (light ? 5 : 2)},${0.05 + rng() * 0.12})`
    const w = 1 + rng() * 2.1
    ctx.fillRect(rng() * size, rng() * size, w, w * (0.6 + rng() * 0.5))
  }

  // Tar seams and repair strips.
  for (let s = 0; s < 3; s++) {
    ctx.strokeStyle = `rgba(14,16,19,${0.22 + rng() * 0.1})`
    ctx.lineWidth = 2 + rng() * 2
    ctx.beginPath()
    let x = rng() * size
    let y = rng() * size
    ctx.moveTo(x, y)
    const horiz = rng() > 0.5
    for (let k = 0; k < 16; k++) {
      x += horiz ? size / 16 : (rng() - 0.5) * 11
      y += horiz ? (rng() - 0.5) * 11 : size / 16
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  for (let s = 0; s < 5; s++) {
    ctx.fillStyle = `rgba(18,20,23,${0.16 + rng() * 0.12})`
    ctx.fillRect(rng() * size, rng() * size, 26 + rng() * 80, 3 + rng() * 5)
  }

  // Bump map: gritty aggregate height.
  const [bc, bctx] = canvas(256, 256)
  const bimg = bctx.createImageData(256, 256)
  const bd = bimg.data
  for (let i = 0; i < bd.length; i += 4) {
    const r = rng()
    const v = 96 + Math.floor(r * 96)
    bd[i] = v
    bd[i + 1] = v
    bd[i + 2] = v
    bd[i + 3] = 255
  }
  bctx.putImageData(bimg, 0, 0)
  bctx.globalAlpha = 0.5
  for (let i = 0; i < 1900; i++) {
    const v = rng() > 0.5 ? 205 : 45
    bctx.fillStyle = `rgb(${v},${v},${v})`
    bctx.fillRect(rng() * 256, rng() * 256, 1 + rng() * 1.8, 1 + rng() * 1.4)
  }
  bctx.globalAlpha = 1

  // Roughness map: value 1 = matte, lower = rubbered/glossy tarmac.
  const [rc, rctx] = canvas(256, 256)
  rctx.fillStyle = '#dedede'
  rctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 42; i++) {
    const x = rng() * 256
    const y = rng() * 256
    const r = 18 + rng() * 66
    const g = rctx.createRadialGradient(x, y, 0, x, y, r)
    const dark = rng() > 0.4
    g.addColorStop(0, dark ? 'rgba(130,130,130,0.4)' : 'rgba(246,246,246,0.35)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    rctx.fillStyle = g
    rctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const rimg = rctx.getImageData(0, 0, 256, 256)
  const rd = rimg.data
  for (let i = 0; i < rd.length; i += 4) {
    const n = (rng() - 0.5) * 14
    const v = Math.max(90, Math.min(255, rd[i] + n))
    rd[i] = v
    rd[i + 1] = v
    rd[i + 2] = v
  }
  rctx.putImageData(rimg, 0, 0)

  return {
    map: finish(c, anisotropy),
    bumpMap: finishData(bc, anisotropy),
    roughnessMap: finishData(rc, anisotropy),
  }
}

export function createGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512
  const [c, ctx] = canvas(size, size)
  const rng = seededRandom(23)
  ctx.fillStyle = '#47582f'
  ctx.fillRect(0, 0, size, size)

  const tones = ['#546739', '#3f5029', '#61733e', '#374824', '#6c7a43', '#7b7643', '#4c5c31', '#5b6940']
  for (let i = 0; i < 120; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 22 + rng() * 90
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, tones[Math.floor(rng() * tones.length)] + 'b0')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.32 + rng() * 0.12
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.globalAlpha = 1

  // Mown blade strokes.
  for (let i = 0; i < 11000; i++) {
    const x = rng() * size
    const y = rng() * size
    const light = rng() > 0.48
    ctx.strokeStyle = light ? 'rgba(164,172,102,0.22)' : 'rgba(22,32,13,0.24)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rng() - 0.5) * 3.4, y - 2 - rng() * 4.5)
    ctx.stroke()
  }
  // Sparse pale wildflower / dry grass flecks.
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(214,204,164,${0.18 + rng() * 0.2})`
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 1.4, 1 + rng() * 1.4)
  }
  return finish(c, anisotropy)
}

export function createKerbTexture(anisotropy: number): THREE.CanvasTexture {
  // u = across the kerb, v = along the kerb. Two colour blocks per tile.
  const [c, ctx] = canvas(64, 128)
  ctx.fillStyle = '#b9241b'
  ctx.fillRect(0, 0, 64, 64)
  ctx.fillStyle = '#e7dfcf'
  ctx.fillRect(0, 64, 64, 64)
  // Soft shading across the profile and thin painted edges.
  for (const y of [0, 64]) {
    const g = ctx.createLinearGradient(0, y, 0, y + 64)
    g.addColorStop(0, 'rgba(255,255,255,0.16)')
    g.addColorStop(0.2, 'rgba(255,255,255,0)')
    g.addColorStop(0.82, 'rgba(0,0,0,0)')
    g.addColorStop(1, 'rgba(0,0,0,0.28)')
    ctx.fillStyle = g
    ctx.fillRect(0, y, 64, 64)
  }
  ctx.fillStyle = 'rgba(0,0,0,0.34)'
  ctx.fillRect(0, 0, 64, 3)
  ctx.fillRect(0, 64, 64, 3)
  // Worn rubber and paint chips.
  const rng = seededRandom(31)
  for (let i = 0; i < 460; i++) {
    const dark = rng() > 0.35
    ctx.fillStyle = dark ? `rgba(0,0,0,${rng() * 0.14})` : `rgba(255,255,255,${rng() * 0.16})`
    ctx.fillRect(rng() * 64, rng() * 128, 1 + rng() * 3, 1 + rng() * 2)
  }
  // Darker, dirtier outer edge (right side of texture = u near 1).
  const edge = ctx.createLinearGradient(64, 0, 40, 0)
  edge.addColorStop(0, 'rgba(24,20,16,0.38)')
  edge.addColorStop(1, 'rgba(24,20,16,0)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, 64, 128)
  return finish(c, anisotropy)
}

export function createCheckerTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 128)
  const cw = 64
  const ch = 64
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f2eee4' : '#15181c'
      ctx.fillRect(x * cw, y * ch, cw, ch)
    }
  }
  const rng = seededRandom(37)
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rng() * 0.09})`
    ctx.fillRect(rng() * 512, rng() * 128, 2 + rng() * 7, 1 + rng() * 2)
  }
  return finish(c, anisotropy)
}

export function createBarrierTexture(anisotropy: number): THREE.CanvasTexture {
  // 8 sponsor panels in one row. Each cell is 4:1, close to the physical
  // aspect of a 3.2 m x 0.68 m barrier panel, so text stays readable.
  const w = 4096
  const h = 128
  const [c, ctx] = canvas(w, h)
  const rng = seededRandom(41)
  const panels = CIRCUIT_BRANDS.length
  const pw = w / panels
  for (let p = 0; p < panels; p++) {
    const b = CIRCUIT_BRANDS[p]
    const x0 = p * pw
    const g = ctx.createLinearGradient(x0, 0, x0 + pw, h)
    g.addColorStop(0, b.bg)
    g.addColorStop(1, b.bg2)
    ctx.fillStyle = g
    ctx.fillRect(x0, 0, pw, h)

    // Brand graphics: accent block, slashes, rules.
    ctx.fillStyle = b.accent
    ctx.fillRect(x0, 0, 12, h)
    ctx.globalAlpha = 0.16
    ctx.beginPath()
    ctx.moveTo(x0 + pw - 150, 0)
    ctx.lineTo(x0 + pw - 78, 0)
    ctx.lineTo(x0 + pw - 128, h)
    ctx.lineTo(x0 + pw - 200, h)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x0 + pw - 60, 0)
    ctx.lineTo(x0 + pw - 32, 0)
    ctx.lineTo(x0 + pw - 82, h)
    ctx.lineTo(x0 + pw - 110, h)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = b.accent
    ctx.fillRect(x0, h - 8, pw, 8)

    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = b.fg
    ctx.font = `italic 900 62px ${DISPLAY_FONT}`
    ctx.fillText(b.title, x0 + 34, 53, pw - 190)
    ctx.fillStyle = b.accent
    ctx.font = `800 19px ${TEXT_FONT}`
    ctx.fillText(b.sub, x0 + 36, 98, pw - 200)

    // Panel seam.
    ctx.fillStyle = 'rgba(0,0,0,0.38)'
    ctx.fillRect(x0, 0, 4, h)
    ctx.fillStyle = 'rgba(255,255,255,0.10)'
    ctx.fillRect(x0 + 4, 0, 2, h)
  }
  // Top highlight and road dirt along the bottom.
  ctx.fillStyle = 'rgba(255,255,255,0.17)'
  ctx.fillRect(0, 0, w, 4)
  const dirt = ctx.createLinearGradient(0, h - 42, 0, h)
  dirt.addColorStop(0, 'rgba(0,0,0,0)')
  dirt.addColorStop(1, 'rgba(0,0,0,0.32)')
  ctx.fillStyle = dirt
  ctx.fillRect(0, h - 42, w, 42)
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rng() * 0.1})`
    ctx.fillRect(rng() * w, h - 34 + rng() * 34, 2 + rng() * 14, 1 + rng() * 3)
  }
  return finish(c, anisotropy)
}

export function createCrowdTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 1024
  const h = 512
  const [c, ctx] = canvas(w, h)
  const rng = seededRandom(53)
  ctx.fillStyle = '#11161b'
  ctx.fillRect(0, 0, w, h)
  const rows = 10
  const rowH = h / rows
  for (let r = 0; r < rows; r++) {
    const y = r * rowH
    ctx.fillStyle = r % 2 === 0 ? '#18212a' : '#141b22'
    ctx.fillRect(0, y, w, rowH)
    ctx.fillStyle = 'rgba(240,230,210,0.09)'
    ctx.fillRect(0, y + rowH - 3, w, 2)
  }
  const shirts = ['#e6dcc9', '#c4543c', '#2f6f6a', '#27374d', '#d8a342', '#7e8d9c', '#8b3b49', '#b96a33', '#f0a43a', '#1f8a7a', '#e9dfcc', '#3a4f75']
  const skins = ['#d9a47c', '#b9825c', '#8a5a3c', '#e8c2a0', '#6f4630', '#c8956d', '#a07150', '#f0cbaa']
  for (let r = 0; r < rows; r++) {
    const baseY = r * rowH + rowH - 5
    for (let x = 2; x < w - 2; x += 8.5) {
      if (rng() < 0.13) continue
      const jx = x + (rng() - 0.5) * 2.4
      const jy = baseY - rng() * 2
      const shirt = shirts[Math.floor(rng() * shirts.length)]
      const skin = skins[Math.floor(rng() * skins.length)]
      // Raised arms / scarves on some fans.
      const raised = rng() < 0.2
      if (raised) {
        ctx.strokeStyle = shirt
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(jx - 4, jy - 10)
        ctx.lineTo(jx - 6 - rng() * 2, jy - 21 - rng() * 4)
        ctx.moveTo(jx + 4, jy - 10)
        ctx.lineTo(jx + 6 + rng() * 2, jy - 21 - rng() * 4)
        ctx.stroke()
      }
      ctx.fillStyle = shirt
      ctx.beginPath()
      ctx.roundRect(jx - 4.2, jy - 14, 8.4, 15.5, 3)
      ctx.fill()
      // Scarf stripe.
      if (rng() < 0.28) {
        ctx.fillStyle = rng() > 0.5 ? '#f0a43a' : '#e9dfcc'
        ctx.fillRect(jx - 4, jy - 13, 8, 2.6)
      }
      ctx.fillStyle = skin
      ctx.beginPath()
      ctx.arc(jx, jy - 16.3, 2.8, 0, Math.PI * 2)
      ctx.fill()
      if (rng() < 0.22) {
        ctx.fillStyle = rng() > 0.45 ? '#1e8f7f' : '#f0a43a'
        ctx.beginPath()
        ctx.arc(jx, jy - 17.6, 2.9, Math.PI, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  // Shade toward the back and front rail.
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, 'rgba(6,9,13,0.55)')
  g.addColorStop(0.45, 'rgba(6,9,13,0.06)')
  g.addColorStop(1, 'rgba(6,9,13,0.28)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  return finish(c, anisotropy)
}

export function createGantryTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 2048
  const h = 160
  const [c, ctx] = canvas(w, h)
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#18212b')
  g.addColorStop(0.55, '#0f161e')
  g.addColorStop(1, '#080c11')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  // Accent bars and diagonal brand slashes.
  ctx.fillStyle = '#0f4f46'
  ctx.fillRect(0, h - 24, w, 24)
  ctx.fillStyle = '#ff9a3c'
  ctx.fillRect(0, 0, w, 5)
  ctx.fillStyle = '#e9c98d'
  ctx.globalAlpha = 0.85
  for (const x of [0, 250, 1640, 1830]) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + 26, 0)
    ctx.lineTo(x + 78, h - 24)
    ctx.lineTo(x + 52, h - 24)
    ctx.closePath()
    ctx.fill()
  }
  ctx.globalAlpha = 1

  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f4ecda'
  ctx.textAlign = 'center'
  ctx.font = `italic 900 88px ${DISPLAY_FONT}`
  ctx.fillText('APEX RUSH', w / 2, 68, 920)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#e9c98d'
  ctx.font = `800 22px ${TEXT_FONT}`
  ctx.fillText('GRAND', 120, 52)
  ctx.fillText('PRIX', 120, 80)
  ctx.fillStyle = 'rgba(244,236,218,0.65)'
  ctx.font = `600 15px ${TEXT_FONT}`
  ctx.fillText('CIRCUIT', 120, 104)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#f4ecda'
  ctx.font = `800 22px ${TEXT_FONT}`
  ctx.fillText('START / FINISH', w - 120, 52)
  ctx.fillStyle = '#ffb257'
  ctx.font = `700 16px ${TEXT_FONT}`
  ctx.fillText('KESTREL TYRES  •  VANTA  •  NORTHLINE', w - 120, 82)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#f4ecda'
  ctx.font = `700 15px ${TEXT_FONT}`
  ctx.fillText('OFFICIAL CIRCUIT PARTNERS  —  SECTOR 01  —  APEX RUSH RACING', w / 2, h - 12)
  return finish(c, anisotropy, false)
}

export function createRoundelTexture(anisotropy: number, numberText = '07'): THREE.CanvasTexture {
  const size = 256
  const [c, ctx] = canvas(size, size)
  ctx.clearRect(0, 0, size, size)
  ctx.beginPath()
  ctx.arc(128, 128, 112, 0, Math.PI * 2)
  ctx.fillStyle = '#efe6d4'
  ctx.fill()
  ctx.lineWidth = 14
  ctx.strokeStyle = '#0f4a39'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(128, 128, 92, 0, Math.PI * 2)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(15,74,57,0.55)'
  ctx.stroke()
  ctx.fillStyle = '#102a22'
  ctx.font = `italic 900 108px ${DISPLAY_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(numberText, 128, 136)
  return finish(c, anisotropy, false)
}

/** Generic sign face used on buildings and billboards. */
export function createSignTexture(
  anisotropy: number,
  title: string,
  subtitle: string,
  opts: { bg?: string; bg2?: string; fg?: string; accent?: string; width?: number; height?: number } = {},
): THREE.CanvasTexture {
  const w = opts.width ?? 1024
  const h = opts.height ?? 256
  const [c, ctx] = canvas(w, h)
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, opts.bg ?? '#111a21')
  g.addColorStop(1, opts.bg2 ?? '#0a1015')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = opts.accent ?? '#e9c98d'
  ctx.fillRect(18, 18, w - 36, 4)
  ctx.fillRect(18, h - 42, w - 36, 3)
  if (h >= 220) ctx.fillRect(18, h - 34, Math.min(240, w * 0.28), 10)

  // Soft brand slash on the right.
  ctx.save()
  ctx.globalAlpha = 0.13
  ctx.fillStyle = opts.accent ?? '#e9c98d'
  ctx.beginPath()
  ctx.moveTo(w - 180, 0)
  ctx.lineTo(w - 110, 0)
  ctx.lineTo(w - 170, h)
  ctx.lineTo(w - 240, h)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = opts.fg ?? '#f4ecda'
  const titleSize = Math.round(h * 0.4)
  ctx.font = `italic 900 ${titleSize}px ${DISPLAY_FONT}`
  ctx.fillText(title, w / 2, h * 0.46, w - 80)

  if (subtitle) {
    ctx.fillStyle = opts.accent ?? '#e9c98d'
    ctx.font = `700 ${Math.round(h * 0.088)}px ${TEXT_FONT}`
    ctx.fillText(subtitle, w / 2, h * 0.79, w - 120)
  }
  return finish(c, anisotropy, false)
}

/** 4 x 2 atlas of fictional advertising panels for billboards. */
export function createAdAtlas(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(2048, 1024)
  const cw = 512
  const ch = 512
  for (let i = 0; i < 8; i++) {
    const b = CIRCUIT_BRANDS[i]
    const x0 = (i % 4) * cw
    const y0 = Math.floor(i / 4) * ch
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, y0, cw, ch)
    ctx.clip()

    const g = ctx.createLinearGradient(x0, y0, x0 + cw, y0 + ch)
    g.addColorStop(0, b.bg)
    g.addColorStop(1, b.bg2)
    ctx.fillStyle = g
    ctx.fillRect(x0, y0, cw, ch)

    // Large diagonal brand slashes.
    ctx.globalAlpha = 0.2
    ctx.fillStyle = b.accent
    ctx.beginPath()
    ctx.moveTo(x0 + 340, y0)
    ctx.lineTo(x0 + 430, y0)
    ctx.lineTo(x0 + 300, y0 + ch)
    ctx.lineTo(x0 + 210, y0 + ch)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x0 + 462, y0)
    ctx.lineTo(x0 + 496, y0)
    ctx.lineTo(x0 + 366, y0 + ch)
    ctx.lineTo(x0 + 332, y0 + ch)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1

    // Frame: inset rule, accent corner blocks.
    ctx.strokeStyle = b.accent
    ctx.globalAlpha = 0.85
    ctx.lineWidth = 5
    ctx.strokeRect(x0 + 16, y0 + 16, cw - 32, ch - 32)
    ctx.globalAlpha = 1
    ctx.fillStyle = b.accent
    ctx.fillRect(x0 + 16, y0 + 16, 88, 14)
    ctx.fillRect(x0 + 16, y0 + ch - 30, cw - 32, 14)

    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillStyle = b.accent
    ctx.font = `800 21px ${TEXT_FONT}`
    ctx.fillText('OFFICIAL PARTNER', x0 + 38, y0 + 62)

    ctx.fillStyle = b.fg
    ctx.font = `italic 900 98px ${DISPLAY_FONT}`
    ctx.fillText(b.title, x0 + 34, y0 + 232, cw - 80)

    ctx.fillStyle = b.accent
    ctx.font = `800 27px ${TEXT_FONT}`
    ctx.fillText(b.sub, x0 + 38, y0 + 330, cw - 92)

    ctx.fillStyle = b.fg
    ctx.globalAlpha = 0.65
    ctx.font = `700 20px ${TEXT_FONT}`
    ctx.fillText('APEX RUSH GRAND PRIX CIRCUIT', x0 + 38, y0 + ch - 66, cw - 92)
    ctx.globalAlpha = 1
    ctx.restore()
  }
  return finish(c, anisotropy, false)
}

/** Wide banner for the Kestrel bridge over the north straight. */
export function createBridgeTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 2048
  const h = 128
  const [c, ctx] = canvas(w, h)
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#18212a')
  g.addColorStop(0.6, '#0d141b')
  g.addColorStop(1, '#070b0f')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#0f4a44'
  ctx.fillRect(0, h - 16, w, 16)
  ctx.fillStyle = '#e9c98d'
  ctx.fillRect(0, 0, w, 5)
  ctx.fillStyle = '#ff9a3c'
  // Chevrons at both ends.
  for (const dir of [1, -1]) {
    ctx.save()
    ctx.translate(dir > 0 ? 46 : w - 46, 64)
    for (let k = 0; k < 3; k++) {
      ctx.beginPath()
      ctx.moveTo(dir * (k * 22 - 12), -30)
      ctx.lineTo(dir * (k * 22 + 6), -30)
      ctx.lineTo(dir * (k * 22 + 18), 0)
      ctx.lineTo(dir * (k * 22 + 6), 30)
      ctx.lineTo(dir * (k * 22 - 12), 30)
      ctx.lineTo(dir * (k * 22), 0)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#f4ecda'
  ctx.font = `italic 900 72px ${DISPLAY_FONT}`
  ctx.fillText('KESTREL TYRES', 150, 61, 1000)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#e9c98d'
  ctx.font = `800 27px ${TEXT_FONT}`
  ctx.fillText('GRIP FOR EVERY CORNER', w - 150, 63, 650)
  return finish(c, anisotropy, false)
}

/** UV rectangle [u0, v0, u1, v1] for panel `index` in the ad atlas (v up). */
export function adAtlasUv(index: number): [number, number, number, number] {
  const i = ((index % 8) + 8) % 8
  const col = i % 4
  const row = Math.floor(i / 4)
  const u0 = col / 4 + 0.003
  const u1 = (col + 1) / 4 - 0.003
  const vTop = 1 - row / 2 - 0.003
  const vBottom = 1 - (row + 1) / 2 + 0.003
  return [u0, vBottom, u1, vTop]
}

/** Alpha-tested chain-link fence pattern. */
export function createChainLinkTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128
  const [c, ctx] = canvas(size, size)
  ctx.clearRect(0, 0, size, size)
  const step = 16
  ctx.lineCap = 'square'
  // Dark wire body: thin lines keep the fence see-through.
  ctx.strokeStyle = 'rgba(64, 72, 80, 0.88)'
  ctx.lineWidth = 1.5
  for (let k = -size; k <= size * 2; k += step) {
    ctx.beginPath()
    ctx.moveTo(k, 0)
    ctx.lineTo(k + size, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(k, 0)
    ctx.lineTo(k - size, size)
    ctx.stroke()
  }
  // Thin metal highlight along one diagonal set.
  ctx.strokeStyle = 'rgba(190, 200, 210, 0.28)'
  ctx.lineWidth = 0.7
  for (let k = -size; k <= size * 2; k += step) {
    ctx.beginPath()
    ctx.moveTo(k + 1, 0)
    ctx.lineTo(k + size + 1, size)
    ctx.stroke()
  }
  const tex = finish(c, anisotropy)
  tex.premultiplyAlpha = false
  return tex
}

export function createGravelTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256
  const [c, ctx] = canvas(size, size)
  const rng = seededRandom(67)
  ctx.fillStyle = '#9d8b69'
  ctx.fillRect(0, 0, size, size)
  const tones = ['#b5a07a', '#8a795c', '#c7b28a', '#77684f', '#a89570', '#cfbe9a', '#6e634f']
  for (let i = 0; i < 65; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 18 + rng() * 55
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, tones[Math.floor(rng() * tones.length)] + '99')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 4800; i++) {
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)]
    const s = 1 + rng() * 2.4
    ctx.globalAlpha = 0.45 + rng() * 0.45
    ctx.fillRect(rng() * size, rng() * size, s, s * (0.7 + rng() * 0.5))
  }
  ctx.globalAlpha = 1
  // Darker tire-rubber wave near the edges.
  const g = ctx.createLinearGradient(0, 0, 0, size)
  g.addColorStop(0, 'rgba(30,24,16,0.25)')
  g.addColorStop(0.2, 'rgba(30,24,16,0)')
  g.addColorStop(0.8, 'rgba(30,24,16,0)')
  g.addColorStop(1, 'rgba(30,24,16,0.22)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return finish(c, anisotropy)
}

/** Soft dark rubber streaks for the racing-line overlay. */
export function createRubberTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256
  const h = 512
  const [c, ctx] = canvas(w, h)
  const rng = seededRandom(73)
  ctx.clearRect(0, 0, w, h)
  for (let i = 0; i < 54; i++) {
    // Bias streaks toward the centre of the band.
    const cx = w / 2 + (rng() - 0.5) * (w - 70) * (0.4 + rng() * 0.6)
    const half = 4 + rng() * 22
    const a = 0.05 + rng() * 0.2
    const y0 = rng() * h
    const len = 90 + rng() * 420
    const g = ctx.createLinearGradient(cx - half, 0, cx + half, 0)
    g.addColorStop(0, 'rgba(10,11,13,0)')
    g.addColorStop(0.5, `rgba(10,11,13,${a})`)
    g.addColorStop(1, 'rgba(10,11,13,0)')
    ctx.fillStyle = g
    ctx.fillRect(cx - half, y0, half * 2, len)
    if (y0 + len > h) ctx.fillRect(cx - half, y0 - h, half * 2, len)
  }
  for (let i = 0; i < 18; i++) {
    const x = w / 2 + (rng() - 0.5) * (w - 90)
    ctx.fillStyle = `rgba(8,9,11,${0.05 + rng() * 0.1})`
    ctx.fillRect(x, 0, 2 + rng() * 9, h)
  }
  return finish(c, anisotropy)
}

export function createRadialShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128)
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.55, 'rgba(0,0,0,0.25)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  return tex
}
