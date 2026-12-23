import * as THREE from 'three'
import { seededRandom } from './utils'

/** Procedural canvas textures. All are generated at runtime (no asset files). */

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

export function createAsphaltTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512
  const [c, ctx] = canvas(size, size)
  const rng = seededRandom(11)
  ctx.fillStyle = '#3c4046'
  ctx.fillRect(0, 0, size, size)

  for (let i = 0; i < 70; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 35 + rng() * 80
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const shade = rng() > 0.5 ? 255 : 0
    g.addColorStop(0, `rgba(${shade},${shade},${shade},0.05)`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  const img = ctx.getImageData(0, 0, size, size)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 24
    d[i] = Math.max(0, Math.min(255, d[i] + n))
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n))
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n))
  }
  ctx.putImageData(img, 0, 0)

  for (let i = 0; i < 2800; i++) {
    const v = 120 + rng() * 80
    ctx.fillStyle = `rgba(${v},${v},${v + 4},${0.04 + rng() * 0.11})`
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 1.6, 1 + rng() * 1.6)
  }
  return finish(c, anisotropy)
}

export function createGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512
  const [c, ctx] = canvas(size, size)
  const rng = seededRandom(23)
  ctx.fillStyle = '#4e5a33'
  ctx.fillRect(0, 0, size, size)

  const tones = ['#59673a', '#455029', '#647140', '#3d4826', '#707839', '#6c6a35']
  for (let i = 0; i < 90; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 25 + rng() * 85
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, tones[Math.floor(rng() * tones.length)] + 'aa')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.35
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.globalAlpha = 1

  for (let i = 0; i < 9000; i++) {
    const x = rng() * size
    const y = rng() * size
    const light = rng() > 0.5
    ctx.strokeStyle = light ? 'rgba(150,160,96,0.20)' : 'rgba(24,34,14,0.22)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rng() - 0.5) * 3, y - 2 - rng() * 4)
    ctx.stroke()
  }
  return finish(c, anisotropy)
}

export function createKerbTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(32, 64)
  ctx.fillStyle = '#c4271d'
  ctx.fillRect(0, 0, 32, 32)
  ctx.fillStyle = '#ece6d8'
  ctx.fillRect(0, 32, 32, 32)
  // subtle wear
  const rng = seededRandom(31)
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rng() * 0.10})`
    ctx.fillRect(rng() * 32, rng() * 64, 1 + rng() * 2, 1 + rng() * 2)
  }
  return finish(c, anisotropy)
}

export function createCheckerTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 32)
  const cell = 16
  for (let y = 0; y < 32 / cell; y++) {
    for (let x = 0; x < 128 / cell; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f0ece2' : '#15181c'
      ctx.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  return finish(c, anisotropy)
}

const SPONSORS = ['APEX RUSH', 'KESTREL TYRES', 'VANTA', 'NORTHLINE', 'HELIX OIL', 'APEX RUSH', 'VOLT', 'MOTEO']

export function createBarrierTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 2048
  const h = 128
  const [c, ctx] = canvas(w, h)
  const rng = seededRandom(41)
  ctx.fillStyle = '#d8d4cb'
  ctx.fillRect(0, 0, w, h)

  const panels = SPONSORS.length
  const pw = w / panels
  for (let p = 0; p < panels; p++) {
    const dark = p % 4 === 1
    ctx.fillStyle = dark ? '#0f4a44' : p % 4 === 3 ? '#1c2228' : '#d8d4cb'
    ctx.fillRect(p * pw, 0, pw, h)
    ctx.fillStyle = dark ? '#f1e7d3' : p % 4 === 3 ? '#e9c98d' : '#16211f'
    ctx.font = 'italic 800 44px "Arial Black", Impact, "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(SPONSORS[p], p * pw + pw / 2, 52, pw - 34)
    // panel seam
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    ctx.fillRect(p * pw, 0, 3, h)
  }
  // top rail & bottom band
  ctx.fillStyle = '#20262c'
  ctx.fillRect(0, 0, w, 9)
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(0, 9, w, 3)
  ctx.fillStyle = '#11181d'
  ctx.fillRect(0, h - 12, w, 12)
  // wear
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rng() * 0.08})`
    ctx.fillRect(rng() * w, h - 30 + rng() * 30, 2 + rng() * 12, 1 + rng() * 3)
  }
  return finish(c, anisotropy)
}

export function createCrowdTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512
  const h = 256
  const [c, ctx] = canvas(w, h)
  const rng = seededRandom(53)
  ctx.fillStyle = '#13171c'
  ctx.fillRect(0, 0, w, h)
  const rows = 7
  const rowH = h / rows
  for (let r = 0; r < rows; r++) {
    const y = r * rowH
    ctx.fillStyle = r % 2 === 0 ? '#1b222a' : '#161c23'
    ctx.fillRect(0, y, w, rowH)
    ctx.fillStyle = 'rgba(240,230,210,0.10)'
    ctx.fillRect(0, y + rowH - 3, w, 2)
  }
  const shirts = ['#e6dcc9', '#c4543c', '#2f6f6a', '#27374d', '#d8a342', '#7e8d9c', '#8b3b49', '#b96a33']
  const skins = ['#d9a47c', '#b9825c', '#8a5a3c', '#e8c2a0', '#6f4630', '#c8956d']
  for (let r = 0; r < rows; r++) {
    const baseY = r * rowH + rowH - 6
    for (let x = 4; x < w - 4; x += 9) {
      if (rng() < 0.14) continue
      const jx = x + (rng() - 0.5) * 2
      const jy = baseY - rng() * 2
      ctx.fillStyle = skins[Math.floor(rng() * skins.length)]
      ctx.beginPath()
      ctx.arc(jx, jy - 15, 2.7, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = shirts[Math.floor(rng() * shirts.length)]
      ctx.beginPath()
      ctx.roundRect(jx - 4, jy - 13, 8, 15, 3)
      ctx.fill()
    }
  }
  // shade toward the back
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, 'rgba(6,9,13,0.55)')
  g.addColorStop(0.45, 'rgba(6,9,13,0.08)')
  g.addColorStop(1, 'rgba(6,9,13,0.30)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  return finish(c, anisotropy)
}

export function createGantryTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 1024
  const h = 160
  const [c, ctx] = canvas(w, h)
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#171e26')
  g.addColorStop(1, '#0c1116')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = '#0f4a44'
  ctx.fillRect(0, h - 26, w, 26)
  ctx.fillStyle = '#e9c98d'
  ctx.fillRect(0, 14, w, 3)
  ctx.fillRect(0, h - 32, w, 2)

  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f4ecda'
  ctx.textAlign = 'center'
  ctx.font = 'italic 900 82px "Arial Black", Impact, "Segoe UI", sans-serif'
  ctx.fillText('APEX RUSH', w / 2, 74, 660)

  ctx.font = '700 22px "Segoe UI", Arial, sans-serif'
  ctx.fillStyle = '#e9c98d'
  ctx.textAlign = 'left'
  ctx.fillText('GRAND', 34, 72)
  ctx.fillText('CIRCUIT', 34, 100)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#f4ecda'
  ctx.fillText('SECTOR 01', w - 34, 72)
  ctx.fillStyle = 'rgba(244,236,218,0.62)'
  ctx.fillText('APEX RUSH RACING', w - 34, 100)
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
  ctx.font = 'italic 900 108px "Arial Black", Impact, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(numberText, 128, 136)
  const tex = finish(c, anisotropy, false)
  return tex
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

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = opts.fg ?? '#f4ecda'
  const titleSize = Math.round(h * 0.4)
  ctx.font = `italic 900 ${titleSize}px "Arial Black", Impact, "Segoe UI", sans-serif`
  ctx.fillText(title, w / 2, h * 0.46, w - 80)

  if (subtitle) {
    ctx.fillStyle = opts.accent ?? '#e9c98d'
    ctx.font = `700 ${Math.round(h * 0.088)}px "Segoe UI", Arial, sans-serif`
    ctx.fillText(subtitle, w / 2, h * 0.79, w - 120)
  }
  return finish(c, anisotropy, false)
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
