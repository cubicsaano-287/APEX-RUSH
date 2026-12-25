/** Data shapes exchanged between the game client and the online API. */

export type RecordStatus = 'verified' | 'flagged'

export interface PlayerIdentity {
  playerId: string
  token: string
  name: string
}

export interface LeaderboardEntry {
  recordId: number
  rank: number
  playerName: string
  lapMs: number
  sectors: [number, number, number]
  vehicleId: string
  vehicleName: string
  vehicleTier: string
  vehicleDiscipline: string
  /** Total installed upgrade levels (0..30) of the car used. */
  tune: number
  /** Time the record was set (ms since epoch). */
  date: number
  ghostAvailable: boolean
}

export interface WorldRecordInfo {
  recordId: number
  playerName: string
  lapMs: number
  vehicleId: string
  vehicleName: string
  vehicleTier: string
  vehicleDiscipline: string
  date: number
}

export interface PersonalBestInfo {
  lapMs: number
  status: RecordStatus
  flags: string[]
  vehicleId: string
  vehicleName: string
  date: number
}

export interface LeaderboardResponse {
  scope: 'circuit'
  circuitId: string
  filter: { discipline: string; tier: string; vehicleId: string }
  total: number
  entries: LeaderboardEntry[]
  worldRecord: WorldRecordInfo | null
  /** Fastest verified lap per circuit, for the circuit cards. */
  worldRecords: Record<string, WorldRecordInfo>
  personal: { rank: number; entry: LeaderboardEntry } | null
  personalBest: PersonalBestInfo | null
  updatedAt: number
}

export interface GlobalStandingEntry {
  rank: number
  playerName: string
  score: number
  circuitsDone: number
  bestLapMs: number
  circuits: Array<{ circuitId: string; lapMs: number; vehicleId: string }>
}

export interface GlobalLeaderboardResponse {
  scope: 'global'
  total: number
  entries: GlobalStandingEntry[]
  personal: GlobalStandingEntry | null
  worldRecords: Record<string, WorldRecordInfo>
  updatedAt: number
}

export interface SubmitResponse {
  accepted: boolean
  status?: RecordStatus
  flags?: string[]
  /** Machine-readable reason when accepted is false. */
  code?: string
  message?: string
  recordId?: number
  lapMs?: number
  /** Verified board position after this submission. */
  rank?: number
  previousBestMs?: number | null
  personalBestMs?: number
  gapToWrMs?: number | null
}

/** A rival ghost chosen from the leaderboard. Stored per circuit. */
export interface RivalSelection {
  recordId: number
  circuitId: string
  vehicleId: string
  vehicleName: string
  playerName: string
  lapMs: number
  sectors: [number, number, number] | null
  date: number
}

export interface ApiHealth {
  ok: boolean
  service: string
  version: number
  db: boolean
  storage: boolean
  time: number
}
