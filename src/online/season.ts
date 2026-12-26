import { isOnlineDiscipline, isOnlineTier, ONLINE_CIRCUITS } from './catalog'

/**
 * Season 1 schedule architecture.
 *
 * This module is pure and shared by the browser client and the Worker, so a
 * weekly rotation can be shown without a network call and the same schedule is
 * served by `GET /api/season`. Nothing here writes data: seasonal scores,
 * rotating personal challenges and seasonal rewards are NOT active yet.
 * The schedule gives the future weekly features a single source of truth:
 *
 * - Featured circuit of the week: `week.circuitId`
 * - Rotating challenge: `week.challenge` (class, tier or open), which maps
 *   directly to the existing leaderboard filters (`?circuit=&class=&tier=`)
 * - Seasonal competitions and rewards: planned, see `SEASON_REWARDS_NOTE`.
 *   A future `season_scores` table would store (season_id, week, player_id,
 *   circuit_id, vehicle_id, lap_ms, points) and payouts would be computed
 *   from it; no table is created until seasonal scoring is switched on.
 */

export type SeasonChallengeKind = 'class' | 'tier' | 'all'

export interface SeasonChallenge {
  kind: SeasonChallengeKind
  discipline?: string
  tier?: string
  /** Short label shown in the UI, e.g. "GT CARS · ANY TIER". */
  label: string
}

export interface SeasonWeek {
  /** 1-based week number inside the season. */
  week: number
  startsAt: number
  endsAt: number
  circuitId: string
  title: string
  challenge: SeasonChallenge
  rewardNote: string
}

export interface SeasonDefinition {
  id: string
  name: string
  /** Monday 00:00 UTC of week 1. */
  startAt: number
  weekMs: number
  weeks: ReadonlyArray<{ circuitId: string; title: string; challenge: SeasonChallenge }>
}

export type SeasonPhase = 'upcoming' | 'active' | 'finished'

export interface SeasonStatus {
  seasonId: string
  name: string
  phase: SeasonPhase
  now: number
  /** 1-based current week; 0 before the start, `totalWeeks` after the end. */
  week: number
  totalWeeks: number
  current: SeasonWeek | null
  next: SeasonWeek | null
  startsAt: number
  endsAt: number
  rewardsNote: string
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const CHALLENGE_REWARD_NOTE = 'Weekly and seasonal rewards are planned for a later update. Ranked laps count now; no seasonal points are paid yet.'
export const SEASON_REWARDS_NOTE = CHALLENGE_REWARD_NOTE

/**
 * Season 1: ten weeks, each circuit featured twice with a different challenge.
 * Circuit ids are validated against the online catalogue in the self-check.
 */
export const SEASON_1: SeasonDefinition = {
  id: 'season-1',
  name: 'SEASON 1 · OPENING SEASON',
  startAt: Date.UTC(2026, 11, 28),
  weekMs: WEEK_MS,
  weeks: [
    { circuitId: 'coastal', title: 'SEASON OPENER · COASTAL GT', challenge: { kind: 'class', discipline: 'GT', label: 'GT CARS · ANY TIER' } },
    { circuitId: 'neon', title: 'NEON ROOKIE NIGHT', challenge: { kind: 'tier', tier: 'D', label: 'TIER D CARS' } },
    { circuitId: 'desert', title: 'DESERT OPEN WHEEL', challenge: { kind: 'class', discipline: 'OPEN WHEEL', label: 'OPEN WHEEL CARS' } },
    { circuitId: 'mountain', title: 'ALPINE TIER C TEST', challenge: { kind: 'tier', tier: 'C', label: 'TIER C CARS' } },
    { circuitId: 'tropical', title: 'TROPICAL ENDURANCE', challenge: { kind: 'class', discipline: 'ENDURANCE', label: 'ENDURANCE CARS' } },
    { circuitId: 'coastal', title: 'COASTAL TIER B CHALLENGE', challenge: { kind: 'tier', tier: 'B', label: 'TIER B CARS' } },
    { circuitId: 'neon', title: 'NEON OPEN WHEEL', challenge: { kind: 'class', discipline: 'OPEN WHEEL', label: 'OPEN WHEEL CARS' } },
    { circuitId: 'desert', title: 'DESERT GT NIGHTS', challenge: { kind: 'class', discipline: 'GT', label: 'GT CARS · ANY TIER' } },
    { circuitId: 'mountain', title: 'ALPINE TIER A TEST', challenge: { kind: 'tier', tier: 'A', label: 'TIER A CARS' } },
    { circuitId: 'tropical', title: 'SEASON FINALE · OPEN WEEK', challenge: { kind: 'all', label: 'ALL CARS' } },
  ],
}

export const SEASON_LIST: readonly SeasonDefinition[] = [SEASON_1]

function safeDef(def: SeasonDefinition): SeasonDefinition {
  return def.weeks.length > 0 ? def : SEASON_1
}

/** Zero-based week index at a given time. Can be negative or past the end. */
export function weekIndexAt(def: SeasonDefinition, at: number): number {
  const d = safeDef(def)
  if (!Number.isFinite(at)) return 0
  return Math.floor((at - d.startAt) / d.weekMs)
}

/** One week of the season by zero-based index (clamped to the schedule). */
export function seasonWeekInfo(def: SeasonDefinition, index: number): SeasonWeek {
  const d = safeDef(def)
  const i = Math.max(0, Math.min(d.weeks.length - 1, Math.floor(index)))
  const w = d.weeks[i]
  return {
    week: i + 1,
    startsAt: d.startAt + i * d.weekMs,
    endsAt: d.startAt + (i + 1) * d.weekMs,
    circuitId: w.circuitId,
    title: w.title,
    challenge: w.challenge,
    rewardNote: CHALLENGE_REWARD_NOTE,
  }
}

/** Season phase and current / next week for a point in time. */
export function getSeasonStatus(at: number, def: SeasonDefinition = SEASON_1): SeasonStatus {
  const d = safeDef(def)
  const total = d.weeks.length
  const endAt = d.startAt + total * d.weekMs
  const now = Number.isFinite(at) ? at : 0
  const phase: SeasonPhase = now < d.startAt ? 'upcoming' : now >= endAt ? 'finished' : 'active'
  const idx = weekIndexAt(d, now)
  const base = { seasonId: d.id, name: d.name, now, totalWeeks: total, startsAt: d.startAt, endsAt: endAt, rewardsNote: CHALLENGE_REWARD_NOTE }
  if (phase === 'upcoming') {
    return { ...base, phase, week: 0, current: null, next: seasonWeekInfo(d, 0) }
  }
  if (phase === 'finished') {
    return { ...base, phase, week: total, current: null, next: null }
  }
  return {
    ...base,
    phase,
    week: Math.max(1, Math.min(total, idx + 1)),
    current: seasonWeekInfo(d, idx),
    next: idx + 1 < total ? seasonWeekInfo(d, idx + 1) : null,
  }
}

/** Leaderboard filters for one week's challenge (all empty for an open week). */
export function challengeFilters(challenge: SeasonChallenge): { discipline: string; tier: string } {
  return {
    discipline: challenge.kind === 'class' && challenge.discipline && isOnlineDiscipline(challenge.discipline) ? challenge.discipline : '',
    tier: challenge.kind === 'tier' && challenge.tier && isOnlineTier(challenge.tier) ? challenge.tier : '',
  }
}

/** True when a circuit id belongs to the online catalogue. */
export function isOnlineCircuitId(id: string): boolean {
  return ONLINE_CIRCUITS.some((c) => c.id === id)
}
