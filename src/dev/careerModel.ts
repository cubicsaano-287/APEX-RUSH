/**
 * Career progression model for APEX RUSH. No browser and no rendering.
 *
 * Plays a fresh save from Tier D to Tier S through the same career store
 * and garage functions the game uses. prepareCareerRace enforces tier
 * unlocks, round order and vehicle class; recordCareerRound pays rewards and
 * unlocks; purchaseVehicle enforces credits, level and championship rules.
 *
 * Race results are simulated (this does not drive a car). Use it to model
 * the economy and to check that progression never dead-ends.
 *
 * The caller must provide a global window with localStorage/sessionStorage
 * (selfcheck.ts and careerSim.ts both do this before importing this module).
 */

// ------------------------------------------------------------------ imports

const saveMod = await import('../game/menu/save')
const garage = await import('../game/vehicles/garage')
const defs = await import('../game/vehicles/definitions')
const store = await import('../game/career/store')
const catalog = await import('../game/career/catalog')
type VehicleDefinition = import('../game/vehicles/types').VehicleDefinition
type CareerChampionship = import('../game/career/types').CareerChampionship
type CareerTier = import('../game/career/types').CareerTier

const { resetSave, getSave, levelInfo } = saveMod

// ------------------------------------------------------------- race outcome

export interface OutcomeProfile {
  name: string
  /** Finishing position for every round. */
  position: number
  /** True when the player finishes without contact. */
  clean: boolean
  /** True when the player sets a lap under the event lap objective. */
  lapTarget: boolean
}

export const OUTCOME_PROFILES: readonly OutcomeProfile[] = [
  { name: 'dominant: P1, clean, lap targets met', position: 1, clean: true, lapTarget: true },
  { name: 'strong: P2, clean, lap targets met', position: 2, clean: true, lapTarget: true },
  { name: 'midfield: P3, clean, lap targets met', position: 3, clean: true, lapTarget: true },
  { name: 'privateer: P4, no lap target, dirty race', position: 4, clean: false, lapTarget: false },
  { name: 'tail-ender: P5, no lap target, dirty race', position: 5, clean: false, lapTarget: false },
]

function lapTimeFor(tier: CareerTier, outcome: OutcomeProfile): number {
  const target = catalog.LAP_TARGET_MS[tier]
  return outcome.lapTarget ? target - 1500 : target + 2500
}

function competitorsFor(position: number, bestLapMs: number, laps: number) {
  const name = getSave().profile.name
  const out = [
    {
      id: 'player',
      name,
      isPlayer: true,
      position,
      bestLapMs,
      finishTimeMs: Math.round(bestLapMs * laps * 1.02),
      gapMs: 0,
      lapsCompleted: laps,
    },
  ]
  let p = 1
  for (const rival of catalog.RIVAL_PROFILES) {
    if (p === position) p += 1
    out.push({
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      position: p,
      bestLapMs: bestLapMs + 250 * p,
      finishTimeMs: Math.round(bestLapMs * laps * 1.02 + 250 * p * laps),
      gapMs: 250 * p * laps,
      lapsCompleted: laps,
    })
    p += 1
  }
  return out
}

// ------------------------------------------------------------ car selection

/** Rough performance score from the base physics, used to pick the best owned eligible car. */
function perfScore(def: VehicleDefinition): number {
  const p = def.physics
  return p.topSpeedMul * 0.9 + p.engineForceMul * 1.1 + p.gripMul * 1.2 + p.brakeForceMul * 0.4 + p.steerMul * 0.3 + p.nitroMul * 0.2 - p.massKg / 10000
}

function meetsChamp(def: VehicleDefinition, champ: CareerChampionship): boolean {
  if (def.unlock.development === true) return false
  if (catalog.tierIndex(def.tier) < catalog.tierIndex(champ.minVehicleTier)) return false
  return champ.discipline === null || def.discipline === champ.discipline
}

function eligibleOwned(champ: CareerChampionship): VehicleDefinition[] {
  const owned = getSave().garage.ownedVehicles
  return defs.VEHICLE_DEFINITIONS.filter((d) => owned.includes(d.id) && meetsChamp(d, champ))
}

/** Vehicles that can enter a championship, cheapest first. */
function candidatesFor(champ: CareerChampionship): VehicleDefinition[] {
  return defs.VEHICLE_DEFINITIONS.filter((d) => meetsChamp(d, champ)).sort((a, b) => a.unlock.price - b.unlock.price)
}

// -------------------------------------------------------------------- model

export interface SimTierLog {
  tier: CareerTier
  startCredits: number
  startLevel: number
  endCredits: number
  endLevel: number
  championshipsCompleted: number
  roundsPlayed: number
  replaysForCredits: number
  carsBought: string[]
  skipped: string[]
}

export interface SimResult {
  profile: OutcomeProfile
  tiers: SimTierLog[]
  finalTier: CareerTier
  credits: number
  xp: number
  level: number
  owned: string[]
  championshipsCompleted: number
  roundsCompleted: number
  replaysForCredits: number
  complete: boolean
  notes: string[]
}

/**
 * Play a fresh career. The player completes every championship they can enter,
 * buys the cheapest car that opens a locked championship when needed, and
 * replays the best-paying completed round when credits are short. A car that
 * is locked by a win/level requirement is skipped until it can be earned.
 */
export function simulateCareer(profile: OutcomeProfile, maxReplays = 400): SimResult {
  resetSave()
  const save = getSave()
  const tiers: SimTierLog[] = []
  const notes: string[] = []
  let replaysForCredits = 0
  let complete = true

  const recordRound = (champ: CareerChampionship, roundIdx: number, car: VehicleDefinition) => {
    const round = champ.rounds[roundIdx]
    const lapMs = lapTimeFor(champ.tier, profile)
    const result = store.recordCareerRound({
      eventId: round.id,
      vehicleId: car.id,
      position: profile.position,
      totalTimeMs: lapMs * round.laps + 1500,
      bestLapMs: lapMs,
      clean: profile.clean,
      barrierContacts: profile.clean ? 0 : 2,
      carContacts: profile.clean ? 0 : 1,
      competitors: competitorsFor(profile.position, lapMs, round.laps),
    })
    return result
  }

  for (const tier of catalog.CAREER_TIER_ORDER) {
    const log: SimTierLog = {
      tier,
      startCredits: save.profile.credits,
      startLevel: levelInfo(save.profile.xp).level,
      endCredits: 0,
      endLevel: 0,
      championshipsCompleted: 0,
      roundsPlayed: 0,
      replaysForCredits: 0,
      carsBought: [],
      skipped: [],
    }

    let progress = true
    let guard = 0
    const failed = new Set<string>()
    while (progress && guard++ < 200) {
      progress = false
      const champs = catalog.championshipsForTier(tier)
      // 1. Play the first championship we can enter (a car is owned and eligible).
      for (const champ of champs) {
        if (failed.has(champ.id)) continue
        if (save.career.championships[champ.id]?.completed) continue
        const elig = eligibleOwned(champ)
        if (elig.length === 0) continue
        const car = elig.slice().sort((a, b) => perfScore(b) - perfScore(a))[0]
        garage.selectVehicle(car.id)
        for (let i = 0; i < champ.rounds.length; i++) {
          const round = champ.rounds[i]
          if (save.career.results[round.id]) continue
          const prep = store.prepareCareerRace(round.id, car.id)
          if (!prep.ok) {
            notes.push(`${round.id}: ${prep.message} (car ${car.id})`)
            failed.add(champ.id)
            break
          }
          recordRound(champ, i, car)
          log.roundsPlayed += 1
        }
        if (save.career.championships[champ.id]?.completed) log.championshipsCompleted += 1
        progress = true
        break
      }
      if (progress) continue

      // 2. No championship is enterable with the current garage: try to buy a car.
      let bought = false
      for (const champ of champs) {
        if (failed.has(champ.id)) continue
        if (save.career.championships[champ.id]?.completed) continue
        if (eligibleOwned(champ).length > 0) continue
        for (const cand of candidatesFor(champ)) {
          let status = garage.getVehicleStatus(cand.id)
          if (status.owned || status.status === 'development') continue
          // Driver level can be earned by replaying any completed round.
          if (status.status === 'locked-level') {
            const bestXp = bestReplay(profile.position)
            while (
              bestXp &&
              levelInfo(save.profile.xp).level < (cand.unlock.minLevel ?? 1) &&
              replaysForCredits < maxReplays
            ) {
              if (!store.prepareCareerRace(bestXp.round.id, bestXp.car.id).ok) break
              recordRound(bestXp.champ, bestXp.roundIndex, bestXp.car)
              replaysForCredits += 1
              log.replaysForCredits += 1
            }
            status = garage.getVehicleStatus(cand.id)
          }
          if (status.status === 'insufficient') {
            // Credits are short: replay the best-paying completed round until we can buy.
            const best = bestReplay(profile.position)
            if (!best) {
              notes.push(`${cand.id}: no completed round to replay for credits`)
              continue
            }
            const short = cand.unlock.price - save.profile.credits
            if (short > 0) notes.push(`${cand.id}: ${short} CR short in tier ${tier}, best replay ${best.round.id}`)
            while (save.profile.credits < cand.unlock.price && replaysForCredits < maxReplays) {
              if (!store.prepareCareerRace(best.round.id, best.car.id).ok) break
              recordRound(best.champ, best.roundIndex, best.car)
              replaysForCredits += 1
              log.replaysForCredits += 1
            }
            status = garage.getVehicleStatus(cand.id)
          }
          if (status.status === 'available') {
            const res = garage.purchaseVehicle(cand.id)
            if (res.ok) {
              log.carsBought.push(`${cand.name} ${cand.unlock.price.toLocaleString('en-US')} CR`)
              bought = true
              break
            }
          } else {
            // Locked by driver level or a championship win: try the next car that can enter.
            const tag = `${champ.id}: ${cand.name} — ${status.message}`
            if (!log.skipped.includes(tag)) log.skipped.push(tag)
          }
        }
        if (bought) break
        failed.add(champ.id)
      }
      if (bought) progress = true
      else if (!champs.some((c) => !save.career.championships[c.id]?.completed && !failed.has(c.id))) break
    }
    if (guard >= 200) notes.push(`tier ${tier}: simulation guard reached`)
    if (log.endCredits === 0) log.endCredits = save.profile.credits

    log.endCredits = save.profile.credits
    log.endLevel = levelInfo(save.profile.xp).level
    tiers.push(log)
  }

  /** Highest-paying already-completed round for this finishing position. */
  function bestReplay(position: number) {
    let best: { champ: CareerChampionship; roundIndex: number; round: CareerChampionship['rounds'][number]; car: VehicleDefinition } | null = null
    let bestPay = -1
    for (const champ of catalog.CAREER_CHAMPIONSHIPS) {
      if (!save.career.championships[champ.id]?.completed) continue
      const rw = catalog.CAREER_REWARDS[champ.tier]
      // Every round is checked: longer rounds pay more through the distance factor.
      for (let ri = 0; ri < champ.rounds.length; ri++) {
        const r = champ.rounds[ri]
        const factor = r.laps / catalog.CAREER_REWARD_REFERENCE_LAPS[champ.tier]
        const pay = (rw.raceCredits + (rw.positionCredits[position - 1] ?? 0)) * factor * catalog.REPLAY_REWARD_MULTIPLIER
        if (pay <= bestPay) continue
        const carId = save.career.results[r.id]?.vehicleId
        const car = carId ? defs.getVehicleDefinition(carId) : undefined
        if (!car) continue
        bestPay = pay
        best = { champ, roundIndex: ri, round: r, car }
      }
    }
    return best
  }

  const finalTier = save.career.tier
  const championshipsCompleted = save.career.stats.championshipsCompleted
  if (finalTier !== 'S') complete = false
  return {
    profile,
    tiers,
    finalTier,
    credits: save.profile.credits,
    xp: save.profile.xp,
    level: levelInfo(save.profile.xp).level,
    owned: save.garage.ownedVehicles.slice(),
    championshipsCompleted,
    roundsCompleted: Object.keys(save.career.results).length,
    replaysForCredits,
    complete,
    notes,
  }
}

