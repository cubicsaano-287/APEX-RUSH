/**
 * Online API smoke test for the Season 1 leaderboard and ghost service.
 *
 * Run against a local Worker first:
 *   npx wrangler dev --port 8787 --local
 *   BASE=http://127.0.0.1:8787 bun src/dev/onlineSmoke.ts
 *
 * Then against the deployed preview:
 *   BASE=https://apex-rush-bmq1g2-preview.freebuff.site bun src/dev/onlineSmoke.ts
 *
 * It calls the real HTTP API (no mocks) and prints PASS/FAIL for each check.
 * Ghost laps are generated from the real circuit centrelines.
 */
import { getCircuit } from '../game/timetrial/circuits'
import { getTrackData } from '../game/trackData'

declare const process: { env: Record<string, string | undefined>; exit(code?: number): never }

const BASE = (process.env.BASE ?? 'http://127.0.0.1:8787').replace(/\/$/, '')
const TAG = (process.env.TAG ?? Math.random().toString(36).slice(2, 6)).toUpperCase()

let passed = 0
const failures: string[] = []

function check(cond: boolean, label: string, detail = ''): void {
  if (cond) {
    passed += 1
    console.log(`PASS  ${label}`)
  } else {
    failures.push(label)
    console.log(`FAIL  ${label}${detail ? ` :: ${detail}` : ''}`)
  }
}
function eq(actual: unknown, expected: unknown, label: string): void {
  check(actual === expected, label, `got ${String(actual)}, want ${String(expected)}`)
}

interface ApiResult {
  status: number
  body: any
  text: string
}

async function api(path: string, init: RequestInit = {}): Promise<ApiResult> {
  const res = await fetch(`${BASE}${path}`, init)
  const text = await res.text()
  let body: any = null
  try {
    body = JSON.parse(text)
  } catch {
    body = null
  }
  return { status: res.status, body, text }
}

async function jsonPost(path: string, body: unknown, headers: Record<string, string> = {}): Promise<ApiResult> {
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

/** Legal ghost lap along the real circuit centreline at a constant speed. */
function makeGhost(circuitId: string, speedMs: number): { lapMs: number; sectors: number[]; ghost: unknown } {
  const circuit = getCircuit(circuitId)
  if (!circuit) throw new Error(`Unknown circuit ${circuitId}`)
  const data = getTrackData(circuit.layoutId)
  const lapMs = Math.round((data.totalLength / speedMs) * 1000)
  const sampleMs = 50
  const frames: number[] = []
  for (let t = 0; t <= lapMs; t += sampleMs) {
    // Follow the centreline smoothly (interpolated between samples), like a real ghost.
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
  const a = Math.round(lapMs / 3)
  return { lapMs, sectors: [a, a, lapMs - 2 * a], ghost: { v: 1, durationMs: lapMs, sampleMs, frames } }
}

interface Driver {
  playerId: string
  token: string
  name: string
}

async function register(label: string): Promise<Driver> {
  const name = `SMK ${TAG} ${label}`.slice(0, 16)
  const res = await jsonPost('/api/players', { name })
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${res.text}`)
  return { playerId: res.body.playerId, token: res.body.token, name: res.body.name }
}

function authHeaders(d: Driver): Record<string, string> {
  return { 'X-Player-Id': d.playerId, 'X-Player-Token': d.token }
}

function submitPayload(circuitId: string, vehicleId: string, lap: { lapMs: number; sectors: number[]; ghost: unknown }, tune = 0) {
  return { circuitId, vehicleId, lapMs: lap.lapMs, sectors: lap.sectors, tune, ghost: lap.ghost }
}

async function main(): Promise<void> {
  console.log(`Online smoke test against ${BASE} (tag ${TAG})`)

  // ---------------------------------------------------------------- static + health
  const health = await api('/api/health')
  check(health.status === 200 && health.body?.ok === true, 'health endpoint reports ready', health.text.slice(0, 200))
  check(health.body?.db === true, 'D1 database is bound and answering')
  check(health.body?.storage === true, 'R2 ghost storage is bound')
  const home = await api('/')
  check(home.status === 200 && home.text.includes('<div id="app">'), 'static game page is served by the Worker')
  const deep = await api('/career')
  check(deep.status === 200 && deep.text.includes('<div id="app">'), 'SPA deep link falls back to the game page')
  const unknown = await api('/api/nope')
  eq(unknown.status, 404, 'unknown API route answers 404 JSON')

  // ---------------------------------------------------------------- season schedule (read-only)
  const season = await api('/api/season')
  eq(season.status, 200, 'season schedule endpoint answers 200')
  eq(season.body?.ok, true, 'season schedule reports ok')
  eq(season.body?.seasonId, 'season-1', 'season schedule is for season 1')
  check(['upcoming', 'active', 'finished'].includes(season.body?.phase), 'season phase is valid', String(season.body?.phase))
  eq(season.body?.totalWeeks, 10, 'season schedule lists ten weeks')
  const week = season.body?.current ?? season.body?.next
  check(!!week && typeof week.circuitId === 'string' && typeof week.challenge?.label === 'string', 'season schedule carries a circuit and a challenge')
  check(['coastal', 'neon', 'desert', 'mountain', 'tropical'].includes(week?.circuitId), 'season week uses a real circuit id', String(week?.circuitId))

  // ---------------------------------------------------------------- registration
  const badName = await jsonPost('/api/players', { name: 'a' })
  eq(badName.status, 422, 'too-short driver name is refused')
  const p1 = await register('ALPHA')
  const p2 = await register('BRAVO')
  const p3 = await register('FLAG')
  const p4 = await register('AUTH')
  console.log(`registered ${p1.name}, ${p2.name}, ${p3.name}, ${p4.name}`)

  // ---------------------------------------------------------------- main submission flow
  const ghost1 = makeGhost('coastal', 30)
  const r1 = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', ghost1, 3), authHeaders(p1))
  check(r1.status === 201 && r1.body?.accepted === true, 'first valid lap is accepted', r1.text.slice(0, 300))
  eq(r1.body?.status, 'verified', 'valid lap is verified')
  eq(r1.body?.lapMs, ghost1.lapMs, 'stored lap time equals the submitted time')
  eq(typeof r1.body?.recordId, 'number', 'accepted lap returns a record id')
  check(typeof r1.body?.rank === 'number' && r1.body.rank >= 1, 'accepted lap returns a board rank')
  eq(r1.body?.previousBestMs, null, 'first personal best has no previous best')
  const recordId1 = r1.body?.recordId as number

  const dup = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', ghost1, 3), authHeaders(p1))
  eq(dup.status, 409, 'exact duplicate submission is refused with 409')
  eq(dup.body?.code, 'DUPLICATE', 'duplicate carries the DUPLICATE code')

  const slowGhost = makeGhost('coastal', 29)
  const slower = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', slowGhost, 3), authHeaders(p1))
  eq(slower.status, 200, 'slower lap returns 200 answer')
  eq(slower.body?.accepted, false, 'slower lap is not accepted')
  eq(slower.body?.code, 'SLOWER_THAN_PB', 'slower lap code is SLOWER_THAN_PB')
  eq(slower.body?.personalBestMs, ghost1.lapMs, 'slower lap reply keeps the stored best time')

  const ghostFast = makeGhost('coastal', 31)
  const faster = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', ghostFast, 5), authHeaders(p1))
  check(faster.status === 201 && faster.body?.accepted === true, 'faster personal best replaces the old one')
  eq(faster.body?.previousBestMs, ghost1.lapMs, 'faster lap reports the previous personal best')
  eq(faster.body?.status, 'verified', 'faster lap is verified')

  // ghost download equals the uploaded ghost
  const ghostRes = await fetch(`${BASE}/api/ghost/${recordId1}`)
  eq(ghostRes.status, 200, 'ghost download answers 200')
  const downloaded: any = await ghostRes.json()
  check(
    downloaded?.v === 1 &&
      downloaded?.durationMs === (ghostFast.ghost as any).durationMs &&
      Array.isArray(downloaded?.frames) &&
      downloaded.frames.length === (ghostFast.ghost as any).frames.length &&
      downloaded.frames.every((v: number, i: number) => v === (ghostFast.ghost as any).frames[i]),
    'downloaded ghost exactly matches the uploaded ghost frames',
  )

  // ---------------------------------------------------------------- second driver + filters
  const ghost2 = makeGhost('coastal', 46)
  const r2 = await jsonPost('/api/records', submitPayload('coastal', 'aurelia-rs', ghost2), authHeaders(p2))
  check(r2.status === 201 && r2.body?.status === 'verified', 'second driver lap is verified', r2.text.slice(0, 300))

  const board = await api(`/api/leaderboard?circuit=coastal&playerId=${p1.playerId}`)
  eq(board.status, 200, 'circuit leaderboard answers 200')
  check(Array.isArray(board.body?.entries) && board.body.entries.length >= 2, 'board lists both verified drivers')
  eq(board.body?.entries?.[0]?.playerName, p2.name, 'fastest verified lap is first')
  eq(board.body?.entries?.[0]?.vehicleName, 'AURELIA RS', 'board shows the vehicle used')
  eq(board.body?.entries?.[0]?.vehicleTier, 'A', 'board shows the vehicle tier')
  check(typeof board.body?.entries?.[0]?.date === 'number' && board.body.entries[0].date > 0, 'board shows the date achieved')
  eq(board.body?.worldRecord?.playerName, p2.name, 'world record is the fastest verified lap')
  check(!!board.body?.worldRecords?.coastal && board.body.worldRecords.coastal.lapMs === board.body.entries[0].lapMs, 'world record for the circuit is included')
  check(typeof board.body?.personal?.rank === 'number' && board.body.personal.rank >= 2, 'personal position is returned for the requesting driver')
  eq(board.body?.personal?.entry?.vehicleId, 'kestrel-07', 'personal row uses the driver best lap')
  const listedRank = board.body.entries.findIndex((e: any) => e.recordId === board.body.personal.entry.recordId)
  if (listedRank >= 0) eq(board.body.personal.rank, listedRank + 1, 'personal position matches the listed board row')
  eq(board.body?.personalBest?.status, 'verified', 'personal best status is verified')

  const gt = await api('/api/leaderboard?circuit=coastal&class=GT')
  check(gt.body?.entries?.length >= 2 && gt.body.entries.every((e: any) => e.vehicleDiscipline === 'GT'), 'vehicle-class filter keeps only GT cars')
  check(gt.body.entries.some((e: any) => e.playerName === p2.name), 'vehicle-class filter contains the GT lap')
  const tierA = await api('/api/leaderboard?circuit=coastal&tier=A')
  check(tierA.body?.entries?.length >= 1 && tierA.body.entries.every((e: any) => e.vehicleTier === 'A'), 'vehicle-tier filter keeps only tier A')
  check(tierA.body.entries.some((e: any) => e.recordId === board.body.entries[0].recordId), 'vehicle-tier filter contains the fastest tier A lap')
  const byCar = await api('/api/leaderboard?circuit=coastal&vehicle=kestrel-07')
  check(byCar.body?.entries?.length >= 1 && byCar.body.entries.every((e: any) => e.vehicleId === 'kestrel-07'), 'vehicle filter keeps only that car')
  check(byCar.body.entries.some((e: any) => e.playerName === p1.name), 'vehicle filter contains the driver kestrel lap')
  const noHit = await api('/api/leaderboard?circuit=coastal&class=ENDURANCE&tier=S')
  eq(noHit.body?.entries?.length, 0, 'empty filters return an empty board, not an error')
  const badCircuit = await api('/api/leaderboard?circuit=atlantis')
  eq(badCircuit.status, 400, 'leaderboard refuses an unknown circuit')
  const noCircuit = await api('/api/leaderboard')
  eq(noCircuit.status, 400, 'leaderboard requires a circuit id')

  // every circuit has a board
  for (const cid of ['coastal', 'neon', 'desert', 'mountain', 'tropical']) {
    const b = await api(`/api/leaderboard?circuit=${cid}`)
    check(b.status === 200 && b.body?.circuitId === cid && Array.isArray(b.body?.entries), `leaderboard works for circuit ${cid}`)
  }

  // ---------------------------------------------------------------- flagged submission
  const flaggedGhost = makeGhost('coastal', 84)
  const flagged = await jsonPost('/api/records', submitPayload('coastal', 'apex-gp', flaggedGhost), authHeaders(p3))
  check(flagged.status === 201 && flagged.body?.accepted === true, 'implausibly fast but valid lap is stored', flagged.text.slice(0, 300))
  eq(flagged.body?.status, 'flagged', 'implausibly fast lap is marked flagged')
  check(Array.isArray(flagged.body?.flags) && flagged.body.flags.includes('IMPLAUSIBLE_PACE'), 'flagged lap lists IMPLAUSIBLE_PACE')
  const flaggedId = flagged.body?.recordId as number
  const apexBoard = await api('/api/leaderboard?circuit=coastal&vehicle=apex-gp')
  check((apexBoard.body?.entries ?? []).every((e: any) => e.playerName !== p3.name), 'flagged lap is hidden from the public board')
  check(!(apexBoard.body?.entries ?? []).some((e: any) => e.recordId === flagged.body?.recordId), 'flagged record id is not listed')
  const flaggedGhostRes = await api(`/api/ghost/${flaggedId}`)
  eq(flaggedGhostRes.status, 404, 'flagged ghost is not downloadable')
  const flaggedMine = await api(`/api/leaderboard?circuit=coastal&playerId=${p3.playerId}`)
  eq(flaggedMine.body?.personal, null, 'flagged lap has no public board position')
  eq(flaggedMine.body?.personalBest?.status, 'flagged', 'driver still sees their own flagged state')

  // ---------------------------------------------------------------- invalid submissions (p2)
  const before = Date.now()
  const badCircuitSub = await jsonPost('/api/records', submitPayload('atlantis', 'kestrel-07', ghost1), authHeaders(p2))
  eq(badCircuitSub.status, 422, 'submission with unknown circuit is rejected')
  eq(badCircuitSub.body?.code, 'INVALID_CIRCUIT', 'unknown circuit code is INVALID_CIRCUIT')
  const badVehicleSub = await jsonPost('/api/records', submitPayload('coastal', 'rocket-99', ghost1), authHeaders(p2))
  eq(badVehicleSub.status, 422, 'submission with unknown vehicle is rejected')
  eq(badVehicleSub.body?.code, 'INVALID_VEHICLE', 'unknown vehicle code is INVALID_VEHICLE')
  const impossible = makeGhost('coastal', 40)
  const impossibleSub = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', { ...impossible, lapMs: 5000, sectors: [1666, 1667, 1667] }), authHeaders(p2))
  eq(impossibleSub.status, 422, 'impossible lap time is rejected')
  eq(impossibleSub.body?.code, 'IMPOSSIBLE_TIME', 'impossible lap code is IMPOSSIBLE_TIME')
  const badSectors = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', { ...impossible, sectors: [1000, 1000, 5000] }), authHeaders(p2))
  eq(badSectors.status, 422, 'sectors that do not sum to the lap time are rejected')
  eq(badSectors.body?.code, 'INVALID_SECTORS', 'bad sectors code is INVALID_SECTORS')
  const brokenGhost = { ...impossible, ghost: { ...(impossible.ghost as any), frames: (impossible.ghost as any).frames.slice(0, 100) } }
  const malformed = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', brokenGhost), authHeaders(p2))
  eq(malformed.status, 422, 'malformed ghost data is rejected')
  eq(malformed.body?.code, 'MALFORMED_GHOST', 'malformed ghost code is MALFORMED_GHOST')
  const teleport = { ...impossible, ghost: { ...(impossible.ghost as any), frames: (impossible.ghost as any).frames.map((v: number, i: number) => (i % 6 === 1 ? v + 300000 : v)) } }
  const outOfBounds = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', teleport), authHeaders(p2))
  eq(outOfBounds.status, 422, 'ghost outside the circuit area is rejected')
  eq(outOfBounds.body?.code, 'GHOST_OUT_OF_BOUNDS', 'out-of-bounds ghost code is GHOST_OUT_OF_BOUNDS')
  // Six invalid uploads with network latency; local runs take well under a second.
  const isFastEnough = Date.now() - before < 15000
  check(isFastEnough, 'invalid submissions are refused quickly', `${Date.now() - before} ms for 6 rejections`)

  // ---------------------------------------------------------------- auth
  const noAuth = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', ghost1))
  eq(noAuth.status, 401, 'submission without a driver identity is refused')
  const badToken = await jsonPost('/api/records', submitPayload('coastal', 'kestrel-07', ghost1), {
    'X-Player-Id': p4.playerId,
    'X-Player-Token': 'f'.repeat(64),
  })
  eq(badToken.status, 401, 'submission with a wrong driver token is refused')
  const badRename = await jsonPost('/api/players/rename', { name: 'x' }, authHeaders(p4))
  eq(badRename.status, 422, 'rename to an invalid name is refused')
  const rename = await jsonPost('/api/players/rename', { name: `SMK ${TAG} AUTH2`.slice(0, 16) }, authHeaders(p4))
  eq(rename.status, 200, 'valid rename works')

  // ---------------------------------------------------------------- rate limit (p2)
  // p2 has made 7 submission attempts: 1 valid + 6 invalid. Attempt 8 passes,
  // attempt 9 inside the minute is limited.
  const attempt8 = await jsonPost('/api/records', submitPayload('neon', 'kestrel-07', makeGhost('neon', 25)), authHeaders(p2))
  check(attempt8.status === 201, 'eighth submission in a minute is still accepted', `${attempt8.status} ${attempt8.text.slice(0, 160)}`)
  const attempt9 = await jsonPost('/api/records', submitPayload('neon', 'kestrel-07', makeGhost('neon', 26)), authHeaders(p2))
  eq(attempt9.status, 429, 'ninth submission in a minute is rate limited')
  eq(attempt9.body?.code, 'RATE_LIMITED', 'rate limit code is RATE_LIMITED')

  // ---------------------------------------------------------------- global standings
  const global = await api(`/api/leaderboard?scope=global&playerId=${p1.playerId}`)
  eq(global.status, 200, 'global standings answer 200')
  check(Array.isArray(global.body?.entries) && global.body.entries.length >= 2, 'global standings list verified drivers')
  check(global.body.entries.every((e: any) => e.playerName !== p3.name), 'driver with only flagged laps is not in global standings')
  const me = global.body.entries.find((e: any) => e.playerName === p1.name)
  check(!!me && me.score > 0 && me.circuitsDone === 1, 'global score is calculated from verified laps')
  check(me && me.circuits[0].circuitId === 'coastal' && me.circuits[0].vehicleId === 'kestrel-07', 'global entry lists the best lap per circuit')
  eq(global.body?.personal?.playerName, p1.name, 'personal global standing is returned')
  check(global.body.entries[0].score >= global.body.entries[global.body.entries.length - 1].score, 'global standings are sorted by score')

  // ---------------------------------------------------------------- summary
  console.log(`\n${passed} checks passed, ${failures.length} failed`)
  if (failures.length > 0) {
    for (const f of failures) console.log(`  FAILED: ${f}`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('smoke test crashed:', err)
  process.exit(1)
})
