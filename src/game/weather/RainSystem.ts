import * as THREE from 'three'
import type { EnvironmentConfig } from '../environments/types'
import type { TunnelZone } from '../environments/tunnels'
import type { ClimateFrame } from './types'
import { qualityProfile } from '../quality'

const RAIN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCam;
  uniform float uBox;
  uniform float uHeight;
  uniform float uGround;
  uniform float uSpeed;
  uniform float uLength;
  uniform vec2 uWind;
  attribute vec3 aSeed;
  attribute float aEnd;
  varying float vFade;

  void main() {
    float speed = uSpeed * (0.82 + aSeed.x * 0.36);
    float fall = mod(aSeed.y * uBox - uTime * speed, uBox) + uGround;
    float x = mod(aSeed.x * uBox + uTime * uWind.x + 1000.0, uBox) - uBox * 0.5 + uCam.x;
    float z = mod(aSeed.z * uBox + uTime * uWind.y + 1000.0, uBox) - uBox * 0.5 + uCam.z;
    vec3 base = vec3(x, fall, z);
    vec3 dir = normalize(vec3(-uWind.x / uSpeed, 1.0, -uWind.y / uSpeed));
    float len = uLength * (0.7 + aSeed.y * 0.6);
    vec3 pos = base + (1.0 - aEnd) * dir * len;
    // Fade far drops and drops about to enter the ground.
    float dist = distance(pos, uCam);
    vFade = (1.0 - smoothstep(uBox * 0.34, uBox * 0.58, dist)) * smoothstep(0.0, 1.4, fall - uGround);
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  }
`

const RAIN_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;

  void main() {
    if (uOpacity * vFade < 0.004) discard;
    gl_FragColor = vec4(uColor, uOpacity * vFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/**
 * One GPU-driven rain layer. Each drop is a short line segment whose position
 * is computed in the vertex shader from a seed and the time uniform, so the
 * CPU never writes particle buffers. The layer follows the camera and wraps
 * inside a box. Low quality draws fewer drops with the same buffers.
 */
export class RainSystem {
  readonly mesh: THREE.LineSegments
  private readonly material: THREE.ShaderMaterial
  private readonly box = 28
  private readonly height = 24
  private readonly total: number
  private drawn: number
  private time = 0
  private tunnels: TunnelZone[] = []
  private shelter = 0

  constructor(scene: THREE.Scene, env: EnvironmentConfig) {
    this.total = Math.max(240, env.weather.rain.drops)
    const seeds = new Float32Array(this.total * 2 * 3)
    const ends = new Float32Array(this.total * 2)
    for (let i = 0; i < this.total; i++) {
      const sx = Math.random()
      const sy = Math.random()
      const sz = Math.random()
      for (let k = 0; k < 2; k++) {
        const v = i * 2 + k
        seeds[v * 3] = sx
        seeds[v * 3 + 1] = sy
        seeds[v * 3 + 2] = sz
        ends[v] = k
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3))
    geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1))
    // Positions are generated in the shader. A small dummy position attribute
    // keeps three.js happy about vertex counts and draw ranges.
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.total * 2 * 3), 3))
    this.drawn = this.total

    const r = env.weather.rain
    this.material = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERTEX,
      fragmentShader: RAIN_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uBox: { value: this.box },
        uHeight: { value: this.height },
        uGround: { value: 0.35 },
        uSpeed: { value: r.speed },
        uLength: { value: r.length },
        uWind: { value: new THREE.Vector2(r.wind[0], r.wind[1]) },
        uColor: { value: new THREE.Color(r.color) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.NormalBlending,
    })
    this.mesh = new THREE.LineSegments(geo, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.mesh.visible = false
    this.mesh.name = 'rain-layer'
    scene.add(this.mesh)
  }

  /** Tunnel volumes where rain is sheltered by a roof. */
  setTunnelZones(zones: TunnelZone[]): void {
    this.tunnels = zones
  }

  /** True when a point is under a tunnel roof. */
  private isSheltered(p: THREE.Vector3): boolean {
    for (const t of this.tunnels) {
      if (p.y >= t.height) continue
      const dx = p.x - t.x
      const dz = p.z - t.z
      const along = dx * t.dirX + dz * t.dirZ
      if (Math.abs(along) > t.halfLength) continue
      const lateral = dx * t.leftX + dz * t.leftZ
      if (Math.abs(lateral) <= t.halfWidth) return true
    }
    return false
  }

  /** Apply the current climate frame. dt = 0 freezes the streaks. */
  update(dt: number, camera: THREE.Camera, frame: ClimateFrame, env: EnvironmentConfig): void {
    const r = env.weather.rain
    const rainScale = qualityProfile(frame.quality).rainScale
    const low = rainScale < 0.5
    const wantDrawn = Math.min(this.total, Math.max(160, Math.round(this.total * rainScale)))
    if (wantDrawn !== this.drawn) {
      this.drawn = wantDrawn
      this.mesh.geometry.setDrawRange(0, wantDrawn * 2)
    }
    // Fade all rain out while the view is under a tunnel roof.
    const sheltered = this.tunnels.length > 0 && this.isSheltered(camera.position)
    const target = sheltered ? 1 : 0
    if (dt > 0) {
      const rate = target > this.shelter ? 12 : 5
      this.shelter += (target - this.shelter) * (1 - Math.exp(-dt * rate))
      if (this.shelter < 0.002) this.shelter = 0
      if (this.shelter > 0.998) this.shelter = 1
    }
    const opacity = frame.rain * r.opacity * (low ? 0.9 : 1) * (1 - this.shelter)
    this.mesh.visible = opacity > 0.006 && frame.rain > 0.01
    if (!this.mesh.visible) return
    this.time += dt
    const u = this.material.uniforms
    ;(u.uTime as THREE.IUniform<number>).value = this.time
    ;(u.uCam as THREE.IUniform<THREE.Vector3>).value.copy(camera.position)
    ;(u.uSpeed as THREE.IUniform<number>).value = r.speed
    ;(u.uLength as THREE.IUniform<number>).value = r.length
    ;(u.uWind as THREE.IUniform<THREE.Vector2>).value.set(r.wind[0], r.wind[1])
    ;(u.uOpacity as THREE.IUniform<number>).value = opacity
    ;(u.uColor as THREE.IUniform<THREE.Color>).value.setHex(r.color)
  }

  get dropsDrawn(): number {
    return this.mesh.visible ? Math.round(this.drawn * (1 - this.shelter)) : 0
  }

  /** 0..1: how strongly rain is currently hidden by a tunnel roof. */
  get shelterFactor(): number {
    return this.shelter
  }

  get particleSource(): string {
    return 'gpu-line-segments'
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
