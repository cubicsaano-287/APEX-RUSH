import type { EnvironmentId } from '../environments'
import type { TimeMode, WeatherMode } from '../weather/types'
import type { VehicleDiscipline, VehicleTier } from '../vehicles/types'
import type { TimeTrialConfig } from '../timetrial/types'

/** Career tiers use the same D..S scale as the vehicle catalogue. */
export type CareerTier = VehicleTier

export type ObjectiveType = 'position' | 'lapTime' | 'cleanRace' | 'beatRival' | 'vehicleClass'

/**
 * Race-distance category of a career round.
 * - sprint: 3-5 laps, short and intense (introductory events, selected Open Wheel rounds)
 * - feature: 8-12 laps, standard championship races
 * - endurance: 15-25 laps, long races (Endurance championships, prestigious finals)
 */
export type CareerRaceType = 'sprint' | 'feature' | 'endurance'

/** Optional event objective. Rewards pay once, the first time it is met. */
export interface CareerObjective {
  id: string
  type: ObjectiveType
  label: string
  detail: string
  credits: number
  xp: number
  maxPosition?: number
  targetMs?: number
  /** AI profile id of the rival to beat (for beatRival). */
  rivalId?: string
  discipline?: VehicleDiscipline
  tier?: VehicleTier
}

/** AI quality settings for one championship. All values scale the base profiles. */
export interface CareerAIDifficulty {
  label: string
  /** Scales AI top speed. */
  pace: number
  /** Scales AI cornering lateral acceleration. */
  grip: number
  /** Scales AI braking deceleration. */
  brake: number
  /** Scales AI aggression and overtaking range. */
  aggression: number
  /** Scales AI defending. */
  defend: number
  /** Scales AI nitro skill. */
  nitro: number
  /** 0..1: higher means steadier pace and fewer lulls. */
  consistency: number
}

export interface CareerRound {
  id: string
  championshipId: string
  /** 1-based round number inside the championship. */
  round: number
  name: string
  envId: EnvironmentId
  timeMode: TimeMode
  weatherMode: WeatherMode
  /** Race distance category; `laps` must sit inside the category window. */
  raceType: CareerRaceType
  laps: number
  objectives: CareerObjective[]
}

export interface CareerTierInfo {
  tier: CareerTier
  name: string
  tagline: string
  description: string
  accent: string
}

export interface CareerChampionship {
  id: string
  tier: CareerTier
  /** Null for D/C tiers, which are open to every discipline. */
  discipline: VehicleDiscipline | null
  title: string
  short: string
  tagline: string
  description: string
  /** Minimum vehicle tier allowed in this championship. */
  minVehicleTier: VehicleTier
  ai: CareerAIDifficulty
  rounds: CareerRound[]
}

/** Full configuration passed from the career interface into one race. */
export interface CareerRaceConfig {
  career: true
  championshipId: string
  eventId: string
  envId: EnvironmentId
  totalLaps: number
  raceType: CareerRaceType
  timeMode: TimeMode
  weatherMode: WeatherMode
  ai: CareerAIDifficulty
  championshipTitle: string
  championshipShort: string
  eventTitle: string
  round: number
}

/** Options used by the menu when it launches a race. */
export interface GameLaunch {
  race?: CareerRaceConfig
  /** When set, the drive is a solo Time Trial session. */
  timeTrial?: TimeTrialConfig
  /** When set, the drive is Endless Drive on this venue. */
  endless?: { envId: EnvironmentId }
}
