import * as THREE from 'three'
import type RAPIER from '@dimforge/rapier3d'
import { CAR } from './config'
import { AI_PROFILES, AI_TUNING, DEFAULT_AI_DIFFICULTY, type AIProfile } from './aiConfig'
import type { CareerCompetitorResult } from './career/saveData'
import { AIDriver, type RivalSnapshot } from './AIDriver'
import { RaceLine } from './RaceLine'
import { NitroEffects } from './NitroEffects'
import { Vehicle } from './Vehicle'
import type { TrackData } from './trackData'
import { AI_MODEL_CYCLES } from './vehicle/models'
import { getVehicleDefinition } from './vehicles/definitions'
import { DEFAULT_DAMAGE_MODE, type DamageMode } from './damage/DamageState'

export interface MapMarker {
  x: number
  z: number
  color: string
}

export interface RacerState {
  id: string
  name: string
  isPlayer: boolean
  position: number
  lap: number
  completedLaps: number
  trackIndex: number
  lateral: number
  x: number
  z: number
  speedMph: number
  forwardSpeed: number
  progress: number
  lastLapMs: number | null
  bestLapMs: number | null
  mode: string
  overtaking: boolean
  defending: boolean
  targetSpeed: number
  lateralError: number
  gapAhead: number
}

/** Optional race rules. Without them, RaceField runs the original Endless Drive field. */
export interface RaceFieldOptions {
  /** When > 0, AI finish when they complete this many laps and lap times stop at the flag. */
  totalLaps?: number
  /** Replacement AI profiles (Career Mode difficulty). Defaults to AI_PROFILES. */
  profiles?: readonly AIProfile[]
  /** Vehicle model ids for the AI cars, cycled per grid slot. Defaults to the GT models. */
  vehicleIds?: readonly string[]
  /** AI difficulty id for Endless Drive (Career profiles carry their own balance). */
  difficulty?: string
  /** Vehicle damage setting shared with the player (arcade / simulation / realistic). */
  damageMode?: DamageMode
}

interface ProgressState {
  index: number
  prevIndex: number
  /** Forward start-line crossings. AI grid slots start at -1. */
  crossings: number
}

const lateralOffsetAt = (data: TrackData, x: number, z: number, index: number): number => {
  const p = data.points[index]
  const l = data.lefts[index]
  return (x - p.x) * l.x + (z - p.z) * l.z
}

/**
 * Owns the AI vehicles, their progress around the circuit and the race order.
 * The player's state stays in Game; this class adds the opponents and ranks
 * every racer by completed laps plus distance along the current lap.
 */
export class RaceField {
  readonly drivers: AIDriver[] = []
  readonly fieldSize: number

  playerPosition = 1
  /** True when the player starts on the grid behind the start line (opponents present). */
  readonly playerOnGrid: boolean
  /** Race time (s) of the player's first forward start-line crossing, or null before it. */
  playerFirstCrossingTime: number | null = null

  private readonly data: TrackData
  private readonly raceLine: RaceLine
  private readonly playerVehicle: Vehicle
  private readonly carHandles = new Set<number>()
  private readonly playerProgress: ProgressState = { index: 0, prevIndex: 0, crossings: 0 }
  private readonly aiProgress: ProgressState[] = []
  private readonly aiLapStart: number[] = []
  private readonly aiLastLap: Array<number | null> = []
  private readonly aiBestLap: Array<number | null> = []
  private readonly positions = new Map<string, number>()
  private readonly snapshots: RivalSnapshot[] = []
  private readonly effects: NitroEffects[] = []
  private readonly raceLaps: number
  private readonly aiFinishTime: Array<number | null> = []
  private playerFinishTime: number | null = null

  constructor(
    physics: RAPIER.World,
    scene: THREE.Scene,
    anisotropy: number,
    data: TrackData,
    raceLine: RaceLine,
    playerVehicle: Vehicle,
    options: RaceFieldOptions = {},
  ) {
    this.data = data
    this.raceLine = raceLine
    this.playerVehicle = playerVehicle
    this.raceLaps = Math.max(0, Math.floor(options.totalLaps ?? 0))
    const profiles = options.profiles ?? AI_PROFILES
    this.fieldSize = profiles.length + 1
    this.carHandles.add(playerVehicle.body.handle)

    const n = data.count
    profiles.forEach((profile, k) => {
      const index =
        ((n - AI_TUNING.gridFirstIndexBack - k * AI_TUNING.gridSampleGap) % n + n) % n
      const side = k % 2 === 0 ? 1 : -1
      const offset = side * AI_TUNING.gridLateral

      const modelIds = options.vehicleIds ?? AI_MODEL_CYCLES.GT
      const vehicleId = modelIds[k % modelIds.length]
      // Opponents drive their car's real class physics (same base tuning the
      // player gets for that model), so D, C, B, A and S cars behave differently.
      const tuning = getVehicleDefinition(vehicleId)?.physics
      // Contact force events are on for AI too, so opponent collisions cause damage.
      const vehicle = new Vehicle(
        physics,
        scene,
        anisotropy,
        true,
        false,
        tuning,
        { vehicleId, lod: 'ai' },
        options.damageMode ?? DEFAULT_DAMAGE_MODE,
      )
      vehicle.model.applyIdentity(profile.color, profile.roundel)
      vehicle.spawn(data, index)
      // Move from the centerline to the painted grid slot.
      const p = data.point(index, offset, CAR.spawnHeight, new THREE.Vector3())
      vehicle.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true)
      vehicle.position.set(p.x, p.y, p.z)
      vehicle.model.root.position.copy(vehicle.position)
      this.carHandles.add(vehicle.body.handle)

      this.drivers.push(new AIDriver(vehicle, profile, raceLine, options.difficulty ?? DEFAULT_AI_DIFFICULTY))
      this.effects.push(new NitroEffects(vehicle, scene, false))
      this.aiProgress.push({ index, prevIndex: index, crossings: -1 })
      this.aiLapStart.push(0)
      this.aiLastLap.push(null)
      this.aiBestLap.push(null)
      this.aiFinishTime.push(null)
    })

    // With opponents, the player lines up in the slot behind the AI grid, like
    // the painted grid boxes. Time Trial (no opponents) keeps the player on the
    // start line. The slot must stay in the last sector so the sector-based lap
    // timer in Game still starts lap 1 at the line.
    const gridSlot = profiles.length
    const gridIndex =
      (((n - AI_TUNING.gridFirstIndexBack - gridSlot * AI_TUNING.gridSampleGap) % n) + n) % n
    const lastSectorStart = Math.ceil((n * 11) / 12)
    if (profiles.length > 0 && gridIndex >= lastSectorStart) {
      const side = gridSlot % 2 === 0 ? 1 : -1
      playerVehicle.spawn(data, gridIndex, side * AI_TUNING.gridLateral)
      this.playerProgress.index = gridIndex
      this.playerProgress.prevIndex = gridIndex
      this.playerProgress.crossings = -1
      this.playerOnGrid = true
    } else {
      this.playerOnGrid = false
    }

    this.updateStandings()
  }

  /** True when a physics body handle belongs to any car (for camera ray filtering). */
  isCarBody(handle: number): boolean {
    return this.carHandles.has(handle)
  }

  private progressOf(state: ProgressState): number {
    return state.crossings * this.data.totalLength + this.data.distances[state.index]
  }

  /** Move the progress marker without counting a line crossing (teleport/reset). */
  private resync(state: ProgressState, index: number): void {
    state.index = index
    state.prevIndex = index
  }

  /** Update the progress marker and return +1 / -1 when the start line is crossed. */
  private advance(state: ProgressState, index: number): number {
    const n = this.data.count
    // Ignore bad track indices (NaN / out of range) so progress stays a finite number.
    if (!Number.isInteger(index) || index < 0 || index >= n) return 0
    const prev = state.prevIndex
    let delta = 0
    if (prev > n * 0.7 && index < n * 0.3) delta = 1
    else if (prev < n * 0.3 && index > n * 0.7) delta = -1
    state.prevIndex = index
    state.index = index
    return delta
  }

  /** Called when the player is recovered or reset: keep lap count, move the marker. */
  resyncPlayer(index: number): void {
    this.resync(this.playerProgress, index)
  }

  private buildSnapshots(): RivalSnapshot[] {
    const out = this.snapshots
    out.length = 0
    const pv = this.playerVehicle
    out.push({
      id: 'player',
      isPlayer: true,
      trackIndex: pv.trackIndex,
      lateral: lateralOffsetAt(this.data, pv.position.x, pv.position.z, pv.trackIndex),
      forwardSpeed: pv.forwardSpeed,
      progress: this.progressOf(this.playerProgress),
    })
    for (let i = 0; i < this.drivers.length; i++) {
      const d = this.drivers[i]
      const v = d.vehicle
      out.push({
        id: d.profile.id,
        isPlayer: false,
        trackIndex: v.trackIndex,
        lateral: lateralOffsetAt(this.data, v.position.x, v.position.z, v.trackIndex),
        forwardSpeed: v.forwardSpeed,
        progress: this.progressOf(this.aiProgress[i]),
      })
    }
    return out
  }

  /** One fixed step for all AI drivers. Call before physics.step(). */
  step(dt: number, racing: boolean, gripLoss = 0): void {
    const snapshots = this.buildSnapshots()
    for (let i = 0; i < this.drivers.length; i++) {
      const d = this.drivers[i]
      const rivals: RivalSnapshot[] = []
      for (const s of snapshots) if (s.id !== d.profile.id) rivals.push(s)
      d.step(dt, this.data, this.raceLine, rivals, this.progressOf(this.aiProgress[i]), !racing, gripLoss)
    }
  }

  /** Headlight lens glow for every opponent; real spotlights stay player-only. */
  setHeadlights(level: number): void {
    for (const d of this.drivers) d.vehicle.setHeadlights(level)
  }

  /** Copy physics state and update progress. Call after physics.step() and vehicle.postStep(). */
  postStep(racing: boolean, raceTime: number): void {
    const playerDelta = this.advance(this.playerProgress, this.playerVehicle.trackIndex)
    if (racing) {
      // The first forward crossing from the grid slot starts lap 1.
      if (playerDelta > 0 && this.playerProgress.crossings === -1 && this.playerFirstCrossingTime === null) {
        this.playerFirstCrossingTime = raceTime
      }
      this.playerProgress.crossings += playerDelta
    }

    for (let i = 0; i < this.drivers.length; i++) {
      const d = this.drivers[i]
      const v = d.vehicle
      const state = this.aiProgress[i]
      v.postStep(this.data)

      let wasReset = d.consumeRecovered()
      if (!Number.isFinite(v.position.x) || !Number.isFinite(v.position.y) || !Number.isFinite(v.position.z) || v.position.y < -4) {
        v.recover(this.data)
        d.resetState()
        wasReset = true
      }
      if (wasReset) {
        this.resync(state, v.trackIndex)
      } else {
        const delta = this.advance(state, v.trackIndex)
        if (racing) {
          if (delta > 0) {
            // The first line crossing from the grid starts lap 1 (and its clock);
            // later crossings complete a lap, matching the player's lap timing.
            if (state.crossings === -1) this.aiLapStart[i] = raceTime
            const finished = this.raceLaps > 0 && state.crossings >= this.raceLaps
            if (state.crossings >= 0 && !finished) {
              const t = Math.max(0, Math.round((raceTime - this.aiLapStart[i]) * 1000))
              if (t > 500) {
                this.aiLastLap[i] = t
                if (this.aiBestLap[i] === null || t < this.aiBestLap[i]!) this.aiBestLap[i] = t
                this.aiLapStart[i] = raceTime
              }
            }
            state.crossings += 1
            // Career race: record the exact flag time when the last lap is complete.
            if (this.raceLaps > 0 && state.crossings === this.raceLaps && this.aiFinishTime[i] === null) {
              this.aiFinishTime[i] = raceTime
            }
          } else if (delta < 0) {
            state.crossings -= 1
          }
        }
      }
    }

    this.updateStandings()
  }

  /** Career race: mark the moment the player crossed the finish line. */
  markPlayerFinished(raceTime: number): void {
    if (this.playerFinishTime === null) this.playerFinishTime = raceTime
  }

  /**
   * Career classification at the moment the player finishes. AI cars that
   * have not yet crossed the line get an estimated finish time from their
   * current progress and speed. Sorted by current race position.
   */
  getRaceResults(raceTimeSec: number, playerBestLapMs: number | null): CareerCompetitorResult[] {
    const target = this.raceLaps > 0 ? this.raceLaps * this.data.totalLength : this.data.totalLength
    const states = this.getRacerStates()
    const provisional = states.map((state) => {
      const aiIndex = this.drivers.findIndex((d) => d.profile.id === state.id)
      const player = state.isPlayer
      const exactFinish = player ? this.playerFinishTime : aiIndex >= 0 ? this.aiFinishTime[aiIndex] : null
      let finishSec: number
      if (exactFinish !== null) {
        finishSec = exactFinish
      } else {
        const remaining = Math.max(0, target - state.progress)
        const speed = Math.max(12, state.forwardSpeed)
        finishSec = raceTimeSec + remaining / speed
      }
      const bestLapMs = player ? (playerBestLapMs ?? state.bestLapMs) : state.bestLapMs
      return {
        id: state.id,
        name: state.name,
        isPlayer: player,
        position: state.position,
        bestLapMs,
        finishTimeMs: Math.round(finishSec * 1000),
        exact: exactFinish !== null,
        lapsCompleted: this.raceLaps > 0 ? Math.min(this.raceLaps, state.completedLaps) : state.completedLaps,
      }
    })
    const winnerMs = Math.min(...provisional.map((c) => c.finishTimeMs))
    return provisional.map((c) => ({
      id: c.id,
      name: c.name,
      isPlayer: c.isPlayer,
      position: c.position,
      bestLapMs: c.bestLapMs,
      finishTimeMs: c.exact ? c.finishTimeMs : null,
      gapMs: Math.max(0, c.finishTimeMs - winnerMs),
      lapsCompleted: c.lapsCompleted,
    }))
  }

  private updateStandings(): void {
    const entries: Array<{ id: string; progress: number; isPlayer: boolean }> = [
      { id: 'player', progress: this.progressOf(this.playerProgress), isPlayer: true },
    ]
    for (let i = 0; i < this.drivers.length; i++) {
      entries.push({
        id: this.drivers[i].profile.id,
        progress: this.progressOf(this.aiProgress[i]),
        isPlayer: false,
      })
    }
    entries.sort((a, b) => {
      if (b.progress !== a.progress) return b.progress - a.progress
      return a.isPlayer ? -1 : 1
    })
    for (let i = 0; i < entries.length; i++) {
      this.positions.set(entries[i].id, i + 1)
      if (entries[i].isPlayer) this.playerPosition = i + 1
    }
  }

  /** Visual sync for every AI car (once per rendered frame). */
  sync(dt: number): void {
    for (let i = 0; i < this.drivers.length; i++) {
      const d = this.drivers[i]
      d.vehicle.sync(dt)
      this.effects[i].update(dt, d.nitro.power, d.nitro.active)
    }
  }

  getMapMarkers(): MapMarker[] {
    return this.drivers.map((d) => ({
      x: d.vehicle.position.x,
      z: d.vehicle.position.z,
      color: d.profile.cssColor,
    }))
  }

  /** Current state of every racer, sorted by race position. Used by the HUD and tests. */
  getRacerStates(): RacerState[] {
    const out: RacerState[] = []
    const pv = this.playerVehicle
    out.push({
      id: 'player',
      name: 'PLAYER',
      isPlayer: true,
      position: this.positions.get('player') ?? 1,
      lap: Math.max(1, this.playerProgress.crossings + 1),
      completedLaps: Math.max(0, this.playerProgress.crossings),
      trackIndex: pv.trackIndex,
      lateral: lateralOffsetAt(this.data, pv.position.x, pv.position.z, pv.trackIndex),
      x: pv.position.x,
      z: pv.position.z,
      speedMph: pv.speedMph,
      forwardSpeed: pv.forwardSpeed,
      progress: this.progressOf(this.playerProgress),
      lastLapMs: null,
      bestLapMs: null,
      mode: 'player',
      overtaking: false,
      defending: false,
      targetSpeed: 0,
      lateralError: 0,
      gapAhead: Infinity,
    })
    for (let i = 0; i < this.drivers.length; i++) {
      const d = this.drivers[i]
      const v = d.vehicle
      const state = this.aiProgress[i]
      out.push({
        id: d.profile.id,
        name: d.profile.name,
        isPlayer: false,
        position: this.positions.get(d.profile.id) ?? 1,
        lap: Math.max(1, state.crossings + 1),
        completedLaps: Math.max(0, state.crossings),
        trackIndex: v.trackIndex,
        lateral: lateralOffsetAt(this.data, v.position.x, v.position.z, v.trackIndex),
        x: v.position.x,
        z: v.position.z,
        speedMph: v.speedMph,
        forwardSpeed: v.forwardSpeed,
        progress: this.progressOf(state),
        lastLapMs: this.aiLastLap[i],
        bestLapMs: this.aiBestLap[i],
        mode: d.mode,
        overtaking: d.overtaking,
        defending: d.defending,
        targetSpeed: d.targetSpeed,
        lateralError: d.lateralError,
        gapAhead: d.gapAhead,
      })
    }
    out.sort((a, b) => a.position - b.position)
    return out
  }
}
