import { getSave, levelInfo, persistSave, type SaveData } from '../menu/save'
import { getVehicleDefinition, isVehicleId, requireVehicleDefinition } from '../vehicles/definitions'
import type { VehicleDefinition } from '../vehicles/types'
import {
  CAREER_REWARDS,
  CAREER_REWARD_REFERENCE_LAPS,
  CAREER_TIER_ORDER,
  REPLAY_REWARD_MULTIPLIER,
  RIVAL_PROFILES,
  TIER_NAMES,
  championshipsForTier,
  formatLapMs,
  getChampionshipForEvent,
  getEvent,
  pointsForPosition,
  tierIndex,
} from './catalog'
import {
  evaluateCareerRequirement,
  eligibleOwnedVehicles,
  nextUnlockInfo,
  roundUnlockStatus,
  tierProgress,
  vehicleRequirementText,
  type CareerContext,
  type NextUnlock,
} from './requirements'
import {
  recomputeCareerState,
  standingsForChampionship,
  type CareerChampionshipRecord,
  type CareerCompetitorResult,
  type CareerRoundRecord,
  type CareerStandingRow,
} from './saveData'
import type {
  CareerChampionship,
  CareerObjective,
  CareerRaceConfig,
  CareerRaceType,
  CareerRound,
  CareerTier,
} from './types'

export { evaluateCareerRequirement }

const PLAYER_ID = 'player'

export function getCareerContext(save: SaveData = getSave()): CareerContext {
  return save
}

function objectiveKey(eventId: string, objectiveId: string): string {
  return `${eventId}:${objectiveId}`
}

export function isObjectiveEarned(save: SaveData, eventId: string, objectiveId: string): boolean {
  return save.career.objectives[objectiveKey(eventId, objectiveId)] === true
}

export function getChampionshipRecord(save: SaveData, championshipId: string): CareerChampionshipRecord | null {
  return save.career.championships[championshipId] ?? null
}

export function getChampionshipStandings(
  save: SaveData,
  championshipId: string,
): { rows: CareerStandingRow[]; completed: boolean; roundsCompleted: number; totalRounds: number } {
  return standingsForChampionship(save.career, championshipId, save.profile.name)
}

// ------------------------------------------------------------------ rewards

/**
 * Race-distance reward factor: race credits and XP scale with the lap count of
 * the event. 1.0 is the tier's average race; a Sprint pays less, a Feature or
 * Endurance round pays more. See CAREER_REWARD_REFERENCE_LAPS in catalog.ts.
 */
export function raceDistanceFactor(tier: CareerTier, laps: number): number {
  const ref = CAREER_REWARD_REFERENCE_LAPS[tier] ?? 1
  const l = Number.isFinite(laps) && laps > 0 ? laps : ref
  return Math.max(0.25, Math.min(2.5, l / ref))
}

/** Full (non-replay) race reward for a finishing position and race distance. */
export function getPositionReward(
  tier: CareerTier,
  position: number,
  laps: number = CAREER_REWARD_REFERENCE_LAPS[tier],
): { credits: number; xp: number } {
  const table = CAREER_REWARDS[tier]
  const i = Math.max(0, Math.min(table.positionCredits.length - 1, Math.round(position) - 1))
  const factor = raceDistanceFactor(tier, laps)
  return {
    credits: Math.round((table.raceCredits + (table.positionCredits[i] ?? 0)) * factor),
    xp: Math.round((table.raceXp + (table.positionXp[i] ?? 0)) * factor),
  }
}

/** Championship completion bonus for a final championship position. */
export function getChampionshipBonus(tier: CareerTier, finalPosition: number): { credits: number; xp: number } {
  const table = CAREER_REWARDS[tier]
  const i = Math.max(0, Math.min(table.championshipCredits.length - 1, Math.round(finalPosition) - 1))
  return {
    credits: table.championshipCredits[i] ?? 0,
    xp: table.championshipXp[i] ?? 0,
  }
}

// -------------------------------------------------------------- entry status

export interface EntryRequirementLine {
  key: string
  label: string
  detail: string
  met: boolean
}

export interface EntryStatus {
  eventId: string
  championshipId: string
  ok: boolean
  canEnter: boolean
  isReplay: boolean
  championshipUnlocked: boolean
  roundUnlocked: boolean
  championshipCompleted: boolean
  eligibleVehicles: VehicleDefinition[]
  selectedVehicleId: string | null
  requirements: EntryRequirementLine[]
  blockReason: string
  entryLabel: string
  rewardNote: string
  /** Progress toward the next tier unlock after this event area. */
  championshipProgress: { roundsCompleted: number; totalRounds: number; pct: number }
}

/**
 * Single source of truth for whether a career event can be entered and which
 * owned vehicle is eligible. The UI and the launch path both call this.
 */
export function getEventEntryStatus(
  save: SaveData,
  eventId: string,
  preferredVehicleId?: string | null,
): EntryStatus | null {
  const event = getEvent(eventId)
  const champ = getChampionshipForEvent(eventId)
  if (!event || !champ) return null
  const unlock = roundUnlockStatus(save.career, eventId)
  const eligible = eligibleOwnedVehicles(save, champ)
  const has = (id: string | null | undefined): id is string => !!id && eligible.some((v) => v.id === id)
  const selectedVehicleId = has(preferredVehicleId)
    ? preferredVehicleId
    : has(save.garage.selectedVehicleId)
      ? save.garage.selectedVehicleId
      : (eligible[0]?.id ?? null)

  const requirements: EntryRequirementLine[] = []
  requirements.push({
    key: 'tier',
    label: `Tier ${champ.tier} championship unlocked`,
    detail: unlock.championshipUnlocked ? `${TIER_NAMES[champ.tier]} is open` : unlock.reason,
    met: unlock.championshipUnlocked,
  })
  if (event.round > 1) {
    const prev = champ.rounds.find((r) => r.round === event.round - 1)
    requirements.push({
      key: 'previous',
      label: `Complete Round ${event.round - 1}`,
      detail: unlock.previousRoundsDone
        ? prev
          ? `${prev.name} complete`
          : 'Previous round complete'
        : prev
          ? `Finish ${prev.name} first`
          : 'Complete the earlier round first',
      met: unlock.previousRoundsDone,
    })
  }
  requirements.push({
    key: 'vehicle',
    label: vehicleRequirementText(champ),
    detail:
      eligible.length > 0
        ? `Eligible in your garage: ${eligible.map((v) => v.name).join(', ')}`
        : 'No eligible car in your garage',
    met: eligible.length > 0 && selectedVehicleId !== null,
  })

  const record = save.career.results[eventId]
  const isReplay = !!record
  let blockReason = ''
  if (!unlock.championshipUnlocked) blockReason = unlock.reason
  else if (!unlock.previousRoundsDone) blockReason = unlock.reason
  else if (eligible.length === 0) {
    blockReason = `No eligible vehicle owned. Required: ${vehicleRequirementText(champ)}.`
  }
  const ok = unlock.unlocked && eligible.length > 0 && selectedVehicleId !== null
  const total = champ.rounds.length
  const completed = getChampionshipRecord(save, champ.id)?.roundsCompleted ?? 0

  return {
    eventId,
    championshipId: champ.id,
    ok,
    canEnter: ok,
    isReplay,
    championshipUnlocked: unlock.championshipUnlocked,
    roundUnlocked: unlock.unlocked,
    championshipCompleted: getChampionshipRecord(save, champ.id)?.completed ?? false,
    eligibleVehicles: eligible,
    selectedVehicleId,
    requirements,
    blockReason,
    entryLabel: ok ? (isReplay ? 'REPLAY RACE' : 'ENTER RACE') : 'LOCKED',
    rewardNote: isReplay
      ? `Replay: ${Math.round(REPLAY_REWARD_MULTIPLIER * 100)}% race credits and XP. Championship points count only if this result beats your stored best.`
      : `Full race rewards and championship points. Race rewards scale with distance: ${event.laps} laps pay ${Math.round(raceDistanceFactor(champ.tier, event.laps) * 100)}% of the tier ${champ.tier} average race.`,
    championshipProgress: { roundsCompleted: completed, totalRounds: total, pct: total > 0 ? Math.round((completed / total) * 100) : 0 },
  }
}

/** Validate entry, select the chosen owned car and build the race setup. */
export function prepareCareerRace(
  eventId: string,
  vehicleId?: string | null,
): { ok: boolean; message: string; config: CareerRaceConfig | null } {
  const save = getSave()
  const event = getEvent(eventId)
  const champ = getChampionshipForEvent(eventId)
  if (!event || !champ) return { ok: false, message: 'EVENT NOT FOUND', config: null }
  const status = getEventEntryStatus(save, eventId, vehicleId)
  if (!status) return { ok: false, message: 'EVENT NOT FOUND', config: null }
  if (!status.canEnter || !status.selectedVehicleId) {
    return { ok: false, message: status.blockReason || 'EVENT LOCKED', config: null }
  }
  const chosen = status.selectedVehicleId
  if (!save.garage.ownedVehicles.includes(chosen)) {
    return { ok: false, message: 'VEHICLE NOT OWNED', config: null }
  }
  save.garage.selectedVehicleId = chosen
  persistSave()
  const config: CareerRaceConfig = {
    career: true,
    championshipId: champ.id,
    eventId: event.id,
    envId: event.envId,
    totalLaps: event.laps,
    raceType: event.raceType,
    timeMode: event.timeMode,
    weatherMode: event.weatherMode,
    ai: { ...champ.ai },
    championshipTitle: champ.title,
    championshipShort: champ.short,
    eventTitle: event.name,
    round: event.round,
  }
  return { ok: true, message: '', config }
}

// --------------------------------------------------------------- race result

export interface CareerRaceOutcome {
  eventId: string
  vehicleId: string
  position: number
  totalTimeMs: number
  bestLapMs: number
  clean: boolean
  barrierContacts: number
  carContacts: number
  competitors: CareerCompetitorResult[]
}

export interface CareerObjectiveSummary {
  id: string
  label: string
  detail: string
  met: boolean
  alreadyEarned: boolean
  newlyEarned: boolean
  credits: number
  xp: number
}

export interface CareerRoundSummary {
  eventId: string
  championshipId: string
  eventName: string
  championshipTitle: string
  championshipShort: string
  tier: CareerTier
  round: number
  totalRounds: number
  raceType: CareerRaceType
  laps: number
  position: number
  points: number
  totalTimeMs: number
  bestLapMs: number
  clean: boolean
  vehicleId: string
  vehicleName: string
  playerName: string
  competitors: CareerCompetitorResult[]
  standings: CareerStandingRow[]
  objectives: CareerObjectiveSummary[]
  isReplay: boolean
  improved: boolean
  storedPosition: number
  storedBestLapMs: number
  storedPoints: number
  attempts: number
  credits: { total: number; race: number; objectives: number; championshipBonus: number }
  xp: {
    total: number
    race: number
    objectives: number
    championshipBonus: number
    before: number
    after: number
    levelBefore: number
    levelAfter: number
    into: number
    need: number
  }
  championshipComplete: boolean
  championshipFirstCompletion: boolean
  finalPosition: number | null
  roundsCompleted: number
  nextEventId: string | null
  nextEventUnlocked: boolean
  unlockedTier: CareerTier | null
  newlyUnlockedChampionships: string[]
  nextUnlock: NextUnlock
}

function normalizeCompetitors(
  raw: CareerCompetitorResult[],
  position: number,
  playerName: string,
): CareerCompetitorResult[] {
  const known = new Set<string>([PLAYER_ID, ...RIVAL_PROFILES.map((r) => r.id)])
  const byId = new Map<string, CareerCompetitorResult>()
  for (const c of raw) {
    if (!c || !known.has(c.id) || byId.has(c.id)) continue
    byId.set(c.id, {
      id: c.id,
      name: c.id === PLAYER_ID ? playerName : c.name || c.id.toUpperCase(),
      isPlayer: c.id === PLAYER_ID,
      position: Math.max(1, Math.min(10, Math.round(c.position) || 1)),
      bestLapMs: c.bestLapMs !== null && Number.isFinite(c.bestLapMs) && c.bestLapMs > 1000 ? Math.round(c.bestLapMs) : null,
      finishTimeMs: c.finishTimeMs !== null && Number.isFinite(c.finishTimeMs) && c.finishTimeMs > 0 ? Math.round(c.finishTimeMs) : null,
      gapMs: Number.isFinite(c.gapMs) ? Math.max(0, Math.round(c.gapMs)) : 0,
      lapsCompleted: Math.max(0, Math.round(c.lapsCompleted) || 0),
    })
  }
  const player = byId.get(PLAYER_ID)
  if (player) player.position = position
  else {
    byId.set(PLAYER_ID, {
      id: PLAYER_ID,
      name: playerName,
      isPlayer: true,
      position,
      bestLapMs: null,
      finishTimeMs: null,
      gapMs: 0,
      lapsCompleted: 0,
    })
  }
  // Guarantee every rival appears in the classification.
  const usedPositions = new Set([...byId.values()].map((c) => c.position))
  for (const rival of RIVAL_PROFILES) {
    if (byId.has(rival.id)) continue
    let pos = 1
    while (usedPositions.has(pos)) pos += 1
    usedPositions.add(pos)
    byId.set(rival.id, {
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      position: pos,
      bestLapMs: null,
      finishTimeMs: null,
      gapMs: 0,
      lapsCompleted: 0,
    })
  }
  // Drop duplicate positions deterministically: player keeps its race position.
  const out = [...byId.values()].sort((a, b) => a.position - b.position || (a.isPlayer ? -1 : b.isPlayer ? 1 : a.id.localeCompare(b.id)))
  const seenPos = new Set<number>()
  for (const c of out) {
    if (seenPos.has(c.position)) {
      let p = 1
      while (seenPos.has(p)) p += 1
      if (!c.isPlayer) c.position = p
    }
    seenPos.add(c.position)
  }
  out.sort((a, b) => a.position - b.position)
  return out
}

function objectiveMet(
  objective: CareerObjective,
  outcome: CareerRaceOutcome,
  position: number,
  competitors: CareerCompetitorResult[],
  vehicle: VehicleDefinition | undefined,
): boolean {
  switch (objective.type) {
    case 'position':
      return position <= (objective.maxPosition ?? 3)
    case 'lapTime':
      return outcome.bestLapMs > 0 && outcome.bestLapMs <= (objective.targetMs ?? 0)
    case 'cleanRace':
      return outcome.clean && outcome.barrierContacts === 0 && outcome.carContacts === 0
    case 'beatRival': {
      const rival = competitors.find((c) => c.id === objective.rivalId)
      return !!rival && position < rival.position
    }
    case 'vehicleClass': {
      if (!vehicle) return false
      if (objective.discipline && vehicle.discipline !== objective.discipline) return false
      if (objective.tier && vehicle.tier !== objective.tier) return false
      return true
    }
    default:
      return false
  }
}

/**
 * Save a finished career race, pay rewards once, update the championship and
 * return the full results-screen summary. Never throws for a valid event.
 */
export function recordCareerRound(outcome: CareerRaceOutcome): CareerRoundSummary {
  const save = getSave()
  const career = save.career
  const event = getEvent(outcome.eventId)
  const champ = getChampionshipForEvent(outcome.eventId)
  if (!event || !champ) throw new Error(`Unknown career event: ${outcome.eventId}`)

  const position = Math.max(1, Math.min(10, Math.round(outcome.position) || 1))
  const points = pointsForPosition(position)
  const bestLapMs = Math.max(1, Math.round(outcome.bestLapMs || outcome.totalTimeMs || 1))
  const totalTimeMs = Math.max(1, Math.round(outcome.totalTimeMs || bestLapMs))
  const vehicleId = isVehicleId(outcome.vehicleId) && save.garage.ownedVehicles.includes(outcome.vehicleId)
    ? outcome.vehicleId
    : save.garage.selectedVehicleId
  const vehicle = getVehicleDefinition(vehicleId)
  const competitors = normalizeCompetitors(outcome.competitors, position, save.profile.name)

  const prevTier = career.tier
  const prevRecord = career.results[event.id]
  const prevChamp = career.championships[champ.id]
  const isReplay = !!prevRecord
  const prevChampCompleted = prevChamp?.completed ?? false

  // Optional objectives: pay only the first time each is earned.
  let objectiveCredits = 0
  let objectiveXp = 0
  const objectives: CareerObjectiveSummary[] = event.objectives.map((o) => {
    const met = objectiveMet(o, outcome, position, competitors, vehicle)
    const alreadyEarned = isObjectiveEarned(save, event.id, o.id)
    const newlyEarned = met && !alreadyEarned
    if (met) career.objectives[objectiveKey(event.id, o.id)] = true
    if (newlyEarned) {
      objectiveCredits += o.credits
      objectiveXp += o.xp
    }
    return {
      id: o.id,
      label: o.label,
      detail: o.detail,
      met,
      alreadyEarned,
      newlyEarned,
      credits: o.credits,
      xp: o.xp,
    }
  })

  // Store the best result for the championship: more points, then faster best lap.
  const better =
    !prevRecord ||
    points > prevRecord.points ||
    (points === prevRecord.points &&
      (bestLapMs < prevRecord.bestLapMs || (bestLapMs === prevRecord.bestLapMs && totalTimeMs < prevRecord.totalTimeMs)))
  if (better) {
    career.results[event.id] = {
      eventId: event.id,
      championshipId: champ.id,
      completedAt: Date.now(),
      position,
      points,
      bestLapMs,
      totalTimeMs,
      vehicleId,
      clean: outcome.clean && outcome.barrierContacts === 0 && outcome.carContacts === 0,
      attempts: (prevRecord?.attempts ?? 0) + 1,
      competitors,
    }
  } else if (prevRecord) {
    prevRecord.attempts += 1
  }
  const stored = career.results[event.id]!

  recomputeCareerState(career)
  const afterChamp = career.championships[champ.id]!
  const championshipFirstCompletion = afterChamp.completed && !prevChampCompleted
  const bonus = championshipFirstCompletion
    ? getChampionshipBonus(champ.tier, afterChamp.finalPosition ?? position)
    : { credits: 0, xp: 0 }

  const table = CAREER_REWARDS[champ.tier]
  const multiplier = isReplay ? REPLAY_REWARD_MULTIPLIER : 1
  // Longer races pay more: race credits and XP follow the event distance.
  const distanceFactor = raceDistanceFactor(champ.tier, event.laps)
  const idx = Math.max(0, Math.min(table.positionCredits.length - 1, position - 1))
  const raceCredits = Math.round((table.raceCredits + (table.positionCredits[idx] ?? 0)) * distanceFactor * multiplier)
  const raceXp = Math.round((table.raceXp + (table.positionXp[idx] ?? 0)) * distanceFactor * multiplier)
  const totalCredits = raceCredits + objectiveCredits + bonus.credits
  const totalXp = raceXp + objectiveXp + bonus.xp

  const xpBefore = save.profile.xp
  const levelBefore = levelInfo(xpBefore).level
  save.profile.credits += totalCredits
  save.profile.xp += totalXp
  const xpAfter = save.profile.xp
  const levelAfter = levelInfo(xpAfter).level
  const lvl = levelInfo(xpAfter)
  career.rewards.credits += totalCredits
  career.rewards.xp += totalXp

  // Next round and newly unlocked content.
  const nextEvent = champ.rounds.find((r) => !career.results[r.id]) ?? null
  const unlockedTier: CareerTier | null = tierIndex(career.tier) > tierIndex(prevTier) ? career.tier : null
  const newlyUnlockedChampionships: string[] = []
  if (unlockedTier) {
    newlyUnlockedChampionships.push(...championshipsForTier(unlockedTier).map((c) => c.id))
  }
  const nextEventUnlocked = !!nextEvent && roundUnlockStatus(career, nextEvent.id).unlocked
  career.lastChampionshipId = champ.id
  career.lastEventId = nextEvent?.id ?? event.id

  const standings = getChampionshipStandings(save, champ.id)
  const nextUnlock = nextUnlockInfo(career)
  persistSave()

  return {
    eventId: event.id,
    championshipId: champ.id,
    eventName: event.name,
    championshipTitle: champ.title,
    championshipShort: champ.short,
    tier: champ.tier,
    round: event.round,
    totalRounds: champ.rounds.length,
    raceType: event.raceType,
    laps: event.laps,
    position,
    points,
    totalTimeMs,
    bestLapMs,
    clean: outcome.clean && outcome.barrierContacts === 0 && outcome.carContacts === 0,
    vehicleId,
    vehicleName: vehicle?.name ?? vehicleId.toUpperCase(),
    playerName: save.profile.name,
    competitors,
    standings: standings.rows,
    objectives,
    isReplay,
    improved: better,
    storedPosition: stored.position,
    storedBestLapMs: stored.bestLapMs,
    storedPoints: stored.points,
    attempts: stored.attempts,
    credits: { total: totalCredits, race: raceCredits, objectives: objectiveCredits, championshipBonus: bonus.credits },
    xp: {
      total: totalXp,
      race: raceXp,
      objectives: objectiveXp,
      championshipBonus: bonus.xp,
      before: xpBefore,
      after: xpAfter,
      levelBefore,
      levelAfter,
      into: lvl.into,
      need: lvl.need,
    },
    championshipComplete: afterChamp.completed,
    championshipFirstCompletion,
    finalPosition: afterChamp.finalPosition,
    roundsCompleted: afterChamp.roundsCompleted,
    nextEventId: nextEvent?.id ?? null,
    nextEventUnlocked,
    unlockedTier,
    newlyUnlockedChampionships,
    nextUnlock,
  }
}

// ------------------------------------------------------------- UI selectors

export function defaultCareerFocus(): { championshipId: string; eventId: string } {
  return { championshipId: getSave().career.lastChampionshipId, eventId: getSave().career.lastEventId }
}

/** Short text used on championship cards. */
export function championshipSummaryLine(save: SaveData, champ: CareerChampionship): string {
  const rec = getChampionshipRecord(save, champ.id)
  if (!rec) return `0 / ${champ.rounds.length} ROUNDS`
  if (rec.completed) {
    return rec.finalPosition ? `COMPLETE · P${rec.finalPosition} · ${rec.points} PTS` : 'COMPLETE'
  }
  return `${rec.roundsCompleted} / ${champ.rounds.length} ROUNDS · ${rec.points} PTS`
}

/** Status for one round card in the event list. */
export function roundCardStatus(
  save: SaveData,
  event: CareerRound,
): { status: 'complete' | 'next' | 'locked'; label: string; record: CareerRoundRecord | null } {
  const record = save.career.results[event.id] ?? null
  const unlock = roundUnlockStatus(save.career, event.id)
  if (record) return { status: 'complete', label: `P${record.position} · ${record.points} PTS`, record }
  if (unlock.unlocked) return { status: 'next', label: 'AVAILABLE', record: null }
  return { status: 'locked', label: 'LOCKED', record: null }
}

/** Points needed / available summary for a championship (for headers). */
export function championshipBonusPreview(tier: CareerTier): { first: number; xp: number } {
  return { first: CAREER_REWARDS[tier].championshipCredits[0] ?? 0, xp: CAREER_REWARDS[tier].championshipXp[0] ?? 0 }
}

/** Reward preview text e.g. "WIN BONUS 1,800 CR · 320 XP". */
export function bonusPreviewLabel(tier: CareerTier): string {
  const b = championshipBonusPreview(tier)
  return `CHAMPIONSHIP WIN BONUS ${b.first.toLocaleString('en-US')} CR · ${b.xp} XP`
}

/** "Tier C unlocks after..." helper for UI. */
export function tierRequirementLabel(career: SaveData['career'], tier: CareerTier): string {
  return tierProgress(career, tier).requirement
}

/** Human-readable event time / weather settings. */
export function conditionLabel(mode: string): string {
  switch (mode) {
    case 'day':
      return 'DAY'
    case 'sunset':
      return 'SUNSET'
    case 'night':
      return 'NIGHT'
    case 'rain':
      return 'RAIN'
    case 'clear':
      return 'CLEAR'
    case 'auto':
      return 'VENUE TIME'
    default:
      return mode.toUpperCase()
  }
}

export { formatLapMs, tierIndex, CAREER_TIER_ORDER, requireVehicleDefinition }
