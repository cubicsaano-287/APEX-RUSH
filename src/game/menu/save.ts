import type { InputBindings } from '../Input'
import type { EnvironmentId } from '../environments'
import { ENVIRONMENT_LIST } from '../environments'
import {
  DEFAULT_VEHICLE_ID,
  VEHICLE_DEFINITIONS,
  isPaintHex,
  isVehicleId,
  isWheelId,
} from '../vehicles/definitions'
import { UPGRADE_CATEGORY_IDS, clampUpgradeLevel } from '../vehicles/upgrades'
import type { UpgradeCategoryId, WheelStyleId } from '../vehicles/types'
import { DEFAULT_AI_DIFFICULTY, isAIDifficultyId, type AIDifficultyId } from '../aiConfig'
import { GRAPHICS_QUALITIES, type GraphicsQuality } from '../quality'
import { DAMAGE_MODES, DEFAULT_DAMAGE_MODE, type DamageMode } from '../damage/DamageState'
import { createDefaultCareerData, sanitizeCareerData, type CareerSaveData } from '../career/saveData'
import {
  createDefaultTimeTrialData,
  sanitizeTimeTrialData,
  type TimeTrialSaveData,
} from '../timetrial/saveData'

const STORAGE_KEY = 'apex-rush.save.v1'
export const XP_PER_LEVEL = 1000
export const DEFAULT_DRIVER_NAME = 'DRIVER 07'
/** Development switch: on the Vite dev server every vehicle starts owned. */
export const DEV_UNLOCK_ALL_VEHICLES: boolean = import.meta.env.DEV

export type ControlPreset = 'both' | 'wasd' | 'arrows'
export type CameraChoice = 'chase' | 'far' | 'hood'
export type SteerChoice = 'touring' | 'standard' | 'sharp'
export type WetAssistChoice = 'standard' | 'assisted'
export type FxChoice = GraphicsQuality
export type StartTimeChoice = 'auto' | 'day' | 'sunset' | 'night'
export type StartWeatherChoice = 'clear' | 'rain'
/** Controller option levels, from smallest to largest. */
export type PadLevelChoice = 'low' | 'medium' | 'high'

/** Steering deadzone value for each controller deadzone option. */
export const PAD_STEER_DEADZONE_BY: Record<PadLevelChoice, number> = {
  low: 0.08,
  medium: 0.15,
  high: 0.25,
}
/** Trigger deadzone value for each controller deadzone option. */
export const PAD_TRIGGER_DEADZONE_BY: Record<PadLevelChoice, number> = {
  low: 0.03,
  medium: 0.06,
  high: 0.12,
}
/** Steering smoothing per second for each option (low smoothing = fast response). */
export const PAD_STEER_SMOOTH_RATE_BY: Record<PadLevelChoice, number> = {
  low: 24,
  medium: 14,
  high: 8,
}


export interface LapRecord {
  envId: EnvironmentId
  timeMs: number
  date: number
  clean: boolean
}

export interface SaveData {
  version: 1
  profile: {
    name: string
    xp: number
    credits: number
    createdAt: number
  }
  garage: {
    /** Vehicle selected for driving. Always owned. */
    selectedVehicleId: string
    /** Owned vehicle ids. Always includes the starter Kestrel 07. */
    ownedVehicles: string[]
    /** Paint overrides by vehicle id. Missing entries use the factory paint. */
    paintByVehicle: Record<string, number>
    /** Wheel style overrides by vehicle id. */
    wheelsByVehicle: Record<string, WheelStyleId>
    /** Reserved for planned cosmetic parts (stripes, aero, calipers). */
    cosmeticsByVehicle: Record<string, Record<string, string>>
    /** Installed upgrade levels by vehicle id. Missing entries mean stock. */
    upgradesByVehicle: Record<string, Partial<Record<UpgradeCategoryId, number>>>
  }
  stats: {
    laps: number
    cleanLaps: number
    bestLapMs: number | null
    topSpeedMph: number
    distanceM: number
    driveTimeMs: number
    sessions: number
    barrierHits: number
  }
  settings: {
    graphics: {
      /** Graphics quality tier: render resolution, shadows, reflections, rain and sky detail. */
      fx: FxChoice
      /** True after the player closes the first-run graphics setup popup. */
      setupDone: boolean
      startTime: StartTimeChoice
      startWeather: StartWeatherChoice
    }
    controls: {
      preset: ControlPreset
      /** Controller input on or off. */
      padEnabled: boolean
      /** Left-stick steering deadzone option. */
      padSteerDeadzone: PadLevelChoice
      /** Analog steering smoothing option. */
      padSteerSmoothing: PadLevelChoice
      /** Trigger (throttle and brake) deadzone option. */
      padTriggerDeadzone: PadLevelChoice
    }
    camera: {
      mode: CameraChoice
      fov: number
    }
    driving: {
      steering: SteerChoice
      wetAssist: WetAssistChoice
      /** AI opponent strength for Endless Drive races. */
      aiDifficulty: AIDifficultyId
      /** Vehicle damage model: arcade (cosmetic), simulation or realistic. */
      damageMode: DamageMode
      /** Touch controls hold the throttle automatically, so one finger can steer. */
      autoGas: boolean
    }
  }
  bestLaps: Partial<Record<EnvironmentId, number>>
  history: LapRecord[]
  /** Career progress, added in place without losing existing save data. */
  career: CareerSaveData
  /** Time Trial records and settings, stored separately from Career. */
  timeTrial: TimeTrialSaveData
}

export interface LapReward {
  xpGain: number
  creditsGain: number
  newBest: boolean
  levelBefore: number
  levelAfter: number
  lapMs: number
}

function defaultSave(): SaveData {
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  return {
    version: 1,
    profile: { name: DEFAULT_DRIVER_NAME, xp: 250, credits: 12500, createdAt: Date.now() },
    garage: {
      selectedVehicleId: DEFAULT_VEHICLE_ID,
      ownedVehicles: [DEFAULT_VEHICLE_ID],
      paintByVehicle: {},
      wheelsByVehicle: {},
      cosmeticsByVehicle: {},
      upgradesByVehicle: {},
    },
    stats: {
      laps: 0,
      cleanLaps: 0,
      bestLapMs: null,
      topSpeedMph: 0,
      distanceM: 0,
      driveTimeMs: 0,
      sessions: 0,
      barrierHits: 0,
    },
    settings: {
      graphics: { fx: coarse ? 'low' : 'high', setupDone: false, startTime: 'auto', startWeather: 'clear' },
      controls: {
        preset: 'both',
        padEnabled: true,
        padSteerDeadzone: 'medium',
        padSteerSmoothing: 'medium',
        padTriggerDeadzone: 'medium',
      },
      camera: { mode: 'chase', fov: 0 },
      driving: {
        steering: 'standard',
        wetAssist: 'standard',
        aiDifficulty: DEFAULT_AI_DIFFICULTY,
        damageMode: DEFAULT_DAMAGE_MODE,
        autoGas: coarse,
      },
    },
    bestLaps: {},
    history: [],
    career: createDefaultCareerData(),
    timeTrial: createDefaultTimeTrialData(),
  }
}

const ENV_IDS = ENVIRONMENT_LIST.map((e) => e.id)
const isEnvId = (v: unknown): v is EnvironmentId => typeof v === 'string' && (ENV_IDS as string[]).includes(v)
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const clampNum = (v: unknown, lo: number, hi: number, fallback: number): number =>
  finite(v) ? Math.max(lo, Math.min(hi, v)) : fallback
const intAtLeast = (v: unknown, fallback: number, min = 0): number =>
  finite(v) ? Math.max(min, Math.round(v)) : fallback

function sanitizeName(v: unknown): string {
  if (typeof v !== 'string') return DEFAULT_DRIVER_NAME
  const name = v.replace(/[^\w .\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16)
  return name.length > 0 ? name : DEFAULT_DRIVER_NAME
}

/** Validate and migrate unknown save data. Missing or bad fields get defaults. */
export function sanitizeSave(raw: unknown): SaveData {
  const base = defaultSave()
  if (!raw || typeof raw !== 'object') return base
  const d = raw as Record<string, unknown>
  const p = (d.profile ?? {}) as Record<string, unknown>
  const g = (d.garage ?? {}) as Record<string, unknown>
  const st = (d.stats ?? {}) as Record<string, unknown>
  const se = (d.settings ?? {}) as Record<string, unknown>
  const gr = (se.graphics ?? {}) as Record<string, unknown>
  const co = (se.controls ?? {}) as Record<string, unknown>
  const ca = (se.camera ?? {}) as Record<string, unknown>
  const dr = (se.driving ?? {}) as Record<string, unknown>

  const garage = sanitizeGarage(g)
  const bestLaps: Partial<Record<EnvironmentId, number>> = {}
  const rawBest = (d.bestLaps ?? {}) as Record<string, unknown>
  for (const id of ENV_IDS) {
    const t = rawBest[id]
    if (finite(t) && t > 1000) bestLaps[id] = Math.round(t)
  }
  const history: LapRecord[] = []
  if (Array.isArray(d.history)) {
    for (const item of d.history.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      if (!isEnvId(r.envId) || !finite(r.timeMs) || r.timeMs <= 1000) continue
      history.push({
        envId: r.envId,
        timeMs: Math.round(r.timeMs),
        date: finite(r.date) ? r.date : Date.now(),
        clean: r.clean === true,
      })
    }
  }

  return {
    version: 1,
    profile: {
      name: sanitizeName(p.name),
      xp: intAtLeast(p.xp, base.profile.xp),
      credits: intAtLeast(p.credits, base.profile.credits),
      createdAt: finite(p.createdAt) ? p.createdAt : base.profile.createdAt,
    },
    garage,
    stats: {
      laps: intAtLeast(st.laps, 0),
      cleanLaps: intAtLeast(st.cleanLaps, 0),
      bestLapMs: finite(st.bestLapMs) && st.bestLapMs > 1000 ? Math.round(st.bestLapMs) : null,
      topSpeedMph: clampNum(st.topSpeedMph, 0, 500, 0),
      distanceM: clampNum(st.distanceM, 0, 1e9, 0),
      driveTimeMs: clampNum(st.driveTimeMs, 0, 1e12, 0),
      sessions: intAtLeast(st.sessions, 0),
      barrierHits: intAtLeast(st.barrierHits, 0),
    },
    settings: {
      graphics: {
        fx: oneOf(gr.fx, GRAPHICS_QUALITIES, base.settings.graphics.fx),
        setupDone: gr.setupDone === true,
        startTime: oneOf(gr.startTime, ['auto', 'day', 'sunset', 'night'] as const, 'auto'),
        startWeather: oneOf(gr.startWeather, ['clear', 'rain'] as const, 'clear'),
      },
      controls: {
        preset: oneOf(co.preset, ['both', 'wasd', 'arrows'] as const, 'both'),
        padEnabled: typeof co.padEnabled === 'boolean' ? co.padEnabled : true,
        padSteerDeadzone: oneOf(co.padSteerDeadzone, ['low', 'medium', 'high'] as const, 'medium'),
        padSteerSmoothing: oneOf(co.padSteerSmoothing, ['low', 'medium', 'high'] as const, 'medium'),
        padTriggerDeadzone: oneOf(co.padTriggerDeadzone, ['low', 'medium', 'high'] as const, 'medium'),
      },
      camera: {
        mode: oneOf(ca.mode, ['chase', 'far', 'hood'] as const, 'chase'),
        fov: Math.round(clampNum(ca.fov, -6, 6, 0)),
      },
      driving: {
        steering: oneOf(dr.steering, ['touring', 'standard', 'sharp'] as const, 'standard'),
        wetAssist: oneOf(dr.wetAssist, ['standard', 'assisted'] as const, 'standard'),
        aiDifficulty: isAIDifficultyId(dr.aiDifficulty) ? dr.aiDifficulty : DEFAULT_AI_DIFFICULTY,
        damageMode: oneOf(dr.damageMode, DAMAGE_MODES, DEFAULT_DAMAGE_MODE),
        autoGas: typeof dr.autoGas === 'boolean' ? dr.autoGas : base.settings.driving.autoGas,
      },
    },
    bestLaps,
    history,
    career: sanitizeCareerData(d.career),
    timeTrial: sanitizeTimeTrialData(d.timeTrial),
  }
}

function sanitizeGarage(g: Record<string, unknown>): SaveData['garage'] {
  const ownedSet = new Set<string>([DEFAULT_VEHICLE_ID])
  if (DEV_UNLOCK_ALL_VEHICLES) {
    for (const vehicle of VEHICLE_DEFINITIONS) ownedSet.add(vehicle.id)
  }
  if (Array.isArray(g.ownedVehicles)) {
    for (const id of g.ownedVehicles) {
      if (isVehicleId(id)) ownedSet.add(id)
    }
  }
  // Keep catalogue order so the garage list is stable.
  const ownedVehicles = VEHICLE_DEFINITIONS.filter((v) => ownedSet.has(v.id)).map((v) => v.id)
  const selectedVehicleId =
    isVehicleId(g.selectedVehicleId) && ownedSet.has(g.selectedVehicleId)
      ? g.selectedVehicleId
      : DEFAULT_VEHICLE_ID

  const paintByVehicle: Record<string, number> = {}
  const rawPaints = (g.paintByVehicle ?? {}) as Record<string, unknown>
  if (rawPaints && typeof rawPaints === 'object') {
    for (const [id, hex] of Object.entries(rawPaints)) {
      if (ownedSet.has(id) && isPaintHex(hex)) paintByVehicle[id] = hex
    }
  }
  // Older saves stored one paint for the only car (the Kestrel).
  if (paintByVehicle[DEFAULT_VEHICLE_ID] === undefined && isPaintHex(g.paint)) {
    paintByVehicle[DEFAULT_VEHICLE_ID] = g.paint
  }

  const wheelsByVehicle: Record<string, WheelStyleId> = {}
  const rawWheels = (g.wheelsByVehicle ?? {}) as Record<string, unknown>
  if (rawWheels && typeof rawWheels === 'object') {
    for (const [id, style] of Object.entries(rawWheels)) {
      if (ownedSet.has(id) && isWheelId(style)) wheelsByVehicle[id] = style
    }
  }

  const cosmeticsByVehicle: Record<string, Record<string, string>> = {}
  const rawCosmetics = (g.cosmeticsByVehicle ?? {}) as Record<string, unknown>
  if (rawCosmetics && typeof rawCosmetics === 'object') {
    for (const [id, parts] of Object.entries(rawCosmetics)) {
      if (!ownedSet.has(id) || !parts || typeof parts !== 'object') continue
      const clean: Record<string, string> = {}
      for (const [key, value] of Object.entries(parts as Record<string, unknown>)) {
        if (typeof value === 'string' && value.length <= 32) clean[key] = value
      }
      if (Object.keys(clean).length > 0) cosmeticsByVehicle[id] = clean
    }
  }

  const upgradesByVehicle: Record<string, Partial<Record<UpgradeCategoryId, number>>> = {}
  const rawUpgrades = g.upgradesByVehicle
  if (rawUpgrades && typeof rawUpgrades === 'object') {
    for (const [id, levels] of Object.entries(rawUpgrades as Record<string, unknown>)) {
      // Upgrades belong to owned cars only. Unknown ids and bad values are dropped.
      if (!ownedSet.has(id) || !levels || typeof levels !== 'object') continue
      const source = levels as Record<string, unknown>
      const clean: Partial<Record<UpgradeCategoryId, number>> = {}
      for (const category of UPGRADE_CATEGORY_IDS) {
        const level = clampUpgradeLevel(source[category])
        if (level > 0) clean[category] = level
      }
      if (Object.keys(clean).length > 0) upgradesByVehicle[id] = clean
    }
  }

  return {
    selectedVehicleId,
    ownedVehicles,
    paintByVehicle,
    wheelsByVehicle,
    cosmeticsByVehicle,
    upgradesByVehicle,
  }
}

let cache: SaveData | null = null

/** Load the persistent save once and keep it in memory. */
export function getSave(): SaveData {
  if (cache) return cache
  let raw: unknown = null
  try {
    const text = window.localStorage.getItem(STORAGE_KEY)
    if (text) raw = JSON.parse(text)
  } catch {
    raw = null
  }
  cache = sanitizeSave(raw)
  // Persist right away so migrations and defaults reach local storage.
  persistSave()
  return cache
}

/** Write the current save to local storage. */
export function persistSave(): void {
  if (!cache) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // Storage may be unavailable (private mode). The session keeps the data.
  }
}

/** Replace the cached save with fresh defaults (used by tests and resets). */
export function resetSave(): SaveData {
  cache = defaultSave()
  persistSave()
  return cache
}

export function levelInfo(xp: number): { level: number; into: number; need: number; pct: number } {
  const safe = Math.max(0, xp)
  const level = Math.floor(safe / XP_PER_LEVEL) + 1
  const into = safe % XP_PER_LEVEL
  return { level, into, need: XP_PER_LEVEL, pct: (into / XP_PER_LEVEL) * 100 }
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US')
}

export function formatMeters(metres: number): string {
  if (metres >= 1000) return `${(metres / 1000).toFixed(2)} km`
  return `${Math.round(metres)} m`
}

export function formatDuration(ms: number): string {
  if (ms <= 0) return '0m'
  const totalSec = Math.round(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

/** Record a completed lap. Awards XP and credits and keeps local bests. */
export function recordLap(
  envId: EnvironmentId,
  timeMs: number,
  info: { clean: boolean; topMph: number; lengthM: number; barrierHit: boolean },
  award = true,
): LapReward {
  const save = getSave()
  const lapMs = Math.max(1, Math.round(timeMs))
  const prevBest = save.bestLaps[envId]
  const newBest = prevBest === undefined || lapMs < prevBest
  if (newBest) save.bestLaps[envId] = lapMs

  const s = save.stats
  s.laps += 1
  if (info.clean) s.cleanLaps += 1
  if (info.barrierHit) s.barrierHits += 1
  if (s.bestLapMs === null || lapMs < s.bestLapMs) s.bestLapMs = lapMs
  s.topSpeedMph = Math.max(s.topSpeedMph, info.topMph)
  s.distanceM += info.lengthM
  s.driveTimeMs += lapMs

  const levelBefore = levelInfo(save.profile.xp).level
  // Career races pay through career rewards, so their laps update records and
  // statistics only (award = false). Endless Drive keeps the original payout.
  const xpGain = award ? 100 + (info.clean ? 25 : 0) + (newBest ? 50 : 0) : 0
  const creditsGain = award ? 150 + (info.clean ? 50 : 0) + (newBest ? 100 : 0) : 0
  save.profile.xp += xpGain
  save.profile.credits += creditsGain
  const levelAfter = levelInfo(save.profile.xp).level

  save.history.unshift({ envId, timeMs: lapMs, date: Date.now(), clean: info.clean })
  save.history = save.history.slice(0, 10)
  persistSave()
  return { xpGain, creditsGain, newBest, levelBefore, levelAfter, lapMs }
}

/** Count a new driving session. */
export function recordSessionStart(): void {
  const save = getSave()
  save.stats.sessions += 1
  persistSave()
}

export function setDriverName(raw: string): string {
  const save = getSave()
  save.profile.name = sanitizeName(raw)
  persistSave()
  return save.profile.name
}

/** Keyboard layout for a control preset. */
export function bindingsForPreset(preset: ControlPreset): InputBindings {
  if (preset === 'wasd') {
    return {
      throttle: ['KeyW'],
      brake: ['KeyS'],
      left: ['KeyA'],
      right: ['KeyD'],
      handbrake: ['Space'],
      nitro: ['ShiftLeft', 'ShiftRight'],
    }
  }
  if (preset === 'arrows') {
    return {
      throttle: ['ArrowUp'],
      brake: ['ArrowDown'],
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
      handbrake: ['Space'],
      nitro: ['ShiftLeft', 'ShiftRight'],
    }
  }
  return {}
}

export const STEER_SCALE: Record<SteerChoice, number> = {
  touring: 0.85,
  standard: 1,
  sharp: 1.15,
}

export const CAMERA_MODE_NAME: Record<CameraChoice, string> = {
  chase: 'CHASE',
  far: 'FAR CHASE',
  hood: 'HOOD',
}
