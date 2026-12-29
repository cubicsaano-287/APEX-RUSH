import RAPIER from '@dimforge/rapier3d'
import { FIXED_DT, NITRO } from './config'
import { World } from './World'
import { TrackData, layoutForEnvironment } from './trackData'
import { Track } from './Track'
import { Vehicle } from './Vehicle'
import { DamageSystem } from './damage/DamageSystem'
import { ChaseCamera } from './ChaseCamera'
import { Hud } from './Hud'
import { Input } from './Input'
import { RaceLine } from './RaceLine'
import { RaceField } from './RaceField'
import {
  DEFAULT_AI_DIFFICULTY,
  getAIDifficulty,
  isAIDifficultyId,
  type AIDifficulty,
  type AIDifficultyId,
} from './aiConfig'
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
  PAD_STEER_DEADZONE_BY,
  PAD_STEER_SMOOTH_RATE_BY,
  PAD_TRIGGER_DEADZONE_BY,
  persistSave,
  recordLap,
  recordSessionStart,
  STEER_SCALE,
} from './menu/save'
import { applyQualityToBody, isGraphicsQuality } from './quality'
import { getAiGhost } from './timetrial/aiGhost'
import { getEffectiveVehicleTuning, getSelectedVehicle, getVehicleLook } from './vehicles/garage'
import { getVehicleDefinition } from './vehicles/definitions'
import { buildCareerAIProfiles } from './career/ai'
import { raceTypeLabel } from './career/labels'
import { aiModelCycleFor } from './vehicle/models'
import {
  circuitsShareLayout,
  getCircuit,
  type CircuitDefinition,
} from './timetrial/circuits'
import { GhostCar, GhostRecorder } from './timetrial/ghost'
import { TimeTrialHud } from './timetrial/TimeTrialHud'
import { mountTimeTrialResults } from './timetrial/TimeTrialResults'
import { TimeTrialTiming } from './timetrial/timing'
import {
  applyRivalPace,
  buildTimeTrialReference,
  getTimeTrialRecord,
  recordTimeTrialLap,
  saveTimeTrialGhost,
  storePendingTimeTrialLaunch,
} from './timetrial/records'
import { DIFFICULTY_PRESETS } from './timetrial/saveData'
import { downloadGhost, getCachedGhost, submissionStatusText, submitLap } from './timetrial/online'
import type { RivalSelection } from '../online/types'
import type { GhostLap, LapResult, TimeTrialConfig, TimeTrialSummary } from './timetrial/types'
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
  /** When set, the drive is a solo Time Trial session. */
  timeTrial?: TimeTrialConfig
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
  /** Collision damage for the player and every AI car (see damageMode). */
  readonly damage: DamageSystem
  readonly nitro: NitroSystem
  readonly chase: ChaseCamera
  readonly hud: Hud
  readonly input: Input
  readonly audio: AudioManager
  readonly environment: EnvironmentConfig
  readonly climate: ClimateSystem
  readonly rain: RainSystem
  readonly career: CareerRaceConfig | null
  readonly timeTrial: TimeTrialConfig | null
  /** AI strength for Endless Drive (selected in Settings or by a `?ai=` URL override). */
  readonly aiDifficultyId: AIDifficultyId
  readonly aiDifficulty: AIDifficulty
  lastCareerSummary: CareerRoundSummary | null = null
  lastTimeTrialSummary: TimeTrialSummary | null = null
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
  /** Controller input setting for this drive. */
  private readonly padUiEnabled: boolean
  /** Last shown controller state for the HUD; null until the first frame. */
  private padUiOn: boolean | null = null
  /** False while the player is still on the grid waiting for the first line crossing. */
  private lapTimingStarted = false
  /** Lap bookkeeping for the save profile (clean lap, top speed). */
  private lapBarrierHit = false
  private lapCarHit = false
  private raceBarrierContacts = 0
  private raceCarContacts = 0
  private careerVehicleId = ''
  private maxMphLap = 0
  private readonly wetAssistMul: number
  private ttTiming: TimeTrialTiming | null = null
  private ttHud: TimeTrialHud | null = null
  private ttRecorder: GhostRecorder | null = null
  private ttGhost: GhostCar | null = null
  private ttCircuit: CircuitDefinition | null = null
  private ttGhostHasLap = false
  private ttStartBestMs: number | null = null
  private ttSessionImproved = false
  private ttGhostSaved = false
  private ttRival: RivalSelection | null = null
  private ttRivalGhost: GhostLap | null = null
  private ttRivalPending = false
  private ttResultsOverlay: { element: HTMLElement; dispose: () => void } | null = null

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    environment?: EnvironmentConfig,
    options: GameOptions = {},
  ) {
    const save = getSave()
    const settings = save.settings
    // Damage model from Settings > Driving, applied to the player and all AI in every mode.
    const damageMode = settings.driving.damageMode
    this.career = options.career ?? null
    this.timeTrial = options.timeTrial ?? null
    // Endless Drive AI strength: URL override (?ai=hard) for tools, else the saved setting.
    const aiParam = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ai') : null
    this.aiDifficultyId = isAIDifficultyId(aiParam)
      ? aiParam
      : (settings.driving.aiDifficulty ?? DEFAULT_AI_DIFFICULTY)
    this.aiDifficulty = getAIDifficulty(this.aiDifficultyId)
    const tt = this.timeTrial
    this.ttCircuit = tt ? getCircuit(tt.circuitId) ?? null : null
    this.wetAssistMul = tt
      ? DIFFICULTY_PRESETS[tt.difficulty].wetAssist === 'assisted'
        ? 0.65
        : 1
      : settings.driving.wetAssist === 'assisted'
        ? 0.65
        : 1
    this.environment = environment ?? getEnvironment(tt ? tt.envId : this.career ? this.career.envId : resolveInitialEnvironmentId())
    const climateOverrides: ClimateOverrides | undefined = tt
      ? {
          timeMode: tt.timeMode,
          weatherMode: tt.weatherMode,
          quality: options.climate?.quality,
        }
      : this.career
        ? {
            timeMode: this.career.timeMode,
            weatherMode: this.career.weatherMode,
            quality: options.climate?.quality,
          }
        : options.climate
    this.climate = new ClimateSystem(this.environment, climateOverrides)
    this.climateFrame = this.climate.update(0)
    this.world = new World(canvas, this.environment, this.climate.quality)
    this.rain = new RainSystem(this.world.scene, this.environment)
    this.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    this.physics.timestep = FIXED_DT

    this.data = new TrackData(layoutForEnvironment(this.environment.id))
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
      { vehicleId: selectedVehicle.id, lod: 'race' },
      damageMode,
    )
    this.vehicle.spawn(this.data, 0)
    this.vehicle.steerScale = STEER_SCALE[tt ? DIFFICULTY_PRESETS[tt.difficulty].steering : settings.driving.steering]
    this.vehicle.model.setPaint(vehicleLook.paint)
    this.vehicle.model.setWheels(vehicleLook.wheels)
    this.vehicle.model.setNumber(vehicleLook.number)
    this.raceLine = new RaceLine(this.data)
    // Opponents drive the same car class as the player's selected car.
    const aiModels = aiModelCycleFor(selectedVehicle.id)
    this.raceField = new RaceField(
      this.physics,
      this.world.scene,
      this.world.maxAnisotropy,
      this.data,
      this.raceLine,
      this.vehicle,
      this.timeTrial
        ? { profiles: [], damageMode }
        : this.career
          ? {
              totalLaps: this.career.totalLaps,
              profiles: buildCareerAIProfiles(this.career.ai),
              vehicleIds: aiModels,
              difficulty: 'normal',
              damageMode,
            }
          : { vehicleIds: aiModels, difficulty: this.aiDifficultyId, damageMode },
    )
    // Every car (player and AI) takes localised damage from Rapier contacts.
    this.damage = new DamageSystem(this.physics)
    this.damage.register(this.vehicle)
    for (const d of this.raceField.drivers) this.damage.register(d.vehicle)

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
    this.chase.setModeByName(CAMERA_MODE_NAME[tt ? tt.camera : settings.camera.mode])
    this.chase.fovOffset = settings.camera.fov
    this.chase.snap(this.vehicle, this.data.yawAt(this.vehicle.trackIndex))

    this.hud = new Hud(container, this.data, this.environment)
    if (tt) {
      this.hud.setTotalLaps(tt.totalLaps > 0 ? tt.totalLaps : null)
      this.hud.setTimeTrialMode()
      this.ttHud = new TimeTrialHud(this.hud.element, tt)
      this.ttRecorder = new GhostRecorder()
    } else if (this.career) {
      this.hud.setTotalLaps(this.career.totalLaps, raceTypeLabel(this.career.raceType))
    }
    this.hud.setCameraName(this.chase.modeName)
    if (tt && this.ttCircuit) {
      const record = getTimeTrialRecord(tt.circuitId, selectedVehicle.id)
      this.ttStartBestMs = record?.bestMs ?? null
      this.ttGhostHasLap = !!record?.ghost
      this.ttGhost = new GhostCar(this.world.scene, this.world.maxAnisotropy, vehicleLook)
      this.ttGhost.setLap(record?.ghost ?? null, this.data.count)
      this.ttGhost.setEnabled(tt.ghostEnabled)
      // Season 1 rival ghost: a downloaded ghost is cached, so it loads
      // synchronously. An uncached ghost loads in the background and never
      // blocks the race; the personal-best ghost is used if it fails.
      const rival = tt.rival ?? null
      if (rival && tt.ghostEnabled) {
        const cached = getCachedGhost(rival.recordId)
        if (cached) this.applyRivalGhost(rival, cached)
        else this.loadRivalGhost(rival)
      } else if (tt.aiGhost && tt.ghostEnabled) {
        // No online rival: race the APEX AI benchmark WR ghost.
        const ai = getAiGhost(tt.circuitId)
        if (ai) this.applyRivalGhost(ai.rival(selectedVehicle.id, selectedVehicle.name), ai.lap)
      }
    }
    if (settings.controls.preset === 'arrows') {
      const keys = container.querySelector<HTMLElement>('#hud-hint .hint-keys')
      if (keys) {
        keys.innerHTML =
          '↑ / ↓ &nbsp;throttle &amp; brake&nbsp;&nbsp;·&nbsp;&nbsp;← / → &nbsp;steer&nbsp;&nbsp;·&nbsp;&nbsp;SHIFT &nbsp;nitro&nbsp;&nbsp;·&nbsp;&nbsp;SPACE &nbsp;drift&nbsp;&nbsp;·&nbsp;&nbsp;C &nbsp;camera&nbsp;&nbsp;·&nbsp;&nbsp;BACKSPACE &nbsp;look back&nbsp;&nbsp;·&nbsp;&nbsp;ESC / P &nbsp;pause&nbsp;&nbsp;·&nbsp;&nbsp;R &nbsp;reset'
      }
    }
    this.padUiEnabled = settings.controls.padEnabled
    this.input = new Input(bindingsForPreset(settings.controls.preset), {
      enabled: settings.controls.padEnabled,
      steerDeadzone: PAD_STEER_DEADZONE_BY[settings.controls.padSteerDeadzone],
      triggerDeadzone: PAD_TRIGGER_DEADZONE_BY[settings.controls.padTriggerDeadzone],
      steerSmoothRate: PAD_STEER_SMOOTH_RATE_BY[settings.controls.padSteerSmoothing],
    })
    this.input.attachTouchControls(container, {
      autoThrottle: settings.driving.autoGas,
      onAutoThrottleChange: (on) => {
        const s = getSave().settings
        s.driving.autoGas = on
        persistSave()
      },
    })

    // Audio: the menu shares this manager so volume changes apply everywhere.
    this.audio = options.audio ?? new AudioManager()
    // Each car selects its own engine voice before the first engine update.
    this.audio.setEngineProfile(engineProfileForVehicle(selectedVehicle.id))
    this.audioPanel = new AudioPanel(this.hud.pauseOverlay, this.audio, {
      onResume: () => this.setPaused(false),
      onExit: () => this.exitToMenu(),
      exitLabel: this.career ? 'EXIT TO CAREER' : tt ? 'EXIT TO TIME TRIAL' : undefined,
      onFinish: tt ? () => this.finishTimeTrialSession() : undefined,
      finishLabel: 'END SESSION & VIEW RESULTS',
    })
    // Career and Time Trial sessions use their own conditions, so live panels are hidden.
    if (!this.career && !this.timeTrial) {
      new ClimatePanel(this.hud.pauseOverlay, this.climate, this.audio)
      new EnvironmentSwitcher(this.hud.pauseOverlay, this.environment)
      // A graphics change from the pause menu applies live and is saved for the
      // next drive too, so the menu setting and the race stay in step.
      this.climate.subscribe(() => {
        const g = getSave().settings.graphics
        if (isGraphicsQuality(this.climate.quality) && g.fx !== this.climate.quality) {
          g.fx = this.climate.quality
          persistSave()
          applyQualityToBody(this.climate.quality)
        }
      })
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

  // Dynamic resolution: watch the real frame rate and lower the render
  // resolution when the device cannot hold a playable frame rate.
  private perfTime = 0
  private perfFrames = 0
  private perfWarmup = 2.5
  private perfScale = 1

  private watchFrameRate(rawDt: number): void {
    if (rawDt <= 0 || rawDt > 0.25) return
    if (this.paused || document.hidden) {
      this.perfTime = 0
      this.perfFrames = 0
      return
    }
    if (this.perfWarmup > 0) {
      this.perfWarmup -= rawDt
      return
    }
    this.perfTime += rawDt
    this.perfFrames += 1
    if (this.perfTime < 1.5) return
    const fps = this.perfFrames / this.perfTime
    this.perfTime = 0
    this.perfFrames = 0
    if (!this.climateFrame.quality) return
    const profile = this.climateFrame.quality
    if (profile === 'ultra') return
    if (fps < 42 && this.perfScale > 0.55) {
      this.perfScale = Math.max(0.55, this.perfScale - 0.15)
      this.world.setRenderScale(this.perfScale)
    } else if (fps > 57 && this.perfScale < 1) {
      this.perfScale = Math.min(1, this.perfScale + 0.1)
      this.world.setRenderScale(this.perfScale)
    }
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

  /** Leave the drive and reload into the main menu or mode setup. */
  private exitToMenu(): void {
    const url = new URL(window.location.href)
    url.searchParams.delete('play')
    url.searchParams.delete('env')
    url.searchParams.delete('tt')
    url.searchParams.delete('tttab')
    if (this.career) {
      url.searchParams.delete('timetrial')
      url.searchParams.set('career', '1')
    } else if (this.timeTrial) {
      url.searchParams.delete('career')
      url.searchParams.set('timetrial', '1')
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
    if (paused) this.chase.cancelLookBack()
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
    const rawDt = (now - this.lastTime) / 1000
    const dt = Math.min(Math.max(rawDt, 0), 0.05)
    this.lastTime = now
    this.watchFrameRate(rawDt)

    // Read the gamepad before global input so pad pause/camera work this frame.
    this.input.pollGamepad(dt)
    const padOn = this.input.padConnected && this.padUiEnabled
    if (padOn !== this.padUiOn) {
      this.padUiOn = padOn
      this.hud.setPadConnected(padOn)
    }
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
    // Hold Backspace (or the LOOK touch button) to look back while driving.
    this.chase.update(dt, this.vehicle, this.input.lookBack && !this.paused && this.state !== 'finished')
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

    const nowMs = Math.round(this.raceTime * 1000)
    const tt = this.ttTiming
    const lapTimeMs = tt
      ? this.state === 'racing'
        ? tt.currentLapMs(nowMs)
        : 0
      : this.state === 'racing'
        ? (this.raceTime - this.lapStart) * 1000
        : 0
    this.hud.update({
      speedMph: this.vehicle.speedMph,
      throttle: !this.paused && this.state === 'racing' ? this.input.throttle : 0,
      lap: tt ? tt.currentLapNumber : this.lap,
      lapTimeMs,
      bestMs: tt ? tt.sessionBestMs : this.bestMs,
      lastMs: tt ? tt.lastLapMs : this.lastMs,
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
      damage: this.vehicle.damage.snapshot(),
    })

    // Time Trial HUD and ghost playback (personal best or rival ghost).
    if (this.ttHud && this.timeTrial) {
      const running = this.state === 'racing' && !this.paused
      const currentLapMs = tt ? tt.currentLapMs(nowMs) : 0
      const rivalGhostActive = !!this.ttRival && !!this.ttRivalGhost
      let ghostState: 'on' | 'off' | 'none'
      if (!this.timeTrial.ghostEnabled) {
        ghostState = 'off'
        this.ttGhost?.hide()
      } else if (!this.ttGhostHasLap || !this.ttGhost) {
        ghostState = 'none'
        this.ttGhost?.hide()
      } else {
        ghostState = 'on'
        if (running) this.ttGhost.update(currentLapMs)
        else this.ttGhost.hide()
      }
      this.ttHud.update({
        sessionMs: this.state === 'racing' || this.state === 'finished' ? Math.max(0, nowMs) : 0,
        lap: tt ? tt.currentLapNumber : 1,
        currentLapMs: this.state === 'racing' ? currentLapMs : 0,
        lastLapMs: tt?.lastLapMs ?? null,
        sessionBestMs: tt?.sessionBestMs ?? null,
        personalBestMs: tt ? tt.personalBestMs : this.ttStartBestMs,
        deltaMs: running && tt ? tt.liveDeltaMs(nowMs, this.vehicle.trackIndex) : null,
        currentSector: tt ? tt.currentSector : 1,
        sectorSplits: tt ? tt.sectorSplits : [],
        sectorBestMs: tt ? tt.currentReference.sectorBestMs : [null, null, null],
        ghostState,
        deltaLabel: tt ? tt.deltaLabel : 'GAP TO PB',
        ghostLabel:
          ghostState === 'on'
            ? rivalGhostActive
              ? this.ttRival?.playerName === 'APEX AI'
                ? 'APEX AI GHOST'
                : 'RIVAL GHOST'
              : 'GHOST ON'
            : undefined,
        invalidText: tt ? tt.invalidText : '',
      })
    }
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
        this.lapTimingStarted = !this.raceField.playerOnGrid
        this.lapBarrierHit = false
        this.lapCarHit = false
        this.raceBarrierContacts = 0
        this.raceCarContacts = 0
        this.maxMphLap = 0
        this.goTimer = 0.95
        if (this.timeTrial) this.beginTimeTrialSession()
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
    // A bad physics state (NaN pose or velocity) would otherwise freeze the race:
    // put the player back on the circuit and zero the bad values.
    if (!this.isFiniteVehicle()) this.recover()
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
    // Raw wetness loss drives the AI and their car physics; the player's wet
    // assist only trims the loss on the player's own car.
    const rawWetLoss = this.climateFrame.wetness * this.environment.weather.rain.wetGrip
    const wetGripLoss = rawWetLoss * this.wetAssistMul
    this.damage.beginStep(dt)
    this.vehicle.step(dt, this.input, !racing, this.nitro.power, wetGripLoss)
    this.raceField.step(dt, racing, rawWetLoss)
    this.physics.step(this.contacts)
    this.handleContactEvents()
    this.vehicle.postStep(this.data)
    this.raceField.postStep(racing, this.raceTime)
    if (!this.isFiniteVehicle() || this.vehicle.position.y < -4) this.recover()
    if (racing) {
      // Grid start: lap 1 is timed from the first crossing of the start line.
      if (!this.timeTrial && this.raceField.playerOnGrid) {
        const firstCrossing = this.raceField.playerFirstCrossingTime
        if (firstCrossing !== null) {
          if (!this.lapTimingStarted) {
            this.lapTimingStarted = true
            this.lapStart = firstCrossing
          }
        } else {
          // Not across the line yet: keep the lap clock at zero on the grid.
          this.lapStart = this.raceTime
        }
      }
      this.maxMphLap = Math.max(this.maxMphLap, this.vehicle.speedMph)
      if (this.timeTrial) this.updateTimeTrialLap()
      else this.updateLapProgress()
    }
  }

  /**
   * Drain Rapier contact force events. Player contacts go to audio and career
   * incident counting; every car contact (player, AI or AI vs AI) goes to the
   * damage system while the race is running.
   */
  private handleContactEvents(): void {
    const playerCollider = this.vehicle.collider.handle
    const playerBody = this.vehicle.body.handle
    let maxBarrier = 0
    let maxCar = 0
    this.contacts.drainContactForceEvents((event) => {
      const c1 = event.collider1()
      const c2 = event.collider2()
      if (c1 === c2) return
      const v1 = this.damage.vehicleFor(c1)
      const v2 = this.damage.vehicleFor(c2)
      if (!v1 && !v2) return
      const force = event.totalForceMagnitude()
      if (!(force > 0)) return

      // Player-only bookkeeping (audio, lap cleanliness, career objectives).
      if (c1 === playerCollider || c2 === playerCollider) {
        const other = c1 === playerCollider ? c2 : c1
        const otherVehicle = c1 === playerCollider ? v2 : v1
        const collider = this.physics.getCollider(other)
        const parent = collider?.parent()
        if (parent && parent.handle !== playerBody) {
          if (otherVehicle || this.raceField.isCarBody(parent.handle)) {
            if (force > maxCar) maxCar = force
          } else if (this.track.isBarrierCollider(other)) {
            if (force > maxBarrier) maxBarrier = force
          }
        }
      }

      if (this.state !== 'racing') return
      if (v1) this.damage.process(c1, c2, !!v2, force)
      if (v2) this.damage.process(c2, c1, !!v1, force)
    })
    this.damage.endStep()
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

  /** False when the player position, angle or speed is not a finite number. */
  private isFiniteVehicle(): boolean {
    const p = this.vehicle.position
    const v = this.vehicle.velocity
    return (
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      Number.isFinite(p.z) &&
      Number.isFinite(this.vehicle.yawAngle) &&
      Number.isFinite(this.vehicle.forwardSpeed) &&
      Number.isFinite(v.x) &&
      Number.isFinite(v.y) &&
      Number.isFinite(v.z)
    )
  }

  private recover(): void {
    this.nitro.cancel()
    this.audio.onVehicleReset()
    this.vehicle.recover(this.data)
    this.raceField.resyncPlayer(this.vehicle.trackIndex)
    // A reset gives no advantage: the current Time Trial lap becomes invalid.
    if (this.ttTiming) this.ttTiming.invalidate('RESET', this.vehicle.trackIndex)
    this.chase.snap(this.vehicle, this.vehicle.yawAngle)
    this.lastTime = performance.now()
    this.accumulator = 0
  }

  // -------------------------------------------------------------- Time Trial

  /** Apply a downloaded rival ghost to the ghost car and live timing. */
  private applyRivalGhost(rival: RivalSelection, ghost: GhostLap): void {
    this.ttRival = rival
    this.ttRivalGhost = ghost
    this.ttRivalPending = false
    if (this.ttGhost) {
      const def = getVehicleDefinition(rival.vehicleId)
      if (def) {
        // Show the car that set the rival lap, not the player's car.
        this.ttGhost.setLook({
          id: def.id,
          number: def.number,
          paint: def.defaultPaint,
          wheels: def.defaultWheels,
        })
      }
      this.ttGhost.setLap(ghost, this.data.count)
      this.ttGhost.setEnabled(this.timeTrial?.ghostEnabled ?? true)
      this.ttGhostHasLap = true
    }
    // If the session is already running (ghost arrived late), switch its pace.
    const tt = this.timeTrial
    if (this.ttTiming && tt) {
      const base = buildTimeTrialReference(tt.circuitId, this.careerVehicleId)
      this.ttTiming.setReference(applyRivalPace(base, rival, ghost, this.data.count))
    }
  }

  /** Fetch an uncached rival ghost in the background; fall back to the PB ghost. */
  private loadRivalGhost(rival: RivalSelection): void {
    this.ttRivalPending = true
    void downloadGhost(rival.recordId)
      .then((ghost) => {
        if (this.state === 'finished' || this.timeTrial?.circuitId !== rival.circuitId) return
        this.applyRivalGhost(rival, ghost)
      })
      .catch(() => {
        this.ttRivalPending = false
        if (this.ttRival?.recordId === rival.recordId) this.ttRival = null
        this.ttHud?.flash('RIVAL GHOST UNAVAILABLE · USING PB GHOST', 'session')
      })
  }

  /** Create the timing session, ghost lap and recorder at the green light. */
  private beginTimeTrialSession(): void {
    const tt = this.timeTrial
    if (!tt) return
    const base = buildTimeTrialReference(tt.circuitId, this.careerVehicleId)
    const reference = applyRivalPace(base, this.ttRival, this.ttRivalGhost, this.data.count)
    this.ttTiming = new TimeTrialTiming({
      trackCount: this.data.count,
      trackLengthM: this.data.totalLength,
      totalLaps: tt.totalLaps,
      reference,
    })
    this.ttTiming.begin(0)
    this.ttRecorder?.reset()
    const record = getTimeTrialRecord(tt.circuitId, this.careerVehicleId)
    this.ttStartBestMs = record?.bestMs ?? null
    this.ttSessionImproved = false
    this.ttGhostSaved = false
    // A ready rival ghost is the visible ghost for this session.
    const ghostLap = this.ttRival && this.ttRivalGhost ? this.ttRivalGhost : (record?.ghost ?? null)
    this.ttGhostHasLap = !!ghostLap
    this.ttGhost?.setLap(ghostLap, this.data.count)
    this.ttGhost?.setEnabled(tt.ghostEnabled)
    this.ttGhost?.hide()
  }

  /** One fixed step of Time Trial lap, sector and ghost recording. */
  private updateTimeTrialLap(): void {
    const tt = this.timeTrial
    const timing = this.ttTiming
    if (!tt || !timing) return
    const nowMs = Math.round(this.raceTime * 1000)
    timing.update(this.vehicle.trackIndex, nowMs, this.vehicle.speedMph)
    const lapMs = timing.currentLapMs(nowMs)
    this.ttRecorder?.sample(
      lapMs,
      this.vehicle.position.x,
      this.vehicle.position.y,
      this.vehicle.position.z,
      this.vehicle.yawAngle,
      this.vehicle.trackIndex,
    )
    for (const ev of timing.drainEvents()) {
      if (ev.type === 'sector') {
        this.ttHud?.onSector(ev)
      } else if (ev.type === 'lap') {
        this.handleTimeTrialLap(ev.lap)
      } else if (ev.type === 'complete') {
        this.finishTimeTrialSession()
        break
      }
    }
  }

  /** Save one completed lap, its records and the personal-best ghost. */
  private handleTimeTrialLap(lap: LapResult): void {
    const tt = this.timeTrial
    const timing = this.ttTiming
    if (!tt || !timing) return
    const vehicleId = this.careerVehicleId
    const result = recordTimeTrialLap(tt.circuitId, vehicleId, lap)
    if (lap.valid) {
      const ghost = this.ttRecorder?.build(lap.timeMs) ?? null
      if (result.newBest) {
        this.ttSessionImproved = true
        if (ghost && saveTimeTrialGhost(tt.circuitId, vehicleId, ghost)) this.ttGhostSaved = true
      }
      // Next lap uses the newest personal best for PB logic. The visible ghost
      // and live gap stay on the selected rival when one is active.
      const base = buildTimeTrialReference(tt.circuitId, vehicleId)
      timing.setReference(applyRivalPace(base, this.ttRival, this.ttRivalGhost, this.data.count))
      const record = getTimeTrialRecord(tt.circuitId, vehicleId)
      const ghostLap = this.ttRival && this.ttRivalGhost ? this.ttRivalGhost : (record?.ghost ?? null)
      this.ttGhostHasLap = !!ghostLap
      this.ttGhost?.setLap(ghostLap, this.data.count)
    }
    this.ttRecorder?.reset()
    this.ttHud?.onLap(lap, result.previousBestMs)
  }

  /** Freeze the session, build the summary and show the results screen. */
  private finishTimeTrialSession(): void {
    const tt = this.timeTrial
    const circuit = this.ttCircuit
    if (!tt || !circuit || this.state === 'finished') return
    this.state = 'finished'
    this.nitro.cancel()
    this.hud.setCountdown(null)
    // Ghost is hidden for the results screen; free its model resources.
    this.ttGhost?.dispose()
    this.ttGhost = null
    if (this.paused) {
      this.paused = false
      this.hud.setPaused(false)
      this.audioPanel.close()
      this.audio.setPaused(false)
    }
    const timing = this.ttTiming
    // Capture before stop(): stop() marks timing as finished.
    const endedEarly = !(timing?.isFinished ?? false)
    timing?.stop()
    const laps: LapResult[] = timing
      ? timing.results.map((l) => ({
          ...l,
          sectorMs: l.sectorMs ? ([...l.sectorMs] as [number, number, number]) : null,
          sectorDeltaMs: [...l.sectorDeltaMs] as [number | null, number | null, number | null],
        }))
      : []
    const validLaps = laps.filter((l) => l.valid)
    const bestLapMs = validLaps.length > 0 ? Math.min(...validLaps.map((l) => l.timeMs)) : null
    const averageLapMs =
      validLaps.length > 0
        ? Math.round(validLaps.reduce((sum, l) => sum + l.timeMs, 0) / validLaps.length)
        : null
    const record = getTimeTrialRecord(tt.circuitId, this.careerVehicleId)
    const previousBestMs = this.ttStartBestMs
    const newBestMs = record?.bestMs ?? null
    const improved =
      this.ttSessionImproved &&
      newBestMs !== null &&
      (previousBestMs === null || newBestMs < previousBestMs)
    const improvementMs = improved && previousBestMs !== null && newBestMs !== null ? previousBestMs - newBestMs : null
    const def = getVehicleDefinition(this.careerVehicleId)
    const totalSessionMs = Math.max(0, Math.round(this.raceTime * 1000))
    const summary: TimeTrialSummary = {
      circuitId: circuit.id,
      circuitName: circuit.name,
      layoutName: circuit.layoutName,
      layoutShared: circuitsShareLayout(),
      vehicleId: this.careerVehicleId,
      vehicleName: def?.name ?? this.careerVehicleId.toUpperCase(),
      vehicleTier: def?.tier ?? '',
      vehicleDiscipline: def?.discipline ?? '',
      totalLapsPlanned: tt.totalLaps,
      completedLaps: laps.length,
      validLaps: validLaps.length,
      totalSessionMs,
      bestLapMs,
      averageLapMs,
      previousBestMs,
      newBestMs,
      improved,
      improvementMs,
      sectorBestMs: record ? ([...record.sectorBestMs] as [number | null, number | null, number | null]) : [null, null, null],
      sectorCumMs: record ? ([...record.bestSectorCumMs] as [number, number, number]) : null,
      laps,
      ghostSaved: this.ttGhostSaved,
      endedEarly,
      endedAt: Date.now(),
    }
    this.lastTimeTrialSummary = summary
    try {
      this.ttResultsOverlay?.dispose()
      this.ttResultsOverlay = mountTimeTrialResults(document.body, summary, {
        onRetry: () => this.navigateTimeTrial('retry'),
        onChangeVehicle: () => this.navigateTimeTrial('vehicle'),
        onChangeCircuit: () => this.navigateTimeTrial('circuit'),
        onMenu: () => this.navigateTimeTrial('menu'),
      })
    } catch (err) {
      console.error('Time Trial results failed to open', err)
    }
    // Upload the personal best for this circuit and car (never blocks the UI).
    void this.submitOnlineResult(summary)
  }

  /** Send the local personal best and its ghost to the Season 1 online checker. */
  private async submitOnlineResult(summary: TimeTrialSummary): Promise<void> {
    const update = (label: string, detail: string, state: string): void => {
      const el = document.getElementById('tt-res-online')
      if (!el) return
      el.dataset.state = state
      const labelEl = el.querySelector<HTMLElement>('.tt-res-online-label')
      const detailEl = el.querySelector<HTMLElement>('.tt-res-online-detail')
      if (labelEl) labelEl.textContent = label
      if (detailEl) detailEl.textContent = detail
    }
    const record = getTimeTrialRecord(summary.circuitId, summary.vehicleId)
    if (summary.bestLapMs === null) {
      update('NO VALID LAP', 'Set a valid lap to enter the online leaderboard.', 'muted')
      return
    }
    if (!record || !record.ghost) {
      update('NO GHOST FOR PERSONAL BEST', 'Set a new personal best with the ghost enabled to upload it.', 'warn')
      return
    }
    const cum = record.bestSectorCumMs
    const sectors: [number, number, number] = [cum[0], cum[1] - cum[0], cum[2] - cum[1]]
    if (sectors.some((s) => s <= 0) || Math.abs(cum[0] + (cum[1] - cum[0]) + (cum[2] - cum[1]) - record.bestMs) > 2) {
      update('LOCAL SPLITS INVALID', 'The saved personal best has no valid sector times to upload.', 'warn')
      return
    }
    const reply = await submitLap(
      {
        circuitId: summary.circuitId,
        vehicleId: summary.vehicleId,
        lapMs: record.bestMs,
        sectors,
        ghost: record.ghost,
      },
      getSave().profile.name,
    )
    const text = submissionStatusText(reply)
    let detail = text.detail
    if (record.bestMs !== summary.bestLapMs) {
      detail += ` Uploaded personal best: ${(record.bestMs / 1000).toFixed(3)} s.`
    }
    update(text.label, detail, reply.accepted && reply.status === 'flagged' ? 'flagged' : text.tone)
  }

  /** Reload with the right URL for a results-screen action. */
  private navigateTimeTrial(kind: 'retry' | 'vehicle' | 'circuit' | 'menu'): void {
    const tt = this.timeTrial
    const url = new URL(window.location.href)
    url.searchParams.delete('play')
    url.searchParams.delete('career')
    url.searchParams.delete('tt')
    url.searchParams.delete('timetrial')
    url.searchParams.delete('tttab')
    url.searchParams.delete('env')
    if (kind === 'retry' && tt) {
      storePendingTimeTrialLaunch(tt)
      url.searchParams.set('tt', '1')
    } else if (kind === 'vehicle') {
      url.searchParams.set('timetrial', '1')
      url.searchParams.set('tttab', 'vehicle')
    } else if (kind === 'circuit') {
      url.searchParams.set('timetrial', '1')
      url.searchParams.set('tttab', 'circuit')
    }
    this.ttResultsOverlay?.dispose()
    window.location.href = url.toString()
  }

  /** Snapshot of the live session, used by tests and diagnostics. */
  get timeTrialDebug(): Record<string, unknown> | null {
    const timing = this.ttTiming
    const tt = this.timeTrial
    if (!timing || !tt) return null
    const nowMs = Math.round(this.raceTime * 1000)
    return {
      circuitId: tt.circuitId,
      vehicleId: tt.vehicleId,
      totalLaps: tt.totalLaps,
      ghostEnabled: tt.ghostEnabled,
      lap: timing.currentLapNumber,
      completedLaps: timing.completedCount,
      sessionMs: nowMs,
      currentLapMs: timing.currentLapMs(nowMs),
      bestMs: timing.sessionBestMs,
      lastMs: timing.lastLapMs,
      personalBestMs: timing.personalBestMs,
      deltaMs: timing.liveDeltaMs(nowMs, this.vehicle.trackIndex),
      sector: timing.currentSector,
      splits: [...timing.sectorSplits],
      invalid: timing.invalidReason,
      ghostVisible: this.ttGhost?.isVisible ?? false,
      ghostHasLap: this.ttGhostHasLap,
      deltaLabel: timing.deltaLabel,
      rival: this.ttRival
        ? {
            recordId: this.ttRival.recordId,
            playerName: this.ttRival.playerName,
            vehicleId: this.ttRival.vehicleId,
            lapMs: this.ttRival.lapMs,
            ghostLoaded: !!this.ttRivalGhost,
            ghostPending: this.ttRivalPending,
          }
        : null,
      onlineStatus: document.getElementById('tt-res-online')?.dataset.state ?? null,
      laps: timing.results.map((l) => ({ ...l })),
      resultsOpen: !!document.getElementById('tt-results'),
      summary: this.lastTimeTrialSummary,
    }
  }
}
