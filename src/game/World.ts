import * as THREE from 'three'
import type { EnvironmentConfig } from './environments/types'
import type { FxQuality, SkyMood } from './weather/types'
import { QUALITY_PROFILES, qualityProfile, type QualityProfile } from './quality'

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uBottom;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uCloudTint;
  uniform vec3 uCloudShade;
  uniform vec3 uHaze;
  uniform float uHazeStrength;
  uniform float uCloudCover;
  uniform float uCloudOpacity;
  uniform float uStars;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;

    // Vertical gradient: sky overhead, themed blue near the horizon.
    vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.46));
    col = mix(col, uBottom, smoothstep(0.0, -0.24, h));

    // Themed haze hugging the horizon: warm dusk, salt spray or city glow.
    float band = exp(-max(h, 0.0) * 8.0);
    col = mix(col, uHaze, exp(-max(h, 0.0) * 7.5) * uHazeStrength * smoothstep(-0.06, 0.05, h));
    col += uSunColor * band * 0.10;

    // Low sun (or moon) disc plus broad and tight glow lobes.
    float sd = max(dot(d, uSunDir), 0.0);
    col += uSunColor * (pow(sd, 1200.0) * 9.0 + pow(sd, 22.0) * 0.30 + pow(sd, 5.0) * 0.075);

    // Clouds: cover and opacity are configured per environment.
    if (uCloudCover > 0.001 && h > 0.015) {
      vec2 uv = d.xz / (h + 0.22);
      float n = noise(uv * 1.5 + vec2(1.7, 4.2)) * 0.55
        + noise(uv * 3.3 + vec2(7.1, 1.3)) * 0.30
        + noise(uv * 6.8 + vec2(2.4, 9.8)) * 0.15;
      float cover = mix(0.67, 0.5, clamp(uCloudCover, 0.0, 1.0));
      float cloud = smoothstep(cover, cover + 0.19, n) * smoothstep(0.02, 0.14, h) * (1.0 - smoothstep(0.48, 0.85, h));
      vec3 cloudCol = mix(uCloudShade, uCloudTint, smoothstep(0.08, 0.48, h));
      cloudCol += uSunColor * pow(sd, 7.0) * 0.65;
      col = mix(col, cloudCol, cloud * uCloudOpacity);
    }

    // Star field for night environments.
    if (uStars > 0.01 && h > 0.03) {
      vec2 suv = d.xz / (h + 0.38) * 42.0;
      vec2 cell = floor(suv);
      vec2 f = fract(suv) - 0.5;
      float rnd = hash(cell);
      float size = 0.12 + 0.12 * hash(cell + 2.3);
      float star = smoothstep(size, 0.0, length(f)) * step(0.92, rnd);
      float bright = 0.45 + 0.55 * hash(cell + 5.1);
      col += vec3(0.82, 0.9, 1.0) * star * bright * uStars * smoothstep(0.03, 0.2, h);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Renderer, scene, camera, sky, lights and environment. */
export class World {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly maxAnisotropy: number
  readonly env: EnvironmentConfig
  private readonly sun: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight
  private readonly fill: THREE.DirectionalLight
  private readonly sky: THREE.Mesh
  private readonly skyUniforms: Record<string, THREE.IUniform<unknown>>
  private readonly sunDir = new THREE.Vector3()
  private readonly coarse: boolean
  private readonly pmrem: THREE.PMREMGenerator
  private envTarget: THREE.WebGLRenderTarget | null = null
  private lastEnvSig = ''
  private lastEnvBuild = -1e9
  private quality: FxQuality = 'high'
  private profile: QualityProfile = QUALITY_PROFILES.high
  /** Dynamic resolution multiplier, 0.55..1. Lowered when the frame rate drops. */
  private renderScale = 1
  private skyWidth = 48
  private skyHeight = 24
  private lastW = 0
  private lastH = 0
  private lastRatio = -1
  // Stable viewport for touch devices: mobile browser bars hide and show while
  // you play. Ignoring small height-only changes stops the view from jumping.
  private stableW = 0
  private stableH = 0
  envMapBuilds = 0

  constructor(canvas: HTMLCanvasElement, env: EnvironmentConfig, quality: FxQuality = 'high') {
    this.env = env
    this.coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    this.quality = quality
    this.profile = qualityProfile(quality)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.profile.antialias,
      powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = this.profile.shadows
    // PCFShadowMap is the supported filter in current three.js (PCFSoft was removed).
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = env.sky.exposure
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 2600)
    this.sunDir.set(...env.sky.sunDirection).normalize()

    this.scene.fog = new THREE.Fog(new THREE.Color(env.sky.fogColor), env.sky.fogNear, env.sky.fogFar)

    // Lights
    this.hemi = new THREE.HemisphereLight(
      new THREE.Color(env.lighting.hemiSky),
      new THREE.Color(env.lighting.hemiGround),
      env.lighting.hemiIntensity,
    )
    this.scene.add(this.hemi)

    this.sun = new THREE.DirectionalLight(new THREE.Color(env.lighting.sunColor), env.lighting.sunIntensity)
    this.sun.castShadow = this.profile.shadows
    const mapSize = this.profile.shadowMapSize
    this.sun.shadow.mapSize.set(mapSize, mapSize)
    const cam = this.sun.shadow.camera
    cam.left = -78
    cam.right = 78
    cam.top = 78
    cam.bottom = -78
    cam.near = 20
    cam.far = 380
    this.sun.shadow.bias = -0.00035
    this.sun.shadow.normalBias = 0.05
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)

    // Opposite-side fill lifts shadowed faces without a second shadow pass.
    this.fill = new THREE.DirectionalLight(new THREE.Color(env.lighting.fillColor), env.lighting.fillIntensity)
    this.fill.position.set(-this.sunDir.x * 100, 55, -this.sunDir.z * 100)
    this.scene.add(this.fill)

    // Sky dome
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uTop: { value: new THREE.Color(env.sky.top) },
        uHorizon: { value: new THREE.Color(env.sky.horizon) },
        uBottom: { value: new THREE.Color(env.sky.bottom) },
        uSunColor: { value: new THREE.Color(env.sky.sunColor) },
        uSunDir: { value: this.sunDir.clone() },
        uCloudTint: { value: new THREE.Color().setRGB(...env.sky.cloudTint) },
        uCloudShade: { value: new THREE.Color().setRGB(...env.sky.cloudShade) },
        uHaze: { value: new THREE.Color(env.sky.haze) },
        uHazeStrength: { value: env.sky.hazeStrength },
        uCloudCover: { value: env.sky.clouds ? env.sky.cloudCover : 0 },
        uCloudOpacity: { value: env.sky.cloudOpacity },
        uStars: { value: env.sky.stars ? 1 : 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    this.skyWidth = this.profile.skySegments[0]
    this.skyHeight = this.profile.skySegments[1]
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1900, this.skyWidth, this.skyHeight), skyMat)
    this.sky.frustumCulled = false
    this.sky.renderOrder = -10
    this.scene.add(this.sky)

    this.skyUniforms = skyMat.uniforms as Record<string, THREE.IUniform<unknown>>
    this.pmrem = new THREE.PMREMGenerator(this.renderer)

    this.resize()
  }

  // ----------------------------------------------------------- dynamic mood
  /** Apply a climate frame: sky, fog, exposure and the three main lights. */
  applyMood(mood: SkyMood, forceEnvironment = false): void {
    this.sunDir.set(...mood.sunDir).normalize()
    this.hemi.color.setHex(mood.hemiSky)
    this.hemi.groundColor.setHex(mood.hemiGround)
    this.hemi.intensity = mood.hemiIntensity
    this.sun.color.setHex(mood.lightColor)
    this.sun.intensity = mood.lightIntensity
    this.fill.color.setHex(mood.fillColor)
    this.fill.intensity = mood.fillIntensity
    this.fill.position.set(-this.sunDir.x * 100, 55, -this.sunDir.z * 100)
    this.renderer.toneMappingExposure = mood.exposure
    const fog = this.scene.fog as THREE.Fog
    fog.color.setHex(mood.fogColor)
    fog.near = mood.fogNear
    fog.far = mood.fogFar

    this.setSkyColor('uTop', mood.top)
    this.setSkyColor('uHorizon', mood.horizon)
    this.setSkyColor('uBottom', mood.bottom)
    this.setSkyColor('uSunColor', mood.sunColor)
    ;(this.skyUniforms.uSunDir.value as THREE.Vector3).set(...mood.sunDir).normalize()
    ;(this.skyUniforms.uCloudTint.value as THREE.Color).setRGB(...mood.cloudTint)
    ;(this.skyUniforms.uCloudShade.value as THREE.Color).setRGB(...mood.cloudShade)
    this.setSkyColor('uHaze', mood.haze)
    this.skyUniforms.uHazeStrength.value = mood.hazeStrength
    this.skyUniforms.uCloudCover.value = mood.clouds ? mood.cloudCover : 0
    this.skyUniforms.uCloudOpacity.value = mood.cloudOpacity
    this.skyUniforms.uStars.value = mood.stars

    // Rebuild the reflection map only when the sky mood really changes, and
    // never more than about twice per second, so transitions stay smooth.
    // Low and medium skip reflections completely: no per-change render pass.
    if (!this.profile.envMap) return
    const sig = `${mood.top}|${mood.horizon}|${mood.bottom}|${mood.sunColor}|${mood.haze}|${mood.envBottom}|${mood.envGround}|${Math.round(mood.stars * 10)}|${Math.round(mood.night * 10)}`
    if (sig !== this.lastEnvSig) {
      const now = performance.now()
      const minGap = this.profile.id === 'high' ? 520 : 900
      if (forceEnvironment || now - this.lastEnvBuild > minGap) {
        this.lastEnvSig = sig
        this.lastEnvBuild = now
        this.replaceEnvironment(mood)
      }
    }
  }

  private clearEnvironment(): void {
    if (this.envTarget) {
      this.envTarget.dispose()
      this.envTarget = null
    }
    this.scene.environment = null
    this.lastEnvSig = ''
  }

  private setSkyColor(name: string, hex: number): void {
    ;(this.skyUniforms[name].value as THREE.Color).setHex(hex)
  }

  private replaceEnvironment(mood: SkyMood): void {
    const next = this.buildEnvironment(mood)
    if (this.envTarget) this.envTarget.dispose()
    this.envTarget = next
    this.scene.environment = next.texture
    this.envMapBuilds++
  }

  private buildEnvironment(mood: SkyMood): THREE.WebGLRenderTarget {
    const env = this.env
    const envScene = new THREE.Scene()
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uTop: { value: new THREE.Color(mood.top) },
        uHorizon: { value: new THREE.Color(mood.horizon) },
        uBottom: { value: new THREE.Color(mood.envBottom) },
        uSunColor: { value: new THREE.Color(mood.sunColor) },
        uSunDir: { value: this.sunDir.clone() },
        uCloudTint: { value: new THREE.Color().setRGB(...mood.cloudTint) },
        uCloudShade: { value: new THREE.Color().setRGB(...mood.cloudShade) },
        uHaze: { value: new THREE.Color(mood.haze) },
        uHazeStrength: { value: mood.hazeStrength * 0.8 },
        uCloudCover: { value: mood.clouds ? mood.cloudCover : 0 },
        uCloudOpacity: { value: mood.cloudOpacity * 0.6 },
        uStars: { value: mood.stars },
      },
      side: THREE.BackSide,
    })
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat)
    envScene.add(dome)

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(90, 24),
      new THREE.MeshBasicMaterial({ color: mood.envGround }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -3
    envScene.add(ground)

    const sunBall = new THREE.Mesh(
      new THREE.SphereGeometry(env.id === 'neon' && mood.night > 0.5 ? 5 : 6, 16, 8),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(mood.sunColor).multiplyScalar(mood.night > 0.5 ? (env.id === 'neon' ? 5 : 2.2) : 13),
      }),
    )
    sunBall.position.copy(this.sunDir).multiplyScalar(78)
    envScene.add(sunBall)

    // Night city: glowing panels around the capture point tint glossy surfaces.
    const glowPanels: THREE.Mesh[] = []
    if (env.id === 'neon') {
      const glowCols = [0x27e6ff, 0xff2f9a, 0x8f6bff, 0xff9a3c, 0x3b7dff, 0xff5ccf]
      const scale = 0.45 + mood.night * 1.95
      for (let i = 0; i < glowCols.length; i++) {
        const a = (i / glowCols.length) * Math.PI * 2 + 0.3
        const panel = new THREE.Mesh(
          new THREE.PlaneGeometry(26, 22),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(glowCols[i]).multiplyScalar(scale),
            side: THREE.DoubleSide,
          }),
        )
        panel.position.set(Math.sin(a) * 62, 10 + (i % 3) * 6, Math.cos(a) * 62)
        panel.lookAt(0, 8, 0)
        envScene.add(panel)
        glowPanels.push(panel)
      }
    }

    const target = this.pmrem.fromScene(envScene, 0.035)
    dome.geometry.dispose()
    skyMat.dispose()
    ground.geometry.dispose()
    ;(ground.material as THREE.Material).dispose()
    sunBall.geometry.dispose()
    ;(sunBall.material as THREE.Material).dispose()
    for (const panel of glowPanels) {
      panel.geometry.dispose()
      ;(panel.material as THREE.Material).dispose()
    }
    return target
  }

  /** Apply a graphics tier at runtime: shadows, reflections, sky detail and resolution. */
  setQuality(quality: FxQuality): void {
    if (this.quality === quality) return
    this.quality = quality
    const p = qualityProfile(quality)
    this.profile = p
    this.renderer.shadowMap.enabled = p.shadows
    this.sun.castShadow = p.shadows
    if (this.sun.shadow.mapSize.x !== p.shadowMapSize) {
      this.sun.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize)
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
    }
    const [sw, sh] = p.skySegments
    if (sw !== this.skyWidth || sh !== this.skyHeight) {
      this.skyWidth = sw
      this.skyHeight = sh
      this.sky.geometry.dispose()
      this.sky.geometry = new THREE.SphereGeometry(1900, sw, sh)
    }
    if (!p.envMap) this.clearEnvironment()
    if (p.id === 'ultra') this.renderScale = 1
    this.resize()
  }

  /** Lower or raise the render resolution for dynamic resolution scaling. */
  setRenderScale(scale: number): void {
    const next = Math.max(0.55, Math.min(1, Math.round(scale * 100) / 100))
    if (Math.abs(next - this.renderScale) < 0.01) return
    this.renderScale = next
    this.resize()
  }

  get renderPixelRatio(): number {
    return this.lastRatio
  }

  resize(): void {
    // A zero-sized window (minimised, hidden iframe) would make the aspect NaN.
    let w = Math.max(1, window.innerWidth)
    let h = Math.max(1, window.innerHeight)
    if (this.coarse) {
      if (this.stableW > 0 && w === this.stableW && Math.abs(h - this.stableH) < 140) {
        h = this.stableH
      } else {
        this.stableW = w
        this.stableH = h
      }
    }
    const cap = this.profile.dprCap
    const ratio = Math.max(0.5, Math.min(window.devicePixelRatio || 1, cap) * this.renderScale)
    if (w === this.lastW && h === this.lastH && Math.abs(ratio - this.lastRatio) < 0.005) return
    this.lastW = w
    this.lastH = h
    this.lastRatio = ratio
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** Keep the shadow frustum and sky centered on the action. */
  update(focus: THREE.Vector3): void {
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 160)
    this.sun.target.position.copy(focus)
    this.sun.target.updateMatrixWorld()
    this.sky.position.copy(this.camera.position)
  }

  render(): void {
    this.renderer.render(this.scene, this.camera)
  }
}
