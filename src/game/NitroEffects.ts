import * as THREE from 'three'
import type { Vehicle } from './Vehicle'

const MAX_PARTICLES = 96
const DEFAULT_EXHAUSTS = [
  { x: -0.25, y: -0.175, z: -2.04 },
  { x: 0.25, y: -0.175, z: -2.04 },
]

const PARTICLE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (420.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`

const PARTICLE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float a = texture2D(uMap, gl_PointCoord).a;
    if (a * vAlpha < 0.01) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`

interface Particle {
  alive: boolean
  life: number
  maxLife: number
  size: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  r: number
  g: number
  b: number
}

function makeGlowTexture(): THREE.Texture {
  const size = 64
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.28, 'rgba(210,248,255,0.85)')
  grad.addColorStop(0.62, 'rgba(90,205,255,0.32)')
  grad.addColorStop(1, 'rgba(40,140,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

/**
 * Exhaust flames, glowing particles and a soft rear light for one car's nitro.
 * Everything is hidden when boost power is zero, so idle cars pay no draw cost.
 */
export class NitroEffects {
  private readonly vehicle: Vehicle
  private readonly exhausts: Array<{ x: number; y: number; z: number }>
  private readonly root = new THREE.Group()
  private readonly flameOuter: THREE.Mesh[] = []
  private readonly flameInner: THREE.Mesh[] = []
  private readonly outerMat: THREE.MeshBasicMaterial
  private readonly innerMat: THREE.MeshBasicMaterial
  private readonly light: THREE.PointLight
  private readonly lightGain: number
  private readonly lightOn: boolean
  private readonly points: THREE.Points
  private readonly posAttr: THREE.BufferAttribute
  private readonly alphaAttr: THREE.BufferAttribute
  private readonly sizeAttr: THREE.BufferAttribute
  private readonly colorAttr: THREE.BufferAttribute
  private readonly particles: Particle[] = []
  private readonly tmp = new THREE.Vector3()
  private time = 0
  private emitAcc = 0
  private emitSide = 0
  private wasActive = false
  private cursor = 0

  constructor(vehicle: Vehicle, scene: THREE.Scene, strongLight = false) {
    this.vehicle = vehicle
    // Flames sit at the exhaust tips of the car's body model.
    const tips = vehicle.model.exhausts.map(([x, y, z]) => ({ x, y, z }))
    this.exhausts = tips.length > 0 ? tips : DEFAULT_EXHAUSTS
    this.lightGain = strongLight ? 10 : 5
    this.lightOn = strongLight
    this.outerMat = new THREE.MeshBasicMaterial({
      color: 0x49d4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.innerMat = new THREE.MeshBasicMaterial({
      color: 0xf2feff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const outerGeo = new THREE.ConeGeometry(0.11, 0.95, 12, 1, true)
    outerGeo.rotateX(-Math.PI / 2)
    outerGeo.translate(0, 0, -0.475)
    const innerGeo = new THREE.ConeGeometry(0.06, 0.64, 10, 1, true)
    innerGeo.rotateX(-Math.PI / 2)
    innerGeo.translate(0, 0, -0.32)

    for (const ex of this.exhausts) {
      const outer = new THREE.Mesh(outerGeo, this.outerMat)
      outer.position.set(ex.x, ex.y, ex.z)
      outer.visible = false
      outer.frustumCulled = false
      outer.renderOrder = 4
      this.root.add(outer)
      this.flameOuter.push(outer)

      const inner = new THREE.Mesh(innerGeo, this.innerMat)
      inner.position.set(ex.x, ex.y, ex.z)
      inner.visible = false
      inner.frustumCulled = false
      inner.renderOrder = 5
      this.root.add(inner)
      this.flameInner.push(inner)
    }
    // The player's glow light stays in the light list from the start (intensity
    // 0 when off). Toggling a light's visibility changes the scene light count,
    // which makes Three.js rebuild every shader and causes a frame hitch.
    this.light = new THREE.PointLight(0x62dcff, 0, 7, 2)
    this.light.position.set(0, -0.1, -2.5)
    this.light.visible = this.lightOn
    this.root.add(this.light)
    vehicle.model.root.add(this.root)

    // Particle pool (world-space so the trail stays behind the car).
    const positions = new Float32Array(MAX_PARTICLES * 3)
    const alphas = new Float32Array(MAX_PARTICLES)
    const sizes = new Float32Array(MAX_PARTICLES)
    const colors = new Float32Array(MAX_PARTICLES * 3)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        alive: false,
        life: 0,
        maxLife: 1,
        size: 0.2,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
      })
    }
    const geo = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage)
    this.sizeAttr = new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage)
    this.colorAttr = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('position', this.posAttr)
    geo.setAttribute('aAlpha', this.alphaAttr)
    geo.setAttribute('aSize', this.sizeAttr)
    geo.setAttribute('aColor', this.colorAttr)
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: makeGlowTexture() } },
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 3
    scene.add(this.points)
  }

  private emit(power: number, burst = false): void {
    const v = this.vehicle
    const p = this.particles[this.cursor]
    this.cursor = (this.cursor + 1) % MAX_PARTICLES
    const ex = this.exhausts[this.emitSide]
    this.emitSide = (this.emitSide + 1) % this.exhausts.length
    this.tmp.set(ex.x, ex.y, ex.z).applyQuaternion(v.quaternion).add(v.position)
    const fx = Math.sin(v.yawAngle)
    const fz = Math.cos(v.yawAngle)
    const rx = Math.cos(v.yawAngle)
    const rz = -Math.sin(v.yawAngle)
    const sideJit = (Math.random() - 0.5) * (burst ? 1.1 : 0.55)
    const back = (burst ? 7 : 3.2) + Math.random() * 3.5 * (0.4 + power)
    const life = 0.17 + Math.random() * 0.2 * (0.6 + power)
    const hot = Math.random() < 0.3
    p.alive = true
    p.life = life
    p.maxLife = life
    p.size = (burst ? 0.2 : 0.13) + Math.random() * 0.15
    p.x = this.tmp.x
    p.y = this.tmp.y + (Math.random() - 0.5) * 0.05
    p.z = this.tmp.z
    p.vx = v.velocity.x * 0.42 - fx * back + rx * sideJit
    p.vy = v.velocity.y * 0.2 + 0.15 + Math.random() * (burst ? 1.0 : 0.5)
    p.vz = v.velocity.z * 0.42 - fz * back + rz * sideJit
    if (hot) {
      p.r = 1.25
      p.g = 1.35
      p.b = 1.45
    } else {
      p.r = 0.32 + Math.random() * 0.2
      p.g = 0.82 + Math.random() * 0.22
      p.b = 1.15 + Math.random() * 0.25
    }
  }

  /** Update the visuals for the current rendered frame. */
  update(dt: number, power: number, active: boolean): void {
    const p = Math.max(0, Math.min(1, power))
    this.time += dt
    if (active && !this.wasActive) {
      for (let i = 0; i < 9; i++) this.emit(Math.max(0.6, p), true)
      this.emitAcc += 0.3
    }
    this.wasActive = active && p > 0.02

    // Exhaust cones and rear light.
    const show = p > 0.025
    const flicker = 0.84 + 0.16 * Math.sin(this.time * 46) + 0.05 * Math.sin(this.time * 113)
    for (let i = 0; i < this.exhausts.length; i++) {
      const outer = this.flameOuter[i]
      const inner = this.flameInner[i]
      outer.visible = show
      inner.visible = show
      if (!show) continue
      const flick = flicker + (i === 0 ? 0.04 : -0.04)
      const len = p * (0.72 + 0.32 * flick)
      const wide = 0.55 + 0.45 * p
      outer.scale.set(wide, wide, len)
      inner.scale.set(wide, wide, len * 0.82)
    }
    this.outerMat.opacity = show ? Math.min(0.9, p * 0.95) * flicker : 0
    this.innerMat.opacity = show ? Math.min(1, p * 1.25) * flicker : 0
    this.light.intensity = this.lightOn && show ? p * this.lightGain * flicker : 0

    // Emit new trail particles.
    if (p > 0.06 && dt > 0) this.emitAcc += dt * (26 + 78 * p)
    let guard = 0
    while (this.emitAcc >= 1 && guard < 12) {
      this.emitAcc -= 1
      this.emit(p)
      guard++
    }
    if (this.emitAcc > 6) this.emitAcc = 0

    const pos = this.posAttr.array as Float32Array
    const alpha = this.alphaAttr.array as Float32Array
    const size = this.sizeAttr.array as Float32Array
    const col = this.colorAttr.array as Float32Array
    for (let i = 0; i < this.particles.length; i++) {
      const q = this.particles[i]
      if (q.alive) {
        q.life -= dt
        if (q.life <= 0) {
          q.alive = false
        } else {
          q.x += q.vx * dt
          q.y += q.vy * dt
          q.z += q.vz * dt
          q.vx *= 1 - 1.9 * dt
          q.vy *= 1 - 1.1 * dt
          q.vz *= 1 - 1.9 * dt
          q.vy += 0.9 * dt
        }
      }
      if (q.alive) {
        const age = 1 - q.life / q.maxLife
        pos[i * 3] = q.x
        pos[i * 3 + 1] = q.y
        pos[i * 3 + 2] = q.z
        alpha[i] = Math.pow(1 - age, 1.35)
        size[i] = q.size * (0.7 + age * 1.15)
        col[i * 3] = q.r
        col[i * 3 + 1] = q.g
        col[i * 3 + 2] = q.b
      } else {
        alpha[i] = 0
        size[i] = 0
      }
    }
    this.posAttr.needsUpdate = true
    this.alphaAttr.needsUpdate = true
    this.sizeAttr.needsUpdate = true
    this.colorAttr.needsUpdate = true
  }
}
