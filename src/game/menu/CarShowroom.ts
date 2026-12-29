import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { CarModel } from '../CarModel'
import { ensureImportedModelForVehicle, isImportedModelReady } from '../vehicle/ImportedCar'
import { getSelectedVehicleId, getVehicleLook } from '../vehicles/garage'
import type { VehicleLook } from '../vehicles/types'
import type { WheelStyleId } from '../vehicles/types'
import { qualityProfile } from '../quality'
import { getSave } from './save'

export type ShowroomLayout = 'menu' | 'garage'

const FOV_WIDE = 32
const FOV_NARROW = 42
const CAR_GROUND_Y = 0.49

/**
 * Dark studio showroom that presents the player car behind the menu and on
 * the garage stage. One WebGL canvas stays mounted for the whole menu.
 */
export class CarShowroom {
  readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private car: CarModel
  private carId: string
  private readonly anisotropy: number
  private readonly turntable = new THREE.Group()
  private readonly envTarget: THREE.WebGLRenderTarget

  private layout: ShowroomLayout = 'menu'
  private active = false
  private raf = 0
  private lastTime = 0
  private rotation = -0.62
  private spinVelocity = 0
  private dragging = false
  private idleTimer = 0
  private firstFrame = true
  /** Look waiting for its car model to finish loading. */
  private pendingLook: { look: VehicleLook; resetRotation: boolean } | null = null
  private lookRequest = 0
  private modelLoading = false
  private readonly onModelLoading?: (loading: boolean) => void

  private readonly camPos = new THREE.Vector3()
  private readonly camLook = new THREE.Vector3()
  private readonly goalPos = new THREE.Vector3()
  private readonly goalLook = new THREE.Vector3()
  private camFov = FOV_WIDE
  private readonly tmpPos = new THREE.Vector3()
  private readonly tmpRight = new THREE.Vector3()

  constructor(canvas: HTMLCanvasElement, onModelLoading?: (loading: boolean) => void) {
    this.canvas = canvas
    this.onModelLoading = onModelLoading
    const showroomQuality = qualityProfile(getSave().settings.graphics.fx)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: showroomQuality.antialias,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    this.renderer.shadowMap.enabled = showroomQuality.shadows
    this.renderer.shadowMap.type = THREE.PCFShadowMap

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(FOV_WIDE, 1, 0.1, 80)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.envTarget = pmrem.fromScene(room, 0.04)
    this.scene.environment = this.envTarget.texture
    this.scene.environmentIntensity = 0.9
    room.dispose()
    pmrem.dispose()

    this.buildStudio()
    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    const look = getVehicleLook(getSelectedVehicleId())
    this.carId = look.id
    this.car = this.createCar(look)
    this.turntable.add(this.car.root)
    this.car.root.position.y = CAR_GROUND_Y
    this.turntable.rotation.y = this.rotation
    this.scene.add(this.turntable)

    this.resize()
    this.updateCamera(0, true)
    this.renderFrame()
    window.addEventListener('resize', this.resize)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  /** Change the current body paint on the showroom car. */
  setPaint(hex: number): void {
    this.car.setPaint(hex)
  }

  /** Change the current wheel style on the showroom car. */
  setWheels(style: WheelStyleId): void {
    this.car.setWheels(style)
  }

  /** Build a showroom model for a vehicle look. */
  private createCar(look: VehicleLook): CarModel {
    return new CarModel(this.anisotropy, {
      vehicleId: look.id,
      lod: 'showroom',
      number: look.number,
      paint: look.paint,
      wheels: look.wheels,
      spotlights: false,
    })
  }

  /** Swap the showroom car to another vehicle body model. */
  private rebuildCar(look: VehicleLook): void {
    // dispose() removes the old model from the turntable and frees its GPU resources.
    this.car.dispose()
    this.car = this.createCar(look)
    this.turntable.add(this.car.root)
    this.car.root.position.y = CAR_GROUND_Y
    this.carId = look.id
  }

  /** Show a vehicle look (model, paint, wheels, race number). If the model is
   *  still loading, keep the current car and apply the look when it is ready. */
  applyLook(look: VehicleLook, resetRotation = false): void {
    if (!isImportedModelReady(look.id)) {
      this.pendingLook = { look, resetRotation }
      const request = ++this.lookRequest
      this.setModelLoading(true)
      // Resolves even when a model fails (the generated body is the fallback).
      void ensureImportedModelForVehicle(look.id).then(() => {
        if (request !== this.lookRequest) return
        const pending = this.pendingLook
        this.pendingLook = null
        this.setModelLoading(false)
        if (pending) this.applyLookNow(pending.look, pending.resetRotation)
      })
      return
    }
    this.pendingLook = null
    this.lookRequest += 1
    this.setModelLoading(false)
    this.applyLookNow(look, resetRotation)
  }

  private applyLookNow(look: VehicleLook, resetRotation: boolean): void {
    if (look.id !== this.carId) {
      this.rebuildCar(look)
    } else {
      this.car.setPaint(look.paint)
      this.car.setWheels(look.wheels)
      this.car.setNumber(look.number)
    }
    if (resetRotation) {
      this.rotation = -0.62
      this.spinVelocity = 0
      this.idleTimer = 1.2
      this.turntable.rotation.y = this.rotation
    }
  }

  private setModelLoading(loading: boolean): void {
    if (this.modelLoading === loading) return
    this.modelLoading = loading
    this.onModelLoading?.(loading)
  }

  /** Pick the camera composition for the current menu screen. */
  setLayout(layout: ShowroomLayout): void {
    if (this.layout === layout) return
    this.layout = layout
    this.idleTimer = 0.4
  }

  /** Start or stop the render loop. The menu stops it while driving. */
  setActive(active: boolean): void {
    if (this.active === active) return
    this.active = active
    if (active) {
      this.lastTime = performance.now()
      if (document.hidden) return
      this.raf = requestAnimationFrame(this.loop)
    } else {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      this.dragging = false
    }
  }

  get isActive(): boolean {
    return this.active
  }

  // ------------------------------------------------------------- interaction
  dragStart(): void {
    this.dragging = true
    this.spinVelocity = 0
    this.idleTimer = 2.4
  }

  dragMove(deltaX: number): void {
    if (!this.dragging) return
    const delta = deltaX * 0.0075
    this.rotation += delta
    this.spinVelocity = THREE.MathUtils.clamp(delta * 34, -5, 5)
    this.idleTimer = 2.4
  }

  dragEnd(): void {
    this.dragging = false
    this.idleTimer = 1.6
  }

  // ---------------------------------------------------------------- studio
  private buildStudio(): void {
    const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x191512, 0.42)
    this.scene.add(hemi)

    const key = new THREE.SpotLight(0xfff1dc, 680, 34, 0.5, 0.72, 1.6)
    key.position.set(4.6, 7.2, 5.4)
    key.target.position.set(0.2, 0.55, 0.2)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.near = 1.5
    key.shadow.camera.far = 22
    key.shadow.bias = -0.0008
    key.shadow.radius = 4
    this.scene.add(key, key.target)

    const rimCool = new THREE.SpotLight(0x65d8ff, 560, 32, 0.62, 0.85, 1.5)
    rimCool.position.set(-5.8, 3.4, -4.2)
    rimCool.target.position.set(0, 0.7, 0)
    this.scene.add(rimCool, rimCool.target)

    const rimWarm = new THREE.SpotLight(0xff8b45, 480, 32, 0.62, 0.85, 1.5)
    rimWarm.position.set(5.2, 2.5, -5.4)
    rimWarm.target.position.set(0, 0.6, 0)
    this.scene.add(rimWarm, rimWarm.target)

    const fill = new THREE.PointLight(0xd9e8ff, 26, 22, 2)
    fill.position.set(-3.8, 1.9, 4.6)
    this.scene.add(fill)

    // Reflective dark floor with a soft radial fade so it melts into the page.
    const alphaMap = createRadialAlpha()
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0e12,
      roughness: 0.3,
      metalness: 0.74,
      envMapIntensity: 0.95,
      transparent: true,
      alphaMap,
      depthWrite: false,
    })
    const floor = new THREE.Mesh(new THREE.CircleGeometry(7.2, 96), floorMat)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    floor.renderOrder = -2
    this.scene.add(floor)

    // Thin inlaid rings and tick marks on the turntable.
    const ringA = new THREE.Mesh(
      new THREE.RingGeometry(2.95, 2.995, 128),
      new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.42, depthWrite: false }),
    )
    ringA.rotation.x = -Math.PI / 2
    ringA.position.y = 0.004
    ringA.renderOrder = -1
    this.scene.add(ringA)

    const ringB = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 2.415, 128),
      new THREE.MeshBasicMaterial({ color: 0xdbe7f5, transparent: true, opacity: 0.14, depthWrite: false }),
    )
    ringB.rotation.x = -Math.PI / 2
    ringB.position.y = 0.004
    ringB.renderOrder = -1
    this.scene.add(ringB)

    const tickGeo = new THREE.BoxGeometry(0.018, 0.002, 0.085)
    const tickMat = new THREE.MeshBasicMaterial({ color: 0xdbe7f5, transparent: true, opacity: 0.2, depthWrite: false })
    const tickAccentMat = new THREE.MeshBasicMaterial({
      color: 0xff9a3c,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    })
    const ticks = new THREE.Group()
    const count = 72
    for (let i = 0; i < count; i++) {
      const accent = i % 9 === 0
      const tick = new THREE.Mesh(tickGeo, accent ? tickAccentMat : tickMat)
      const angle = (i / count) * Math.PI * 2
      const r = 3.08
      tick.position.set(Math.sin(angle) * r, 0.004, Math.cos(angle) * r)
      tick.rotation.y = angle
      if (accent) tick.scale.z = 1.9
      tick.renderOrder = -1
      ticks.add(tick)
    }
    this.scene.add(ticks)
  }

  // --------------------------------------------------------------- looping
  private onVisibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      this.dragging = false
    } else if (this.active && !this.raf) {
      this.lastTime = performance.now()
      this.raf = requestAnimationFrame(this.loop)
    }
  }

  private resize = (): void => {
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    const profile = qualityProfile(getSave().settings.graphics.fx)
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, profile.showroomDpr, w < 760 ? 1.5 : profile.showroomDpr))
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private loop = (now: number): void => {
    if (!this.active) return
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000))
    this.lastTime = now
    this.step(dt)
    this.renderFrame()
  }

  private step(dt: number): void {
    // Turntable motion: drag inertia, a short pause, then a slow idle spin.
    if (!this.dragging) {
      this.rotation += this.spinVelocity * dt
      this.spinVelocity *= Math.exp(-3.2 * dt)
      this.idleTimer -= dt
      if (this.idleTimer <= 0) {
        const speed = this.layout === 'garage' ? 0.2 : 0.085
        this.rotation += speed * dt
      }
    }
    this.turntable.rotation.y = this.rotation
    this.updateCamera(dt, false)
  }

  /**
   * Frame the car by desired visible width, so the composition stays balanced
   * on wide monitors and tall phones alike.
   */
  private updateCamera(dt: number, snap: boolean): void {
    const aspect = this.camera.aspect
    const wide = aspect >= 1.15
    const P = this.goalPos
    const L = this.goalLook
    let fov: number

    if (this.layout === 'garage') {
      if (wide) {
        fov = FOV_WIDE
        // Leave the middle of the screen open between the two side panels.
        const halfW = 4.05
        const d = halfW / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)
        const az = THREE.MathUtils.degToRad(26)
        const el = THREE.MathUtils.degToRad(12)
        L.set(0, 0.62, 0)
        P.set(
          L.x + d * Math.cos(el) * Math.sin(az),
          L.y + d * Math.sin(el),
          L.z + d * Math.cos(el) * Math.cos(az),
        )
      } else {
        fov = 44
        const halfW = aspect < 0.7 ? 2.35 : 2.5
        const d = halfW / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)
        const halfH = halfW / aspect
        // Lift the whole car into the open area above the bottom-sheet panels.
        L.set(0, 0.55 - halfH * 0.46, 0)
        const el = THREE.MathUtils.degToRad(12)
        const az = aspect < 0.7 ? 22 : 25
        const azR = THREE.MathUtils.degToRad(az)
        P.set(
          L.x + d * Math.cos(el) * Math.sin(azR),
          L.y + d * Math.sin(el),
          L.z + d * Math.cos(el) * Math.cos(azR),
        )
      }
    } else if (wide) {
      fov = FOV_WIDE
      // Hero composition: the whole car sits on the right with a clear margin.
      const halfW = 3.55
      const d = halfW / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)
      const az = THREE.MathUtils.degToRad(34)
      const el = THREE.MathUtils.degToRad(11)
      this.tmpPos.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      this.tmpPos.multiplyScalar(d)
      this.tmpRight.set(Math.cos(az), 0, -Math.sin(az)) // camera-right on the ground plane
      L.set(0, 0.6, 0).addScaledVector(this.tmpRight, -halfW * 0.36)
      P.copy(L).add(this.tmpPos)
      P.y = 0.58 + d * Math.sin(el)
      // Keep the look target at car height so the car sits near vertical center.
      L.y = 0.58
    } else {
      fov = FOV_NARROW
      // Fit the full car across the screen with a margin on both sides.
      const halfW = aspect < 0.7 ? 2.42 : 2.65
      const d = halfW / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)
      const halfH = halfW / aspect
      L.set(0, 0.55 - halfH * 0.32, 0)
      const az = THREE.MathUtils.degToRad(32)
      const el = THREE.MathUtils.degToRad(11)
      P.set(Math.sin(az) * Math.cos(el) * d, L.y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d)
    }

    if (snap || this.firstFrame) {
      this.firstFrame = false
      this.camPos.copy(P)
      this.camLook.copy(L)
      this.camFov = fov
    } else {
      const k = 1 - Math.exp(-4.2 * dt)
      this.camPos.lerp(P, k)
      this.camLook.lerp(L, k)
      this.camFov += (fov - this.camFov) * k
    }
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camLook)
    if (Math.abs(this.camera.fov - this.camFov) > 0.01) {
      this.camera.fov = this.camFov
      this.camera.updateProjectionMatrix()
    }
  }

  private renderFrame(): void {
    this.renderer.render(this.scene, this.camera)
  }
}

/** Soft circular alpha falloff for the studio floor. */
function createRadialAlpha(): THREE.CanvasTexture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.52, '#ffffff')
    g.addColorStop(0.78, '#9a9a9a')
    g.addColorStop(1, '#000000')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.NoColorSpace
  return tex
}

