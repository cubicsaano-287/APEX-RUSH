import * as THREE from 'three'
import { seededRandom } from '../utils'

/** Procedural textures for environment-specific scenery (no asset files). */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

function finish(c: HTMLCanvasElement, anisotropy: number, repeat = true, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c)
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = anisotropy
  return tex
}

/** Ocean / lagoon colour and bump maps. Scroll both offsets to animate waves. */
export function createWaterMaps(anisotropy: number): {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
} {
  const size = 256
  const rng = seededRandom(511)
  const [c, ctx] = canvas(size, size)
  ctx.fillStyle = '#86b6c4'
  ctx.fillRect(0, 0, size, size)
  const tones = ['#cfe8ec', '#7fb0bc', '#6aa0ad', '#b1d6dc', '#568f9d', '#e8f6f8']
  for (let i = 0; i < 160; i++) {
    const x = rng() * size
    const y = rng() * size
    const w = 18 + rng() * 70
    const h = 2 + rng() * 5
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)]
    ctx.globalAlpha = 0.16 + rng() * 0.22
    ctx.beginPath()
    ctx.ellipse(x, y, w, h, (rng() - 0.5) * 0.22, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 70; i++) {
    const x = rng() * size
    const y = rng() * size
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = 0.8 + rng()
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + 14 + rng() * 22, y - 2 + rng() * 4, x + 34 + rng() * 34, y + (rng() - 0.5) * 4)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  const map = finish(c, anisotropy)

  const [bc, bctx] = canvas(size, size)
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, size, size)
  const brng = seededRandom(733)
  for (let i = 0; i < 130; i++) {
    const x = brng() * size
    const y = brng() * size
    const v = brng() > 0.5 ? 255 : 0
    bctx.strokeStyle = `rgba(${v},${v},${v},${0.16 + brng() * 0.3})`
    bctx.lineWidth = 2 + brng() * 5
    bctx.beginPath()
    bctx.moveTo(x, y)
    bctx.quadraticCurveTo(x + 20 + brng() * 30, y - 6 + brng() * 12, x + 46 + brng() * 40, y + (brng() - 0.5) * 10)
    bctx.stroke()
  }
  const bumpMap = finish(bc, anisotropy, true, false)
  return { map, bumpMap }
}

/** Warm rippled desert sand. */
export function createSandTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512
  const rng = seededRandom(811)
  const [c, ctx] = canvas(size, size)
  ctx.fillStyle = '#c99a66'
  ctx.fillRect(0, 0, size, size)
  const tones = ['#d8ab76', '#bd8c59', '#e0b682', '#b07f4e', '#d2a06a', '#e7c08d']
  for (let i = 0; i < 110; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 26 + rng() * 95
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, tones[Math.floor(rng() * tones.length)] + '99')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.34 + rng() * 0.14
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.globalAlpha = 1
  // Wind ripples running across the tile.
  for (let r = 0; r < 22; r++) {
    const baseY = (r / 22) * size + (rng() - 0.5) * 8
    ctx.beginPath()
    for (let x = 0; x <= size; x += 8) {
      const y = baseY + Math.sin(x * 0.045 + r * 0.9) * 5 + Math.sin(x * 0.11 + r) * 1.6
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = 'rgba(255,228,188,0.26)'
    ctx.lineWidth = 2.2
    ctx.stroke()
    ctx.strokeStyle = 'rgba(104,72,40,0.18)'
    ctx.lineWidth = 1.2
    ctx.stroke()
  }
  for (let i = 0; i < 450; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(246,222,188,0.5)' : 'rgba(92,64,38,0.45)'
    const s = 0.8 + rng() * 1.8
    ctx.fillRect(rng() * size, rng() * size, s, s)
  }
  return finish(c, anisotropy)
}

/** Dark urban ground: paving slabs, stains and cracks for the night city. */
export function createUrbanGroundTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512
  const rng = seededRandom(907)
  const [c, ctx] = canvas(size, size)
  ctx.fillStyle = '#2a2d38'
  ctx.fillRect(0, 0, size, size)
  const tones = ['#232631', '#333746', '#1d202a', '#3a3e4f', '#282b38']
  for (let i = 0; i < 90; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 30 + rng() * 110
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, tones[Math.floor(rng() * tones.length)] + 'aa')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.35
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.globalAlpha = 1
  // Paving slab joints.
  ctx.strokeStyle = 'rgba(10,12,18,0.65)'
  ctx.lineWidth = 2
  for (let k = 0; k <= 4; k++) {
    const p = (k / 4) * size
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, p)
    ctx.lineTo(size, p)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(110,120,150,0.14)'
  ctx.lineWidth = 1
  for (let k = 0; k <= 4; k++) {
    const p = (k / 4) * size + 2
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, p)
    ctx.lineTo(size, p)
    ctx.stroke()
  }
  // Cracks.
  for (let i = 0; i < 14; i++) {
    let x = rng() * size
    let y = rng() * size
    ctx.strokeStyle = 'rgba(8,10,14,0.55)'
    ctx.lineWidth = 1 + rng()
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 46
      y += (rng() - 0.5) * 46
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(160,170,200,0.14)' : 'rgba(5,6,10,0.3)'
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2)
  }
  return finish(c, anisotropy)
}

/** Skyscraper facade textures: unlit glass by day, lit windows by night. */
export function createFacadeTextures(anisotropy: number): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } {
  const paint = (mode: 'day' | 'night'): THREE.CanvasTexture => {
    const w = 256
    const h = 512
    const rng = seededRandom(1301)
    const [c, ctx] = canvas(w, h)
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    if (mode === 'night') {
      bg.addColorStop(0, '#0b1020')
      bg.addColorStop(0.6, '#080c18')
      bg.addColorStop(1, '#060810')
    } else {
      bg.addColorStop(0, '#3b4c66')
      bg.addColorStop(0.6, '#2a3a52')
      bg.addColorStop(1, '#1f2c40')
    }
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    // Vertical structural fins.
    ctx.fillStyle = mode === 'night' ? 'rgba(3,5,10,0.85)' : 'rgba(16,24,38,0.75)'
    for (let x = 0; x < w; x += 42) ctx.fillRect(x, 0, 5, h)

    const cols = 6
    const rows = 16
    const cw = w / cols
    const ch = h / rows
    const lit = ['#ffdca4', '#ffeac8', '#a9dcff', '#7fd6ff', '#ff9fd8', '#c9b3ff', '#fff6e0']
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw + 7
        const y = r * ch + 7
        const ww = cw - 14
        const wh = ch - 14
        const on = rng() < 0.46
        if (on) {
          // Consume the same random values in both modes so the layout matches.
          const colHex = lit[Math.floor(rng() * lit.length)]
          const hasBlind = rng() < 0.5
          const hasMullion = rng() < 0.35
          const blindFrac = 0.25 + rng() * 0.35
          if (mode === 'night') {
            ctx.fillStyle = colHex
            ctx.globalAlpha = 0.75
            ctx.fillRect(x, y, ww, wh)
            ctx.globalAlpha = 0.22
            ctx.fillStyle = '#08101c'
            if (hasBlind) ctx.fillRect(x, y, ww, wh * blindFrac)
            if (hasMullion) ctx.fillRect(x + ww * 0.45, y, ww * 0.12, wh)
          } else {
            // Daylight: unlit glass with a soft sky reflection, no warm glow.
            ctx.globalAlpha = 1
            ctx.fillStyle = '#334a66'
            ctx.fillRect(x, y, ww, wh)
            ctx.fillStyle = 'rgba(150,190,235,0.24)'
            ctx.fillRect(x, y, ww, wh * 0.34)
            ctx.fillStyle = 'rgba(18,28,44,0.35)'
            if (hasBlind) ctx.fillRect(x, y, ww, wh * blindFrac)
            if (hasMullion) ctx.fillRect(x + ww * 0.45, y, ww * 0.12, wh)
          }
        } else {
          const which = rng() < 0.5
          ctx.globalAlpha = 1
          if (mode === 'night') {
            ctx.fillStyle = which ? '#0e1830' : '#101d38'
            ctx.fillRect(x, y, ww, wh)
            ctx.fillStyle = 'rgba(70,120,190,0.18)'
          } else {
            ctx.fillStyle = which ? '#243349' : '#2b3d56'
            ctx.fillRect(x, y, ww, wh)
            ctx.fillStyle = 'rgba(150,190,235,0.14)'
          }
          ctx.fillRect(x, y, ww, wh * 0.3)
        }
      }
      // Floor band.
      ctx.globalAlpha = 0.5
      ctx.fillStyle = mode === 'night' ? '#05070d' : '#1b2638'
      ctx.fillRect(0, r * ch, w, 3)
    }
    ctx.globalAlpha = 1
    // Rooftop crown strip.
    const top = ctx.createLinearGradient(0, 0, 0, 26)
    if (mode === 'night') {
      top.addColorStop(0, '#1a2444')
      top.addColorStop(1, 'rgba(10,14,26,0)')
    } else {
      top.addColorStop(0, '#5a6c85')
      top.addColorStop(1, 'rgba(42,56,76,0)')
    }
    ctx.fillStyle = top
    ctx.fillRect(0, 0, w, 26)
    return finish(c, anisotropy)
  }
  return { day: paint('day'), night: paint('night') }
}

export const NEON_SIGN_BRANDS: ReadonlyArray<{ text: string; color: string; glow: string; sub: string }> = [
  { text: 'APEX RUSH', color: '#ff4fb0', glow: '#ff2f9a', sub: 'NIGHT SERIES' },
  { text: 'NEON GP', color: '#46ecff', glow: '#27e6ff', sub: 'ROUND 07' },
  { text: 'VOLT', color: '#ffe35c', glow: '#ffd12e', sub: 'CHARGE THE GRID' },
  { text: 'VANTA', color: '#5cffc8', glow: '#2de6c8', sub: 'HIGH PERFORMANCE' },
  { text: 'MOTEO', color: '#ff9d4a', glow: '#ff7a2a', sub: 'BUILT TO MOVE' },
  { text: 'NORTHLINE', color: '#8fb7ff', glow: '#5a8dff', sub: 'PRECISION' },
  { text: 'HELIX OIL', color: '#ff6a5c', glow: '#ff3f3f', sub: 'ENGINEERED' },
  { text: 'KESTREL', color: '#ffd98a', glow: '#ffb347', sub: 'TYRES' },
]

/** 2 x 4 atlas of glowing neon signs. UV index order is row-major from the top. */
export function createNeonAtlas(anisotropy: number): {
  map: THREE.CanvasTexture
  uv: (index: number) => [number, number, number, number]
} {
  const w = 2048
  const h = 1024
  const [c, ctx] = canvas(w, h)
  ctx.fillStyle = '#02030a'
  ctx.fillRect(0, 0, w, h)
  const pw = w / 2
  const ph = h / 4
  NEON_SIGN_BRANDS.forEach((b, i) => {
    const col = i % 2
    const row = Math.floor(i / 2)
    const x0 = col * pw
    const y0 = row * ph
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, y0, pw, ph)
    ctx.clip()
    // Dark panel with a soft coloured inner glow.
    const g = ctx.createLinearGradient(x0, y0, x0 + pw, y0 + ph)
    g.addColorStop(0, '#080b18')
    g.addColorStop(1, '#03040b')
    ctx.fillStyle = g
    ctx.fillRect(x0, y0, pw, ph)
    const rg = ctx.createRadialGradient(x0 + pw / 2, y0 + ph / 2, 10, x0 + pw / 2, y0 + ph / 2, pw * 0.55)
    rg.addColorStop(0, b.glow + '3a')
    rg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = rg
    ctx.fillRect(x0, y0, pw, ph)

    // Neon frame.
    ctx.strokeStyle = b.color
    ctx.lineWidth = 6
    ctx.shadowColor = b.glow
    ctx.shadowBlur = 24
    const pad = 20
    ctx.strokeRect(x0 + pad, y0 + pad, pw - pad * 2, ph - pad * 2)
    ctx.shadowBlur = 0
    ctx.strokeStyle = b.color
    ctx.lineWidth = 2
    ctx.strokeRect(x0 + pad + 12, y0 + pad + 12, pw - (pad + 12) * 2, ph - (pad + 12) * 2)

    // Main neon text.
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'italic 900 132px "Arial Black", Impact, "Segoe UI", sans-serif'
    const maxTextWidth = pw - 150
    const metrics = ctx.measureText(b.text)
    if (metrics.width > maxTextWidth) {
      const size = Math.floor((132 * maxTextWidth) / metrics.width)
      ctx.font = `italic 900 ${size}px "Arial Black", Impact, "Segoe UI", sans-serif`
    }
    ctx.shadowColor = b.glow
    ctx.shadowBlur = 46
    ctx.fillStyle = b.color
    ctx.fillText(b.text, x0 + pw / 2, y0 + ph * 0.45)
    ctx.shadowBlur = 16
    ctx.fillStyle = '#ffffff'
    ctx.globalAlpha = 0.55
    ctx.fillText(b.text, x0 + pw / 2, y0 + ph * 0.45)
    ctx.globalAlpha = 1
    ctx.shadowBlur = 0

    // Sub line.
    ctx.font = '800 30px "Segoe UI", Arial, sans-serif'
    ctx.fillStyle = b.color
    ctx.globalAlpha = 0.85
    ctx.fillText(b.sub, x0 + pw / 2, y0 + ph * 0.78)
    ctx.globalAlpha = 1
    ctx.restore()
  })
  const map = finish(c, anisotropy, false)
  return {
    map,
    uv: (index: number): [number, number, number, number] => {
      const i = ((index % 8) + 8) % 8
      const col = i % 2
      const row = Math.floor(i / 2)
      return [col / 2, 1 - (row + 1) / 4, (col + 1) / 2, 1 - row / 4]
    },
  }
}

/** Light stratified rock texture; multiply by instance colours for red/grey rock. */
export function createRockTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256
  const rng = seededRandom(1511)
  const [c, ctx] = canvas(size, size)
  ctx.fillStyle = '#d6d0c6'
  ctx.fillRect(0, 0, size, size)
  for (let b = 0; b < 26; b++) {
    const y = (b / 26) * size + (rng() - 0.5) * 6
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,248,236,0.28)' : 'rgba(74,62,52,0.24)'
    ctx.lineWidth = 2 + rng() * 5
    ctx.beginPath()
    for (let x = 0; x <= size; x += 10) {
      const yy = y + Math.sin(x * 0.035 + b * 1.4) * 4
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
  }
  for (let i = 0; i < 160; i++) {
    const x = rng() * size
    const y = rng() * size
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.2)' : 'rgba(50,42,36,0.2)'
    ctx.beginPath()
    ctx.ellipse(x, y, 4 + rng() * 18, 2 + rng() * 7, rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  return finish(c, anisotropy)
}
