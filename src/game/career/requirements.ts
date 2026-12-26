import { getVehicleDefinition } from '../vehicles/definitions'
import type { VehicleDefinition, VehicleDiscipline, VehicleTier } from '../vehicles/types'
import {
  CAREER_CHAMPIONSHIPS,
  CAREER_TIER_ORDER,
  TIER_NAMES,
  championshipsForTier,
  getChampionship,
  getChampionshipForEvent,
  getEvent,
  tierIndex,
} from './catalog'
import type { CareerChampionship, CareerTier } from './types'
import type { CareerSaveData } from './saveData'

/** The slice of the save that career requirements need. */
export interface CareerContext {
  profile: { name: string }
  garage: { ownedVehicles: string[]; selectedVehicleId: string }
  career: CareerSaveData
}

export interface RequirementStatus {
  met: boolean
  detail: string
}

export function vehicleRequirementText(champ: CareerChampionship): string {
  const tierText = `Tier ${champ.minVehicleTier} or higher`
  return champ.discipline
    ? `${champ.discipline} car · ${tierText}`
    : `Any car · ${tierText}`
}

/** True when a vehicle definition meets a championship's class and tier rule. */
export function vehicleMeetsChampionship(def: VehicleDefinition, champ: CareerChampionship): boolean {
  if (def.unlock.development === true) return false
  if (tierIndex(def.tier) < tierIndex(champ.minVehicleTier)) return false
  return champ.discipline === null || def.discipline === champ.discipline
}

/** Owned vehicles that can enter a championship, in catalogue order. */
export function eligibleOwnedVehicles(ctx: CareerContext, champ: CareerChampionship): VehicleDefinition[] {
  const out: VehicleDefinition[] = []
  for (const id of ctx.garage.ownedVehicles) {
    const def = getVehicleDefinition(id)
    if (def && vehicleMeetsChampionship(def, champ)) out.push(def)
  }
  return out
}

export function isTierUnlocked(ctx: CareerContext, tier: CareerTier): boolean {
  return tierIndex(ctx.career.tier) >= tierIndex(tier)
}

export interface RoundUnlock {
  unlocked: boolean
  championshipUnlocked: boolean
  previousRoundsDone: boolean
  reason: string
}

/** A round is open when its tier is unlocked and every earlier round is complete. */
export function roundUnlockStatus(career: CareerSaveData, eventId: string): RoundUnlock {
  const event = getEvent(eventId)
  const champ = getChampionshipForEvent(eventId)
  if (!event || !champ) {
    return { unlocked: false, championshipUnlocked: false, previousRoundsDone: false, reason: 'Unknown event' }
  }
  const championshipUnlocked = tierIndex(champ.tier) <= tierIndex(career.tier)
  const previous = champ.rounds.filter((r) => r.round < event.round)
  const previousRoundsDone = previous.every((r) => !!career.results[r.id])
  if (!championshipUnlocked) {
    const prevTier = CAREER_TIER_ORDER[Math.max(0, tierIndex(champ.tier) - 1)]
    return {
      unlocked: false,
      championshipUnlocked: false,
      previousRoundsDone,
      reason: `Complete any Tier ${prevTier} championship to unlock Tier ${champ.tier} · ${TIER_NAMES[champ.tier]}`,
    }
  }
  if (!previousRoundsDone) {
    const missing = previous.find((r) => !career.results[r.id])
    return {
      unlocked: false,
      championshipUnlocked: true,
      previousRoundsDone: false,
      reason: missing ? `Complete ${missing.name} to unlock this round` : 'Complete the earlier rounds first',
    }
  }
  return { unlocked: true, championshipUnlocked: true, previousRoundsDone: true, reason: '' }
}

export interface TierProgress {
  tier: CareerTier
  unlocked: boolean
  /** Requirement text for unlocking this tier (for D it is already open). */
  requirement: string
  detail: string
  /** 0..100: best championship progress in the previous tier. */
  pct: number
  /** Best championship in the previous tier, if any. */
  bestChampionshipId: string | null
}

/** Progress toward unlocking one tier. Tier D is always open. */
export function tierProgress(career: CareerSaveData, tier: CareerTier): TierProgress {
  const idx = tierIndex(tier)
  if (idx === 0) {
    return {
      tier,
      unlocked: true,
      requirement: 'Open from the start',
      detail: 'Tier D is open to every new driver.',
      pct: 100,
      bestChampionshipId: null,
    }
  }
  const prevTier = CAREER_TIER_ORDER[idx - 1]
  const champs = championshipsForTier(prevTier)
  const completedChamp = champs.find((c) => career.championships[c.id]?.completed)
  const unlocked = tierIndex(career.tier) >= idx || !!completedChamp
  let best: CareerChampionship | null = null
  let bestDone = -1
  for (const c of champs) {
    const done = career.championships[c.id]?.roundsCompleted ?? 0
    if (done > bestDone) {
      best = c
      bestDone = done
    }
  }
  const requirement = `Complete any Tier ${prevTier} championship`
  if (unlocked && completedChamp) {
    return {
      tier,
      unlocked: true,
      requirement,
      detail: `${completedChamp.title} completed — Tier ${tier} unlocked`,
      pct: 100,
      bestChampionshipId: completedChamp.id,
    }
  }
  if (!best) {
    return { tier, unlocked, requirement, detail: requirement, pct: 0, bestChampionshipId: null }
  }
  const total = best.rounds.length
  const pct = total > 0 ? Math.round((bestDone / total) * 100) : 0
  return {
    tier,
    unlocked,
    requirement,
    detail: `${best.title}: ${bestDone} / ${total} rounds complete`,
    pct,
    bestChampionshipId: best.id,
  }
}

export interface NextUnlock {
  targetTier: CareerTier | null
  title: string
  requirement: string
  detail: string
  pct: number
}

/** What the player is working toward next, for headers and results screens. */
export function nextUnlockInfo(career: CareerSaveData): NextUnlock {
  const idx = tierIndex(career.tier)
  if (idx >= CAREER_TIER_ORDER.length - 1) {
    // Tier S: every tier is open, but the world titles still unlock the two
    // flagship Tier S cars. Count those titles instead of showing 100%.
    const titles = championshipsForTier('S')
    const won = titles.filter((c) => career.championships[c.id]?.finalPosition === 1)
    if (won.length >= titles.length) {
      return {
        targetTier: null,
        title: 'ALL TIERS UNLOCKED',
        requirement: 'Win the World Championship titles',
        detail: 'Every tier is open and all World titles are won.',
        pct: 100,
      }
    }
    const remaining = titles.filter((c) => career.championships[c.id]?.finalPosition !== 1).map((c) => c.short)
    return {
      targetTier: null,
      title: 'ALL TIERS UNLOCKED',
      requirement: 'Win the World Championship titles',
      detail: `World titles won: ${won.length} / ${titles.length}. Win ${remaining.join(', ')} to unlock every car.`,
      pct: titles.length > 0 ? Math.round((won.length / titles.length) * 100) : 100,
    }
  }
  const target = CAREER_TIER_ORDER[idx + 1]
  const progress = tierProgress(career, target)
  return {
    targetTier: target,
    title: `TIER ${target} · ${TIER_NAMES[target]}`,
    requirement: progress.requirement,
    detail: progress.detail,
    pct: progress.pct,
  }
}

/** Completed rounds in Endurance-discipline championships. */
export function enduranceRoundsCompleted(career: CareerSaveData): number {
  let count = 0
  for (const champ of CAREER_CHAMPIONSHIPS) {
    if (champ.discipline !== 'ENDURANCE') continue
    for (const round of champ.rounds) if (career.results[round.id]) count += 1
  }
  return count
}

/** First-place finishes in a specific championship's stored round results. */
export function winsInChampionship(career: CareerSaveData, championshipId: string): number {
  let count = 0
  for (const r of Object.values(career.results)) {
    if (r.championshipId === championshipId && r.position === 1) count += 1
  }
  return count
}

export function finalPositionOf(career: CareerSaveData, championshipId: string): number | null {
  return career.championships[championshipId]?.finalPosition ?? null
}

/**
 * Evaluate the championship requirement texts used by the vehicle catalogue.
 * These link garage unlocks to real career progress.
 */
export function evaluateCareerRequirement(career: CareerSaveData, requirement: string): RequirementStatus {
  switch (requirement) {
    case 'Win 2 National GT Cup events': {
      const wins = winsInChampionship(career, 'b-gt-sprint')
      return {
        met: wins >= 2,
        detail: wins >= 2 ? 'Won 2 National GT Cup events' : `Win ${wins} / 2 National GT Cup rounds`,
      }
    }
    case 'Complete 3 Endurance rounds': {
      const done = enduranceRoundsCompleted(career)
      return {
        met: done >= 3,
        detail: done >= 3 ? 'Completed 3 Endurance rounds' : `Complete ${done} / 3 Endurance championship rounds`,
      }
    }
    case 'Win the APEX GT Championship': {
      const pos = finalPositionOf(career, 's-gt-world')
      const rec = getChampionship('s-gt-world')
      return {
        met: pos === 1,
        detail: pos === 1 ? 'Won the APEX GT World Championship' : `Win the ${rec?.title ?? 'APEX GT World Championship'}`,
      }
    }
    case 'Win the 24-hour Endurance Championship': {
      const pos = finalPositionOf(career, 's-endurance')
      const rec = getChampionship('s-endurance')
      return {
        met: pos === 1,
        detail:
          pos === 1
            ? 'Won the 24-Hour Endurance World Final'
            : `Win the ${rec?.title ?? '24-Hour Endurance World Final'}`,
      }
    }
    case 'Complete the National Open Wheel Series': {
      const rec = getChampionship('b-open-wheel')
      const total = rec?.rounds.length ?? 0
      const done = rec ? rec.rounds.filter((r) => !!career.results[r.id]).length : 0
      const complete = !!career.championships['b-open-wheel']?.completed
      return {
        met: complete,
        detail: complete
          ? 'Completed the National Open Wheel Series'
          : `Complete ${done} / ${total} National Open Wheel Series rounds`,
      }
    }
    case 'Win the APEX Open Wheel Championship': {
      const pos = finalPositionOf(career, 's-open-wheel')
      const rec = getChampionship('s-open-wheel')
      return {
        met: pos === 1,
        detail:
          pos === 1
            ? 'Won the World Open Wheel Grand Prix'
            : `Win the ${rec?.title ?? 'World Open Wheel Grand Prix'}`,
      }
    }
    default:
      return { met: false, detail: 'Career requirement not recognised' }
  }
}

/** Text describing why a vehicle-class objective was or was not met. */
export function objectiveClassLabel(discipline?: VehicleDiscipline, tier?: VehicleTier): string {
  if (discipline) return `${discipline} car`
  return `Tier ${tier ?? 'C'} car`
}
