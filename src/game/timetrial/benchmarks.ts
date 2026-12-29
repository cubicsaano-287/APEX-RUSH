import { formatLapMs } from './circuits'
import { formatTime } from '../utils'

/**
 * Trackmania-style benchmark targets. Every circuit has five fixed target times
 * (bronze, silver, gold, trackmaster, champion) plus a WR target.
 *
 * The WR target is the faster of:
 *  - the APEX AI benchmark lap (a fixed time set by the game, not a player), and
 *  - the real online world record for the circuit, when one exists.
 */

export type BenchmarkLevelId = 'bronze' | 'silver' | 'gold' | 'trackmaster' | 'champion' | 'wr'

export interface BenchmarkLevel {
  id: BenchmarkLevelId
  label: string
  /** Badge colour. Trackmaster is green. */
  color: string
  timeMs: number
  /** Driver or AI that holds this target time (WR only). */
  holder?: string
  /** True when the WR target is the real online world record. */
  onlineWr?: boolean
}

export interface OnlineWr {
  lapMs: number
  playerName: string
}

export const BENCHMARK_ORDER: readonly BenchmarkLevelId[] = [
  'bronze',
  'silver',
  'gold',
  'trackmaster',
  'champion',
  'wr',
]

export const BENCHMARK_META: Record<BenchmarkLevelId, { label: string; color: string }> = {
  bronze: { label: 'BRONZE', color: '#cd8a57' },
  silver: { label: 'SILVER', color: '#c7d0da' },
  gold: { label: 'GOLD', color: '#ffd24a' },
  trackmaster: { label: 'TRACKMASTER', color: '#35e07a' },
  champion: { label: 'CHAMPION', color: '#ff5a4d' },
  wr: { label: 'WR', color: '#8ef0ff' },
}

/** Name shown as the holder of the benchmark WR target. */
export const BENCHMARK_WR_HOLDER = 'APEX AI'

/**
 * GOLD target in milliseconds per circuit: Expert AI pace measured on the
 * current build. Other targets scale from GOLD.
 */
const GOLD_MS: Record<string, number> = {
  coastal: 36330,
  neon: 31330,
  desert: 31900,
  mountain: 30520,
  tropical: 45730,
}

const SCALE: Record<BenchmarkLevelId, number> = {
  bronze: 1.08,
  silver: 1.04,
  gold: 1,
  trackmaster: 0.94,
  champion: 0.88,
  wr: 0.85,
}

const round10 = (ms: number): number => Math.round(ms / 10) * 10

const cache = new Map<string, BenchmarkLevel[]>()

function baseLevels(circuitId: string): BenchmarkLevel[] | null {
  const cached = cache.get(circuitId)
  if (cached) return cached
  const gold = GOLD_MS[circuitId]
  if (gold === undefined) return null
  const levels = BENCHMARK_ORDER.map((id) => ({
    id,
    label: BENCHMARK_META[id].label,
    color: BENCHMARK_META[id].color,
    timeMs: round10(gold * SCALE[id]),
    ...(id === 'wr' ? { holder: BENCHMARK_WR_HOLDER } : {}),
  }))
  cache.set(circuitId, levels)
  return levels
}

/**
 * All targets for one circuit. When an online world record is faster than the
 * benchmark WR, it becomes the WR target (the holder is the real driver).
 */
export function getBenchmarkLevels(circuitId: string, onlineWr?: OnlineWr | null): BenchmarkLevel[] | null {
  const levels = baseLevels(circuitId)
  if (!levels) return null
  return levels.map((level) => {
    if (level.id !== 'wr' || !onlineWr || onlineWr.lapMs >= level.timeMs) return level
    return { ...level, timeMs: onlineWr.lapMs, holder: onlineWr.playerName, onlineWr: true }
  })
}

/** Fixed benchmark WR time for a circuit (the APEX AI target). */
export function getBenchmarkWrMs(circuitId: string): number | null {
  const wr = baseLevels(circuitId)?.find((l) => l.id === 'wr')
  return wr ? wr.timeMs : null
}

export interface LapBenchmarkResult {
  /** Highest target reached, or null when the lap is slower than BRONZE. */
  level: BenchmarkLevel | null
  /** Next faster target still to beat, or null after WR. */
  next: BenchmarkLevel | null
  /** Time still to find for the next target in ms (null when WR is reached). */
  gapMs: number | null
}

/** Medal and next target for one lap time. */
export function benchmarkForLap(
  circuitId: string,
  lapMs: number,
  onlineWr?: OnlineWr | null,
): LapBenchmarkResult {
  const levels = getBenchmarkLevels(circuitId, onlineWr) ?? []
  let index = -1
  for (let i = 0; i < levels.length; i++) {
    if (lapMs <= levels[i].timeMs) index = i
    else break
  }
  if (index < 0) return { level: null, next: levels[0] ?? null, gapMs: levels[0] ? lapMs - levels[0].timeMs : null }
  const next = levels[index + 1] ?? null
  return {
    level: levels[index],
    next,
    gapMs: next ? lapMs - next.timeMs : null,
  }
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface BenchChipOptions {
  /** Lap time to mark earned targets. */
  lapMs?: number | null
  /** Real online world record for this circuit, when one exists. */
  onlineWr?: OnlineWr | null
}

/** Target chips for one circuit: BRONZE | SILVER | GOLD | TRACKMASTER | CHAMPION | WR. */
export function benchmarkChipsHtml(circuitId: string, opts: BenchChipOptions = {}): string {
  const levels = getBenchmarkLevels(circuitId, opts.onlineWr)
  if (!levels) return ''
  const lapMs = opts.lapMs ?? null
  let bestIndex = -1
  if (lapMs !== null) {
    for (let i = 0; i < levels.length; i++) if (lapMs <= levels[i].timeMs) bestIndex = i
  }
  return levels
    .map((level, i) => {
      const earned = lapMs !== null && lapMs <= level.timeMs
      const title =
        level.id === 'wr'
          ? `${level.label} target ${formatLapMs(level.timeMs)} · ${level.holder ?? BENCHMARK_WR_HOLDER}${level.onlineWr ? ' (online world record)' : ' (benchmark lap, not a player)'}`
          : `${level.label} target ${formatLapMs(level.timeMs)}`
      return `<span class="bench-chip bench-${level.id}${earned ? ' is-earned' : ''}${i === bestIndex ? ' is-best' : ''}" data-bench-level="${level.id}" title="${esc(title)}"><em>${esc(level.label)}</em><b>${formatLapMs(level.timeMs)}</b></span>`
    })
    .join('')
}

/** Medal badge and gap to the next target for a lap time. */
export function benchmarkResultHtml(circuitId: string, lapMs: number | null | undefined, onlineWr?: OnlineWr | null): string {
  if (lapMs === null || lapMs === undefined || !Number.isFinite(lapMs)) {
    return '<span class="bench-result is-none">NO LAP YET</span>'
  }
  const r = benchmarkForLap(circuitId, lapMs, onlineWr)
  if (!r.level) {
    return `<span class="bench-result is-none">NO MEDAL${r.gapMs !== null && r.next ? ` · ${(r.gapMs / 1000).toFixed(2)} s to ${esc(r.next.label)}` : ''}</span>`
  }
  const gap = r.next
    ? `<em class="bench-gap">${((r.gapMs ?? 0) / 1000).toFixed(2)} s to ${esc(r.next.label)}</em>`
    : '<em class="bench-gap">BENCHMARK WR BEATEN</em>'
  return `<span class="bench-result"><span class="bench-medal bench-${r.level.id}" data-medal-earned="${r.level.id}">${esc(r.level.label)}</span>${gap}</span>`
}

export interface BenchStripOptions extends BenchChipOptions {
  /** Small heading, default "BENCHMARK TARGETS". */
  title?: string
}

/** Full benchmark block used on the online board and the results screen. */
export function benchmarkStripHtml(circuitId: string, opts: BenchStripOptions = {}): string {
  const levels = getBenchmarkLevels(circuitId, opts.onlineWr)
  if (!levels) return ''
  const wr = levels[levels.length - 1]
  const wrNote = wr.onlineWr
    ? `WR target is the current online world record by ${esc(wr.holder ?? '')}.`
    : `WR target is the ${BENCHMARK_WR_HOLDER} benchmark lap, not a player record.`
  const result =
    opts.lapMs !== undefined && opts.lapMs !== null
      ? `<div class="tt-bench-result">${benchmarkResultHtml(circuitId, opts.lapMs, opts.onlineWr)}</div>`
      : ''
  return `
    <div class="tt-bench" data-bench-strip="${esc(circuitId)}">
      <div class="tt-bench-head">
        <span class="tt-bench-title">${esc(opts.title ?? 'BENCHMARK TARGETS')}</span>
        <span class="tt-bench-sub">MEDALS FOR EVERY DRIVER</span>
      </div>
      <div class="tt-bench-chips">${benchmarkChipsHtml(circuitId, opts)}</div>
      ${result}
      <p class="tt-bench-note">Fixed target times for every driver. ${wrNote}</p>
    </div>`
}

/** Compact text form of a target time, e.g. "36.33 s". */
export function benchmarkSeconds(circuitId: string, id: BenchmarkLevelId): string {
  const level = getBenchmarkLevels(circuitId)?.find((l) => l.id === id)
  return level ? formatTime(level.timeMs) : '—'
}
