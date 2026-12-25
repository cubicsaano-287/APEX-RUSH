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
    settings: { camera: { mode: 'nope', fov: 999 }, graphics: { fx: 'ultra' }, controls: { preset: 7 } },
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

// ---------------------------------------------------------------- summary

if (failures.length > 0) {
  console.error(`\n${failures.length} of ${checks} checks failed`)
  throw new Error(`selfcheck failed: ${failures.length} check(s)`)
}
console.log(`\nselfcheck passed: ${checks} checks`)
