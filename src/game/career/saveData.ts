import { isVehicleId } from '../vehicles/definitions'
import {
  CAREER_CHAMPIONSHIPS,
  CAREER_TIER_ORDER,
  DEFAULT_CHAMPIONSHIP_ID,
  DEFAULT_EVENT_ID,
  RIVAL_NAME,
  RIVAL_PROFILES,
  getChampionship,
  getEvent,
  pointsForPosition,
  tierIndex,
} from './catalog'
import type { CareerTier } from './types'

/** One racer's classification in a saved career round. */
export interface CareerCompetitorResult {
  id: string
  name: string
  isPlayer: boolean
  position: number
  bestLapMs: number | null
  finishTimeMs: number | null
  gapMs: number
  lapsCompleted: number
}

/** Best stored result for one career event. */
export interface CareerRoundRecord {
  eventId: string
  championshipId: string
  completedAt: number
  position: number
  points: number
  bestLapMs: number
  totalTimeMs: number
  vehicleId: string
  clean: boolean
  attempts: number
  competitors: CareerCompetitorResult[]
}

/** Summary recomputed from the stored round results. */
export interface CareerChampionshipRecord {
  roundsCompleted: number
  completed: boolean
  completedAt: number | null
  bonusPaid: boolean
  points: number
  bestFinish: number | null
  finalPosition: number | null
}

export interface CareerStandingRow {
  id: string
  name: string
  isPlayer: boolean
  color: string
  position: number
  points: number
  wins: number
  podiums: number
  rounds: number
  bestFinish: number | null
  bestLapMs: number | null
}

export interface CareerSaveData {
  /** Highest unlocked tier. */
  tier: CareerTier
  /** Championships whose tier is unlocked (derived, stored for clarity). */
  unlockedChampionships: string[]
  /** Best stored result per event id. */
  results: Record<string, CareerRoundRecord>
  /** Championship summaries recomputed from results. */
  championships: Record<string, CareerChampionshipRecord>
  /** Earned objective keys: `${eventId}:${objectiveId}`. */
  objectives: Record<string, boolean>
  lastChampionshipId: string
  lastEventId: string
  stats: {
    racesFinished: number
    wins: number
    podiums: number
    championshipsCompleted: number
    points: number
    bestFinish: number | null
  }
  rewards: {
    credits: number
    xp: number
  }
}

const PLAYER_ID = 'player'
const PLAYER_COLOR = '#ff8a2a'

/** Points table rows for every racer in a championship, including zero-point rivals. */
export function standingsForChampionship(
  career: CareerSaveData,
  championshipId: string,
  playerName: string,
): { rows: CareerStandingRow[]; completed: boolean; roundsCompleted: number; totalRounds: number } {
  const champ = getChampionship(championshipId)
  if (!champ) return { rows: [], completed: false, roundsCompleted: 0, totalRounds: 0 }
  const byId = new Map<string, CareerStandingRow>()
  byId.set(PLAYER_ID, {
    id: PLAYER_ID,
    name: playerName || 'DRIVER',
    isPlayer: true,
    color: PLAYER_COLOR,
    position: 0,
    points: 0,
    wins: 0,
    podiums: 0,
    rounds: 0,
    bestFinish: null,
    bestLapMs: null,
  })
  for (const rival of RIVAL_PROFILES) {
    byId.set(rival.id, {
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      color: rival.color,
      position: 0,
      points: 0,
      wins: 0,
      podiums: 0,
      rounds: 0,
      bestFinish: null,
      bestLapMs: null,
    })
  }

  let roundsCompleted = 0
  for (const round of champ.rounds) {
    const record = career.results[round.id]
    if (!record) continue
    roundsCompleted += 1
    const seen = new Set<string>()
    for (const c of record.competitors) {
      if (seen.has(c.id)) continue
      seen.add(c.id)
      let row = byId.get(c.id)
      if (!row) {
        row = {
          id: c.id,
          name: c.name || c.id.toUpperCase(),
          isPlayer: c.id === PLAYER_ID,
          color: c.id === PLAYER_ID ? PLAYER_COLOR : '#9aa4b2',
          position: 0,
          points: 0,
          wins: 0,
          podiums: 0,
          rounds: 0,
          bestFinish: null,
          bestLapMs: null,
        }
        byId.set(c.id, row)
      }
      const pos = Math.round(c.position)
      row.points += pos === record.position && c.isPlayer ? record.points : pointsForPosition(pos)
      row.wins += pos === 1 ? 1 : 0
      row.podiums += pos >= 1 && pos <= 3 ? 1 : 0
      row.rounds += 1
      if (pos >= 1) row.bestFinish = row.bestFinish === null ? pos : Math.min(row.bestFinish, pos)
      if (c.bestLapMs !== null && c.bestLapMs > 0) {
        row.bestLapMs = row.bestLapMs === null ? c.bestLapMs : Math.min(row.bestLapMs, c.bestLapMs)
      }
    }
  }

  const rows = [...byId.values()].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    if (b.wins !== a.wins) return b.wins - a.wins
    const af = a.bestFinish ?? 99
    const bf = b.bestFinish ?? 99
    if (af !== bf) return af - bf
    const al = a.bestLapMs ?? Number.MAX_SAFE_INTEGER
    const bl = b.bestLapMs ?? Number.MAX_SAFE_INTEGER
    if (al !== bl) return al - bl
    return a.id.localeCompare(b.id)
  })
  rows.forEach((row, i) => {
    row.position = i + 1
  })
  return {
    rows,
    completed: roundsCompleted === champ.rounds.length,
    roundsCompleted,
    totalRounds: champ.rounds.length,
  }
}

/**
 * Rebuild every derived field from the stored results: championship summaries,
 * current tier, unlocked championships and career stats.
 */
export function recomputeCareerState(career: CareerSaveData): void {
  const championships: Record<string, CareerChampionshipRecord> = {}
  for (const champ of CAREER_CHAMPIONSHIPS) {
    const records = champ.rounds.map((r) => career.results[r.id]).filter((r): r is CareerRoundRecord => !!r)
    const completed = records.length === champ.rounds.length
    const points = records.reduce((sum, r) => sum + r.points, 0)
    let bestFinish: number | null = null
    let completedAt: number | null = null
    for (const r of records) {
      bestFinish = bestFinish === null ? r.position : Math.min(bestFinish, r.position)
      completedAt = completedAt === null ? r.completedAt : Math.max(completedAt, r.completedAt)
    }
    championships[champ.id] = {
      roundsCompleted: records.length,
      completed,
      completedAt: completed ? completedAt : null,
      bonusPaid: completed,
      points,
      bestFinish,
      finalPosition: null,
    }
  }

  // Tier unlocks: any completed championship in a tier unlocks the next tier.
  let tier: CareerTier = 'D'
  for (let i = 1; i < CAREER_TIER_ORDER.length; i++) {
    const prev = CAREER_TIER_ORDER[i - 1]
    const unlockedNext = CAREER_CHAMPIONSHIPS.some(
      (c) => c.tier === prev && championships[c.id]?.completed,
    )
    if (!unlockedNext) break
    tier = CAREER_TIER_ORDER[i]
  }

  career.tier = tier
  career.unlockedChampionships = CAREER_CHAMPIONSHIPS.filter(
    (c) => tierIndex(c.tier) <= tierIndex(tier),
  ).map((c) => c.id)

  // Final championship positions for completed championships.
  for (const champ of CAREER_CHAMPIONSHIPS) {
    const rec = championships[champ.id]
    if (!rec) continue
    if (rec.completed) {
      const table = standingsForChampionship(career, champ.id, 'DRIVER')
      rec.finalPosition = table.rows.find((row) => row.isPlayer)?.position ?? null
    } else {
      rec.finalPosition = null
    }
  }
  career.championships = championships

  const records = Object.values(career.results)
  let wins = 0
  let podiums = 0
  let points = 0
  let bestFinish: number | null = null
  for (const r of records) {
    if (r.position === 1) wins += 1
    if (r.position <= 3) podiums += 1
    points += r.points
    bestFinish = bestFinish === null ? r.position : Math.min(bestFinish, r.position)
  }
  career.stats = {
    racesFinished: records.length,
    wins,
    podiums,
    championshipsCompleted: CAREER_CHAMPIONSHIPS.filter((c) => championships[c.id]?.completed).length,
    points,
    bestFinish,
  }
  if (!getChampionship(career.lastChampionshipId) || !career.unlockedChampionships.includes(career.lastChampionshipId)) {
    career.lastChampionshipId = DEFAULT_CHAMPIONSHIP_ID
  }
  const lastEvent = getEvent(career.lastEventId)
  if (!lastEvent || lastEvent.championshipId !== career.lastChampionshipId) {
    career.lastEventId = getChampionship(career.lastChampionshipId)?.rounds[0]?.id ?? DEFAULT_EVENT_ID
  }
}

export function createDefaultCareerData(): CareerSaveData {
  const career: CareerSaveData = {
    tier: 'D',
    unlockedChampionships: [],
    results: {},
    championships: {},
    objectives: {},
    lastChampionshipId: DEFAULT_CHAMPIONSHIP_ID,
    lastEventId: DEFAULT_EVENT_ID,
    stats: { racesFinished: 0, wins: 0, podiums: 0, championshipsCompleted: 0, points: 0, bestFinish: null },
    rewards: { credits: 0, xp: 0 },
  }
  recomputeCareerState(career)
  return career
}

// ---------------------------------------------------------------- sanitising

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const intAtLeast = (v: unknown, fallback: number, min = 0): number =>
  finite(v) ? Math.max(min, Math.round(v)) : fallback
const cleanName = (v: unknown, fallback: string): string => {
  if (typeof v !== 'string') return fallback
  const s = v.replace(/[^\w .\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24)
  return s.length > 0 ? s : fallback
}

const KNOWN_COMPETITOR_IDS = new Set<string>([PLAYER_ID, ...RIVAL_PROFILES.map((r) => r.id)])

function sanitizeCompetitors(raw: unknown, recordPosition: number): CareerCompetitorResult[] | null {
  if (!Array.isArray(raw)) return null
  const out: CareerCompetitorResult[] = []
  const seen = new Set<string>()
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue
    const c = item as Record<string, unknown>
    const id = typeof c.id === 'string' && KNOWN_COMPETITOR_IDS.has(c.id) ? c.id : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    const isPlayer = id === PLAYER_ID
    const position = intAtLeast(c.position, 0, 0)
    if (position < 1 || position > 10) continue
    const fallbackName = isPlayer ? 'DRIVER' : (RIVAL_NAME[id] ?? id.toUpperCase())
    out.push({
      id,
      name: cleanName(c.name, fallbackName),
      isPlayer,
      position,
      bestLapMs: finite(c.bestLapMs) && c.bestLapMs > 1000 ? Math.round(c.bestLapMs) : null,
      finishTimeMs: finite(c.finishTimeMs) && c.finishTimeMs > 0 ? Math.round(c.finishTimeMs) : null,
      gapMs: finite(c.gapMs) ? Math.max(0, Math.round(c.gapMs)) : 0,
      lapsCompleted: intAtLeast(c.lapsCompleted, 0, 0),
    })
  }
  const player = out.find((c) => c.isPlayer)
  if (!player || player.position !== recordPosition) return null
  if (out.length < 2) return null
  out.sort((a, b) => a.position - b.position)
  return out
}

/** Validate and migrate unknown career save data. Missing sections get defaults. */
export function sanitizeCareerData(raw: unknown): CareerSaveData {
  const career = createDefaultCareerData()
  if (!raw || typeof raw !== 'object') return career
  const d = raw as Record<string, unknown>
  const rawResults = d.results && typeof d.results === 'object' ? (d.results as Record<string, unknown>) : {}

  for (const champ of CAREER_CHAMPIONSHIPS) {
    for (const round of champ.rounds) {
      const item = rawResults[round.id]
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      const position = intAtLeast(r.position, 0, 0)
      if (position < 1 || position > 10) continue
      const bestLapMs = finite(r.bestLapMs) && r.bestLapMs > 1000 ? Math.round(r.bestLapMs) : 0
      const totalTimeMs = finite(r.totalTimeMs) && r.totalTimeMs > 1000 ? Math.round(r.totalTimeMs) : 0
      if (bestLapMs === 0 || totalTimeMs === 0) continue
      const vehicleId = isVehicleId(r.vehicleId) ? r.vehicleId : ''
      if (!vehicleId) continue
      const competitors = sanitizeCompetitors(r.competitors, position)
      if (!competitors) continue
      career.results[round.id] = {
        eventId: round.id,
        championshipId: champ.id,
        completedAt: finite(r.completedAt) ? r.completedAt : Date.now(),
        position,
        points: pointsForPosition(position),
        bestLapMs,
        totalTimeMs,
        vehicleId,
        clean: r.clean === true,
        attempts: intAtLeast(r.attempts, 1, 1),
        competitors,
      }
    }
  }

  const rawObjectives = d.objectives && typeof d.objectives === 'object' ? (d.objectives as Record<string, unknown>) : {}
  for (const [key, value] of Object.entries(rawObjectives)) {
    if (value !== true) continue
    const sep = key.indexOf(':')
    if (sep <= 0) continue
    const eventId = key.slice(0, sep)
    const objectiveId = key.slice(sep + 1)
    const ev = getEvent(eventId)
    if (!ev || !ev.objectives.some((o) => o.id === objectiveId)) continue
    if (!career.results[eventId]) continue
    career.objectives[key] = true
  }

  const rawRewards = d.rewards && typeof d.rewards === 'object' ? (d.rewards as Record<string, unknown>) : {}
  career.rewards = {
    credits: intAtLeast(rawRewards.credits, 0, 0),
    xp: intAtLeast(rawRewards.xp, 0, 0),
  }
  if (typeof d.lastChampionshipId === 'string' && getChampionship(d.lastChampionshipId)) {
    career.lastChampionshipId = d.lastChampionshipId
  }
  if (typeof d.lastEventId === 'string' && getEvent(d.lastEventId)) {
    career.lastEventId = d.lastEventId
  }
  recomputeCareerState(career)
  return career
}
