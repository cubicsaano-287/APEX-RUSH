import RAPIER from '@dimforge/rapier3d'
import { FIXED_DT } from './config'
import { World } from './World'
import { TrackData } from './trackData'
import { Track } from './Track'
import { Vehicle } from './Vehicle'
import { ChaseCamera } from './ChaseCamera'
import { Hud } from './Hud'
import { Input } from './Input'

const SECTORS = 12
const COUNTDOWN_TIME = 3.6

/** Top level game loop: physics stepping, lap timing, HUD and rendering. */
export class Game {
  readonly world: World
  readonly physics: RAPIER.World
  readonly data: TrackData
  readonly track: Track
  readonly vehicle: Vehicle
  readonly chase: ChaseCamera
  readonly hud: Hud
  readonly input: Input

  paused = false
  private running = false
  private lastTime = 0
  private accumulator = 0
  private state: 'countdown' | 'racing' = 'countdown'
  private countdown = COUNTDOWN_TIME
  private goTimer = 0
  private raceTime = 0
  private lapStart = 0
  private lap = 1
  private nextSector = 1
  private bestMs: number | null = null
  private lastMs: number | null = null
  private hintDismissed = false

  constructor(container: HTMLElement, canvas: HTMLCanvasElement) {
    this.world = new World(canvas)
    this.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    this.physics.timestep = FIXED_DT

    this.data = new TrackData()
    this.track = new Track(this.data, this.physics, this.world.scene, this.world.maxAnisotropy)
    this.vehicle = new Vehicle(this.physics, this.world.scene, this.world.maxAnisotropy)
    this.vehicle.spawn(this.data, 0)

    this.chase = new ChaseCamera(this.world.camera)
    // Camera collision: ray-cast against the world, ignoring the car itself.
    this.chase.setObstacleQuery((from, dir, maxDist) => {
      const ray = new RAPIER.Ray(
        { x: from.x, y: from.y, z: from.z },
        { x: dir.x, y: dir.y, z: dir.z },
      )
      const hit = this.physics.castRay(ray, maxDist, true, undefined, undefined, undefined, this.vehicle.body)
      return hit ? hit.timeOfImpact : maxDist
    })
    this.chase.snap(this.vehicle, this.data.yawAt(0))

    this.hud = new Hud(container, this.data)
    this.hud.setCameraName(this.chase.modeName)
    this.input = new Input()
    this.input.attachTouchControls(container)

    this.setStartLights('red')
    this.hud.setCountdown('3')
    window.addEventListener('resize', this.onResize)
    document.addEventListener('visibilitychange', this.onVisibility)

    this.vehicle.sync(0)
    this.chase.update(0, this.vehicle)
    this.world.update(this.vehicle.position)
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.lastTime = performance.now()
    requestAnimationFrame(this.frame)
  }

  private onResize = (): void => {
    this.world.resize()
  }

  private onVisibility = (): void => {
    if (document.hidden) {
      this.accumulator = 0
      this.lastTime = performance.now()
    }
  }

  private setStartLights(mode: 'red' | 'green'): void {
    const mat = this.track.startLightMaterial
    if (mode === 'green') {
      mat.color.setHex(0x03230a)
      mat.emissive.setHex(0x2bff5a)
      mat.emissiveIntensity = 3.2
    } else {
      mat.color.setHex(0x2a0503)
      mat.emissive.setHex(0xff2a14)
      mat.emissiveIntensity = 2.4
    }
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
    this.accumulator = 0
    this.lastTime = performance.now()
    this.hud.setPaused(paused)
  }

  /** Process pause, camera and reset requests (runs even while paused). */
  private handleGlobalInput(): void {
    if (this.input.consume('pause')) this.setPaused(!this.paused)
    if (this.input.consume('camera')) {
      this.hud.setCameraName(this.chase.cycleMode())
    }
    if (this.input.consume('reset')) this.recover()
  }

  private frame = (now: number): void => {
    if (!this.running) return
    requestAnimationFrame(this.frame)
    const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0), 0.05)
    this.lastTime = now

    this.handleGlobalInput()
    if (this.paused) {
      this.accumulator = 0
      // Keep the car, camera and HUD in sync for camera and reset actions.
      this.present(0)
      this.world.render()
      return
    }

    this.updateCountdown(dt)

    this.accumulator += dt
    let steps = 0
    while (this.accumulator >= FIXED_DT && steps < 5) {
      this.fixedStep(FIXED_DT)
      this.accumulator -= FIXED_DT
      steps++
    }
    if (steps === 5) this.accumulator = 0

    this.present(dt)

    if (this.state === 'racing' && !this.hintDismissed && this.raceTime > 9) {
      this.hintDismissed = true
      this.hud.dismissHint()
    }

    this.world.render()
  }

  private present(dt: number): void {
    this.vehicle.sync(dt)
    this.chase.update(dt, this.vehicle)
    this.world.update(this.vehicle.position)

    const lapTimeMs = this.state === 'racing' ? (this.raceTime - this.lapStart) * 1000 : 0
    this.hud.update({
      speedMph: this.vehicle.speedMph,
      throttle: !this.paused && this.state === 'racing' ? this.input.throttle : 0,
      lap: this.lap,
      lapTimeMs,
      bestMs: this.bestMs,
      lastMs: this.lastMs,
      carX: this.vehicle.position.x,
      carZ: this.vehicle.position.z,
      carYaw: this.vehicle.yawAngle,
    })
  }

  private updateCountdown(dt: number): void {
    if (this.state === 'countdown') {
      this.countdown -= dt
      if (this.countdown <= 0) {
        this.state = 'racing'
        this.countdown = 0
        this.raceTime = 0
        this.lapStart = 0
        this.lap = 1
        this.nextSector = 1
        this.goTimer = 0.95
        this.hud.setCountdown('GO!')
        this.setStartLights('green')
      } else if (this.countdown > 2.4) {
        this.hud.setCountdown('3')
      } else if (this.countdown > 1.2) {
        this.hud.setCountdown('2')
      } else {
        this.hud.setCountdown('1')
      }
    } else if (this.goTimer > 0) {
      this.goTimer -= dt
      if (this.goTimer <= 0) this.hud.setCountdown(null)
    }
  }

  private fixedStep(dt: number): void {
    if (this.state === 'racing') this.raceTime += dt
    this.vehicle.step(dt, this.input, this.state === 'countdown')
    this.physics.step()
    this.vehicle.postStep(this.data)
    if (this.vehicle.position.y < -4) this.recover()
    if (this.state === 'racing') this.updateLapProgress()
  }

  private updateLapProgress(): void {
    const n = this.data.count
    const sector = Math.min(SECTORS - 1, Math.floor((this.vehicle.trackIndex * SECTORS) / n))
    if (sector !== this.nextSector) return
    if (this.nextSector === 0) {
      const t = Math.max(0, Math.round((this.raceTime - this.lapStart) * 1000))
      this.lastMs = t
      if (this.bestMs === null || t < this.bestMs) this.bestMs = t
      this.lap++
      this.lapStart = this.raceTime
      this.nextSector = 1
    } else {
      this.nextSector = (this.nextSector + 1) % SECTORS
    }
  }

  private recover(): void {
    this.vehicle.recover(this.data)
    this.chase.snap(this.vehicle, this.vehicle.yawAngle)
    this.lastTime = performance.now()
    this.accumulator = 0
  }
}
