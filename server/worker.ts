import {
  getOnlineCircuit,
  getOnlineVehicle,
  isOnlineDiscipline,
  isOnlineTier,
  ONLINE_CIRCUITS,
} from '../src/online/catalog'
import { randomHex, randomId, sha256Hex } from '../src/online/crypto'
import { getSeasonStatus } from '../src/online/season'
import type {
  GlobalLeaderboardResponse,
  GlobalStandingEntry,
  LeaderboardEntry,
  LeaderboardResponse,
  PersonalBestInfo,
  RecordStatus,
  SubmitResponse,
  WorldRecordInfo,
} from '../src/online/types'
import {
  MAX_SUBMIT_BYTES,
  sanitizePlayerName,
  submissionReasonText,
  validateSubmission,
} from '../src/online/validate'
import type { Env, ExecutionContext } from './types'

/**
 * APEX RUSH Season 1 online API. It runs as the same Cloudflare Worker that
 * serves the game assets, on the existing Freebuff Sites project.
 *
 * Bindings:
 * - DB: D1 database (players, records, submissions and rate-limit events)
 * - FILES: R2 bucket (gzip-compressed ghost laps)
 * - ASSETS: static game build
 *
 * No secrets are stored in the repository; bindings come from the hosting
 * environment. All requests are same-origin JSON and are never cached.
 */

const API_VERSION = 1
const SERVICE = 'apex-rush-online'

const LIMITS = {
  leaderboardDefault: 20,
  leaderboardMax: 50,
  globalDefault: 50,
  globalMax: 100,
  registerPerHourPerIp: 10,
  submissionsPerMinutePerPlayer: 8,
  submissionsPerHourPerPlayer: 40,
  submissionsPerHourPerIp: 200,
  maxNameLength: 16,
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id TEXT NOT NULL,
    circuit_id TEXT NOT NULL,
    vehicle_id TEXT NOT NULL,
    vehicle_class TEXT NOT NULL,
    vehicle_tier TEXT NOT NULL,
    lap_ms INTEGER NOT NULL,
    sectors TEXT NOT NULL,
    tune INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'verified',
    flags TEXT NOT NULL DEFAULT '',
    ghost_key TEXT NOT NULL,
    ghost_sha256 TEXT NOT NULL,
    ghost_bytes INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(player_id, circuit_id, vehicle_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_records_board ON records(circuit_id, status, lap_ms)`,
  `CREATE INDEX IF NOT EXISTS idx_records_player ON records(player_id)`,
  `CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id TEXT NOT NULL,
    submission_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    subject TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_subject ON events(kind, subject, created_at)`,
]

let schemaReady: Promise<Tables> | null = null

interface Tables {
  env: Env
}

async function ensureSchema(env: Env): Promise<Tables> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const sql of SCHEMA) await env.DB.prepare(sql).run()
      return { env }
    })().catch((err) => {
      schemaReady = null
      throw err
    })
  }
  return schemaReady
}

// ------------------------------------------------------------------ helpers

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS })
}

function fail(status: number, code: string, message?: string, extra: Record<string, unknown> = {}): Response {
  return json({ ok: false, error: code, code, message: message ?? submissionReasonText(code), ...extra }, status)
}

function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'unknown-ip'
}

async function readJsonBody(request: Request, maxBytes: number): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  const len = Number(request.headers.get('Content-Length') ?? '0')
  if (Number.isFinite(len) && len > maxBytes) return { ok: false, response: fail(413, 'PAYLOAD_TOO_LARGE') }
  let text: string
  try {
    text = await request.text()
  } catch {
    return { ok: false, response: fail(400, 'INVALID_BODY') }
  }
  if (text.length > maxBytes) return { ok: false, response: fail(413, 'PAYLOAD_TOO_LARGE') }
  try {
    return { ok: true, body: JSON.parse(text) }
  } catch {
    return { ok: false, response: fail(400, 'INVALID_BODY') }
  }
}

async function countEvents(env: Env, kind: string, subject: string, windowMs: number, now: number): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS c FROM events WHERE kind = ? AND subject = ? AND created_at > ?')
    .bind(kind, subject, now - windowMs)
    .first<{ c: number }>()
  return row?.c ?? 0
}

async function logEvent(env: Env, kind: string, subject: string, now: number): Promise<void> {
  await env.DB.prepare('INSERT INTO events (kind, subject, created_at) VALUES (?, ?, ?)')
    .bind(kind, subject, now)
    .run()
}

async function pruneEvents(env: Env, now: number): Promise<void> {
  try {
    await env.DB.prepare('DELETE FROM events WHERE created_at < ?').bind(now - 86_400_000).run()
  } catch {
    // Cleanup is best effort and never blocks a request.
  }
}

interface PlayerRow {
  id: string
  name: string
  token_hash: string
}

async function authenticate(request: Request, env: Env): Promise<PlayerRow | null> {
  const id = request.headers.get('X-Player-Id') ?? ''
  const token = request.headers.get('X-Player-Token') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f]{32,128}$/i.test(token)) return null
  const row = await env.DB.prepare('SELECT id, name, token_hash FROM players WHERE id = ?').bind(id).first<PlayerRow>()
  if (!row) return null
  const hash = await sha256Hex(token)
  if (hash.length !== row.token_hash.length) return null
  let diff = 0
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ row.token_hash.charCodeAt(i)
  return diff === 0 ? row : null
}

async function gzipText(text: string): Promise<Uint8Array> {
  const stream = new Response(text).body
  if (!stream) throw new Error('Stream unavailable')
  const compressed = stream.pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(compressed).arrayBuffer())
}

// -------------------------------------------------------------- row mapping

interface RecordRow {
  id: number
  player_id: string
  player_name: string
  circuit_id: string
  vehicle_id: string
  vehicle_class: string
  vehicle_tier: string
  lap_ms: number
  sectors: string
  tune: number
  status: RecordStatus
  flags: string
  ghost_key: string
  created_at: number
  updated_at: number
}

const BOARD_SELECT = `SELECT r.id, r.player_id, p.name AS player_name, r.circuit_id, r.vehicle_id,
  r.vehicle_class, r.vehicle_tier, r.lap_ms, r.sectors, r.tune, r.status, r.flags, r.ghost_key,
  r.created_at, r.updated_at
  FROM records r JOIN players p ON p.id = r.player_id`

function parseSectors(text: string): [number, number, number] {
  try {
    const a = JSON.parse(text) as unknown
    if (Array.isArray(a) && a.length === 3 && a.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      return [Math.round(a[0]), Math.round(a[1]), Math.round(a[2])]
    }
  } catch {
    // fall through
  }
  return [0, 0, 0]
}

function toEntry(row: RecordRow, rank: number): LeaderboardEntry {
  const v = getOnlineVehicle(row.vehicle_id)
  return {
    recordId: row.id,
    rank,
    playerName: row.player_name,
    lapMs: row.lap_ms,
    sectors: parseSectors(row.sectors),
    vehicleId: row.vehicle_id,
    vehicleName: v?.name ?? row.vehicle_id.toUpperCase(),
    vehicleTier: v?.tier ?? row.vehicle_tier,
    vehicleDiscipline: v?.discipline ?? row.vehicle_class,
    tune: row.tune,
    date: row.updated_at,
    ghostAvailable: true,
  }
}

function toWorldRecord(row: RecordRow): WorldRecordInfo {
  const v = getOnlineVehicle(row.vehicle_id)
  return {
    recordId: row.id,
    playerName: row.player_name,
    lapMs: row.lap_ms,
    vehicleId: row.vehicle_id,
    vehicleName: v?.name ?? row.vehicle_id.toUpperCase(),
    vehicleTier: v?.tier ?? row.vehicle_tier,
    vehicleDiscipline: v?.discipline ?? row.vehicle_class,
    date: row.updated_at,
  }
}

async function worldRecordsFor(env: Env): Promise<Record<string, WorldRecordInfo>> {
  const out: Record<string, WorldRecordInfo> = {}
  for (const circuit of ONLINE_CIRCUITS) {
    const row = await env.DB.prepare(
      `${BOARD_SELECT} WHERE r.circuit_id = ? AND r.status = 'verified' ORDER BY r.lap_ms ASC, r.id ASC LIMIT 1`,
    )
      .bind(circuit.id)
      .first<RecordRow>()
    if (row) out[circuit.id] = toWorldRecord(row)
  }
  return out
}

// ---------------------------------------------------------------- endpoints

async function handleHealth(env: Env): Promise<Response> {
  let db = false
  try {
    const row = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>()
    db = row?.ok === 1
  } catch {
    db = false
  }
  const storage = !!env.FILES && typeof env.FILES.get === 'function'
  return json({ ok: db && storage, service: SERVICE, version: API_VERSION, db, storage, time: Date.now() })
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  const parsed = await readJsonBody(request, 2048)
  if (!parsed.ok) return parsed.response
  const body = parsed.body as Record<string, unknown> | null
  const name = sanitizePlayerName(body?.name)
  if (!name) return fail(422, 'INVALID_NAME', `Name must be 2 to ${LIMITS.maxNameLength} letters, digits, spaces or . _ -`)
  const now = Date.now()
  const ipHash = await sha256Hex(clientIp(request))
  if ((await countEvents(env, 'register', ipHash, 3_600_000, now)) >= LIMITS.registerPerHourPerIp) {
    return fail(429, 'RATE_LIMITED', 'Too many new drivers from this connection. Try again later.')
  }
  const playerId = randomId()
  const token = randomHex(32)
  const tokenHash = await sha256Hex(token)
  await env.DB.prepare('INSERT INTO players (id, name, token_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
    .bind(playerId, name, tokenHash, now, now)
    .run()
  await logEvent(env, 'register', ipHash, now)
  return json({ playerId, token, name }, 201)
}

async function handleRename(request: Request, env: Env): Promise<Response> {
  const player = await authenticate(request, env)
  if (!player) return fail(401, 'UNAUTHORIZED', 'Driver identity is missing or invalid.')
  const parsed = await readJsonBody(request, 2048)
  if (!parsed.ok) return parsed.response
  const body = parsed.body as Record<string, unknown> | null
  const name = sanitizePlayerName(body?.name)
  if (!name) return fail(422, 'INVALID_NAME', `Name must be 2 to ${LIMITS.maxNameLength} letters, digits, spaces or . _ -`)
  await env.DB.prepare('UPDATE players SET name = ?, last_seen_at = ? WHERE id = ?').bind(name, Date.now(), player.id).run()
  return json({ playerId: player.id, name })
}

function readFilter(url: URL): { discipline: string; tier: string; vehicleId: string } {
  const rawClass = url.searchParams.get('class') ?? ''
  const rawTier = url.searchParams.get('tier') ?? ''
  const rawVehicle = url.searchParams.get('vehicle') ?? ''
  return {
    discipline: isOnlineDiscipline(rawClass) ? rawClass : '',
    tier: isOnlineTier(rawTier) ? rawTier : '',
    vehicleId: getOnlineVehicle(rawVehicle)?.id ?? '',
  }
}

async function handleLeaderboard(env: Env, url: URL): Promise<Response> {
  const scope = url.searchParams.get('scope') === 'global' ? 'global' : 'circuit'
  const worldRecords = await worldRecordsFor(env)
  const now = Date.now()

  if (scope === 'global') {
    const limit = Math.max(1, Math.min(LIMITS.globalMax, Number(url.searchParams.get('limit') ?? LIMITS.globalDefault) || LIMITS.globalDefault))
    const rows = await env.DB.prepare(
      `SELECT player_id, player_name, circuit_id, lap_ms, vehicle_id FROM (
         SELECT r.player_id, p.name AS player_name, r.circuit_id, r.lap_ms, r.vehicle_id,
           ROW_NUMBER() OVER (PARTITION BY r.player_id, r.circuit_id ORDER BY r.lap_ms ASC, r.id ASC) AS rn
         FROM records r JOIN players p ON p.id = r.player_id
         WHERE r.status = 'verified'
       ) WHERE rn = 1`,
    ).all<{ player_id: string; player_name: string; circuit_id: string; lap_ms: number; vehicle_id: string }>()

    interface Tally {
      playerId: string
      playerName: string
      score: number
      bestLapMs: number
      circuits: Array<{ circuitId: string; lapMs: number; vehicleId: string }>
    }
    const byPlayer = new Map<string, Tally>()
    // World record times set the 1000-point benchmark of every circuit.
    for (const row of rows.results) {
      const wr = worldRecords[row.circuit_id]
      if (!wr) continue
      const points = Math.max(1, Math.min(1000, Math.round((1000 * wr.lapMs) / row.lap_ms)))
      let tally = byPlayer.get(row.player_id)
      if (!tally) {
        tally = { playerId: row.player_id, playerName: row.player_name, score: 0, bestLapMs: row.lap_ms, circuits: [] }
        byPlayer.set(row.player_id, tally)
      }
      tally.score += points
      if (row.lap_ms < tally.bestLapMs) tally.bestLapMs = Math.min(tally.bestLapMs, row.lap_ms)
      tally.circuits.push({ circuitId: row.circuit_id, lapMs: row.lap_ms, vehicleId: row.vehicle_id })
    }
    const sorted = [...byPlayer.values()].sort(
      (a, b) => b.score - a.score || a.bestLapMs - b.bestLapMs || a.playerName.localeCompare(b.playerName),
    )
    const toStanding = (t: Tally, rank: number): GlobalStandingEntry => ({
      rank,
      playerName: t.playerName,
      score: t.score,
      circuitsDone: t.circuits.length,
      bestLapMs: t.bestLapMs,
      circuits: t.circuits,
    })
    const entries = sorted.slice(0, limit).map((t, i) => toStanding(t, i + 1))

    const requestedPlayer = (url.searchParams.get('playerId') ?? '').trim()
    let personal: GlobalStandingEntry | null = null
    let personalIndex = -1
    if (requestedPlayer) {
      personalIndex = sorted.findIndex((t) => t.playerId === requestedPlayer)
      if (personalIndex >= 0) personal = toStanding(sorted[personalIndex], personalIndex + 1)
    }
    const response: GlobalLeaderboardResponse = {
      scope: 'global',
      total: sorted.length,
      entries,
      personal,
      worldRecords,
      updatedAt: now,
    }
    return json(response)
  }

  const circuit = getOnlineCircuit(url.searchParams.get('circuit'))
  if (!circuit) return fail(400, 'INVALID_CIRCUIT', 'Unknown or missing circuit id.')
  const filter = readFilter(url)
  const limit = Math.max(1, Math.min(LIMITS.leaderboardMax, Number(url.searchParams.get('limit') ?? LIMITS.leaderboardDefault) || LIMITS.leaderboardDefault))

  const where: string[] = ["r.circuit_id = ?", "r.status = 'verified'"]
  const params: unknown[] = [circuit.id]
  if (filter.discipline) {
    where.push('r.vehicle_class = ?')
    params.push(filter.discipline)
  }
  if (filter.tier) {
    where.push('r.vehicle_tier = ?')
    params.push(filter.tier)
  }
  if (filter.vehicleId) {
    where.push('r.vehicle_id = ?')
    params.push(filter.vehicleId)
  }
  const whereSql = where.join(' AND ')

  const [top, totalRow] = await Promise.all([
    env.DB.prepare(`${BOARD_SELECT} WHERE ${whereSql} ORDER BY r.lap_ms ASC, r.id ASC LIMIT ?`)
      .bind(...params, limit)
      .all<RecordRow>(),
    env.DB.prepare(`SELECT COUNT(*) AS c FROM records r WHERE ${whereSql}`).bind(...params).first<{ c: number }>(),
  ])
  const entries = top.results.map((row, i) => toEntry(row, i + 1))

  const requestedPlayer = (url.searchParams.get('playerId') ?? '').trim()
  let personal: LeaderboardResponse['personal'] = null
  let personalBest: PersonalBestInfo | null = null
  if (/^[0-9a-f-]{36}$/i.test(requestedPlayer)) {
    const mine = await env.DB.prepare(`${BOARD_SELECT} WHERE r.player_id = ? AND r.circuit_id = ? ORDER BY r.lap_ms ASC, r.id ASC LIMIT 1`)
      .bind(requestedPlayer, circuit.id)
      .first<RecordRow>()
    if (mine) {
      const mineVehicle = getOnlineVehicle(mine.vehicle_id)
      personalBest = {
        lapMs: mine.lap_ms,
        status: mine.status,
        flags: mine.flags ? mine.flags.split(',') : [],
        vehicleId: mine.vehicle_id,
        vehicleName: mineVehicle?.name ?? mine.vehicle_id.toUpperCase(),
        date: mine.updated_at,
      }
      const mineWhere: string[] = ["r.player_id = ?", "r.circuit_id = ?", "r.status = 'verified'"]
      const mineParams: unknown[] = [requestedPlayer, circuit.id]
      if (filter.discipline) {
        mineWhere.push('r.vehicle_class = ?')
        mineParams.push(filter.discipline)
      }
      if (filter.tier) {
        mineWhere.push('r.vehicle_tier = ?')
        mineParams.push(filter.tier)
      }
      if (filter.vehicleId) {
        mineWhere.push('r.vehicle_id = ?')
        mineParams.push(filter.vehicleId)
      }
      const personalRow = await env.DB.prepare(`${BOARD_SELECT} WHERE ${mineWhere.join(' AND ')} ORDER BY r.lap_ms ASC, r.id ASC LIMIT 1`)
        .bind(...mineParams)
        .first<RecordRow>()
      if (personalRow) {
        const fasterRow = await env.DB.prepare(
          `SELECT COUNT(*) AS c FROM records r WHERE ${whereSql} AND (r.lap_ms < ? OR (r.lap_ms = ? AND r.id < ?))`,
        )
          .bind(...params, personalRow.lap_ms, personalRow.lap_ms, personalRow.id)
          .first<{ c: number }>()
        personal = { rank: (fasterRow?.c ?? 0) + 1, entry: toEntry(personalRow, (fasterRow?.c ?? 0) + 1) }
      }
    }
  }

  const response: LeaderboardResponse = {
    scope: 'circuit',
    circuitId: circuit.id,
    filter,
    total: totalRow?.c ?? 0,
    entries,
    worldRecord: worldRecords[circuit.id] ?? null,
    worldRecords,
    personal,
    personalBest,
    updatedAt: now,
  }
  return json(response)
}

async function handleSubmit(request: Request, env: Env): Promise<Response> {
  const player = await authenticate(request, env)
  if (!player) return fail(401, 'UNAUTHORIZED', 'Driver identity is missing or invalid.')

  const now = Date.now()
  const ipHash = await sha256Hex(clientIp(request))
  if ((await countEvents(env, 'submit', player.id, 60_000, now)) >= LIMITS.submissionsPerMinutePerPlayer) {
    return fail(429, 'RATE_LIMITED', 'Too many submissions. Wait a minute and try again.')
  }
  if ((await countEvents(env, 'submit', player.id, 3_600_000, now)) >= LIMITS.submissionsPerHourPerPlayer) {
    return fail(429, 'RATE_LIMITED', 'Hourly submission limit reached.')
  }
  if ((await countEvents(env, 'submit-ip', ipHash, 3_600_000, now)) >= LIMITS.submissionsPerHourPerIp) {
    return fail(429, 'RATE_LIMITED', 'Hourly submission limit reached for this connection.')
  }
  // Count this attempt before validation, so invalid spam is limited too.
  await logEvent(env, 'submit', player.id, now)
  await logEvent(env, 'submit-ip', ipHash, now)

  const parsed = await readJsonBody(request, MAX_SUBMIT_BYTES)
  if (!parsed.ok) return parsed.response
  const verdict = validateSubmission(parsed.body)
  if (!verdict.ok) {
    return fail(422, verdict.code, verdict.message)
  }
  const sub = verdict.submission

  const ghostJson = JSON.stringify(sub.ghost)
  const ghostHash = await sha256Hex(ghostJson)
  const submissionHash = await sha256Hex(`${player.id}|${sub.circuitId}|${sub.vehicleId}|${sub.lapMs}|${ghostHash}`)

  const duplicate = await env.DB.prepare('SELECT id FROM submissions WHERE submission_hash = ?').bind(submissionHash).first()
  if (duplicate) return fail(409, 'DUPLICATE', 'This exact lap was already submitted.')

  interface ExistingRow {
    id: number
    lap_ms: number
    status: RecordStatus
    ghost_key: string
  }
  const existing = await env.DB.prepare(
    'SELECT id, lap_ms, status, ghost_key FROM records WHERE player_id = ? AND circuit_id = ? AND vehicle_id = ?',
  )
    .bind(player.id, sub.circuitId, sub.vehicleId)
    .first<ExistingRow>()

  if (existing && existing.lap_ms <= sub.lapMs) {
    const out: SubmitResponse = {
      accepted: false,
      code: 'SLOWER_THAN_PB',
      message: submissionReasonText('SLOWER_THAN_PB'),
      personalBestMs: existing.lap_ms,
      status: existing.status,
    }
    return json(out, 200)
  }

  const sectorsJson = JSON.stringify(sub.sectors)
  const flagsText = verdict.flags.join(',')
  const gz = await gzipText(ghostJson)
  const ghostKey = `ghost/${randomId()}.json.gz`

  let recordId = -1
  try {
    await env.FILES.put(ghostKey, gz, {
      httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
    })
    if (existing) {
      recordId = existing.id
      await env.DB.prepare(
        `UPDATE records SET lap_ms = ?, sectors = ?, tune = ?, status = ?, flags = ?, ghost_key = ?,
           ghost_sha256 = ?, ghost_bytes = ?, updated_at = ? WHERE id = ?`,
      )
        .bind(sub.lapMs, sectorsJson, sub.tune, verdict.status, flagsText, ghostKey, ghostHash, ghostJson.length, now, existing.id)
        .run()
      if (existing.ghost_key && existing.ghost_key !== ghostKey) {
        await env.FILES.delete(existing.ghost_key).catch(() => undefined)
      }
    } else {
      const inserted = await env.DB.prepare(
        `INSERT INTO records (player_id, circuit_id, vehicle_id, vehicle_class, vehicle_tier, lap_ms, sectors, tune,
           status, flags, ghost_key, ghost_sha256, ghost_bytes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          player.id,
          sub.circuitId,
          sub.vehicleId,
          sub.discipline,
          sub.tier,
          sub.lapMs,
          sectorsJson,
          sub.tune,
          verdict.status,
          flagsText,
          ghostKey,
          ghostHash,
          ghostJson.length,
          now,
          now,
        )
        .run()
      recordId = inserted.meta.last_row_id ?? -1
    }
  } catch (err) {
    await env.FILES.delete(ghostKey).catch(() => undefined)
    throw err
  }

  await env.DB.prepare('INSERT OR IGNORE INTO submissions (player_id, submission_hash, created_at) VALUES (?, ?, ?)')
    .bind(player.id, submissionHash, now)
    .run()

  let rank: number | undefined
  let gapToWrMs: number | null = null
  if (verdict.status === 'verified') {
    const faster = await env.DB.prepare(
      "SELECT COUNT(*) AS c FROM records WHERE circuit_id = ? AND status = 'verified' AND (lap_ms < ? OR (lap_ms = ? AND id < ?))",
    )
      .bind(sub.circuitId, sub.lapMs, sub.lapMs, recordId)
      .first<{ c: number }>()
    rank = (faster?.c ?? 0) + 1
    const wr = await env.DB.prepare(
      "SELECT MIN(lap_ms) AS lap_ms FROM records WHERE circuit_id = ? AND status = 'verified'",
    )
      .bind(sub.circuitId)
      .first<{ lap_ms: number | null }>()
    gapToWrMs = wr?.lap_ms != null ? sub.lapMs - wr.lap_ms : null
  }

  const out: SubmitResponse = {
    accepted: true,
    status: verdict.status,
    flags: verdict.flags,
    recordId,
    lapMs: sub.lapMs,
    rank,
    previousBestMs: existing?.lap_ms ?? null,
    gapToWrMs,
  }
  return json(out, 201)
}

async function handleGhost(env: Env, idText: string, request: Request): Promise<Response> {
  if (!/^\d{1,12}$/.test(idText)) return fail(404, 'NOT_FOUND', 'Ghost not found.')
  const row = await env.DB.prepare(
    `SELECT r.id, r.status, r.ghost_key, r.ghost_sha256 FROM records r WHERE r.id = ?`,
  )
    .bind(Number(idText))
    .first<{ id: number; status: string; ghost_key: string; ghost_sha256: string }>()
  if (!row || row.status !== 'verified' || !row.ghost_key) return fail(404, 'NOT_FOUND', 'Ghost not found.')
  const etag = `"${row.ghost_sha256.slice(0, 32)}"`
  if (request.headers.get('If-None-Match') === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'public, max-age=300' } })
  }
  const object = await env.FILES.get(row.ghost_key)
  if (!object) return fail(404, 'NOT_FOUND', 'Ghost file not found.')
  // Ghosts are stored gzip-compressed in R2 to save space. Unpack them here so
  // every client (browser, test tools) receives plain JSON without needing
  // transport-level gzip support.
  let body: ReadableStream = object.body
  try {
    body = object.body.pipeThrough(new DecompressionStream('gzip'))
  } catch {
    return fail(500, 'SERVER_ERROR', 'The ghost file could not be read.')
  }
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      ETag: etag,
    },
  })
}

/**
 * Static assets. Vite content-hashed files in /assets/ (JS, CSS, WASM) get a
 * one-year immutable cache: their file name changes when the content changes,
 * so a new release is never trapped behind a cached file. HTML, the SPA
 * fallback and unhashed files (/models/, icons) keep revalidation with ETag.
 * API replies are not handled here and stay uncached.
 */
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable'
const REVALIDATE_CACHE = 'public, max-age=0, must-revalidate'

async function handleAsset(request: Request, env: Env, path: string): Promise<Response> {
  const response = await env.ASSETS.fetch(request)
  const headers = new Headers(response.headers)
  // 304 Not Modified is a valid revalidation answer for a hashed file too.
  if (path.startsWith('/assets/') && (response.ok || response.status === 304)) {
    headers.set('Cache-Control', IMMUTABLE_CACHE)
  } else {
    headers.set('Cache-Control', REVALIDATE_CACHE)
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  if (!path.startsWith('/api/')) {
    return handleAsset(request, env, path)
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 })

  await ensureSchema(env)
  if (path === '/api/health' && request.method === 'GET') return handleHealth(env)
  if (path === '/api/players' && request.method === 'POST') return handleRegister(request, env)
  if (path === '/api/players/rename' && request.method === 'POST') return handleRename(request, env)
  if (path === '/api/leaderboard' && request.method === 'GET') return handleLeaderboard(env, url)
  if (path === '/api/records' && request.method === 'POST') return handleSubmit(request, env)
  // Season 1 schedule (read-only, computed from the shared season module).
  if (path === '/api/season' && request.method === 'GET') return json({ ok: true, ...getSeasonStatus(Date.now()) })
  const ghostMatch = /^\/api\/ghost\/([^/]+)$/.exec(path)
  if (ghostMatch && request.method === 'GET') return handleGhost(env, ghostMatch[1], request)
  if (path === '/api/ghost' || path === '/api/ghost/') return fail(400, 'NOT_FOUND', 'Ghost id is missing.')
  return fail(404, 'NOT_FOUND', 'Unknown API route.')
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      if (request.method === 'GET' && new URL(request.url).pathname === '/api/health') {
        await ensureSchema(env)
      }
      const response = await route(request, env)
      // Occasional cleanup of old rate-limit events, off the request path.
      if (new URL(request.url).pathname.startsWith('/api/')) {
        ctx.waitUntil(pruneEvents(env, Date.now()))
      }
      return response
    } catch (err) {
      console.error('API error', err)
      return fail(500, 'SERVER_ERROR', 'The online service hit an error. Try again later.')
    }
  },
}
