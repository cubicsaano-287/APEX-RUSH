/**
 * Fast logic self-check for APEX RUSH. No browser and no rendering needed.
 *
 * Covers: save loading/sanitising, garage purchases, upgrades, career
 * progression and rewards, gearbox shifts, Time Trial timing rules and
 * Time Trial records/ghosts. Run with: bun src/dev/selfcheck.ts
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
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: number) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
}
;(globalThis as unknown as { window: unknown }).window = mockWindow

// ------------------------------------------------------------------ imports

const saveMod = await import('../game/menu/save')
const garageMod = await import('../game/vehicles/garage')
const defsMod = await import('../game/vehicles/definitions')
const upgradesMod = await import('../game/vehicles/upgrades')
const careerStore = await import('../game/career/store')
const careerData = await import('../game/career/saveData')
const catalog = await import('../game/career/catalog')
const gearboxMod = await import('../game/gearbox')
const utilsMod = await import('../game/utils')
const timingMod = await import('../game/timetrial/timing')
const ttData = await import('../game/timetrial/saveData')
const ttRecords = await import('../game/timetrial/records')
const circuitsMod = await import('../game/timetrial/circuits')
const envMod = await import('../game/environments')
const careerModel = await import('./careerModel')
const aiConfigMod = await import('../game/aiConfig')
const careerAiMod = await import('../game/career/ai')

// ---------------------------------------------------------------- harness

const failures: string[] = []
let checks = 0
function ok(cond: boolean, label: string): void {
  checks += 1
  if (!cond) {
    failures.push(label)
    console.error(`FAIL  ${label}`)
  }
}
function eq(actual: unknown, expected: unknown, label: string): void {
  ok(actual === expected, `${label} (got ${String(actual)}, want ${String(expected)})`)
}
function near(actual: number, expected: number, tolerance: number, label: string): void {
  ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label} (got ${actual}, want ${expected} ±${tolerance})`)
}
function section(name: string): void {
  console.log(`-- ${name}`)
}

const { getSave, resetSave, recordLap, recordSessionStart, setDriverName, levelInfo, sanitizeSave } = saveMod

// ------------------------------------------------------------------- save

section('save data')
resetSave()
{
  const s = getSave()
  eq(s.profile.name, 'DRIVER 07', 'default driver name')
  eq(s.profile.credits, 12500, 'default credits')
  eq(s.garage.selectedVehicleId, defsMod.DEFAULT_VEHICLE_ID, 'default selected vehicle')
  ok(s.garage.ownedVehicles.length === 1 && s.garage.ownedVehicles[0] === defsMod.DEFAULT_VEHICLE_ID, 'only the starter car is owned')
  eq(s.career.tier, 'D', 'career starts in tier D')
  eq(s.stats.bestLapMs, null, 'no best lap at start')
}

{
  const envIds = envMod.ENVIRONMENT_LIST.map((e) => e.id)
  const junk = sanitizeSave({
    profile: { name: '<b>Bo b!</b> 12345678901234567890', xp: -50, credits: 'many' },
    garage: {
      selectedVehicleId: 'apex-gp',
      ownedVehicles: ['apex-gp', 'nope', 42],
      paintByVehicle: { 'apex-gp': 0xe2702a, 'kestrel-07': 'red' },
      wheelsByVehicle: { 'apex-gp': 'nope' },
      upgradesByVehicle: { 'apex-gp': { engine: 99, nitro: -2, bogus: 3 } },
    },
    stats: { laps: -5, bestLapMs: -1, topSpeedMph: 'fast', distanceM: Infinity },
    settings: { camera: { mode: 'nope', fov: 999 }, graphics: { fx: 'extreme' }, controls: { preset: 7 } },
    bestLaps: { [envIds[0]]: 500, [envIds[1]]: 50000, bogus: 30000 },
    history: 'not-an-array',
    career: 'junk',
    timeTrial: [1, 2],
  })
  ok(junk.profile.name.length > 0 && junk.profile.name.length <= 16 && /^[\w .-]+$/.test(junk.profile.name), 'driver name is cleaned')
  eq(junk.profile.xp, 0, 'negative xp clamps to zero')
  eq(junk.profile.credits, 12500, 'non-numeric credits falls back to default')
  ok(junk.garage.ownedVehicles.includes(defsMod.DEFAULT_VEHICLE_ID) && junk.garage.ownedVehicles.includes('apex-gp') && !junk.garage.ownedVehicles.includes('nope'), 'owned list keeps known ids')
  eq(junk.garage.selectedVehicleId, 'apex-gp', 'owned selected car is kept')
  eq(junk.garage.paintByVehicle['apex-gp'], 0xe2702a, 'valid paint kept')
  eq(junk.garage.paintByVehicle['kestrel-07'], undefined, 'bad paint dropped')
  eq(junk.garage.wheelsByVehicle['apex-gp'], undefined, 'bad wheel style dropped')
  eq(junk.garage.upgradesByVehicle['apex-gp']?.engine, upgradesMod.MAX_UPGRADE_LEVEL, 'upgrade level clamped to max')
  eq(junk.garage.upgradesByVehicle['apex-gp']?.nitro, undefined, 'zero/negative upgrade dropped')
  eq(junk.stats.laps, 0, 'negative laps → 0')
  eq(junk.stats.bestLapMs, null, 'negative best lap → null')
  eq(junk.stats.topSpeedMph, 0, 'bad top speed → 0')
  eq(junk.stats.distanceM, 0, 'infinite distance → 0')
  eq(junk.settings.camera.mode, 'chase', 'bad camera mode → chase')
  eq(junk.settings.camera.fov, 6, 'fov clamped')
  eq(junk.settings.graphics.fx, 'high', 'bad fx → default')
  eq(junk.settings.controls.preset, 'both', 'bad control preset → both')
  eq(junk.bestLaps[envIds[0]], undefined, 'short best lap dropped')
  eq(junk.bestLaps[envIds[1]], 50000, 'valid best lap kept')
  eq((junk.bestLaps as Record<string, unknown>).bogus, undefined, 'unknown environment best lap dropped')
  eq(junk.history.length, 0, 'bad history → empty')
  eq(junk.career.tier, 'D', 'bad career → default')
  eq(Object.keys(junk.timeTrial.records).length, 0, 'bad time trial → default')
  const bare = sanitizeSave(null)
  eq(bare.profile.name, 'DRIVER 07', 'null save → defaults')
  sanitizeSave(JSON.parse('{"__proto__":{"polluted":true}}'))
  eq(({} as Record<string, unknown>).polluted, undefined, 'no prototype pollution from save data')
}

{
  resetSave()
  const env = envMod.ENVIRONMENT_LIST[0].id
  const r1 = recordLap(env, 45000, { clean: true, topMph: 140, lengthM: 980, barrierHit: false })
  ok(r1.newBest && r1.lapMs === 45000, 'first lap is a new best')
  eq(r1.xpGain, 175, 'first clean lap xp')
  eq(r1.creditsGain, 300, 'first clean lap credits')
  const r2 = recordLap(env, 46000, { clean: false, topMph: 120, lengthM: 980, barrierHit: true })
  ok(!r2.newBest, 'slower lap is not a new best')
  eq(r2.xpGain, 100, 'dirty lap xp')
  eq(r2.creditsGain, 150, 'dirty lap credits')
  const r3 = recordLap(env, 30000, { clean: true, topMph: 130, lengthM: 980, barrierHit: false }, false)
  eq(r3.xpGain, 0, 'career lap pays no xp')
  eq(r3.creditsGain, 0, 'career lap pays no credits')
  ok(r3.newBest, 'career lap still sets records')
  const s = getSave()
  eq(s.stats.laps, 3, 'laps counted')
  eq(s.stats.cleanLaps, 2, 'clean laps counted')
  eq(s.stats.barrierHits, 1, 'barrier hits counted')
  eq(s.bestLaps[env], 30000, 'environment best lap')
  eq(s.stats.bestLapMs, 30000, 'overall best lap')
  eq(s.history.length, 3, 'history kept')
  eq(s.history[0].timeMs, 30000, 'history newest first')
  eq(s.profile.credits, 12500 + 450, 'credits after three laps')
  eq(levelInfo(0).level, 1, 'level 1 at 0 xp')
  eq(levelInfo(2500).level, 3, 'level 3 at 2500 xp')
  eq(levelInfo(2500).into, 500, 'xp into level')
  eq(setDriverName('  Ada   L. <3  '), 'Ada L. 3', 'driver name cleaned on set')
  eq(setDriverName('!!!'), 'DRIVER 07', 'empty cleaned name falls back')
  recordSessionStart()
  eq(getSave().stats.sessions, 1, 'session counted')
  eq(JSON.parse(mockWindow.localStorage.getItem('apex-rush.save.v1') ?? '{}').stats.sessions, 1, 'save written to storage')
}

// ------------------------------------------------------------------ garage

section('garage and upgrades')
{
  resetSave()
  const starter = defsMod.DEFAULT_VEHICLE_ID
  eq(garageMod.purchaseVehicle(starter).ok, false, 'cannot buy the starter twice')
  eq(garageMod.purchaseVehicle('does-not-exist').ok, false, 'unknown vehicle rejected')
  eq(garageMod.selectVehicle('apex-gp').ok, false, 'cannot select unowned car')
  eq(garageMod.setVehiclePaint(starter, 0x123456).ok, false, 'unknown paint rejected')
  eq(garageMod.setVehicleWheels(starter, 'nope').ok, false, 'unknown wheels rejected')
  const paint = garageMod.getSelectedVehicle().defaultPaint
  eq(garageMod.setVehiclePaint(starter, paint).ok, true, 'valid paint accepted')
  eq(garageMod.setVehicleWheels(starter, defsMod.WHEEL_OPTIONS[0].id).ok, true, 'valid wheels accepted')
  eq(garageMod.getVehicleLook(starter).paint, paint, 'look uses saved paint')

  eq(garageMod.purchaseUpgrade(starter, 'bogus').ok, false, 'unknown upgrade rejected')
  eq(garageMod.purchaseUpgrade('nope', 'engine').ok, false, 'upgrade for unknown car rejected')
  eq(garageMod.purchaseUpgrade('apex-gp', 'engine').ok, false, 'cannot upgrade unowned car')

  const base = defsMod.getVehicleDefinition(starter)
  ok(!!base, 'starter definition exists')
  const creditsBefore = getSave().profile.credits
  const engineConfig = upgradesMod.UPGRADE_CATEGORIES.find((c) => c.id === 'engine')!
  const engineCost = upgradesMod.getUpgradeLevelCost('engine', 1, base!.tier)
  const engineOffer = garageMod.getUpgradeOffers(starter).find((o) => o.id === 'engine')
  ok(!!engineOffer && engineOffer.canPurchase && engineOffer.nextCost === engineCost && engineCost > 0, 'engine level 1 offer')
  eq(garageMod.purchaseUpgrade(starter, 'engine').ok, true, 'buy engine level 1')
  eq(getSave().profile.credits, creditsBefore - engineCost, 'engine cost deducted')
  eq(garageMod.getUpgradeLevels(starter).engine, 1, 'engine level is 1')
  const tuned = garageMod.getEffectiveVehicleTuning(starter)
  near(tuned.topSpeedMul, base!.physics.topSpeedMul * (engineConfig.effects.topSpeedMul ?? 1), 1e-6, 'engine upgrade changes top speed')
  near(tuned.engineForceMul, base!.physics.engineForceMul * (engineConfig.effects.engineForceMul ?? 1), 1e-6, 'engine upgrade changes force')

  getSave().profile.credits = 1_000_000
  let spent = 0
  for (let level = 2; level <= upgradesMod.MAX_UPGRADE_LEVEL; level++) {
    const cost = upgradesMod.getUpgradeLevelCost('engine', level, base!.tier)
    eq(garageMod.purchaseUpgrade(starter, 'engine').ok, true, `buy engine level ${level}`)
    spent += cost
  }
  eq(garageMod.getUpgradeLevels(starter).engine, upgradesMod.MAX_UPGRADE_LEVEL, 'engine at max level')
  eq(getSave().profile.credits, 1_000_000 - spent, 'all engine levels paid')
  eq(garageMod.purchaseUpgrade(starter, 'engine').ok, false, 'cannot exceed max level')
  const maxOffer = garageMod.getUpgradeOffers(starter).find((o) => o.id === 'engine')
  ok(!!maxOffer && !maxOffer.canPurchase && maxOffer.nextCost === null, 'max level offer is locked')

  getSave().profile.credits = 0
  const poor = garageMod.purchaseUpgrade(starter, 'brakes')
  ok(!poor.ok && poor.message.includes('NOT ENOUGH CREDITS'), 'insufficient credits rejected')
  const poorOffer = garageMod.getUpgradeOffers(starter).find((o) => o.id === 'brakes')
  ok(!!poorOffer && !poorOffer.canPurchase && poorOffer.shortfall === poorOffer.nextCost, 'offer shows the shortfall')

  // Buy the cheapest available car with plenty of credits.
  getSave().profile.credits = 1_000_000
  const forSale = defsMod.VEHICLE_DEFINITIONS.filter((v) => garageMod.getVehicleStatus(v.id).status === 'available').sort(
    (a, b) => a.unlock.price - b.unlock.price,
  )
  if (forSale.length > 0) {
    const target = forSale[0]
    const before = getSave().profile.credits
    eq(garageMod.purchaseVehicle(target.id).ok, true, `buy ${target.id}`)
    eq(getSave().profile.credits, before - target.unlock.price, 'vehicle price deducted')
    ok(garageMod.isVehicleOwned(target.id) && garageMod.getSelectedVehicleId() === target.id, 'bought car is owned and selected')
    eq(garageMod.purchaseVehicle(target.id).ok, false, 'cannot buy an owned car again')
    eq(garageMod.purchaseUpgrade(target.id, 'tyres').ok, true, 'upgrade a bought car')
    eq(garageMod.getUpgradeLevels(target.id).tyres, 1, 'tyres level 1 on bought car')
  } else {
    ok(true, 'no car for sale with the starter save')
  }
}

// ------------------------------------------------------------------ career

section('career mode')
{
  resetSave()
  const s = getSave()
  // Grant every car so a tier-D championship always has an eligible entry.
  s.garage.ownedVehicles = defsMod.VEHICLE_DEFINITIONS.map((v) => v.id)
  const rivals = catalog.RIVAL_PROFILES
  const makeCompetitors = (playerPos: number, bestLap: number) => {
    const others = rivals.map((r, i) => ({ id: r.id, name: r.name, isPlayer: false, position: 0, bestLapMs: bestLap + 400 * (i + 1), finishTimeMs: null as number | null, gapMs: 0, lapsCompleted: 3 }))
    const all = [{ id: 'player', name: s.profile.name, isPlayer: true, position: playerPos, bestLapMs: bestLap, finishTimeMs: null as number | null, gapMs: 0, lapsCompleted: 3 }, ...others]
    all.sort((a, b) => (a.isPlayer ? playerPos : 0) - (b.isPlayer ? playerPos : 0))
    let next = 1
    for (const c of all) if (!c.isPlayer) c.position = next === playerPos ? ++next : next++
    return all
  }

  let champ = catalog.CAREER_CHAMPIONSHIPS.find((c) => c.tier === 'D')
  ok(!!champ, 'a tier D championship exists')
  let firstPrep = careerStore.prepareCareerRace(champ!.rounds[0].id)
  if (!firstPrep.ok) {
    champ = catalog.CAREER_CHAMPIONSHIPS[0]
    firstPrep = careerStore.prepareCareerRace(champ.rounds[0].id)
  }
  ok(firstPrep.ok && firstPrep.config !== null, 'first round can be entered with owned cars')
  eq(firstPrep.config?.totalLaps, champ!.rounds[0].laps, 'race config uses the round lap count')
  eq(careerStore.prepareCareerRace('nope').ok, false, 'unknown event rejected')

  // Round 2 must stay locked until round 1 is finished.
  if (champ!.rounds.length > 1) {
    eq(careerStore.prepareCareerRace(champ!.rounds[1].id).ok, false, 'later round is locked first')
  }

  let last = null as ReturnType<typeof careerStore.recordCareerRound> | null
  let xpBeforeLast = getSave().profile.xp
  for (const round of champ!.rounds) {
    const prep = careerStore.prepareCareerRace(round.id)
    ok(prep.ok, `enter ${round.id}`)
    const bestLapMs = 29000 + round.round * 100
    xpBeforeLast = getSave().profile.xp
    last = careerStore.recordCareerRound({
      eventId: round.id,
      vehicleId: getSave().garage.selectedVehicleId,
      position: 1,
      totalTimeMs: bestLapMs * round.laps + 500,
      bestLapMs,
      clean: true,
      barrierContacts: 0,
      carContacts: 0,
      competitors: makeCompetitors(1, bestLapMs),
    })
  }
  ok(!!last, 'championship finished')
  eq(last!.position, 1, 'won the last round')
  eq(last!.points, catalog.pointsForPosition(1), 'points for winning')
  ok(last!.credits.total > 0 && last!.xp.total > 0, 'race pays credits and xp')
  eq(last!.championshipComplete, true, 'championship complete')
  eq(last!.championshipFirstCompletion, true, 'first completion flagged')
  ok(last!.credits.championshipBonus > 0 && last!.xp.championshipBonus > 0, 'championship bonus paid')
  eq(last!.storedPosition, 1, 'best result stored')
  eq(last!.attempts, 1, 'one attempt stored')
  eq(last!.xp.race + last!.xp.objectives + last!.xp.championshipBonus, last!.xp.total, 'xp parts add up to the total')
  eq(last!.credits.race + last!.credits.objectives + last!.credits.championshipBonus, last!.credits.total, 'credit parts add up to the total')
  eq(getSave().profile.xp, xpBeforeLast + last!.xp.total, 'xp added once')
  const car = catalog.getChampionshipForEvent(last!.eventId)
  eq(car?.id, champ!.id, 'event belongs to the championship')

  // Replay with a worse result: no new points, reduced replay rewards, no second bonus.
  const finalRound = champ!.rounds[champ!.rounds.length - 1]
  const prepReplay = careerStore.prepareCareerRace(finalRound.id)
  ok(prepReplay.ok, 'replay is allowed')
  const creditsBefore = getSave().profile.credits
  const replay = careerStore.recordCareerRound({
    eventId: finalRound.id,
    vehicleId: getSave().garage.selectedVehicleId,
    position: 4,
    totalTimeMs: 31000 * finalRound.laps,
    bestLapMs: 30500,
    clean: false,
    barrierContacts: 1,
    carContacts: 0,
    competitors: makeCompetitors(4, 30500),
  })
  eq(replay.isReplay, true, 'replay flagged')
  eq(replay.improved, false, 'worse replay does not replace the stored result')
  eq(replay.storedPosition, 1, 'stored position unchanged')
  eq(replay.attempts, 2, 'attempts counted')
  // Replay multiplier is the one value the payout and results text share.
  eq(
    replay.credits.race,
    Math.round(
      (catalog.CAREER_REWARDS.D.raceCredits + catalog.CAREER_REWARDS.D.positionCredits[3]) *
        careerStore.raceDistanceFactor('D', finalRound.laps) *
        catalog.REPLAY_REWARD_MULTIPLIER,
    ),
    'replay pays the shared multiplier',
  )
  eq(replay.credits.championshipBonus, 0, 'no second championship bonus')
  ok(replay.credits.race > 0 && replay.credits.race < last!.credits.race, 'replay pays reduced race credits')
  eq(getSave().profile.credits, creditsBefore + replay.credits.total, 'replay credits added')

  // A faster lap at the same position counts as an improvement.
  const better = careerStore.recordCareerRound({
    eventId: finalRound.id,
    vehicleId: getSave().garage.selectedVehicleId,
    position: 1,
    totalTimeMs: 28000 * finalRound.laps,
    bestLapMs: 28000,
    clean: true,
    barrierContacts: 0,
    carContacts: 0,
    competitors: makeCompetitors(1, 28000),
  })
  eq(better.improved, true, 'faster lap replaces the stored result')
  eq(better.storedBestLapMs, 28000, 'stored best lap updated')

  // Save round trip and tampered data.
  const snapshot = JSON.parse(JSON.stringify(getSave()))
  const restored = sanitizeSave(snapshot)
  eq(Object.keys(restored.career.results).length, Object.keys(getSave().career.results).length, 'career results survive a save round trip')
  eq(restored.career.tier, getSave().career.tier, 'career tier survives a save round trip')
  eq(restored.career.stats.racesFinished, getSave().career.stats.racesFinished, 'career stats survive a save round trip')
  const tampered = careerData.sanitizeCareerData({
    results: { [finalRound.id]: { position: 1, bestLapMs: 28000, totalTimeMs: 84000, vehicleId: 'kestrel-07', competitors: 'bad' } },
    tier: 'S',
  })
  eq(Object.keys(tampered.results).length, 0, 'result with bad competitors is dropped')
  eq(tampered.tier, 'D', 'claimed tier is recomputed, not trusted')
}

// ----------------------------------------------------------------- gearbox

section('gearbox')
{
  const { Gearbox, GEAR_RATIOS, UPSHIFT_RPM, DOWNSHIFT_RPM, SHIFT_COOLDOWN, gearForSpeed, rpmForGear } = gearboxMod
  const { RPM_IDLE, RPM_MAX } = utilsMod
  const gb = new Gearbox()
  const dt = 1 / 60
  let mph = 0
  let lastGear = gb.label
  let lastShiftAt = -1
  let shiftCount = 0
  let minShiftGap = Infinity
  let rpmOk = true
  let gearOrderOk = true
  const seen: string[] = []
  for (let i = 0; i < 60 * 26; i++) {
    mph = Math.min(150, mph + 6.2 * dt)
    gb.update(dt, mph, 1, 0, 1)
    if (gb.label !== lastGear) {
      const from = lastGear === 'N' ? 0 : Number(lastGear)
      const to = gb.label === 'N' ? 0 : Number(gb.label)
      if (!(to === from + 1)) gearOrderOk = false
      // Neutral to first gear is the clutch engaging, not a timed shift.
      if (from >= 1) {
        if (lastShiftAt >= 0) minShiftGap = Math.min(minShiftGap, i * dt - lastShiftAt)
        lastShiftAt = i * dt
      }
      shiftCount += 1
      seen.push(gb.label)
      lastGear = gb.label
    }
    if (!Number.isFinite(gb.rpm) || gb.rpm < RPM_IDLE - 0.01 || gb.rpm > RPM_MAX + 0.01) rpmOk = false
  }
  ok(gearOrderOk, 'full-throttle run only upshifts one gear at a time')
  eq(seen.join(''), '123456', 'full-throttle run goes neutral→1→6')
  eq(shiftCount, 6, 'six gear changes on the run')
  ok(minShiftGap >= SHIFT_COOLDOWN - 1e-9, `upshifts respect the cooldown (${minShiftGap.toFixed(3)} s)`)
  ok(rpmOk, 'rpm stays finite and inside idle..max while accelerating')

  // Coast down from 150 to rest.
  lastGear = gb.label
  const coastSeen: string[] = []
  let downOk = true
  for (let i = 0; i < 60 * 30; i++) {
    mph = Math.max(0, mph - 9 * dt)
    gb.update(dt, mph, 0)
    if (gb.label !== lastGear) {
      const from = Number(lastGear)
      const to = gb.label === 'N' ? 0 : Number(gb.label)
      if (!(to === from - 1)) downOk = false
      coastSeen.push(gb.label)
      lastGear = gb.label
    }
    if (!Number.isFinite(gb.rpm) || gb.rpm < RPM_IDLE - 0.01 || gb.rpm > RPM_MAX + 0.01) rpmOk = false
  }
  ok(downOk, 'coasting only downshifts one gear at a time')
  eq(coastSeen.join(''), '54321N', 'coast run goes 6→1→neutral')
  ok(rpmOk, 'rpm stays finite and inside idle..max while coasting')
  near(gb.rpm, RPM_IDLE, 60, 'rpm settles at idle in neutral')

  // Reverse and stationary throttle.
  const rev = new Gearbox()
  for (let i = 0; i < 120; i++) rev.update(dt, -6, 1)
  eq(rev.label, 'R', 'reverse gear at negative speed')
  ok(Number.isFinite(rev.rpm) && rev.rpm > RPM_IDLE && rev.rpm <= RPM_MAX, 'reverse rpm valid')
  const launch = new Gearbox()
  for (let i = 0; i < 30; i++) launch.update(dt, 0, 1)
  eq(launch.label, '1', 'throttle at rest selects first gear')
  ok(launch.rpm > 2500, 'launch revs against the clutch')
  eq(gearForSpeed(-3), 'R', 'display gear for reverse')
  eq(gearForSpeed(0), 'N', 'display gear at rest')
  eq(rpmForGear(0, 'N'), RPM_IDLE, 'display rpm in neutral')
  near(rpmForGear(35, '2'), Math.min(RPM_MAX, Math.max(RPM_IDLE, 35 * gearboxMod.WHEEL_RPM_PER_MPH * GEAR_RATIOS[1])), 0.01, 'display rpm linked to speed')
  eq(GEAR_RATIOS.length, 6, 'six gear ratios')
  ok(UPSHIFT_RPM > DOWNSHIFT_RPM, 'upshift point above downshift point')
}

// --------------------------------------------------------------- Time Trial

section('time trial timing')
{
  const { TimeTrialTiming } = timingMod
  const n = circuitsMod.TRACK_COUNT
  const lengthM = circuitsMod.TRACK_LENGTH_M
  const stepM = lengthM / n
  const reference = {
    personalBestMs: null,
    pbSectorCumMs: null,
    sectorBestMs: [null, null, null] as [null, null, null],
    ghost: null,
  }
  const make = (totalLaps: number) =>
    new TimeTrialTiming({ trackCount: n, trackLengthM: lengthM, totalLaps, reference: { ...reference, sectorBestMs: [null, null, null] } })
  const drive = (
    t: { update: (index: number, nowMs: number, speedMph: number) => void },
    state: { now: number; idx: number },
    speed: number,
    samples: number,
  ) => {
    const dtMs = (stepM / speed) * 1000
    for (let k = 0; k < samples; k++) {
      state.now += dtMs
      state.idx = (state.idx + 1) % n
      t.update(state.idx, state.now, speed * 2.23694)
    }
  }

  // Three timed laps at different speeds.
  {
    const t = make(3)
    t.begin(0)
    const st = { now: 0, idx: 0 }
    const laps: number[] = []
    for (const speed of [30, 28, 31]) {
      const before = t.results.length
      drive(t, st, speed, n)
      if (t.results.length > before) laps.push(t.results[t.results.length - 1].timeMs)
    }
    const events = t.drainEvents()
    eq(laps.length, 3, 'three clean laps recorded')
    near(laps[0] ?? 0, (lengthM / 30) * 1000, 100, 'lap 1 time matches distance / speed')
    near(laps[1] ?? 0, (lengthM / 28) * 1000, 100, 'lap 2 time matches distance / speed')
    near(laps[2] ?? 0, (lengthM / 31) * 1000, 100, 'lap 3 time matches distance / speed')
    ok(t.results.every((l) => l.valid && l.sectorMs !== null), 'clean laps are valid with sectors')
    eq(t.results[0].isPersonalBest, true, 'first lap is the session best')
    eq(t.results[2].isSessionBest, true, 'fastest lap is the session best')
    eq(t.results[1].isSessionBest, false, 'middle lap is not the session best')
    eq(t.sessionBestMs, t.results[2].timeMs, 'session best time')
    eq(t.completedCount, 3, 'completed lap count')
    ok(events.filter((e) => e.type === 'sector').length === 9, 'three sector splits per lap')
    ok(events.filter((e) => e.type === 'lap').length === 3, 'one lap event per lap')
    ok(events.filter((e) => e.type === 'complete').length === 1, 'complete event after the last lap')
    eq(t.isFinished, true, 'session finished after the last lap')
    eq(t.currentLapMs(999999), 0, 'stopped timer reads zero')
    const countBefore = t.results.length
    drive(t, st, 30, 10)
    eq(t.results.length, countBefore, 'updates after the finish are ignored')
  }

  // Unlimited session, shortcuts and resets.
  {
    const t = make(0)
    t.begin(0)
    const st = { now: 0, idx: 0 }
    drive(t, st, 30, n)
    eq(t.results.length, 1, 'unlimited session records lap 1')
    eq(t.isFinished, false, 'unlimited session keeps running')
    // Jump across the course and finish the lap: invalid, but counted and reset.
    st.idx = (st.idx + 260) % n
    st.now += 500
    t.update(st.idx, st.now, 60)
    eq(t.invalidReason, 'SHORTCUT', 'large jump flags the lap as a shortcut')
    drive(t, st, 30, n)
    eq(t.results.length, 2, 'shortcut lap still completes at the line')
    eq(t.results[1].valid, false, 'shortcut lap is invalid')
    eq(t.results[1].invalidReason, 'SHORTCUT', 'shortcut reason kept on the lap')
    eq(t.completedCount, 2, 'shortcut lap counted as completed')
    eq(t.invalidReason, '', 'invalid flag clears for the next lap')
    // The next lap is clean.
    drive(t, st, 30, n)
    eq(t.results.length, 3, 'lap after a shortcut completes')
    eq(t.results[2].valid, true, 'lap after a shortcut is valid')
    near(t.results[2].timeMs, (lengthM / 30) * 1000, 100, 'lap after a shortcut has a full lap time')

    // Crossing the line without visiting any sector: no result, lap restarts.
    const before = t.results.length
    const lapsBefore = t.currentLapNumber
    st.idx = n - 1
    st.now += 200
    t.update(st.idx, st.now, 60) // jump to the last sample: shortcut flag, no sectors visited
    drive(t, st, 30, 1) // cross the line on the next sample
    eq(t.results.length, before, 'line crossing without sectors adds no result')
    eq(t.currentLapNumber, lapsBefore + 1, 'lap counter moves on after an incomplete crossing')
    eq(t.invalidReason, '', 'incomplete crossing clears the invalid flag')
    drive(t, st, 30, n)
    eq(t.results.length, before + 1, 'a full lap completes after an incomplete crossing')
    eq(t.results[t.results.length - 1].valid, true, 'lap after an incomplete crossing is valid')

    // Impossible pace: every sector visited, but far too fast.
    const beforeFast = t.results.length
    const lapsBeforeFast = t.currentLapNumber
    drive(t, st, 200, n)
    eq(t.results.length, beforeFast, 'impossible lap time is not recorded')
    eq(t.currentLapNumber, lapsBeforeFast + 1, 'lap counter moves on after an impossible lap')
    drive(t, st, 30, n)
    eq(t.results.length, beforeFast + 1, 'normal lap after an impossible lap is recorded')
    eq(t.results[t.results.length - 1].valid, true, 'lap after an impossible lap is valid')

    // Car reset: lap completes at the line as invalid.
    t.invalidate('RESET', st.idx)
    eq(t.invalidReason, 'RESET', 'reset flags the lap')
    drive(t, st, 30, n)
    const resetLap = t.results[t.results.length - 1]
    eq(resetLap.valid, false, 'reset lap is invalid')
    eq(resetLap.invalidReason, 'RESET', 'reset reason kept')
    eq(t.invalidReason, '', 'invalid flag clears after a reset lap')

    // Bad numbers never poison the timer.
    const prevLap = t.currentLapNumber
    t.update(Number.NaN, st.now + 16, 50)
    t.update(st.idx, Number.NaN, 50)
    t.update(-50, st.now + 32, 50)
    eq(t.currentLapNumber, prevLap, 'non-finite or out-of-range updates are ignored')
    drive(t, st, 30, n)
    eq(t.results[t.results.length - 1].valid, true, 'timer keeps working after bad updates')
  }
}

section('time trial records and launch')
{
  resetSave()
  const starter = defsMod.DEFAULT_VEHICLE_ID
  const def = defsMod.getVehicleDefinition(starter)
  const circuit = circuitsMod.CIRCUITS.find((c) => def && circuitsMod.circuitAllowsVehicle(c, def).allowed)
  ok(!!circuit, 'one circuit accepts the starter car')
  const lap = (timeMs: number, sectorMs: [number, number, number], valid = true) => ({
    lap: 1,
    timeMs,
    sectorMs,
    sectorDeltaMs: [null, null, null] as [number | null, number | null, number | null],
    valid,
    invalidReason: valid ? '' : 'RESET',
    isPersonalBest: false,
    isSessionBest: false,
    topMph: 110,
  })

  const r1 = ttRecords.recordTimeTrialLap(circuit!.id, starter, lap(40000, [13000, 13000, 14000]))
  ok(r1.accepted && r1.newBest && r1.bestMs === 40000 && r1.previousBestMs === null, 'first valid lap sets the record')
  const r2 = ttRecords.recordTimeTrialLap(circuit!.id, starter, lap(41000, [12500, 14000, 14500]))
  ok(r2.accepted && !r2.newBest && r2.bestMs === 40000 && r2.previousBestMs === 40000, 'slower lap keeps the best')
  eq(r2.newSectorBests[0], true, 'faster first sector is a sector best')
  eq(r2.newSectorBests[1], false, 'slower second sector is not a sector best')
  const r3 = ttRecords.recordTimeTrialLap(circuit!.id, starter, lap(30000, [9000, 10000, 11000], false))
  eq(r3.accepted, false, 'invalid lap is rejected')
  const record = ttRecords.getTimeTrialRecord(circuit!.id, starter)
  eq(record?.bestMs, 40000, 'stored best time')
  eq(record?.validLaps, 2, 'valid lap count')
  eq(record?.sectorBestMs[0], 12500, 'stored best first sector')
  eq(record?.sectorBestMs[1], 13000, 'stored best second sector')
  eq(record?.ghost, null, 'no ghost before saving one')
  eq(ttRecords.getTimeTrialRecord(circuit!.id, 'apex-gp'), null, 'no record for another car')

  const frames = [0, 1000, 50, 1000, 0, 0, 500, 2000, 50, 1050, 100, 100, 1000, 3000, 50, 1100, 200, 200]
  eq(ttRecords.saveTimeTrialGhost(circuit!.id, starter, { v: 1, durationMs: 1000, sampleMs: 50, frames }), true, 'ghost saved')
  eq(ttRecords.getTimeTrialRecord(circuit!.id, starter)?.ghost?.frames.length, frames.length, 'ghost frames stored')
  eq(ttRecords.saveTimeTrialGhost(circuit!.id, starter, { v: 1, durationMs: 1000, sampleMs: 50, frames: [Number.NaN, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }), false, 'ghost with bad numbers rejected')
  eq(ttRecords.saveTimeTrialGhost('nope', starter, { v: 1, durationMs: 1000, sampleMs: 50, frames }), false, 'ghost for unknown circuit rejected')
  const ref = ttRecords.buildTimeTrialReference(circuit!.id, starter)
  eq(ref.personalBestMs, 40000, 'reference uses the personal best')
  ok(ref.ghost !== null && ref.pbSectorCumMs !== null, 'reference includes the ghost and splits')

  // Settings validation.
  const current = ttRecords.getTimeTrialSettings()
  const bad = ttRecords.updateTimeTrialSettings({ laps: 999, difficulty: 'nope' as never, ghost: false })
  eq(bad.laps, current.laps, 'bad lap count keeps the current value')
  eq(bad.difficulty, current.difficulty, 'bad difficulty keeps the current value')
  eq(bad.ghost, false, 'valid setting applies')
  eq(ttRecords.updateTimeTrialSettings({ laps: 5 }).laps, 5, 'allowed lap count applies')

  // Launch config + retry storage round trip.
  const prep = ttRecords.prepareTimeTrialRace(circuit!.id, starter)
  ok(prep.ok && prep.config !== null, 'time trial launch is prepared')
  eq(prep.config?.envId, circuit!.envId, 'launch uses the circuit environment')
  eq(ttRecords.prepareTimeTrialRace('nope').ok, false, 'unknown circuit launch rejected')
  ttRecords.storePendingTimeTrialLaunch(prep.config!)
  const pending = ttRecords.readPendingTimeTrialLaunch()
  eq(pending?.circuitId, circuit!.id, 'pending launch round trip (circuit)')
  eq(pending?.vehicleId, starter, 'pending launch round trip (vehicle)')
  eq(pending?.totalLaps, prep.config?.totalLaps, 'pending launch round trip (laps)')
  ttRecords.clearPendingTimeTrialLaunch()
  eq(ttRecords.readPendingTimeTrialLaunch(), null, 'pending launch cleared')

  // Junk Time Trial save data.
  const junk = ttData.sanitizeTimeTrialData({ settings: { laps: 7, difficulty: 'x' }, records: { 'bad|key': { bestMs: 100 } } })
  eq(junk.settings.laps, 3, 'bad time trial settings fall back')
  eq(Object.keys(junk.records).length, 0, 'bad time trial records dropped')
  eq(ttData.sanitizeTimeTrialData('junk').settings.laps, 3, 'non-object time trial data falls back')
}

// ------------------------------------------------------- balance invariants

section('balance and economy')
{
  // A full upgrade set is a bounded advantage over stock, and its cost stays
  // meaningful next to vehicle prices.
  const allMax = { engine: 5, transmission: 5, suspension: 5, brakes: 5, tyres: 5, nitro: 5 }
  const costByTier: Record<string, number> = {}
  for (const tier of defsMod.TIER_ORDER) {
    let cost = 0
    for (const c of upgradesMod.UPGRADE_CATEGORIES) {
      for (let l = 1; l <= upgradesMod.MAX_UPGRADE_LEVEL; l++) cost += upgradesMod.getUpgradeLevelCost(c.id, l, tier)
    }
    costByTier[tier] = cost
    ok(cost >= 45000 && cost <= 100000, `full upgrade cost for tier ${tier} stays bounded (${cost})`)
  }
  for (let i = 1; i < defsMod.TIER_ORDER.length; i++) {
    ok(costByTier[defsMod.TIER_ORDER[i]] > costByTier[defsMod.TIER_ORDER[i - 1]], 'upgrade cost rises with tier')
  }
  for (const def of defsMod.VEHICLE_DEFINITIONS) {
    const stock = upgradesMod.applyUpgrades(def.physics, upgradesMod.emptyUpgradeLevels())
    const maxed = upgradesMod.applyUpgrades(def.physics, allMax)
    ok(maxed.gripMul / stock.gripMul <= 1.16, `${def.id} max grip gain is bounded`)
    ok((maxed.engineForceMul * maxed.driveMul) / (stock.engineForceMul * stock.driveMul) <= 1.42, `${def.id} max engine gain is bounded`)
    ok(maxed.topSpeedMul / stock.topSpeedMul <= 1.06, `${def.id} max top speed gain is bounded`)
    ok(maxed.brakeForceMul / stock.brakeForceMul <= 1.3, `${def.id} max brake gain is bounded`)
  }
  // Within each discipline, higher tiers are stronger in every base value.
  for (const discipline of defsMod.DISCIPLINES) {
    const list = defsMod.VEHICLE_DEFINITIONS.filter((v) => v.discipline === discipline)
    for (let i = 1; i < list.length; i++) {
      const lo = list[i - 1]
      const hi = list[i]
      ok(
        hi.physics.topSpeedMul > lo.physics.topSpeedMul &&
          hi.physics.engineForceMul > lo.physics.engineForceMul &&
          hi.physics.gripMul > lo.physics.gripMul &&
          hi.physics.brakeForceMul > lo.physics.brakeForceMul,
        `${discipline}: ${hi.id} is stronger than ${lo.id}`,
      )
    }
  }

  // A second-place finish in the first championship must still fund the
  // cheapest next-tier car, so progression never dead-ends.
  resetSave()
  const save = getSave()
  save.garage.ownedVehicles = defsMod.VEHICLE_DEFINITIONS.map((v) => v.id)
  const champ = catalog.getChampionship('d-coastal-rookie')!
  const rivals = catalog.RIVAL_PROFILES
  const podiumCompetitors = (playerPos: number, bestLap: number) => {
    const order = ['aggressive', 'player', 'defensive', 'skilled', 'balanced']
    return order.map((id, i) => {
      const r = rivals.find((x) => x.id === id)
      return {
        id,
        name: id === 'player' ? save.profile.name : (r?.name ?? id),
        isPlayer: id === 'player',
        position: id === 'player' ? playerPos : i + 1 >= playerPos ? i + 1 : i + 1,
        bestLapMs: bestLap + i * 300,
        finishTimeMs: null as number | null,
        gapMs: i * 300,
        lapsCompleted: 2,
      }
    })
  }
  let summary = null as ReturnType<typeof careerStore.recordCareerRound> | null
  for (const round of champ.rounds) {
    const prep = careerStore.prepareCareerRace(round.id)
    ok(prep.ok, `enter ${round.id} for economy check`)
    summary = careerStore.recordCareerRound({
      eventId: round.id,
      vehicleId: getSave().garage.selectedVehicleId,
      position: 2,
      totalTimeMs: 62000,
      bestLapMs: 30000,
      clean: true,
      barrierContacts: 0,
      carContacts: 0,
      competitors: podiumCompetitors(2, 30000),
    })
  }
  const cheapestC = Math.min(...defsMod.VEHICLE_DEFINITIONS.filter((v) => v.tier === 'C').map((v) => v.unlock.price))
  ok(
    getSave().profile.credits >= cheapestC,
    `second place in tier D still funds the cheapest tier C car (${getSave().profile.credits} >= ${cheapestC})`,
  )
  ok(summary !== null && summary.championshipComplete, 'tier D championship still completes with a P2 finish')
  ok(levelInfo(getSave().profile.xp).level >= 2, 'one tier D championship reaches driver level 2')
}

// ------------------------------------------------------- vehicle top speeds

section('vehicle top speed accuracy')
{
  // Straight-line terminal speeds measured in the real physics (headless
  // Chrome, 120 s full throttle on flat ground). The garage sheet must match
  // them, not the design limit.
  const measuredStock: Record<string, number> = {
    'kestrel-07': 117.5,
    'kestrel-enduro': 118.9,
    'vesper-gt': 128.7,
    'vortex-fw': 131.7,
    'talon-gt': 142.3,
    'talon-r': 142.6,
    'aurelia-rs': 146.2,
    'apex-fw': 149.0,
    'sovereign-s': 156.4,
    'sovereign-24': 153.5,
    'apex-gp': 159.3,
  }
  const measuredMaxed: Record<string, number> = {
    'kestrel-07': 136.1,
    'talon-gt': 164.7,
    'sovereign-s': 180.9,
    'apex-gp': 184.1,
  }
  const allMax = { engine: 5, transmission: 5, suspension: 5, brakes: 5, tyres: 5, nitro: 5 }
  const stockSheet: Record<string, ReturnType<typeof garageMod.computeVehicleStats>> = {}
  for (const def of defsMod.VEHICLE_DEFINITIONS) {
    const stock = garageMod.computeVehicleStats(upgradesMod.applyUpgrades(def.physics, upgradesMod.emptyUpgradeLevels()))
    const maxed = garageMod.computeVehicleStats(upgradesMod.applyUpgrades(def.physics, allMax))
    stockSheet[def.id] = stock
    const designMph = 56 * def.physics.topSpeedMul * 2.2369362920544
    ok(stock.raw.topSpeedMph < designMph, `${def.id} garage top speed stays below the design limit`)
    near(stock.raw.topSpeedMph, measuredStock[def.id], 1.5, `${def.id} garage top speed matches the measured physics`)
    eq(garageMod.statRawTexts(stock).topSpeed, `${stock.raw.topSpeedMph} MPH`, `${def.id} top speed text uses the same value`)
    ok(maxed.raw.topSpeedMph > stock.raw.topSpeedMph, `${def.id} upgrades raise the displayed top speed`)
    ok(maxed.raw.topSpeedMph / stock.raw.topSpeedMph <= 1.2, `${def.id} full-set top speed gain stays bounded (${(maxed.raw.topSpeedMph / stock.raw.topSpeedMph).toFixed(3)})`)
    if (measuredMaxed[def.id] !== undefined) {
      near(maxed.raw.topSpeedMph, measuredMaxed[def.id], 1.5, `${def.id} maxed garage top speed matches the measured physics`)
    }
    ok(stock.raw.topSpeedMph <= 200, `${def.id} top speed fits the HUD gauge`)
  }
  // Within each discipline, displayed top speed rises with tier.
  for (const discipline of defsMod.DISCIPLINES) {
    const list = defsMod.VEHICLE_DEFINITIONS.filter((v) => v.discipline === discipline)
    for (let i = 1; i < list.length; i++) {
      ok(
        stockSheet[list[i].id].raw.topSpeedMph > stockSheet[list[i - 1].id].raw.topSpeedMph &&
          stockSheet[list[i].id].topSpeed > stockSheet[list[i - 1].id].topSpeed,
        `${discipline}: ${list[i].id} shows a higher top speed than ${list[i - 1].id}`,
      )
    }
  }
  // The engine upgrade highlight shows the same sheet values as before and after.
  const base = defsMod.getVehicleDefinition('talon-gt')!
  const before = upgradesMod.applyUpgrades(base.physics, upgradesMod.emptyUpgradeLevels())
  const after = upgradesMod.applyUpgrades(base.physics, { ...upgradesMod.emptyUpgradeLevels(), engine: 1 })
  const hl = upgradesMod.getUpgradeHighlights('engine', before, after)
  const speedRow = hl.find((h) => h.label === 'TOP SPEED')
  const sheetAfter = garageMod.computeVehicleStats(after)
  ok(!!speedRow && speedRow.from === `${stockSheet['talon-gt'].raw.topSpeedMph} MPH` && speedRow.to === `${sheetAfter.raw.topSpeedMph} MPH`, 'engine upgrade highlight uses the real top speed')
}

// ------------------------------------------------ full career progression

section('career progression (full model)')
{
  // Every tier in order, with the real entry checks, purchases and unlocks.
  // Wrap the driver level check: min levels are 2..6 (1000..5000 XP).
  const dominant = careerModel.simulateCareer(careerModel.OUTCOME_PROFILES[0])
  eq(dominant.finalTier, 'S', 'dominant player unlocks Tier S')
  eq(dominant.championshipsCompleted, 13, 'dominant player completes all 13 championships')
  eq(dominant.roundsCompleted, 37, 'dominant player completes all 37 rounds')
  eq(dominant.replaysForCredits, 0, 'dominant player needs no replay for credits')
  ok(dominant.owned.length === 8, 'dominant player buys the 7 required-path cars')
  const sovereignS = defsMod.getVehicleDefinition('sovereign-s')!
  ok(dominant.credits >= sovereignS.unlock.price, `first-pass credits buy the Sovereign S (${dominant.credits} >= ${sovereignS.unlock.price})`)
  ok(levelInfo(dominant.xp).level >= 6, 'dominant player meets every driver level requirement')
  for (const t of dominant.tiers) {
    ok(t.startCredits >= 0 && t.endCredits >= 0, `tier ${t.tier} credits stay valid`)
    ok(t.championshipsCompleted > 0, `tier ${t.tier} completes at least one championship`)
  }

  const strong = careerModel.simulateCareer(careerModel.OUTCOME_PROFILES[1])
  eq(strong.finalTier, 'S', 'P2 player unlocks Tier S')
  ok(strong.championshipsCompleted >= 10, `P2 player completes the open championships (${strong.championshipsCompleted})`)
  ok(strong.credits > 0, 'P2 player is never blocked by credits')

  const midfield = careerModel.simulateCareer(careerModel.OUTCOME_PROFILES[2])
  eq(midfield.finalTier, 'S', 'P3 player unlocks Tier S')
  ok(midfield.replaysForCredits <= 10, `P3 player needs only a few replays (${midfield.replaysForCredits})`)

  const privateer = careerModel.simulateCareer(careerModel.OUTCOME_PROFILES[3])
  eq(privateer.finalTier, 'S', 'P4 player unlocks Tier S')
  ok(privateer.replaysForCredits <= 40, `P4 player needs a bounded amount of replaying (${privateer.replaysForCredits})`)

  const tail = careerModel.simulateCareer(careerModel.OUTCOME_PROFILES[4])
  eq(tail.finalTier, 'S', 'P5 player unlocks Tier S')
  ok(tail.replaysForCredits <= 60, `P5 player needs a bounded amount of replaying (${tail.replaysForCredits})`)
  ok(tail.tiers[1].replaysForCredits >= 1, 'P5 needs one replay to reach driver level 2')

  // Reward tables: positions pay less than P1, tiers pay more than the tier below.
  const tiers: Array<'D' | 'C' | 'B' | 'A' | 'S'> = ['D', 'C', 'B', 'A', 'S']
  for (let i = 0; i < tiers.length; i++) {
    const rw = catalog.CAREER_REWARDS[tiers[i]]
    for (let p = 1; p < rw.positionCredits.length; p++) {
      ok(rw.positionCredits[p] < rw.positionCredits[p - 1], `${tiers[i]} position credits fall from P${p} to P${p + 1}`)
      ok(rw.championshipCredits[p] < rw.championshipCredits[p - 1], `${tiers[i]} championship credits fall from P${p} to P${p + 1}`)
    }
    ok(rw.raceCredits > 0 && rw.championshipCredits[0] > 0, `${tiers[i]} pays race and title credits`)
    if (i > 0) {
      const prev = catalog.CAREER_REWARDS[tiers[i - 1]]
      ok(rw.raceCredits > prev.raceCredits && rw.championshipCredits[0] > prev.championshipCredits[0], `${tiers[i]} pays more than ${tiers[i - 1]}`)
    }
  }
  ok(catalog.REPLAY_REWARD_MULTIPLIER === 0.5, 'replay multiplier is 50%')
  // A full first pass funds at least one expensive upgrade set at the end.
  let sUpgrade = 0
  for (const c of upgradesMod.UPGRADE_CATEGORIES) for (let l = 1; l <= upgradesMod.MAX_UPGRADE_LEVEL; l++) sUpgrade += upgradesMod.getUpgradeLevelCost(c.id, l, 'S')
  ok(dominant.credits - sovereignS.unlock.price >= 0, 'first pass leaves credits after an S flagship')
  ok(dominant.credits >= sUpgrade, `first-pass credits cover a full S upgrade set (${dominant.credits} >= ${sUpgrade})`)
  resetSave()
}

// ---------------------------------------------------- race distance progression

section('race distance progression')
resetSave()
{
  const allRounds = catalog.CAREER_CHAMPIONSHIPS.flatMap((c) => c.rounds.map((r) => ({ champ: c, round: r })))
  eq(allRounds.length, 37, 'career still has 37 rounds')
  eq(catalog.CAREER_CHAMPIONSHIPS.length, 13, 'career still has 13 championships')

  // Every round has a valid race type and sits inside the lap window of its type.
  // Feature is the standard race: its window is 8-12 laps, widened by the tier
  // window where the two overlap (D 6-7 and C 7-lap rounds are tier features).
  let typeOk = true
  let typeLapsOk = true
  for (const { champ, round } of allRounds) {
    const meta = catalog.CAREER_RACE_TYPES[round.raceType]
    if (!meta) {
      typeOk = false
      continue
    }
    if (round.raceType === 'feature') {
      const [tierLo, tierHi] = catalog.CAREER_TIER_LAPS[champ.tier]
      if (round.laps < Math.min(meta.minLaps, tierLo) || round.laps > Math.max(meta.maxLaps, tierHi)) typeLapsOk = false
    } else if (round.laps < meta.minLaps || round.laps > meta.maxLaps) typeLapsOk = false
  }
  ok(typeOk, 'every round has a valid race type')
  ok(
    typeLapsOk,
    'every round sits inside its race type lap window (Sprint 3-5, Endurance 15-25, Feature 8-12 or the tier window where it is lower)',
  )
  eq(catalog.CAREER_RACE_TYPES.sprint.maxLaps, 5, 'sprint window is 3-5 laps')
  eq(catalog.CAREER_RACE_TYPES.feature.minLaps, 8, 'feature starts at 8 laps')
  eq(catalog.CAREER_RACE_TYPES.feature.maxLaps, 12, 'feature ends at 12 laps')
  eq(catalog.CAREER_RACE_TYPES.endurance.minLaps, 15, 'endurance starts at 15 laps')
  eq(catalog.CAREER_RACE_TYPES.endurance.maxLaps, 25, 'endurance ends at 25 laps')

  // Feature rounds follow the tier window: D 5-7, C 7-9, B 9-12, A 12-15, S 15-20.
  const featureOk = allRounds
    .filter(({ round }) => round.raceType === 'feature')
    .every(({ champ, round }) => {
      const [lo, hi] = catalog.CAREER_TIER_LAPS[champ.tier]
      return round.laps >= lo && round.laps <= hi
    })
  ok(featureOk, 'every feature round follows its tier lap window')
  ok(allRounds.filter(({ round }) => round.raceType === 'feature').length >= 22, 'most rounds are feature races')
  ok(allRounds.some(({ round }) => round.raceType === 'sprint'), 'career uses sprint rounds')
  ok(allRounds.some(({ round }) => round.raceType === 'endurance'), 'career uses endurance rounds')

  // Variation: no tier has all rounds on the same lap count, and no two championships in a tier share a lap list.
  let varied = true
  for (const tier of catalog.CAREER_TIER_ORDER) {
    const champs = catalog.championshipsForTier(tier)
    const laps = champs.flatMap((c) => c.rounds.map((r) => r.laps))
    if (new Set(laps).size < 2) varied = false
    const sigs = champs.map((c) => c.rounds.map((r) => `${r.raceType}:${r.laps}`).join(','))
    if (new Set(sigs).size !== sigs.length) varied = false
  }
  ok(varied, 'tiers vary race distances and no two championships in a tier share a lap list')

  // Discipline structure.
  const gt = catalog.CAREER_CHAMPIONSHIPS.filter((c) => c.discipline === 'GT')
  const ow = catalog.CAREER_CHAMPIONSHIPS.filter((c) => c.discipline === 'OPEN WHEEL')
  const end = catalog.CAREER_CHAMPIONSHIPS.filter((c) => c.discipline === 'ENDURANCE')
  ok(gt.every((c) => c.rounds.every((r) => r.raceType === 'feature')), 'GT championships are all feature races')
  ok(ow.every((c) => c.rounds.some((r) => r.raceType === 'sprint')), 'every Open Wheel championship has a sprint round')
  ok(ow.every((c) => c.rounds.slice(1).every((r) => r.raceType === 'feature')), 'Open Wheel championships are otherwise feature races')
  ok(end.every((c) => c.rounds.every((r) => r.raceType === 'endurance')), 'Endurance championships are all endurance races')
  const endLaps = end.flatMap((c) => c.rounds.map((r) => r.laps))
  ok(endLaps.every((l) => l >= 15 && l <= 25), 'endurance rounds run 15-25 laps')
  eq(catalog.getEvent('s-end-r3')?.laps, 25, 'World 24 Final is 25 laps')
  eq(catalog.getEvent('s-end-r3')?.raceType, 'endurance', 'World 24 Final is an endurance race')
  ok((catalog.getEvent('s-gt-r3')?.laps ?? 0) >= 18, 'World GT finale is at least 18 laps')
  ok((catalog.getEvent('s-ow-r3')?.laps ?? 0) >= 18, 'World Open Wheel finale is at least 18 laps')
  ok(catalog.CAREER_CHAMPIONSHIPS.every((c) => c.rounds[0].raceType === 'sprint' || c.rounds[0].raceType === 'feature' || c.rounds[0].raceType === 'endurance'), 'every championship has a classified opening round')

  // Distance reward factor: mean 1.0 per tier, monotonic in laps, total per tier preserved.
  for (const tier of catalog.CAREER_TIER_ORDER) {
    const rounds = catalog.CAREER_CHAMPIONSHIPS.filter((c) => c.tier === tier).flatMap((c) => c.rounds)
    const meanFactor = rounds.reduce((s, r) => s + careerStore.raceDistanceFactor(tier, r.laps), 0) / rounds.length
    near(meanFactor, 1, 1e-9, `tier ${tier} distance factor averages 1.0`)
    const sorted = rounds.slice().sort((a, b) => a.laps - b.laps)
    const shortPay = careerStore.getPositionReward(tier, 1, sorted[0].laps)
    const longPay = careerStore.getPositionReward(tier, 1, sorted[sorted.length - 1].laps)
    ok(longPay.credits > shortPay.credits, `tier ${tier} longer race pays more credits (${longPay.credits} > ${shortPay.credits})`)
    ok(longPay.xp > shortPay.xp, `tier ${tier} longer race pays more XP (${longPay.xp} > ${shortPay.xp})`)
    const table = catalog.CAREER_REWARDS[tier]
    const oldTotal = rounds.length * (table.raceCredits + table.positionCredits[0])
    const newTotal = rounds.reduce((s, r) => s + careerStore.getPositionReward(tier, 1, r.laps).credits, 0)
    ok(Math.abs(newTotal - oldTotal) <= rounds.length, `tier ${tier} one-pass win credits stay level (${newTotal} vs ${oldTotal})`)
    const defaultPay = careerStore.getPositionReward(tier, 1)
    eq(defaultPay.credits, table.raceCredits + table.positionCredits[0], `tier ${tier} default reward equals the tier table`)
  }
  ok(careerStore.raceDistanceFactor('D', 5) < careerStore.raceDistanceFactor('D', 6), 'factor grows with laps')

  // Prep carries the race type and lap count; the recorded summary matches the distance factor.
  const r1 = catalog.getEvent('d-coastal-r1')!
  const prep = careerStore.prepareCareerRace(r1.id)
  ok(prep.ok && prep.config !== null, 'sprint opener can be entered')
  eq(prep.config?.raceType, 'sprint', 'race config carries the race type')
  eq(prep.config?.totalLaps, 5, 'race config carries the lap count')
  const rivals = [{ id: 'player', name: 'P', isPlayer: true, position: 3, bestLapMs: 30000, finishTimeMs: 152000, gapMs: 0, lapsCompleted: 5 }]
  for (const rv of catalog.RIVAL_PROFILES) {
    const pos = rv.id === catalog.RIVAL_PROFILES[0].id ? 1 : rv.id === catalog.RIVAL_PROFILES[1].id ? 2 : rv.id === catalog.RIVAL_PROFILES[2].id ? 4 : 5
    rivals.push({ id: rv.id, name: rv.name, isPlayer: false, position: pos, bestLapMs: 30100, finishTimeMs: 152000 + pos * 500, gapMs: pos * 500, lapsCompleted: 5 })
  }
  const creditsBefore = getSave().profile.credits
  const sum = careerStore.recordCareerRound({
    eventId: r1.id,
    vehicleId: getSave().garage.selectedVehicleId,
    position: 3,
    totalTimeMs: 152000,
    bestLapMs: 30000,
    clean: true,
    barrierContacts: 0,
    carContacts: 0,
    competitors: rivals,
  })
  eq(sum.raceType, 'sprint', 'round summary carries the race type')
  eq(sum.laps, 5, 'round summary carries the lap count')
  const tableD = catalog.CAREER_REWARDS.D
  eq(
    sum.credits.race,
    Math.round((tableD.raceCredits + tableD.positionCredits[2]) * careerStore.raceDistanceFactor('D', 5)),
    'sprint pays the distance-scaled race credits',
  )
  eq(
    sum.xp.race,
    Math.round((tableD.raceXp + tableD.positionXp[2]) * careerStore.raceDistanceFactor('D', 5)),
    'sprint pays the distance-scaled race XP',
  )
  eq(getSave().profile.credits, creditsBefore + sum.credits.total, 'distance-scaled credits added to the save')
  resetSave()
}

// ------------------------------------------------------- AI difficulty presets

section('AI difficulty presets')
{
  const ids: Array<'beginner' | 'normal' | 'hard' | 'expert'> = ['beginner', 'normal', 'hard', 'expert']
  const list = ids.map((id) => aiConfigMod.AI_DIFFICULTIES[id])
  // Every pace limit rises with the difficulty level, and the single pace
  // factor stays in the same order.
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1]
    const b = list[i]
    ok(b.corner > a.corner && b.brake > a.brake && b.top > a.top && b.exit > a.exit && b.look > a.look, `${b.id} has higher corner, brake, top, exit and look than ${a.id}`)
    ok(b.consistency > a.consistency && b.launch > a.launch && b.mistakes < a.mistakes, `${b.id} is steadier, launches better and makes fewer mistakes than ${a.id}`)
    ok(aiConfigMod.AI_PACE[b.id] > aiConfigMod.AI_PACE[a.id], `AI_PACE rises from ${a.id} to ${b.id}`)
  }
  for (const d of list) {
    // Corner and brake limits are the pace factor squared (times the top cap),
    // so lap-time steps stay even across fast and technical circuits.
    near(d.corner, 0.975 * d.top * d.top, 0.002, `${d.id} corner limit derives from its pace`)
    near(d.brake, d.corner, 0.0001, `${d.id} brake limit equals its corner limit`)
    ok(d.corner > 0.6 && d.corner <= 1 && d.top > 0.8 && d.top <= 1, `${d.id} limits stay in range`)
  }
  ok(Math.abs(list[3].corner - 0.975) < 1e-9 && list[3].top === 1, 'Expert stays at the old limit values')
  ok(list.every((d) => d.wetAdapt === 1), 'every level adapts to a wet track by the same amount')
  // Wet limits still fall with the same pace step, so rain keeps the level order.
  for (const d of list) {
    near(d.corner * (1 - 0.35 * 1.32 * d.wetAdapt), 0.975 * d.top * d.top * (1 - 0.35 * 1.32), 0.002, `${d.id} wet corner limit keeps its pace scaling`)
  }
  // The Career overlay replaces the pace baseline, so preset pace changes do
  // not alter championship AI.
  const careerAi = careerAiMod.buildCareerAIProfiles({ grip: 0.8, brake: 0.8, pace: 0.9, consistency: 0.7, aggression: 0.5, defend: 0.5, nitro: 0.5 } as never)
  ok(careerAi.length === 4 && careerAi.every((p) => p.career?.corner === 0.8 && p.career?.top === 0.9), 'Career rivals still use the championship overlay')
}

// ---------------------------------------------- Season 1 online features

section('Season 1 online: catalogue sync')
const validateMod = await import('../online/validate')
const onlineCatalog = await import('../online/catalog')
const trackMetaMod = await import('../online/trackMeta')
const onlineClient = await import('../game/timetrial/online')
const trackMod = await import('../game/trackData')
const ghostTrackMod = await import('../game/timetrial/ghostTrack')
{
  eq(onlineCatalog.ONLINE_CIRCUITS.length, circuitsMod.CIRCUITS.length, 'online catalogue lists every circuit')
  for (const c of circuitsMod.CIRCUITS) {
    const oc = onlineCatalog.getOnlineCircuit(c.id)
    ok(!!oc, `online catalogue has circuit ${c.id}`)
    if (!oc) continue
    eq(oc.name, c.name, `${c.id} name matches`)
    eq(oc.layoutId, c.layoutId, `${c.id} layout matches`)
    const live = trackMod.getTrackData(c.layoutId)
    near(oc.lengthM, Math.round(live.totalLength * 100) / 100, 0.011, `${c.id} length matches live track data`)
    eq(oc.count, live.count, `${c.id} sample count matches`)
    near(oc.halfWidth, live.halfWidth, 0.001, `${c.id} half width matches`)
    near(oc.minX, live.bounds.min.x, 0.06, `${c.id} minX matches`)
    near(oc.maxX, live.bounds.max.x, 0.06, `${c.id} maxX matches`)
    near(oc.minZ, live.bounds.min.y, 0.06, `${c.id} minZ matches`)
    near(oc.maxZ, live.bounds.max.y, 0.06, `${c.id} maxZ matches`)
    const meta = trackMetaMod.TRACK_META[c.layoutId]
    ok(!!meta && meta.id === c.layoutId, `${c.id} track meta exists`)
  }
  eq(onlineCatalog.ONLINE_VEHICLES.length, defsMod.VEHICLE_DEFINITIONS.length, 'online catalogue lists every vehicle')
  for (const v of defsMod.VEHICLE_DEFINITIONS) {
    const ov = onlineCatalog.getOnlineVehicle(v.id)
    ok(!!ov, `online catalogue has vehicle ${v.id}`)
    if (!ov) continue
    eq(ov.name, v.name, `${v.id} name matches`)
    eq(ov.tier, v.tier, `${v.id} tier matches`)
    eq(ov.discipline, v.discipline, `${v.id} class matches`)
  }
  eq(onlineCatalog.MAX_TUNE_POINTS, upgradesMod.UPGRADE_CATEGORY_IDS.length * upgradesMod.MAX_UPGRADE_LEVEL, 'max tune points match upgrade data')
}

section('Season 1 online: submission validation')
{
  // Build a legal ghost that follows the real circuit centreline at a given speed.
  const makeGhost = (circuitId: string, speedMs: number, sampleMs = 50) => {
    const circuit = circuitsMod.getCircuit(circuitId)!
    const data = trackMod.getTrackData(circuit.layoutId)
    const lapMs = Math.round((data.totalLength / speedMs) * 1000)
    const frames: number[] = []
    for (let t = 0; t <= lapMs; t += sampleMs) {
      const progress = Math.min(data.count, (speedMs * (t / 1000) * data.count) / data.totalLength)
      const i0 = Math.floor(progress) % data.count
      const i1 = (i0 + 1) % data.count
      const frac = progress - Math.floor(progress)
      const a0 = data.points[i0]
      const a1 = data.points[i1]
      const px = a0.x + (a1.x - a0.x) * frac
      const pz = a0.z + (a1.z - a0.z) * frac
      const idx = Math.round(progress) % data.count
      frames.push(Math.round(t), Math.round(px * 100), 20, Math.round(pz * 100), Math.round(data.yawAt(idx) * 1000), idx)
    }
    return { lapMs, ghost: { v: 1, durationMs: lapMs, sampleMs, frames } }
  }
  const payload = (circuitId: string, vehicleId: string, lapMs: number, ghost: unknown, sectors?: number[]) => ({
    circuitId,
    vehicleId,
    lapMs,
    sectors: sectors ?? [Math.round(lapMs / 3), Math.round(lapMs / 3), lapMs - 2 * Math.round(lapMs / 3)],
    tune: 4,
    ghost,
  })

  const good = makeGhost('coastal', 40)
  const v1 = validateMod.validateSubmission(payload('coastal', 'apex-gp', good.lapMs, good.ghost))
  ok(v1.ok, 'valid lap and ghost pass validation')
  if (v1.ok) {
    eq(v1.status, 'verified', 'valid lap is verified')
    eq(v1.flags.length, 0, 'valid lap has no flags')
    eq(v1.submission.tier, 'S', 'server derives tier from the vehicle catalogue')
    eq(v1.submission.discipline, 'OPEN WHEEL', 'server derives class from the vehicle catalogue')
    eq(v1.submission.tune, 4, 'valid tune is kept')
  }
  // Flagged, not rejected: same circuit driven faster than a real car can average.
  const fast = makeGhost('coastal', 84)
  const vFast = validateMod.validateSubmission(payload('coastal', 'apex-gp', fast.lapMs, fast.ghost))
  ok(vFast.ok, 'implausibly fast but well-formed lap is stored')
  if (vFast.ok) {
    eq(vFast.status, 'flagged', 'implausibly fast lap is flagged')
    ok(vFast.flags.includes('IMPLAUSIBLE_PACE'), 'implausible pace flag is set')
  }

  const rej = (raw: unknown, code: string, label: string): void => {
    const v = validateMod.validateSubmission(raw)
    ok(!v.ok, `${label}: rejected`)
    if (!v.ok) eq(v.code, code, `${label}: expected ${code}`)
  }
  rej(null, 'INVALID_BODY', 'null body')
  rej('lap', 'INVALID_BODY', 'string body')
  rej(payload('atlantis', 'apex-gp', good.lapMs, good.ghost), 'INVALID_CIRCUIT', 'unknown circuit')
  rej(payload('coastal', 'rocket-99', good.lapMs, good.ghost), 'INVALID_VEHICLE', 'unknown vehicle')
  rej(payload('coastal', 'apex-gp', 5000, good.ghost, [1666, 1667, 1667]), 'IMPOSSIBLE_TIME', 'impossible lap time')
  rej(payload('coastal', 'apex-gp', 999999, good.ghost), 'INVALID_LAP_TIME', 'lap time above the maximum')
  rej(payload('coastal', 'apex-gp', 40000.5, good.ghost), 'INVALID_LAP_TIME', 'non-integer lap time')
  rej(payload('coastal', 'apex-gp', good.lapMs, good.ghost, [1000, 1000, 5000]), 'INVALID_SECTORS', 'sectors do not add up')
  rej(payload('coastal', 'apex-gp', good.lapMs, { ...good.ghost, frames: good.ghost.frames.slice(0, 100) }), 'MALFORMED_GHOST', 'ghost frame count not a multiple of 6')
  rej(payload('coastal', 'apex-gp', good.lapMs, { ...good.ghost, frames: good.ghost.frames.map((v, i) => (i === 7 ? 'x' : v)) }), 'MALFORMED_GHOST', 'ghost with text inside frames')
  rej(payload('coastal', 'apex-gp', good.lapMs, { ...good.ghost, v: 2 }), 'MALFORMED_GHOST', 'wrong ghost version')
  rej(payload('coastal', 'apex-gp', good.lapMs, null), 'MALFORMED_GHOST', 'missing ghost')
  rej(payload('coastal', 'apex-gp', good.lapMs, { ...good.ghost, durationMs: good.lapMs + 5000 }), 'MALFORMED_GHOST', 'ghost duration does not match lap')
  const farGhost = { ...good.ghost, frames: good.ghost.frames.map((v, i) => (i % 6 === 1 ? v + 300000 : v)) }
  rej(payload('coastal', 'apex-gp', good.lapMs, farGhost), 'GHOST_OUT_OF_BOUNDS', 'ghost far outside the circuit')
  const jumpGhost = { ...good.ghost, frames: good.ghost.frames.slice() }
  for (let i = 0; i < 12; i++) jumpGhost.frames[i * 6 + 1] += i % 2 === 0 ? 0 : 11000
  rej(payload('coastal', 'apex-gp', good.lapMs, jumpGhost), 'IMPOSSIBLE_SPEED', 'ghost jumping at impossible speed')
  // A ghost that only covers part of the lap: either rejected (too short) or flagged.
  const cut = makeGhost('coastal', 40)
  const cutCount = Math.floor((cut.ghost.frames.length / 6) * 0.5) * 6
  const cutFrames = cut.ghost.frames.slice(0, cutCount)
  const cutLap = cutFrames[cutFrames.length - 6]
  rej(payload('coastal', 'apex-gp', cutLap, { ...cut.ghost, durationMs: cutLap, frames: cutFrames }), 'GHOST_PATH_TOO_SHORT', 'ghost stops early')

  // Name cleaner
  eq(validateMod.sanitizePlayerName('  ALEX_07  '), 'ALEX 07', 'names are trimmed and underscores become spaces')
  eq(validateMod.sanitizePlayerName('<script>x</script>'), 'scriptxscript', 'names drop unsafe characters')
  eq(validateMod.sanitizePlayerName('a'), null, 'too short name is refused')
  eq(validateMod.sanitizePlayerName('ABCDEFGHIJKLMNOPQRSTUV'), 'ABCDEFGHIJKLMNOP', 'long names are cut to 16')
  ok(validateMod.submissionReasonText('IMPOSSIBLE_TIME').length > 10, 'rejection reasons have readable text')
}

section('Season 1 online: rival ghost pace and timing')
{
  const n = 760
  const frames: number[] = []
  for (let i = 0; i <= 40; i++) {
    frames.push(i * 1000, i * 10, 0, i * 5, 0, Math.round((i / 40) * (n - 1)))
  }
  const rivalLap = { v: 1 as const, durationMs: 40000, sampleMs: 50, frames }
  const pace = ghostTrackMod.buildGhostTrack(rivalLap, n)!
  const base = {
    personalBestMs: 40000,
    pbSectorCumMs: [13000, 26000, 40000] as [number, number, number],
    sectorBestMs: [null, null, null] as [null, null, null],
    ghost: null,
  }
  const rival = { recordId: 7, circuitId: 'coastal', vehicleId: 'apex-gp', vehicleName: 'APEX GP', playerName: 'ALEX', lapMs: 38000, sectors: [12000, 25000, 38000] as [number, number, number], date: 1 }
  eq(ttRecords.applyRivalPace(base, null, rivalLap, n), base, 'no rival keeps the plain reference')
  const raceRef = ttRecords.applyRivalPace(base, rival, rivalLap, n)
  ok(!!raceRef.paceGhost, 'rival ghost is attached to the session reference')
  eq(raceRef.personalBestMs, 40000, 'rival pace leaves the personal best unchanged')
  eq(raceRef.pbSectorCumMs?.[0], 13000, 'rival pace leaves PB sector splits unchanged')
  const { TimeTrialTiming } = timingMod
  const timing = new TimeTrialTiming({ trackCount: n, trackLengthM: 1293, totalLaps: 1, reference: raceRef })
  timing.begin(0)
  let liveDeltaAt300: number | null = null
  for (let i = 1; i <= 758; i++) {
    timing.update(i, (i / n) * 38000, 100)
    if (i === 300) liveDeltaAt300 = timing.liveDeltaMs(15000, 300)
  }
  const ev = timing.drainEvents()
  const sector1 = ev.find((e) => e.type === 'sector' && e.sector === 1)
  ok(!!sector1 && sector1.type === 'sector', 'sector 1 event fired')
  if (sector1 && sector1.type === 'sector') {
    eq(sector1.deltaMs, sector1.splitMs - 12000, 'sector delta is measured to the rival split')
    eq(sector1.valid, true, 'sector 1 is valid')
  }
  eq(timing.deltaLabel, 'GAP TO ALEX', 'delta label names the rival')
  const expectedLive = Math.round(15000 - ghostTrackMod.ghostTimeAtProgress(pace, 300)!)
  eq(liveDeltaAt300, expectedLive, 'live gap follows the rival ghost progress')
  // Finish a lap slower than the rival but faster than the personal best.
  timing.update(2, 39000, 100)
  const lapEv = timing.drainEvents().find((e) => e.type === 'lap')
  ok(!!lapEv && lapEv.type === 'lap', 'lap event fired')
  if (lapEv && lapEv.type === 'lap') {
    eq(lapEv.lap.valid, true, 'lap is valid')
    eq(lapEv.lap.isPersonalBest, true, 'personal best is still judged against the local PB')
  }
  const plain = new TimeTrialTiming({ trackCount: n, trackLengthM: 1293, totalLaps: 1, reference: { ...base, sectorBestMs: [null, null, null] } })
  eq(plain.deltaLabel, 'GAP TO PB', 'without a rival the label says PB')
  eq(onlineClient.getVehicleTunePoints('kestrel-07'), 0, 'stock car has zero tune points')
}

section('Season 1 online: rival selection and pending launch')
{
  resetSave()
  const circuit = circuitsMod.getCircuit('coastal')!
  const rival = { recordId: 42, circuitId: 'coastal', vehicleId: 'apex-gp', vehicleName: 'APEX GP', playerName: 'ALEX', lapMs: 38400, sectors: [12000, 25000, 38400] as [number, number, number], date: 123 }
  onlineClient.setRivalSelection(rival)
  eq(onlineClient.getRivalSelection('coastal')?.recordId, 42, 'rival selection is stored per circuit')
  eq(onlineClient.getRivalSelection('neon'), null, 'other circuits have no rival')
  eq(ttRecords.sanitizeRival({ ...rival, circuitId: 'neon' }, 'coastal'), null, 'rival for another circuit is refused')
  eq(ttRecords.sanitizeRival({ ...rival, recordId: -1 }, 'coastal'), null, 'negative rival id is refused')
  eq(ttRecords.sanitizeRival({ ...rival, vehicleId: 'nope' }, 'coastal'), null, 'unknown rival vehicle is refused')
  const prep = ttRecords.prepareTimeTrialRace(circuit.id, 'kestrel-07')
  ok(prep.ok && prep.config?.rival?.recordId === 42, 'race launch includes the selected rival')
  if (prep.config) {
    ttRecords.storePendingTimeTrialLaunch(prep.config)
    const pending = ttRecords.readPendingTimeTrialLaunch()
    eq(pending?.rival?.recordId, 42, 'retry launch keeps the rival')
    ttRecords.clearPendingTimeTrialLaunch()
  }
  onlineClient.clearRivalSelection('coastal')
  eq(onlineClient.getRivalSelection('coastal'), null, 'rival can be cleared')
  eq(ttRecords.prepareTimeTrialRace(circuit.id, 'kestrel-07').config?.rival, null, 'no rival after clearing')
}

section('Season 1 online: client caching and offline fallback')
{
  resetSave()
  onlineClient.clearOnlineIdentity()
  onlineClient.clearGhostCache()
  window.localStorage.clear()
  const originalFetch = globalThis.fetch
  let calls = 0
  const board = {
    scope: 'circuit',
    circuitId: 'coastal',
    filter: { discipline: '', tier: '', vehicleId: '' },
    total: 1,
    entries: [{ recordId: 9, rank: 1, playerName: 'ALEX', lapMs: 38930, sectors: [12000, 25000, 38930], vehicleId: 'apex-gp', vehicleName: 'APEX GP', vehicleTier: 'S', vehicleDiscipline: 'OPEN WHEEL', tune: 0, date: 1, ghostAvailable: true }],
    worldRecord: { recordId: 9, playerName: 'ALEX', lapMs: 38930, vehicleId: 'apex-gp', vehicleName: 'APEX GP', vehicleTier: 'S', vehicleDiscipline: 'OPEN WHEEL', date: 1 },
    worldRecords: { coastal: { recordId: 9, playerName: 'ALEX', lapMs: 38930, vehicleId: 'apex-gp', vehicleName: 'APEX GP', vehicleTier: 'S', vehicleDiscipline: 'OPEN WHEEL', date: 1 } },
    personal: null,
    personalBest: null,
    updatedAt: Date.now(),
  }
  globalThis.fetch = (async () => {
    calls += 1
    return new Response(JSON.stringify(board), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  const first = await onlineClient.fetchLeaderboard({ circuitId: 'coastal' }, null)
  eq(first.data.entries[0]?.lapMs, 38930, 'leaderboard response is read')
  eq(first.stale, false, 'fresh response is not stale')
  eq(onlineClient.getCachedWorldRecords().coastal?.lapMs, 38930, 'world record is remembered from the response')
  const second = await onlineClient.fetchLeaderboard({ circuitId: 'coastal' }, null)
  eq(second.data.entries.length, 1, 'second call uses cached data')
  eq(calls, 1, 'fresh cache prevents a second request')
  // Network failure: stale cache is returned instead of an error.
  window.localStorage.setItem('apex-rush.tt.lb.v1.coastal||||', JSON.stringify({ at: Date.now() - 120000, data: board }))
  globalThis.fetch = (async () => {
    throw new Error('offline')
  }) as typeof fetch
  const stale = await onlineClient.fetchLeaderboard({ circuitId: 'coastal' }, null)
  eq(stale.stale, true, 'expired cache is returned as stale when offline')
  eq(stale.data.entries[0]?.playerName, 'ALEX', 'stale cache still shows the last board')
  // No cache at all: a clear offline error.
  let offlineCode = ''
  try {
    await onlineClient.fetchLeaderboard({ circuitId: 'neon' }, null)
  } catch (err) {
    offlineCode = err instanceof onlineClient.OnlineError ? err.code : 'OTHER'
  }
  eq(offlineCode, 'OFFLINE', 'uncached board offline gives the OFFLINE code')
  // A global same-origin failure must never throw from submitLap.
  const sub = await onlineClient.submitLap(
    { circuitId: 'coastal', vehicleId: 'kestrel-07', lapMs: 40000, sectors: [13000, 13000, 14000], ghost: { v: 1, durationMs: 40000, sampleMs: 50, frames: [0, 0, 0, 0, 0, 0, 40000, 10, 0, 10, 0, 1] } },
    'DRIVER 07',
  )
  eq(sub.accepted, false, 'offline submission is not accepted')
  eq(sub.code, 'OFFLINE', 'offline submission reports OFFLINE')
  eq(onlineClient.submissionStatusText(sub).label, 'OFFLINE', 'offline status text is clear')
  eq(onlineClient.validateGhostPayload({ v: 1, durationMs: 1000, sampleMs: 50, frames: [0, 1] }), null, 'too-short ghost payload is refused')
  ok(onlineClient.validateGhostPayload({ v: 1, durationMs: 40000, sampleMs: 50, frames: [0, 0, 0, 0, 0, 0, 40000, 10, 0, 10, 0, 1] }) !== null, 'valid ghost payload is accepted')
  eq(onlineClient.formatRecordDate(Date.UTC(2026, 11, 25)), '25 DEC 2026', 'record dates are formatted in UTC')
  globalThis.fetch = originalFetch
  window.localStorage.clear()
  onlineClient.clearOnlineIdentity()
  resetSave()
}

section('Season 1 online: favourite rival ghosts')
{
  resetSave()
  onlineClient.clearFavouriteRivals()
  onlineClient.clearRivalSelection('coastal')
  const mk = (recordId: number, circuitId: string, playerName = 'ALEX') => ({
    recordId,
    circuitId,
    vehicleId: 'apex-gp',
    vehicleName: 'APEX GP',
    playerName,
    lapMs: 38000 + recordId,
    sectors: [12000, 25000, 38000 + recordId] as [number, number, number],
    date: 123,
  })
  eq(onlineClient.getFavouriteRivals('coastal').length, 0, 'no favourites at start')
  eq(onlineClient.addFavouriteRival(mk(7, 'coastal')), true, 'favourite rival is saved')
  eq(onlineClient.addFavouriteRival(mk(3, 'coastal', 'MILA')), true, 'second favourite is saved')
  eq(onlineClient.addFavouriteRival(mk(5, 'neon')), true, 'favourite is stored per circuit')
  const coastalFavs = onlineClient.getFavouriteRivals('coastal')
  eq(coastalFavs.length, 2, 'two favourites on coastal')
  eq(coastalFavs[0].recordId, 3, 'newest favourite is first')
  eq(onlineClient.getFavouriteRivals('neon').length, 1, 'neon has its own favourites')
  ok(onlineClient.isFavouriteRival('coastal', 7) && !onlineClient.isFavouriteRival('neon', 7), 'favourite lookup is per circuit')
  eq(onlineClient.addFavouriteRival(mk(7, 'coastal')), true, 'saving the same rival again is accepted')
  eq(onlineClient.getFavouriteRivals('coastal').length, 2, 'saving the same rival again does not duplicate it')
  eq(onlineClient.addFavouriteRival({ ...mk(9, 'coastal'), sectors: [1, 2] as unknown as [number, number, number] }), false, 'invalid sector split is refused')
  eq(onlineClient.addFavouriteRival({ ...mk(9, 'coastal'), lapMs: -5 }), false, 'invalid lap time is refused')
  eq(onlineClient.addFavouriteRival({ ...mk(9, 'coastal'), playerName: 7 as unknown as string }), false, 'invalid driver name is refused')
  eq(onlineClient.addFavouriteRival({ ...mk(9, 'coastal'), recordId: NaN }), false, 'non-finite record id is refused')
  // Capacity: 8 per circuit.
  for (let id = 100; id < 106; id++) onlineClient.addFavouriteRival(mk(id, 'desert'))
  eq(onlineClient.getFavouriteRivals('desert').length, 6, 'six favourites stored on desert')
  eq(onlineClient.addFavouriteRival(mk(106, 'desert')), true, 'seventh favourite fits')
  eq(onlineClient.addFavouriteRival(mk(107, 'desert')), true, 'eighth favourite fits')
  eq(onlineClient.getFavouriteRivals('desert').length, 8, 'favourite list holds eight')
  eq(onlineClient.addFavouriteRival(mk(108, 'desert')), false, 'ninth favourite is refused')
  eq(onlineClient.getFavouriteRivals('desert').length, 8, 'favourite list stays at eight')
  // The active rival is separate from favourites.
  onlineClient.setRivalSelection(mk(7, 'coastal'))
  eq(onlineClient.getRivalSelection('coastal')?.recordId, 7, 'favourite can be set as the active rival')
  eq(onlineClient.isFavouriteRival('coastal', 7), true, 'setting a rival keeps it in favourites')
  onlineClient.clearRivalSelection('coastal')
  eq(onlineClient.getFavouriteRivals('coastal').length, 2, 'clearing the rival keeps favourites')
  onlineClient.removeFavouriteRival('coastal', 7)
  eq(onlineClient.isFavouriteRival('coastal', 7), false, 'favourite can be removed')
  eq(onlineClient.getFavouriteRivals('coastal').length, 1, 'one favourite left on coastal')
  onlineClient.removeFavouriteRival('coastal', 9999)
  eq(onlineClient.getFavouriteRivals('coastal').length, 1, 'removing an unknown favourite does nothing')
  const stored = JSON.parse(window.localStorage.getItem('apex-rush.tt.favourites.v1') ?? '{}') as Record<string, unknown[]>
  ok(Array.isArray(stored.coastal) && stored.coastal.length === 1, 'favourites are stored in local storage')
  ok(Array.isArray(stored.desert) && stored.desert.length === 8, 'all saved favourites persist')
  // Corrupt storage is ignored safely.
  window.localStorage.setItem('apex-rush.tt.favourites.v1', '{"coastal":[{"recordId":"x"},null],"neon":"junk"}')
  eq(onlineClient.getFavouriteRivals('coastal').length, 0, 'corrupt favourite entries are dropped')
  eq(onlineClient.getFavouriteRivals('neon').length, 0, 'corrupt favourite list is ignored')
  onlineClient.clearFavouriteRivals()
  eq(onlineClient.getFavouriteRivals('desert').length, 0, 'all favourites can be cleared')
}

section('Season 1 online: favourite ghosts work offline from the cache')
{
  onlineClient.clearGhostCache()
  const payload = { v: 1, durationMs: 40000, sampleMs: 50, frames: [0, 0, 0, 0, 0, 0, 40000, 10, 0, 10, 0, 1] }
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
  for (let id = 1; id <= 8; id++) await onlineClient.downloadGhost(id)
  let allCached = true
  for (let id = 1; id <= 8; id++) if (!onlineClient.getCachedGhost(id)) allCached = false
  ok(allCached, 'eight downloaded ghosts stay cached for offline racing')
  await onlineClient.downloadGhost(9)
  eq(onlineClient.getCachedGhost(1), null, 'ninth download evicts the oldest cached ghost')
  ok(!!onlineClient.getCachedGhost(9), 'newest ghost is cached')
  // Offline: a cached favourite ghost is usable with no network.
  globalThis.fetch = (async () => {
    throw new Error('offline')
  }) as typeof fetch
  const offlineGhost = await onlineClient.downloadGhost(8)
  eq(offlineGhost.frames.length, 12, 'cached favourite ghost is returned while offline')
  let code = ''
  try {
    await onlineClient.downloadGhost(1)
  } catch (err) {
    code = err instanceof onlineClient.OnlineError ? err.code : 'OTHER'
  }
  eq(code, 'OFFLINE', 'uncached ghost offline gives a clear OFFLINE error')
  globalThis.fetch = originalFetch
  onlineClient.clearGhostCache()
}

section('Season 1 online: season schedule architecture')
{
  const season = await import('../online/season')
  const def = season.SEASON_1
  eq(def.id, 'season-1', 'season id is set')
  eq(def.weeks.length, 10, 'season 1 has ten weeks')
  ok(def.weeks.every((w) => season.isOnlineCircuitId(w.circuitId)), 'every week features a real circuit')
  const featured = def.weeks.map((w) => w.circuitId)
  ok(catalog !== null && ['coastal', 'neon', 'desert', 'mountain', 'tropical'].every((id) => featured.filter((c) => c === id).length === 2), 'every circuit is featured twice')
  ok(def.weeks.every((w, i) => i === 0 || w.circuitId !== def.weeks[i - 1].circuitId), 'no circuit is featured two weeks in a row')
  ok(def.weeks.every((w) => w.title.length > 2 && w.challenge.label.length > 2), 'every week has a title and a challenge label')
  const challengeOk = def.weeks.every((w) => {
    if (w.challenge.kind === 'class') return !!w.challenge.discipline && (careerAiMod !== null) && ['GT', 'OPEN WHEEL', 'ENDURANCE'].includes(w.challenge.discipline)
    if (w.challenge.kind === 'tier') return !!w.challenge.tier && ['D', 'C', 'B', 'A', 'S'].includes(w.challenge.tier)
    return w.challenge.kind === 'all'
  })
  ok(challengeOk, 'every weekly challenge is a valid class, tier or open challenge')
  ok(def.weeks.some((w) => w.challenge.kind === 'class') && def.weeks.some((w) => w.challenge.kind === 'tier') && def.weeks.some((w) => w.challenge.kind === 'all'), 'season rotates class, tier and open challenges')
  eq(season.weekIndexAt(def, def.startAt), 0, 'week 0 starts at the season start')
  eq(season.weekIndexAt(def, def.startAt + def.weekMs - 1), 0, 'week 1 runs until the next week starts')
  eq(season.weekIndexAt(def, def.startAt + def.weekMs), 1, 'week 2 starts one week later')
  eq(new Date(def.startAt).getUTCDay(), 1, 'season starts on a Monday (UTC)')
  ok(def.weeks.every((_, i) => { const w = season.seasonWeekInfo(def, i); return new Date(w.startsAt).getUTCDay() === 1 && w.endsAt - w.startsAt === def.weekMs }), 'every week starts on Monday UTC and lasts a week')
  const before = season.getSeasonStatus(def.startAt - 1)
  eq(before.phase, 'upcoming', 'phase before the start is upcoming')
  eq(before.week, 0, 'no current week before the start')
  eq(before.current, null, 'no current week info before the start')
  eq(before.next?.week, 1, 'week 1 is shown as the next week before the start')
  ok(before.next?.circuitId === def.weeks[0].circuitId && before.next?.challenge.label === def.weeks[0].challenge.label, 'next week carries the week 1 circuit and challenge')
  const w1 = season.getSeasonStatus(def.startAt)
  eq(w1.phase, 'active', 'phase at the start is active')
  eq(w1.week, 1, 'week 1 is active at the start')
  eq(w1.current?.circuitId, def.weeks[0].circuitId, 'current week uses the week 1 circuit')
  eq(w1.next?.week, 2, 'next week is week 2')
  eq(w1.totalWeeks, 10, 'status reports the number of weeks')
  const w6 = season.getSeasonStatus(def.startAt + 5 * def.weekMs + 123456)
  eq(w6.week, 6, 'week 6 is active five weeks in')
  eq(w6.current?.title, def.weeks[5].title, 'current week title matches the schedule')
  const last = season.getSeasonStatus(def.startAt + 10 * def.weekMs - 1)
  eq(last.week, 10, 'week 10 is the last active week')
  eq(last.next, null, 'there is no next week after week 10')
  const end = season.getSeasonStatus(def.startAt + 10 * def.weekMs)
  eq(end.phase, 'finished', 'phase after the last week is finished')
  eq(end.current, null, 'no current week after the end')
  eq(end.week, 10, 'finished season reports the last week number')
  eq(season.getSeasonStatus(NaN).phase, 'upcoming', 'invalid time falls back safely')
  eq(JSON.stringify(season.challengeFilters({ kind: 'class', discipline: 'GT', label: 'x' })), JSON.stringify({ discipline: 'GT', tier: '' }), 'class challenge maps to the class filter')
  eq(JSON.stringify(season.challengeFilters({ kind: 'tier', tier: 'B', label: 'x' })), JSON.stringify({ discipline: '', tier: 'B' }), 'tier challenge maps to the tier filter')
  eq(JSON.stringify(season.challengeFilters({ kind: 'all', label: 'x' })), JSON.stringify({ discipline: '', tier: '' }), 'open week maps to no filter')
  eq(JSON.stringify(season.challengeFilters({ kind: 'class', discipline: 'BOGUS', label: 'x' })), JSON.stringify({ discipline: '', tier: '' }), 'unknown class is ignored')
  // Every scheduled challenge can be opened as a leaderboard query.
  let queryOk = true
  for (const w of def.weeks) {
    const f = season.challengeFilters(w.challenge)
    const p = new URLSearchParams({ circuit: w.circuitId })
    if (f.discipline) p.set('class', f.discipline)
    if (f.tier) p.set('tier', f.tier)
    if (!p.get('circuit')) queryOk = false
  }
  ok(queryOk, 'every week produces a valid leaderboard query')
}

// ---------------------------------------------------------- benchmark targets

section('time trial benchmark targets')
{
  const bench = await import('../game/timetrial/benchmarks')
  const circuitsMod = await import('../game/timetrial/circuits')
  for (const c of circuitsMod.CIRCUITS) {
    const levels = bench.getBenchmarkLevels(c.id)
    ok(!!levels && levels.length === 6, `${c.id}: six benchmark targets`)
    if (!levels) continue
    eq(levels.map((l: { id: string }) => l.id).join(','), 'bronze,silver,gold,trackmaster,champion,wr', `${c.id}: target order`)
    let ordered = true
    for (let i = 1; i < levels.length; i++) if (levels[i].timeMs >= levels[i - 1].timeMs) ordered = false
    ok(ordered, `${c.id}: every target is faster than the one before`)
    eq(levels[3].label, 'TRACKMASTER', `${c.id}: trackmaster label`)
    eq(levels[3].color, '#35e07a', `${c.id}: trackmaster is green`)
    eq(levels[5].holder, 'APEX AI', `${c.id}: benchmark WR holder is APEX AI`)
    eq(bench.benchmarkForLap(c.id, levels[2].timeMs).level?.id, 'gold', `${c.id}: gold time earns GOLD`)
    eq(bench.benchmarkForLap(c.id, levels[3].timeMs - 10).level?.id, 'trackmaster', `${c.id}: faster than gold earns TRACKMASTER`)
    eq(bench.benchmarkForLap(c.id, levels[5].timeMs).level?.id, 'wr', `${c.id}: benchmark WR time earns WR`)
    eq(bench.benchmarkForLap(c.id, levels[5].timeMs).next, null, `${c.id}: WR is the top target`)
    const slow = bench.benchmarkForLap(c.id, levels[0].timeMs + 5000)
    ok(slow.level === null && slow.next?.id === 'bronze' && slow.gapMs === 5000, `${c.id}: slower than bronze shows gap`)
    const online = bench.getBenchmarkLevels(c.id, { lapMs: levels[5].timeMs - 1000, playerName: 'REAL DRIVER' })
    ok(online?.[5].timeMs === levels[5].timeMs - 1000 && online?.[5].holder === 'REAL DRIVER' && online?.[5].onlineWr === true, `${c.id}: faster online WR replaces the WR target`)
    const slowOnline = bench.getBenchmarkLevels(c.id, { lapMs: levels[4].timeMs, playerName: 'REAL DRIVER' })
    ok(slowOnline?.[5].timeMs === levels[5].timeMs && slowOnline?.[5].holder === 'APEX AI', `${c.id}: slower online WR keeps the benchmark WR target`)
    const strip = bench.benchmarkStripHtml(c.id, { lapMs: levels[2].timeMs })
    ok(strip.includes('TRACKMASTER') && strip.includes('APEX AI') && strip.includes('data-bench-level="wr"') && strip.includes('data-medal-earned="gold"'), `${c.id}: benchmark strip shows targets and earned medal`)
  }
  eq(bench.getBenchmarkLevels('bogus-circuit'), null, 'unknown circuit has no benchmark')

  // APEX AI benchmark ghost: a raceable ghost that matches the WR target.
  const aiGhostMod = await import('../game/timetrial/aiGhost')
  const ghostTrackMod = await import('../game/timetrial/ghostTrack')
  const trackDataMod = await import('../game/trackData')
  for (const c of circuitsMod.CIRCUITS) {
    const ai = aiGhostMod.getAiGhost(c.id)
    const wr = bench.getBenchmarkWrMs(c.id)
    ok(!!ai && wr !== null, `${c.id}: APEX AI ghost exists`)
    if (!ai || wr === null) continue
    const track = trackDataMod.getTrackData(c.layoutId)
    const decoded = ghostTrackMod.buildGhostTrack(ai.lap, track.count)
    eq(ai.lapMs, wr, `${c.id}: AI ghost time equals the benchmark WR target`)
    eq(ai.lap.durationMs, wr, `${c.id}: AI ghost duration equals the WR target`)
    ok(!!decoded && decoded.durationMs === wr, `${c.id}: AI ghost decodes to the WR duration`)
    ok(!!decoded && decoded.progress[0] <= 1 && decoded.progress[decoded.progress.length - 1] >= track.count - 1, `${c.id}: AI ghost covers the full lap`)
    ok(ai.lap.frames.length % 6 === 0 && ai.lap.frames.length >= 6 * 2, `${c.id}: AI ghost frames are valid`)
    ok(ai.sectors[0] > 0 && ai.sectors[1] > ai.sectors[0] && ai.sectors[2] === wr, `${c.id}: AI ghost sectors add up to the WR time`)
    ok(!!decoded && ghostTrackMod.ghostTimeAtProgress(decoded, Math.floor(track.count / 2)) !== null, `${c.id}: AI ghost has a mid-lap time`)
    const rival = ai.rival('kestrel-07', 'Kestrel 07')
    ok(rival.playerName === 'APEX AI' && rival.recordId === -1 && rival.lapMs === wr && rival.circuitId === c.id, `${c.id}: AI ghost rival shape`)
    ok(rival.sectors !== null && rival.sectors[2] === wr, `${c.id}: AI rival sectors match the WR time`)
  }
  eq(aiGhostMod.getAiGhost('bogus-circuit'), null, 'unknown circuit has no AI ghost')
  const ttSettingsMod = await import('../game/timetrial/saveData')
  eq(ttSettingsMod.createDefaultTimeTrialSettings().aiGhost, true, 'APEX AI ghost is on by default')
  eq(ttSettingsMod.sanitizeTimeTrialSettings({ aiGhost: false }).aiGhost, false, 'APEX AI ghost off is kept')
  eq(ttSettingsMod.sanitizeTimeTrialSettings({ aiGhost: 'yes' }).aiGhost, true, 'bad AI ghost value falls back to default')
}

// ---------------------------------------------------------------- summary

if (failures.length > 0) {
  console.error(`\n${failures.length} of ${checks} checks failed`)
  throw new Error(`selfcheck failed: ${failures.length} check(s)`)
}
console.log(`\nselfcheck passed: ${checks} checks`)
