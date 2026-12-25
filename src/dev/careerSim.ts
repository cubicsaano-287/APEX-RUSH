/**
 * Career progression simulator CLI for APEX RUSH. No browser and no rendering.
 *
 * Plays a fresh save from Tier D to Tier S through the same career store and
 * garage functions the game uses: prepareCareerRace enforces tier unlocks,
 * round order and vehicle class, recordCareerRound pays rewards and unlocks,
 * and purchaseVehicle enforces credits, level and championship requirements.
 *
 * Race results are simulated (the script does not drive a car). Use it to
 * model the economy and to check that progression never dead-ends. Run with:
 *   bun src/dev/careerSim.ts
 */

// ---------------------------------------------------------------- DOM mocks

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
}

const mockWindow = {
  localStorage: memoryStorage(),
  sessionStorage: memoryStorage(),
  matchMedia: () => ({ matches: false }),
  location: { search: '', href: 'http://localhost/' },
  addEventListener: () => {},
  removeEventListener: () => {},
}
;(globalThis as unknown as { window: unknown }).window = mockWindow


const { OUTCOME_PROFILES, simulateCareer } = await import('./careerModel')
const defs = await import('../game/vehicles/definitions')
const catalog = await import('../game/career/catalog')
const upgrades = await import('../game/vehicles/upgrades')

function fullUpgradeCost(tier: string): number {
  let cost = 0
  for (const c of upgrades.UPGRADE_CATEGORIES) {
    for (let l = 1; l <= upgrades.MAX_UPGRADE_LEVEL; l++) cost += upgrades.getUpgradeLevelCost(c.id, l, tier as never)
  }
  return cost
}

// -------------------------------------------------------------------- report

const isMain = (import.meta as ImportMeta & { main?: boolean }).main === true
if (isMain) {
  console.log('APEX RUSH — career progression simulation (fresh save, real store rules)\n')
  const requiredPath = ['vesper-gt', 'vortex-fw', 'kestrel-enduro', 'talon-gt', 'talon-r', 'aurelia-rs', 'apex-fw']
  const requiredCost = requiredPath.reduce((s, id) => s + (defs.getVehicleDefinition(id)?.unlock.price ?? 0), 0)
  console.log(`Required-path cars: ${requiredCost.toLocaleString('en-US')} CR · all cars: ${defs.VEHICLE_DEFINITIONS.reduce((s, v) => s + v.unlock.price, 0).toLocaleString('en-US')} CR`)
  console.log(`Full upgrade set: ${defs.TIER_ORDER.map((t) => `${t} ${fullUpgradeCost(t).toLocaleString('en-US')}`).join(' · ')} CR`)
  console.log(`Replay multiplier: ${catalog.REPLAY_REWARD_MULTIPLIER * 100}%\n`)

  for (const profile of OUTCOME_PROFILES) {
    const r = simulateCareer(profile)
    console.log(`=== ${profile.name} ===`)
    for (const t of r.tiers) {
      console.log(
        `  ${t.tier}: CR ${t.startCredits.toLocaleString('en-US')} → ${t.endCredits.toLocaleString('en-US')}, LV ${t.startLevel} → ${t.endLevel}, ` +
          `champs ${t.championshipsCompleted}, rounds ${t.roundsPlayed}, replays ${t.replaysForCredits}` +
          (t.carsBought.length ? `, bought: ${t.carsBought.join('; ')}` : ''),
      )
      for (const s of t.skipped) console.log(`      skipped: ${s}`)
    }
    console.log(
      `  RESULT: tier ${r.finalTier}, champs ${r.championshipsCompleted}/13, rounds ${r.roundsCompleted}/37, ` +
        `credits ${r.credits.toLocaleString('en-US')}, level ${r.level} (${r.xp} XP), replays ${r.replaysForCredits}`,
    )
    console.log(`  OWNED: ${r.owned.join(', ')}`)
    for (const n of r.notes) console.log(`  note: ${n}`)
    console.log()
  }
}
