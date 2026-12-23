import * as THREE from 'three'
import { PALETTE, SUN_DIRECTION } from './config'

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
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.48));
    col = mix(col, uBottom, smoothstep(0.0, -0.22, h));
    float sd = max(dot(d, uSunDir), 0.0);
    col += uSunColor * (pow(sd, 900.0) * 8.0 + pow(sd, 18.0) * 0.28 + pow(sd, 4.0) * 0.06);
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
  private readonly sun: THREE.DirectionalLight
  private readonly sky: THREE.Mesh
  private readonly sunDir = new THREE.Vector3(SUN_DIRECTION.x, SUN_DIRECTION.y, SUN_DIRECTION.z).normalize()
  private readonly coarse: boolean

  constructor(canvas: HTMLCanvasElement) {
    this.coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 2600)

    this.scene.fog = new THREE.Fog(new THREE.Color(PALETTE.fog), 150, 900)

    // Lights
    const hemi = new THREE.HemisphereLight(0xb9d0ff, 0x4a4534, 0.62)
    this.scene.add(hemi)

    this.sun = new THREE.DirectionalLight(new THREE.Color(PALETTE.sun), 2.75)
    this.sun.castShadow = true
    const mapSize = this.coarse ? 1024 : 2048
    this.sun.shadow.mapSize.set(mapSize, mapSize)
    const cam = this.sun.shadow.camera
    cam.left = -75
    cam.right = 75
    cam.top = 75
    cam.bottom = -75
    cam.near = 20
    cam.far = 380
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.045
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)

    // Sky dome
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uTop: { value: new THREE.Color(PALETTE.skyTop) },
        uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
        uBottom: { value: new THREE.Color(0x3a3a36) },
        uSunColor: { value: new THREE.Color(0xffe2b8) },
        uSunDir: { value: this.sunDir.clone() },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), skyMat)
    this.sky.frustumCulled = false
    this.sky.renderOrder = -10
    this.scene.add(this.sky)

    // Environment map for car paint and glass reflections
    this.scene.environment = this.buildEnvironment()

    this.resize()
  }

  private buildEnvironment(): THREE.Texture {
    const envScene = new THREE.Scene()
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uTop: { value: new THREE.Color(PALETTE.skyTop) },
        uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
        uBottom: { value: new THREE.Color(0x2c2e25) },
        uSunColor: { value: new THREE.Color(0xffe2b8) },
        uSunDir: { value: this.sunDir.clone() },
      },
      side: THREE.BackSide,
    })
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat)
    envScene.add(dome)

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(90, 24),
      new THREE.MeshBasicMaterial({ color: 0x2f3326 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -3
    envScene.add(ground)

    const sunBall = new THREE.Mesh(
      new THREE.SphereGeometry(6, 16, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 12, 7) }),
    )
    sunBall.position.copy(this.sunDir).multiplyScalar(78)
    envScene.add(sunBall)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const target = pmrem.fromScene(envScene, 0.035)
    pmrem.dispose()
    dome.geometry.dispose()
    skyMat.dispose()
    ground.geometry.dispose()
    ;(ground.material as THREE.Material).dispose()
    sunBall.geometry.dispose()
    ;(sunBall.material as THREE.Material).dispose()
    return target.texture
  }

  resize(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    const ratio = Math.min(window.devicePixelRatio || 1, this.coarse ? 1.6 : 2)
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
