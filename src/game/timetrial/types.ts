import type { EnvironmentId } from '../environments'
import type { CameraChoice } from '../menu/save'
import type { TimeMode, WeatherMode } from '../weather/types'
import type { VehicleDiscipline } from '../vehicles/types'
import type { RivalSelection } from '../../online/types'

/** Time Trial driving difficulty presets (maps to the existing assist settings). */
export type TimeTrialDifficulty = 'assisted' | 'standard' | 'expert'

/** One recorded personal-best lap, stored as compact flat frames. */
export interface GhostLap {
  v: 1
  durationMs: number
  sampleMs: number
  /** Flat frames of 6 numbers: [tMs, xCm, yCm, zCm, yawMilliRad, trackIndex]. */
  frames: number[]
}

/** Best stored Time Trial result for one circuit + vehicle pair. */
export interface TimeTrialRecord {
  circuitId: string
  vehicleId: string
  vehicleClass: VehicleDiscipline | ''
  bestMs: number
  bestDate: number
  /** Cumulative lap time at the end of sectors 1, 2 and 3 from the best lap. */
  bestSectorCumMs: [number, number, number]
  /** Best single-sector durations across all valid laps. */
  sectorBestMs: [number | null, number | null, number | null]
  ghost: GhostLap | null
  validLaps: number
}

export interface TimeTrialSettings {
  circuitId: string
  /** 0 means unlimited practice. */
  laps: number
  ghost: boolean
  /** Race the APEX AI benchmark WR ghost when no rival ghost is selected. */
  aiGhost: boolean
  difficulty: TimeTrialDifficulty
  camera: CameraChoice
  timeMode: TimeMode
  weatherMode: WeatherMode
}

/** Time Trial data stored inside the main save. Existing fields are untouched. */
export interface TimeTrialSaveData {
  version: 1
  /** Keyed by `${circuitId}|${vehicleId}`. */
  records: Record<string, TimeTrialRecord>
  settings: TimeTrialSettings
}

/** Full configuration passed from the Time Trial screen into one session. */
export interface TimeTrialConfig {
  timeTrial: true
  circuitId: string
  envId: EnvironmentId
  vehicleId: string
  /** 0 means unlimited practice. */
  totalLaps: number
  ghostEnabled: boolean
  /** Race the APEX AI benchmark WR ghost when no rival ghost is selected. */
  aiGhost?: boolean
  difficulty: TimeTrialDifficulty
  camera: CameraChoice
  timeMode: TimeMode
  weatherMode: WeatherMode
  /** Optional online rival ghost to race against (Season 1). */
  rival?: RivalSelection | null
}

/** Result of one completed lap (valid or invalid). */
export interface LapResult {
  /** 1-based lap number inside the session. */
  lap: number
  timeMs: number
  sectorMs: [number, number, number] | null
  sectorDeltaMs: [number | null, number | null, number | null]
  valid: boolean
  invalidReason: string
  isPersonalBest: boolean
  isSessionBest: boolean
  topMph: number
}

export interface SectorEvent {
  sector: 1 | 2 | 3
  /** Absolute lap time when the sector ended. */
  splitMs: number
  /** Duration of this sector. */
  sectorMs: number
  /** Split minus the personal-best lap's cumulative time at this sector. */
  deltaMs: number | null
  isSectorBest: boolean
  valid: boolean
}

export type TimingEvent =
  | ({ type: 'sector' } & SectorEvent)
  | { type: 'lap'; lap: LapResult }
  | { type: 'complete' }

/** Everything shown on the Time Trial results screen. */
export interface TimeTrialSummary {
  circuitId: string
  circuitName: string
  layoutName: string
  layoutShared: boolean
  vehicleId: string
  vehicleName: string
  vehicleTier: string
  vehicleDiscipline: string
  totalLapsPlanned: number
  completedLaps: number
  validLaps: number
  totalSessionMs: number
  bestLapMs: number | null
  averageLapMs: number | null
  previousBestMs: number | null
  newBestMs: number | null
  improved: boolean
  improvementMs: number | null
  sectorBestMs: [number | null, number | null, number | null]
  sectorCumMs: [number, number, number] | null
  laps: LapResult[]
  ghostSaved: boolean
  endedEarly: boolean
  endedAt: number
}

/** Input used by the results overlay. */
export interface TimeTrialResultActions {
  onRetry: () => void
  onChangeVehicle: () => void
  onChangeCircuit: () => void
  onMenu: () => void
}
