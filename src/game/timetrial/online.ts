import { getSave } from '../menu/save'
import { UPGRADE_CATEGORY_IDS } from '../vehicles/upgrades'
import type {
  ApiHealth,
  GlobalLeaderboardResponse,
  LeaderboardResponse,
  PlayerIdentity,
  RivalSelection,
  SubmitResponse,
  WorldRecordInfo,
} from '../../online/types'
import type { GhostLap } from './types'

/**
 * Client for the Season 1 online API (same origin, under /api).
 *
 * Everything here is optional to the game: every call handles network
 * failure, timeouts and missing storage, so Time Trial keeps working fully
 * offline. Leaderboard answers and downloaded ghosts are cached in local
 * storage to make repeat visits fast and to allow offline rival racing.
 */

const API_BASE = '/api'
const REQUEST_TIMEOUT_MS = 8000
/** The CrazyGames build is a static upload with no game API: stay offline. */
const ONLINE_DISABLED = import.meta.env.MODE === 'crazygames'

const ID_KEY = 'apex-rush.tt.online.v1'
const LB_CACHE_PREFIX = 'apex-rush.tt.lb.v1.'
const WR_CACHE_KEY = 'apex-rush.tt.wr.v1'
const GHOST_CACHE_KEY = 'apex-rush.tt.ghosts.v1'
const RIVAL_KEY = 'apex-rush.tt.rival.v1'
const SUBMITTED_KEY = 'apex-rush.tt.submitted.v1'

const LB_CACHE_TTL_MS = 60_000
const GHOST_CACHE_TTL_MS = 7 * 24 * 3_600_000
/** Enough cached ghosts for the active rival plus a full set of favourites. */
const MAX_CACHED_GHOSTS = 8
const MAX_SUBMITTED = 64
const FAVOURITES_KEY = 'apex-rush.tt.favourites.v1'
/** Favourite rival ghosts kept per circuit. */
export const MAX_FAVOURITE_RIVALS = 8

/** Error raised by online calls; `code` is 'OFFLINE' for network failures. */
export class OnlineError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, message: string, status = 0) {
    super(message)
    this.name = 'OnlineError'
    this.code = code
    this.status = status
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const text = window.localStorage.getItem(key)
    if (!text) return fallback
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or unavailable: caching is optional.
  }
}

function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore unavailable storage.
  }
}

// ---------------------------------------------------------------- identity

let identity: PlayerIdentity | null | undefined

export function getOnlineIdentity(): PlayerIdentity | null {
  if (identity !== undefined) return identity
  const raw = readJson<Partial<PlayerIdentity> | null>(ID_KEY, null)
  if (
    raw &&
    typeof raw.playerId === 'string' &&
    typeof raw.token === 'string' &&
    typeof raw.name === 'string' &&
    /^[0-9a-f-]{36}$/i.test(raw.playerId) &&
    /^[0-9a-f]{32,128}$/i.test(raw.token)
  ) {
    identity = { playerId: raw.playerId, token: raw.token, name: raw.name }
  } else {
    identity = null
  }
  return identity
}

/** Drop the local guest identity (used by tests). */
export function clearOnlineIdentity(): void {
  identity = null
  removeKey(ID_KEY)
}

async function apiFetch(path: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  if (ONLINE_DISABLED) throw new OnlineError('OFFLINE', 'Online rankings are not available in this version.')
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(`${API_BASE}${path}`, { ...init, signal: controller.signal, credentials: 'omit' })
  } catch {
    throw new OnlineError('OFFLINE', 'Cannot reach the online service.')
  } finally {
    window.clearTimeout(timer)
  }
}

async function parseError(res: Response): Promise<OnlineError> {
  let code = `HTTP_${res.status}`
  let message = 'The online service refused the request.'
  try {
    const body = (await res.json()) as { code?: string; error?: string; message?: string }
    if (typeof body.code === 'string' && body.code) code = body.code
    else if (typeof body.error === 'string' && body.error) code = body.error
    if (typeof body.message === 'string' && body.message) message = body.message
  } catch {
    // Keep the generic message.
  }
  return new OnlineError(code, message, res.status)
}

let registering: Promise<PlayerIdentity> | null = null

/** Register a guest driver and store the identity locally. */
export async function registerOnline(driverName: string): Promise<PlayerIdentity> {
  const res = await apiFetch('/players', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: driverName }),
  })
  if (!res.ok) throw await parseError(res)
  const data = (await res.json()) as Partial<PlayerIdentity>
  if (typeof data.playerId !== 'string' || typeof data.token !== 'string' || typeof data.name !== 'string') {
    throw new OnlineError('BAD_RESPONSE', 'The online service sent an invalid reply.')
  }
  identity = { playerId: data.playerId, token: data.token, name: data.name }
  writeJson(ID_KEY, identity)
  return identity
}

async function renameOnline(id: PlayerIdentity, driverName: string): Promise<void> {
  try {
    const res = await apiFetch('/players/rename', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Id': id.playerId,
        'X-Player-Token': id.token,
      },
      body: JSON.stringify({ name: driverName }),
    })
    if (res.ok) {
      const data = (await res.json()) as { name?: string }
      if (typeof data.name === 'string') {
        identity = { ...id, name: data.name }
        writeJson(ID_KEY, identity)
      }
    }
  } catch {
    // A rename failure never blocks racing; the old name stays.
  }
}

/** Return the guest identity, registering or renaming it when needed. */
export async function ensureOnlineIdentity(driverName: string): Promise<PlayerIdentity> {
  const existing = getOnlineIdentity()
  if (existing) {
    if (existing.name !== driverName) void renameOnline(existing, driverName)
    return existing
  }
  if (!registering) {
    registering = registerOnline(driverName).finally(() => {
      registering = null
    })
  }
  return registering
}

/** True when a guest identity exists on this browser. */
export function hasOnlineIdentity(): boolean {
  return getOnlineIdentity() !== null
}

// ------------------------------------------------------------- leaderboard

export interface LeaderboardQuery {
  circuitId: string
  discipline?: string
  tier?: string
  vehicleId?: string
}

function leaderboardCacheKey(q: LeaderboardQuery, playerId: string | null): string {
  return `${q.circuitId}|${q.discipline ?? ''}|${q.tier ?? ''}|${q.vehicleId ?? ''}|${playerId ?? ''}`
}

export interface CachedBoard<T> {
  data: T
  cachedAt: number
  stale: boolean
}

function readCache<T>(key: string, ttlMs: number): CachedBoard<T> | null {
  const raw = readJson<{ at?: number; data?: T } | null>(LB_CACHE_PREFIX + key, null)
  if (!raw || typeof raw.at !== 'number' || !raw.data) return null
  const fresh = Date.now() - raw.at <= ttlMs
  return { data: raw.data, cachedAt: raw.at, stale: !fresh }
}

function writeCache(key: string, data: unknown): void {
  writeJson(LB_CACHE_PREFIX + key, { at: Date.now(), data })
}

function rememberWorldRecords(data: { worldRecords?: Record<string, WorldRecordInfo> }): void {
  if (!data.worldRecords || Object.keys(data.worldRecords).length === 0) return
  writeJson(WR_CACHE_KEY, { at: Date.now(), records: data.worldRecords })
}

/** Last known world record per circuit (from cache or the latest response). */
export function getCachedWorldRecords(): Record<string, WorldRecordInfo> {
  const raw = readJson<{ at?: number; records?: Record<string, WorldRecordInfo> } | null>(WR_CACHE_KEY, null)
  if (!raw || !raw.records || typeof raw.records !== 'object') return {}
  return raw.records
}

/** Fresh cached board for instant display, or null. */
export function peekLeaderboard(q: LeaderboardQuery, playerId: string | null): CachedBoard<LeaderboardResponse> | null {
  return readCache<LeaderboardResponse>(leaderboardCacheKey(q, playerId), LB_CACHE_TTL_MS)
}

/** Fresh cached global standings for instant display, or null. */
export function peekGlobalLeaderboard(playerId: string | null): CachedBoard<GlobalLeaderboardResponse> | null {
  return readCache<GlobalLeaderboardResponse>(`global|${playerId ?? ''}`, LB_CACHE_TTL_MS)
}

/** Fetch one circuit leaderboard. Falls back to a cached answer when offline. */
export async function fetchLeaderboard(
  q: LeaderboardQuery,
  playerId: string | null,
  opts: { force?: boolean } = {},
): Promise<CachedBoard<LeaderboardResponse>> {
  const key = leaderboardCacheKey(q, playerId)
  if (!opts.force) {
    const fresh = readCache<LeaderboardResponse>(key, LB_CACHE_TTL_MS)
    if (fresh && !fresh.stale) return fresh
  }
  const params = new URLSearchParams({ circuit: q.circuitId })
  if (q.discipline) params.set('class', q.discipline)
  if (q.tier) params.set('tier', q.tier)
  if (q.vehicleId) params.set('vehicle', q.vehicleId)
  if (playerId) params.set('playerId', playerId)
  try {
    const res = await apiFetch(`/leaderboard?${params.toString()}`)
    if (!res.ok) throw await parseError(res)
    const data = (await res.json()) as LeaderboardResponse
    writeCache(key, data)
    rememberWorldRecords(data)
    return { data, cachedAt: Date.now(), stale: false }
  } catch (err) {
    const cached = readCache<LeaderboardResponse>(key, Number.MAX_SAFE_INTEGER)
    if (cached) return { ...cached, stale: true }
    throw err
  }
}

/** Fetch the global driver standings. Falls back to a cached answer when offline. */
export async function fetchGlobalLeaderboard(
  playerId: string | null,
  opts: { force?: boolean } = {},
): Promise<CachedBoard<GlobalLeaderboardResponse>> {
  const key = `global|${playerId ?? ''}`
  if (!opts.force) {
    const fresh = readCache<GlobalLeaderboardResponse>(key, LB_CACHE_TTL_MS)
    if (fresh && !fresh.stale) return fresh
  }
  const params = new URLSearchParams({ scope: 'global' })
  if (playerId) params.set('playerId', playerId)
  try {
    const res = await apiFetch(`/leaderboard?${params.toString()}`)
    if (!res.ok) throw await parseError(res)
    const data = (await res.json()) as GlobalLeaderboardResponse
    writeCache(key, data)
    rememberWorldRecords(data)
    return { data, cachedAt: Date.now(), stale: false }
  } catch (err) {
    const cached = readCache<GlobalLeaderboardResponse>(key, Number.MAX_SAFE_INTEGER)
    if (cached) return { ...cached, stale: true }
    throw err
  }
}

/** Check whether the online service and its storage are ready. */
export async function checkOnlineHealth(): Promise<ApiHealth | null> {
  try {
    const res = await apiFetch('/health', {}, 5000)
    if (!res.ok) return null
    const data = (await res.json()) as ApiHealth
    return data && data.ok ? data : null
  } catch {
    return null
  }
}

// ----------------------------------------------------------------- ghosts

interface GhostCacheEntry {
  recordId: number
  at: number
  ghost: GhostLap
}

const ghostMemory = new Map<number, { at: number; ghost: GhostLap }>()

function readGhostCache(): GhostCacheEntry[] {
  const raw = readJson<GhostCacheEntry[] | null>(GHOST_CACHE_KEY, null)
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (e) =>
      e &&
      typeof e.recordId === 'number' &&
      typeof e.at === 'number' &&
      e.ghost &&
      Array.isArray(e.ghost.frames) &&
      e.ghost.frames.length >= 12,
  )
}

/** Validate and convert an unknown ghost payload into a GhostLap. */
export function validateGhostPayload(raw: unknown): GhostLap | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Record<string, unknown>
  if (g.v !== 1 || !Array.isArray(g.frames)) return null
  const durationMs = g.durationMs
  const sampleMs = g.sampleMs
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) return null
  if (typeof sampleMs !== 'number' || !Number.isFinite(sampleMs) || sampleMs < 10 || sampleMs > 200) return null
  const frames: number[] = []
  for (const v of g.frames) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    frames.push(Math.round(v))
  }
  if (frames.length < 12 || frames.length % 6 !== 0 || frames.length > 6200 * 6) return null
  return { v: 1, durationMs: Math.round(durationMs), sampleMs: Math.round(sampleMs), frames }
}

/** A downloaded ghost from local storage, or null. Synchronous (safe in race setup). */
export function getCachedGhost(recordId: number): GhostLap | null {
  const mem = ghostMemory.get(recordId)
  if (mem && Date.now() - mem.at <= GHOST_CACHE_TTL_MS) return mem.ghost
  const hit = readGhostCache().find((e) => e.recordId === recordId)
  if (!hit || Date.now() - hit.at > GHOST_CACHE_TTL_MS) return null
  ghostMemory.set(recordId, { at: hit.at, ghost: hit.ghost })
  return hit.ghost
}

/** Download one verified ghost lap and cache it. */
export async function downloadGhost(recordId: number): Promise<GhostLap> {
  const cached = getCachedGhost(recordId)
  if (cached) return cached
  const res = await apiFetch(`/ghost/${recordId}`)
  if (!res.ok) throw await parseError(res)
  let raw: unknown
  try {
    raw = await res.json()
  } catch {
    throw new OnlineError('BAD_GHOST', 'The ghost file could not be read.')
  }
  const ghost = validateGhostPayload(raw)
  if (!ghost) throw new OnlineError('BAD_GHOST', 'The ghost file is not valid.')
  const at = Date.now()
  ghostMemory.set(recordId, { at, ghost })
  const list = readGhostCache().filter((e) => e.recordId !== recordId)
  list.unshift({ recordId, at, ghost })
  const kept = list.slice(0, MAX_CACHED_GHOSTS)
  // Drop evicted ghosts from the memory cache too, so the cache size is the same in both places.
  const keptIds = new Set(kept.map((e) => e.recordId))
  for (const key of [...ghostMemory.keys()]) if (!keptIds.has(key)) ghostMemory.delete(key)
  for (const e of list.slice(MAX_CACHED_GHOSTS)) ghostMemory.delete(e.recordId)
  writeJson(GHOST_CACHE_KEY, kept)
  return ghost
}

export function clearGhostCache(): void {
  ghostMemory.clear()
  removeKey(GHOST_CACHE_KEY)
}

// ------------------------------------------------------------------ rivals

function readRivals(): Record<string, RivalSelection> {
  const raw = readJson<Record<string, RivalSelection> | null>(RIVAL_KEY, null)
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, RivalSelection> = {}
  for (const [circuitId, r] of Object.entries(raw)) {
    if (
      r &&
      typeof r.recordId === 'number' &&
      typeof r.circuitId === 'string' &&
      r.circuitId === circuitId &&
      typeof r.playerName === 'string' &&
      typeof r.lapMs === 'number' &&
      typeof r.vehicleId === 'string'
    ) {
      out[circuitId] = r
    }
  }
  return out
}

/** Selected rival ghost for one circuit, or null. */
export function getRivalSelection(circuitId: string): RivalSelection | null {
  return readRivals()[circuitId] ?? null
}

/** Store the rival ghost to race on one circuit. */
export function setRivalSelection(rival: RivalSelection): void {
  const all = readRivals()
  all[rival.circuitId] = rival
  writeJson(RIVAL_KEY, all)
}

/** Remove the rival ghost for one circuit. */
export function clearRivalSelection(circuitId: string): void {
  const all = readRivals()
  if (!(circuitId in all)) return
  delete all[circuitId]
  writeJson(RIVAL_KEY, all)
}

// -------------------------------------------------------------- favourites

function isRivalShape(circuitId: string, r: unknown): r is RivalSelection {
  if (!r || typeof r !== 'object') return false
  const x = r as Record<string, unknown>
  if (typeof x.recordId !== 'number' || !Number.isFinite(x.recordId)) return false
  if (x.circuitId !== circuitId) return false
  if (typeof x.playerName !== 'string' || typeof x.vehicleId !== 'string' || typeof x.vehicleName !== 'string') return false
  if (typeof x.lapMs !== 'number' || !Number.isFinite(x.lapMs) || x.lapMs <= 0) return false
  if (typeof x.date !== 'number' || !Number.isFinite(x.date)) return false
  if (x.sectors !== null && x.sectors !== undefined) {
    if (!Array.isArray(x.sectors) || x.sectors.length !== 3 || !x.sectors.every((v) => typeof v === 'number' && Number.isFinite(v))) return false
  }
  return true
}

function readFavourites(): Record<string, RivalSelection[]> {
  const raw = readJson<Record<string, unknown> | null>(FAVOURITES_KEY, null)
  const out: Record<string, RivalSelection[]> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [circuitId, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue
    const clean: RivalSelection[] = []
    for (const item of list) {
      if (!isRivalShape(circuitId, item)) continue
      if (clean.some((r) => r.recordId === item.recordId)) continue
      clean.push(item)
      if (clean.length >= MAX_FAVOURITE_RIVALS) break
    }
    if (clean.length > 0) out[circuitId] = clean
  }
  return out
}

/** Saved favourite rival ghosts for one circuit (newest first). */
export function getFavouriteRivals(circuitId: string): RivalSelection[] {
  return readFavourites()[circuitId] ?? []
}

export function isFavouriteRival(circuitId: string, recordId: number): boolean {
  return getFavouriteRivals(circuitId).some((r) => r.recordId === recordId)
}

/**
 * Save a rival ghost to the favourites list for its circuit. The caller
 * downloads the ghost first (so it is cached for offline use). Returns false
 * when the record is invalid or the list for that circuit is full.
 */
export function addFavouriteRival(rival: RivalSelection): boolean {
  if (!isRivalShape(rival.circuitId, rival)) return false
  const all = readFavourites()
  const list = (all[rival.circuitId] ?? []).filter((r) => r.recordId !== rival.recordId)
  if (list.length >= MAX_FAVOURITE_RIVALS) return false
  list.unshift({ ...rival, sectors: rival.sectors ?? null })
  all[rival.circuitId] = list
  writeJson(FAVOURITES_KEY, all)
  return true
}

/** Remove one favourite rival for a circuit. The active rival is unchanged. */
export function removeFavouriteRival(circuitId: string, recordId: number): void {
  const all = readFavourites()
  const list = all[circuitId]
  if (!list) return
  const next = list.filter((r) => r.recordId !== recordId)
  if (next.length === 0) delete all[circuitId]
  else all[circuitId] = next
  writeJson(FAVOURITES_KEY, all)
}

/** Drop every favourite (used by tests). */
export function clearFavouriteRivals(): void {
  removeKey(FAVOURITES_KEY)
}

// ------------------------------------------------------------- submission

export interface LocalLapSubmission {
  circuitId: string
  vehicleId: string
  lapMs: number
  sectors: [number, number, number]
  ghost: GhostLap
}

/** Total installed upgrade levels of one car in the local save (0..30). */
export function getVehicleTunePoints(vehicleId: string): number {
  const levels = getSave().garage.upgradesByVehicle[vehicleId]
  if (!levels) return 0
  let sum = 0
  for (const id of UPGRADE_CATEGORY_IDS) sum += Math.max(0, Math.min(5, Math.floor(levels[id] ?? 0)))
  return sum
}

function submittedKey(playerId: string, sub: LocalLapSubmission): string {
  return `${playerId}|${sub.circuitId}|${sub.vehicleId}|${sub.lapMs}`
}

/** Last submission reply for this exact local best, or null. */
export function getLastSubmission(playerId: string, sub: LocalLapSubmission): SubmitResponse | null {
  const map = readJson<Record<string, SubmitResponse>>(SUBMITTED_KEY, {})
  return map[submittedKey(playerId, sub)] ?? null
}

function rememberSubmission(playerId: string, sub: LocalLapSubmission, reply: SubmitResponse): void {
  const map = readJson<Record<string, SubmitResponse>>(SUBMITTED_KEY, {})
  map[submittedKey(playerId, sub)] = reply
  const keys = Object.keys(map)
  for (let i = MAX_SUBMITTED; i < keys.length; i++) delete map[keys[i]]
  writeJson(SUBMITTED_KEY, map)
}

/**
 * Submit a personal-best lap with its ghost. Returns a SubmitResponse in
 * every case: accepted, rejected, duplicate, slower than the stored best, or
 * offline (accepted false, code 'OFFLINE'). Never throws.
 */
export async function submitLap(
  sub: LocalLapSubmission,
  driverName: string,
  opts: { force?: boolean } = {},
): Promise<SubmitResponse> {
  const ghost = validateGhostPayload(sub.ghost)
  if (!ghost) return { accepted: false, code: 'MALFORMED_GHOST', message: 'No valid ghost is saved for this lap.' }
  const sectors: [number, number, number] = [
    Math.round(sub.sectors[0]),
    Math.round(sub.sectors[1]),
    Math.round(sub.sectors[2]),
  ]
  let id: PlayerIdentity
  try {
    id = await ensureOnlineIdentity(driverName)
  } catch (err) {
    const e = err instanceof OnlineError ? err : null
    return { accepted: false, code: e?.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'OFFLINE', message: e?.message ?? 'Online service unavailable.' }
  }
  if (!opts.force) {
    const last = getLastSubmission(id.playerId, { ...sub, sectors })
    if (last && (last.accepted || last.code === 'DUPLICATE' || last.code === 'SLOWER_THAN_PB')) return last
  }
  const body = {
    circuitId: sub.circuitId,
    vehicleId: sub.vehicleId,
    lapMs: Math.round(sub.lapMs),
    sectors,
    tune: getVehicleTunePoints(sub.vehicleId),
    ghost,
  }
  try {
    const res = await apiFetch(
      '/records',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Player-Id': id.playerId,
          'X-Player-Token': id.token,
        },
        body: JSON.stringify(body),
      },
      15_000,
    )
    let reply: SubmitResponse
    if (res.ok) {
      reply = (await res.json()) as SubmitResponse
    } else {
      const e = await parseError(res)
      reply = { accepted: false, code: e.code, message: e.message }
    }
    // Cache durable answers only; rate limits and server errors may be retried.
    if (reply.accepted || reply.code === 'DUPLICATE' || reply.code === 'SLOWER_THAN_PB') {
      rememberSubmission(id.playerId, { ...sub, sectors }, reply)
    }
    return reply
  } catch (err) {
    const e = err instanceof OnlineError ? err : null
    return { accepted: false, code: 'OFFLINE', message: e?.message ?? 'Online service unavailable.' }
  }
}

/** Short status text for a submission reply, used on the results screen. */
export function submissionStatusText(reply: SubmitResponse): { label: string; detail: string; tone: string } {
  if (reply.accepted && reply.status === 'verified') {
    const rank = typeof reply.rank === 'number' ? `WORLD RANK #${reply.rank}` : 'ON THE BOARD'
    const gap = typeof reply.gapToWrMs === 'number' && reply.gapToWrMs > 0 ? ` · +${(reply.gapToWrMs / 1000).toFixed(3)} s TO WORLD RECORD` : ' · WORLD RECORD'
    return { label: 'VERIFIED', detail: `${rank}${gap}`, tone: 'ok' }
  }
  if (reply.accepted && reply.status === 'flagged') {
    return {
      label: 'FLAGGED FOR REVIEW',
      detail: 'Saved for you, hidden from public boards. Reason: ' + (reply.flags?.join(', ') || 'under review'),
      tone: 'warn',
    }
  }
  switch (reply.code) {
    case 'OFFLINE':
      return { label: 'OFFLINE', detail: 'Saved locally only. Online upload will retry on your next personal best.', tone: 'muted' }
    case 'DUPLICATE':
      return { label: 'ALREADY SUBMITTED', detail: 'This lap is already on your online record.', tone: 'muted' }
    case 'SLOWER_THAN_PB':
      return { label: 'ONLINE BEST KEPT', detail: 'Your online best for this car is faster than this session.', tone: 'muted' }
    case 'RATE_LIMITED':
      return { label: 'UPLOAD LIMIT', detail: reply.message ?? 'Wait a moment before the next upload.', tone: 'warn' }
    case 'UNAUTHORIZED':
      return { label: 'DRIVER ID REJECTED', detail: 'The online driver identity could not be verified.', tone: 'warn' }
    default:
      return { label: 'NOT ACCEPTED', detail: reply.message ?? 'The lap was refused by the online checker.', tone: 'warn' }
  }
}

/** Compact date for tables: "25 DEC 2026". */
export function formatRecordDate(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '—'
  const d = new Date(ts)
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
