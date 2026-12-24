import RAPIER from '@dimforge/rapier3d'
import { FIXED_DT, NITRO } from './config'
import { World } from './World'
import { TrackData } from './trackData'
import { Track } from './Track'
import { Vehicle } from './Vehicle'
import { ChaseCamera } from './ChaseCamera'
import { Hud } from './Hud'
import { Input } from './Input'
import { RaceLine } from './RaceLine'
import { RaceField } from './RaceField'
import { NitroSystem } from './NitroSystem'
import { NitroEffects } from './NitroEffects'
import { AudioManager } from './audio/AudioManager'
import { engineProfileForVehicle } from './audio/engineProfiles'
import { AudioPanel } from './audio/AudioPanel'
import { EnvironmentSwitcher } from './EnvironmentSwitcher'
import { getEnvironment, resolveInitialEnvironmentId } from './environments'
import type { EnvironmentConfig } from './environments'
import { tunnelZonesFor } from './environments/tunnels'
import { ClimateSystem, type ClimateOverrides } from './weather/ClimateSystem'
import { RainSystem } from './weather/RainSystem'
import { ClimatePanel } from './weather/ClimatePanel'
import type { ClimateFrame } from './weather/types'
import {
  bindingsForPreset,
  CAMERA_MODE_NAME,
  getSave,
  recordLap,
  recordSessionStart,
  STEER_SCALE,
} from './menu/save'
import { getEffectiveVehicleTuning, getSelectedVehicle, getVehicleLook } from './vehicles/garage'
import { buildCareerAIProfiles } from './career/ai'
import {
  recordCareerRound,
  type CareerRaceOutcome,
  type CareerRoundSummary,
} from './career/store'
import { mountCareerResultsOverlay } from './career/ResultsOverlay'
import type { CareerRaceConfig } from './career/types'

const SECTORS = 12
const COUNTDOWN_TIME = 3.6
/** Contact force above which a touch counts as an incident for career objectives. */
const CAREER_CONTACT_FORCE = 60

/** Options passed by the main menu when a drive starts. */
export interface GameOptions {
  audio?: AudioManager
  climate?: ClimateOverrides
  /** When set, the drive is a Career Mode race with a lap limit and results screen. */
  career?: CareerRaceConfig
}

/** Top level game loop: physics stepping, lap timing, HUD and rendering. */
export class Game {
  readonly world: World
  readonly physics: RAPIER.World
  readonly data: TrackData
  readonly track: Track
  readonly vehicle: Vehicle
  readonly raceLine: RaceLine
  readonly raceField: RaceField
  readonly nitro: NitroSystem
  readonly chase: ChaseCamera
  readonly hud: Hud
  readonly input: Input
  readonly audio: AudioManager
  readonly environment: EnvironmentConfig
  readonly climate: ClimateSystem
  readonly rain: RainSystem
  readonly career: CareerRaceConfig | null
  lastCareerSummary: CareerRoundSummary | null = null
  climateFrame: ClimateFrame
  private readonly audioPanel: AudioPanel
  private readonly nitroFx: NitroEffects
  private readonly contacts: RAPIER.EventQueue

  paused = false
  private running = false
  private lastTime = 0
  private accumulator = 0
  private state: 'countdown' | 'racing' | 'finished' = 'countdown'
  private countdown = COUNTDOWN_TIME
  private goTimer = 0
  private raceTime = 0
  private lapStart = 0
  private lap = 1
  private nextSector = 1
  private bestMs: number | null = null
  private lastMs: number | null = null
  private hintDismissed = false
  /** Lap bookkeeping for the save profile (clean lap, top speed). */
  private lapBarrierHit = false
  private lapCarHit = false
  private raceBarrierContacts = 0
  private raceCarContacts = 0
  private careerVehicleId = ''
  private maxMphLap = 0
  private readonly wetAssistMul: number

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    environment?: EnvironmentConfig,
    options: GameOptions = {},
  ) {
    const save = getSave()
    const settings = save.settings
    this.career = options.career ?? null
    this.wetAssistMul = settings.driving.wetAssist === 'assisted' ? 0.65 : 1
    this.environment = environment ?? getEnvironment(this.career ? this.career.envId : resolveInitialEnvironmentId())
    const climateOverrides: ClimateOverrides | undefined = this.career
      ? {
          timeMode: this.career.timeMode,
          weatherMode: this.career.weatherMode,
          quality: options.climate?.quality,
        }
      : options.climate
    this.climate = new ClimateSystem(this.environment, climateOverrides)
    this.climateFrame = this.climate.update(0)
    this.world = new World(canvas, this.environment)
    this.rain = new RainSystem(this.world.scene, this.environment)
    this.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    this.physics.timestep = FIXED_DT

    this.data = new TrackData()
    this.rain.setTunnelZones(tunnelZonesFor(this.environment, this.data))
    this.track = new Track(this.data, this.physics, this.world.scene, this.world.maxAnisotropy, this.environment)
    // Garage selection drives physics tuning, paint, wheels and race number.
    const selectedVehicle = getSelectedVehicle()
    const vehicleLook = getVehicleLook(selectedVehicle.id)
    this.careerVehicleId = selectedVehicle.id
    // Base package tuning plus the upgrades installed on this vehicle.
    const vehicleTuning = getEffectiveVehicleTuning(selectedVehicle.id)
    this.vehicle = new Vehicle(
      this.physics,
      this.world.scene,
      this.world.maxAnisotropy,
      true,
      true,
      vehicleTuning,
    )
    this.vehicle.spawn(this.data, 0)
    this.vehicle.steerScale = STEER_SCALE[settings.driving.steering]
    this.vehicle.model.setPaint(vehicleLook.paint)
    this.vehicle.model.setWheels(vehicleLook.wheels)
    this.vehicle.model.setNumber(vehicleLook.number)
    this.raceLine = new RaceLine(this.data)
    this.raceField = new RaceField(
      this.physics,
      this.world.scene,
      this.world.maxAnisotropy,
      this.data,
      this.raceLine,
      this.vehicle,
      this.career
        ? { totalLaps: this.career.totalLaps, profiles: buildCareerAIProfiles(this.career.ai) }
        : {},
    )

    this.nitro = new NitroSystem(vehicleTuning.nitroCapacityMul, vehicleTuning.nitroRegenMul)
    this.nitroFx = new NitroEffects(this.vehicle, this.world.scene, true)

    this.chase = new ChaseCamera(this.world.camera)
    // Camera collision: ray-cast against the scenery, ignoring all cars.
    this.chase.setObstacleQuery((from, dir, maxDist) => {
      const ray = new RAPIER.Ray(
        { x: from.x, y: from.y, z: from.z },
        { x: dir.x, y: dir.y, z: dir.z },
      )
      const hit = this.physics.castRay(
        ray,
        maxDist,
        true,
        undefined,
        undefined,
        undefined,
        this.vehicle.body,
        (collider) => {
          const parent = collider.parent()
          return !parent || !this.raceField.isCarBody(parent.handle)
        },
      )
      return hit ? hit.timeOfImpact : maxDist
    })
    this.chase.setModeByName(CAMERA_MODE_NAME[settings.camera.mode])
    this.chase.fovOffset = settings.camera.fov
    this.chase.snap(this.vehicle, this.data.yawAt(0))

    this.hud = new Hud(container, this.data, this.environment)
    if (this.career) this.hud.setTotalLaps(this.career.totalLaps)
    this.hud.setCameraName(this.chase.modeName)
    if (settings.controls.preset === 'arrows') {
      const hint = container.querySelector<HTMLElement>('#hud-hint')
      if (hint) {
        hint.innerHTML =
          '↑ / ↓ &nbsp;throttle &amp; brake&nbsp;&nbsp;·&nbsp;&nbsp;← / → &nbsp;steer&nbsp;&nbsp;·&nbsp;&nbsp;SHIFT &nbsp;nitro&nbsp;&nbsp;·&nbsp;&nbsp;SPACE &nbsp;drift&nbsp;&nbsp;·&nbsp;&nbsp;C &nbsp;camera&nbsp;&nbsp;·&nbsp;&nbsp;ESC &nbsp;pause&nbsp;&nbsp;·&nbsp;&nbsp;R &nbsp;reset'
      }
    }
    this.input = new Input(bindingsForPreset(settings.controls.preset))
    this.input.attachTouchControls(container)

    // Audio: the menu shares this manager so volume changes apply everywhere.
    this.audio = options.audio ?? new AudioManager()
    // Each car selects its own engine voice before the first engine update.
    this.audio.setEngineProfile(engineProfileForVehicle(selectedVehicle.id))
    this.audioPanel = new AudioPanel(this.hud.pauseOverlay, this.audio, {
      onResume: () => this.setPaused(false),
      onExit: () => this.exitToMenu(),
      exitLabel: this.career ? 'EXIT TO CAREER' : undefined,
    })
    // Career races use the event's own time and weather, so live panels are hidden.
    if (!this.career) {
      new ClimatePanel(this.hud.pauseOverlay, this.climate, this.audio)
      new EnvironmentSwitcher(this.hud.pauseOverlay, this.environment)
    }
    this.contacts = new RAPIER.EventQueue(true)
    recordSessionStart()

    this.setStartLights('red')
    this.hud.setCountdown('3')
    window.addEventListener('resize', this.onResize)
    document.addEventListener('visibilitychange', this.onVisibility)

    this.vehicle.sync(0)
    this.chase.update(0, this.vehicle)
    this.updateClimate(0)
    this.world.update(this.vehicle.position)
  }

  /** Advance climate state and push it to world, track, cars, rain and HUD. */
  private updateClimate(dt: number): void {
    this.climateFrame = this.climate.update(dt)
    const f = this.climateFrame
    this.world.setQuality(f.quality)
    this.world.applyMood(f.mood)
    this.track.applyClimate(f)
    this.vehicle.setHeadlights(f.lights)
    this.raceField.setHeadlights(f.lights)
    this.rain.update(dt, this.world.camera, f, this.environment)
    this.hud.setClimate(`${f.phaseLabel} · ${f.weatherLabel}`, f.weatherMode === 'rain' || f.rain > 0.06)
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

  /** Leave the drive and reload into the main menu. */
  private exitToMenu(): void {
    const url = new URL(window.location.href)
    url.searchParams.delete('play')
    if (this.career) {
      url.searchParams.delete('env')
      url.searchParams.set('career', '1')
    }
    window.location.href = url.toString()
  }

  setPaused(paused: boolean): void {
    if (this.state === 'finished') return
    if (this.paused === paused) return
    this.paused = paused
    this.accumulator = 0
    this.lastTime = performance.now()
    this.hud.setPaused(paused)
    this.audioPanel.close()
    this.audio.setPaused(paused)
  }

  /** Process pause, camera and reset requests (runs even while paused). */
  private handleGlobalInput(): void {
    if (this.state === 'finished') return
    if (this.input.consume('pause')) {
      this.setPaused(!this.paused)
      this.audio.playUi(this.paused ? 'back' : 'confirm')
    }
    if (this.input.consume('camera')) {
      this.hud.setCameraName(this.chase.cycleMode())
      this.audio.playUi('click')
    }
    if (this.input.consume('reset')) {
      this.recover()
      this.audio.playUi('back')
    }
  }

  private frame = (now: number): void => {
    if (!this.running) return
    requestAnimationFrame(this.frame)
    const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0), 0.05)
    this.lastTime = now

    this.handleGlobalInput()
    // Climate also animates while paused, so time/weather changes preview live.
    this.updateClimate(dt)
    if (this.paused) {
      this.accumulator = 0
      // Keep the car, camera and HUD in sync for camera and reset actions.
      this.present(0)
      this.world.render()
      return
    }

    if (this.state === 'finished') {
      this.accumulator = 0
      // Keep rendering the frozen scene while the results overlay is open.
      this.present(dt)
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
    this.raceField.sync(dt)
    this.nitroFx.update(dt, this.nitro.power, this.nitro.active)
    this.chase.update(dt, this.vehicle)
    // Nitro adds a small FOV push on top of the normal camera FOV. With nitro
    // off (power 0) the camera FOV and all camera motion stay untouched.
    if (this.nitro.power > 0) {
      this.world.camera.fov += NITRO.fovBoost * this.nitro.power
      this.world.camera.updateProjectionMatrix()
    }
    this.track.update(this.paused ? 0 : dt)
    this.world.update(this.vehicle.position)

    const racing = this.state === 'racing'
    this.audio.update({
      dt: this.paused ? 0 : dt,
      forwardSpeed: this.vehicle.forwardSpeed,
      speedMph: this.vehicle.speedMph,
      throttle: !this.paused && racing ? this.input.throttle : 0,
      brake: !this.paused && racing ? this.input.brake : 0,
      handbrake: !this.paused && racing && this.input.handbrake,
      braking: !this.paused && this.vehicle.braking,
      drifting: !this.paused && this.vehicle.drifting,
      slipAngle: this.vehicle.slipAngle,
      longAccel: this.vehicle.longAccel,
      latAccel: this.vehicle.latAccel,
      nitroActive: this.nitro.active,
      nitroPower: this.nitro.power,
      gear: this.vehicle.gearbox.label,
      rpm: this.vehicle.gearbox.rpm,
      racing,
      paused: this.paused || this.state === 'finished',
    })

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
      position: this.raceField.playerPosition,
      fieldSize: this.raceField.fieldSize,
      opponents: this.raceField.getMapMarkers(),
      nitro: this.nitro.ratio,
      nitroActive: this.nitro.active,
      nitroPower: this.nitro.power,
      gear: this.vehicle.gearbox.label,
      rpm: this.vehicle.gearbox.rpm,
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
        this.lapBarrierHit = false
        this.lapCarHit = false
        this.raceBarrierContacts = 0
        this.raceCarContacts = 0
        this.maxMphLap = 0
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
    if (this.state === 'finished') return
    const racing = this.state === 'racing'
    if (racing) this.raceTime += dt
    // Nitro needs forward throttle with no brake. Reversing or braking cannot
    // drain or burn energy, and the tank cannot be refilled while paused.
    const nitroRequest =
      racing &&
      this.input.nitro &&
      this.input.throttle > 0 &&
      this.input.brake === 0 &&
      this.vehicle.forwardSpeed > -0.5
    this.nitro.update(dt, nitroRequest)
    const wetGripLoss =
      this.climateFrame.wetness * this.environment.weather.rain.wetGrip * this.wetAssistMul
    this.vehicle.step(dt, this.input, !racing, this.nitro.power, wetGripLoss)
    this.raceField.step(dt, racing, wetGripLoss)
    this.physics.step(this.contacts)
    this.handleContactEvents()
    this.vehicle.postStep(this.data)
    this.raceField.postStep(racing, this.raceTime)
    if (this.vehicle.position.y < -4) this.recover()
    if (racing) {
      this.maxMphLap = Math.max(this.maxMphLap, this.vehicle.speedMph)
      this.updateLapProgress()
    }
  }

  /** Drain Rapier contact forces for the player chassis and send them to audio. */
  private handleContactEvents(): void {
    const playerCollider = this.vehicle.collider.handle
    const playerBody = this.vehicle.body.handle
    let maxBarrier = 0
    let maxCar = 0
    this.contacts.drainContactForceEvents((event) => {
      const c1 = event.collider1()
      const c2 = event.collider2()
      let other: number
      if (c1 === playerCollider) other = c2
      else if (c2 === playerCollider) other = c1
      else return
      const force = event.totalForceMagnitude()
      if (!(force > 0)) return
      const collider = this.physics.getCollider(other)
      if (!collider) return
      const parent = collider.parent()
      if (!parent || parent.handle === playerBody) return
      if (this.raceField.isCarBody(parent.handle)) {
        if (force > maxCar) maxCar = force
      } else if (this.track.isBarrierCollider(other)) {
        if (force > maxBarrier) maxBarrier = force
      }
    })
    if (maxBarrier > 0) {
      this.lapBarrierHit = true
      this.audio.onBarrierContact(maxBarrier)
      if (this.career && this.state === 'racing' && maxBarrier > CAREER_CONTACT_FORCE) {
        this.raceBarrierContacts += 1
      }
    }
    if (maxCar > 0) {
      this.audio.onCarContact(maxCar)
      if (this.career && this.state === 'racing' && maxCar > CAREER_CONTACT_FORCE) {
        this.raceCarContacts += 1
        this.lapCarHit = true
      }
    }
  }

  private updateLapProgress(): void {
    const n = this.data.count
    const sector = Math.min(SECTORS - 1, Math.floor((this.vehicle.trackIndex * SECTORS) / n))
    if (sector !== this.nextSector) return
    if (this.nextSector === 0) {
      const t = Math.max(0, Math.round((this.raceTime - this.lapStart) * 1000))
      this.lastMs = t
      if (this.bestMs === null || t < this.bestMs) this.bestMs = t
      // Career laps update lap records and statistics only; career rewards are
      // paid once per race in finishCareerRace (no double Endless lap payout).
      recordLap(
        this.environment.id,
        t,
        {
          clean: !this.lapBarrierHit && !(this.career && this.lapCarHit),
          topMph: this.maxMphLap,
          lengthM: this.data.totalLength,
          barrierHit: this.lapBarrierHit,
        },
        !this.career,
      )
      this.lapBarrierHit = false
      this.lapCarHit = false
      this.maxMphLap = 0
      this.lap++
      this.lapStart = this.raceTime
      this.nextSector = 1
      if (this.career && this.lap > this.career.totalLaps) {
        this.finishCareerRace()
        return
      }
    } else {
      this.nextSector = (this.nextSector + 1) % SECTORS
    }
  }

  /** Career race flag: freeze the race, save the result and show the results overlay. */
  private finishCareerRace(): void {
    if (!this.career || this.state !== 'racing') return
    const career = this.career
    this.state = 'finished'
    this.nitro.cancel()
    this.hud.setCountdown(null)
    this.raceField.markPlayerFinished(this.raceTime)
    const position = this.raceField.playerPosition
    const totalTimeMs = Math.max(1, Math.round(this.raceTime * 1000))
    const bestLapMs = this.bestMs ?? totalTimeMs
    const competitors = this.raceField.getRaceResults(this.raceTime, this.bestMs)
    const outcome: CareerRaceOutcome = {
      eventId: career.eventId,
      vehicleId: this.careerVehicleId,
      position,
      totalTimeMs,
      bestLapMs,
      clean: this.raceBarrierContacts === 0 && this.raceCarContacts === 0,
      barrierContacts: this.raceBarrierContacts,
      carContacts: this.raceCarContacts,
      competitors,
    }
    try {
      const summary = recordCareerRound(outcome)
      this.lastCareerSummary = summary
      mountCareerResultsOverlay(document.body, summary, () => {
        window.location.href = this.careerReturnUrl()
      })
    } catch (err) {
      // Never leave the player stranded in a finished race: return to career.
      console.error('Career race result failed to save', err)
      window.location.href = this.careerReturnUrl()
    }
  }

  private careerReturnUrl(): string {
    const url = new URL(window.location.href)
    url.searchParams.delete('play')
    url.searchParams.delete('env')
    url.searchParams.set('career', '1')
    return url.toString()
  }

  private recover(): void {
    this.nitro.cancel()
    this.audio.onVehicleReset()
    this.vehicle.recover(this.data)
    this.raceField.resyncPlayer(this.vehicle.trackIndex)
    this.chase.snap(this.vehicle, this.vehicle.yawAngle)
    this.lastTime = performance.now()
    this.accumulator = 0
  }
}
