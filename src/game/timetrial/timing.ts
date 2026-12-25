import { SECTOR_COUNT } from './circuits'
import { ghostTimeAtProgress, type GhostTrack } from './ghostTrack'
import type { LapResult, SectorEvent, TimingEvent } from './types'

/** Records and ghost used as the reference pace for the current session. */
export interface TimeTrialReference {
  personalBestMs: number | null
  pbSectorCumMs: [number, number, number] | null
  sectorBestMs: [number | null, number | null, number | null]
  ghost: GhostTrack | null
  /** Optional rival ghost for live pace comparison. Personal best logic is unchanged. */
  paceGhost?: GhostTrack | null
  /** Cumulative sector times of the rival ghost (null when unknown). */
  paceCumMs?: [number, number, number] | null
  /** Short display name of the rival. */
  paceName?: string | null
}

export const EMPTY_TIME_TRIAL_REFERENCE: TimeTrialReference = {
  personalBestMs: null,
  pbSectorCumMs: null,
  sectorBestMs: [null, null, null],
  ghost: null,
}

export interface TimeTrialTimingOptions {
  trackCount: number
  trackLengthM: number
  /** 0 means unlimited practice. */
  totalLaps: number
  reference: TimeTrialReference
}

const INVALID_TEXT: Record<string, string> = {
  RESET: 'LAP INVALID · CAR RESET',
  SHORTCUT: 'LAP INVALID · SHORTCUT',
  BACKWARDS: 'LAP INVALID · WRONG WAY',
  'TOO FAST': 'LAP INVALID · IMPOSSIBLE TIME',
  INCOMPLETE: 'LAP INVALID · INCOMPLETE',
}

export function invalidReasonText(reason: string): string {
  if (!reason) return ''
  return INVALID_TEXT[reason] ?? `LAP INVALID · ${reason.toUpperCase()}`
}

/**
 * Reliable lap, sector and session timing for Time Trial.
 *
 * Rules that keep records honest:
 * - A lap only completes when all three sectors were visited in order and the
 *   car crosses the start/finish line forwards.
 * - Laps shorter than a physically possible lap are rejected.
 * - Large jumps in track position (teleport or cutting the course) and
 *   backwards line crossings invalidate the current lap.
 * - A car reset invalidates the current lap. Invalid laps never set records.
 * - Boundary times are interpolated inside the physics step, so splits stay
 *   accurate regardless of frame rate.
 */
export class TimeTrialTiming {
  readonly totalLaps: number
  readonly count: number
  readonly boundary1: number
  readonly boundary2: number
  private readonly minLapMs: number
  private readonly teleportSamples: number
  private reference: TimeTrialReference

  private active = false
  private finished = false
  private prevIndex = 0
  private prevLapMs = 0
  private lastNowMs = 0
  private lapStartMs = 0
  private lapNum = 1
  private maxSector = 0
  private sectorTimes: number[] = []
  private currentInvalid = ''
  private lapTopMph = 0
  private lapResults: LapResult[] = []
  private events: TimingEvent[] = []
  private sessionBest: number | null = null
  private lastLap: number | null = null
  private lastSectorDelta: number | null = null

  constructor(opts: TimeTrialTimingOptions) {
    this.totalLaps = Math.max(0, Math.floor(opts.totalLaps))
    this.count = Math.max(SECTOR_COUNT * 2, Math.floor(opts.trackCount))
    this.boundary1 = Math.floor(this.count / SECTOR_COUNT)
    this.boundary2 = Math.floor((this.count * 2) / SECTOR_COUNT)
    // No real car can average 95 m/s (about 212 mph) around this circuit.
    this.minLapMs = Math.max(4000, (opts.trackLengthM / 95) * 1000)
    this.teleportSamples = Math.max(10, Math.ceil(25 / Math.max(0.2, opts.trackLengthM / this.count)))
    this.reference = opts.reference
  }

  get isActive(): boolean {
    return this.active
  }

  get isFinished(): boolean {
    return this.finished
  }

  get currentLapNumber(): number {
    return this.lapNum
  }

  get completedCount(): number {
    return this.lapResults.length
  }

  get results(): readonly LapResult[] {
    return this.lapResults
  }

  get sessionBestMs(): number | null {
    return this.sessionBest
  }

  get lastLapMs(): number | null {
    return this.lastLap
  }

  get personalBestMs(): number | null {
    return this.reference.personalBestMs
  }

  get sectorSplits(): ReadonlyArray<number> {
    return this.sectorTimes
  }

  /** Sector currently being driven, 1..3. */
  get currentSector(): 1 | 2 | 3 {
    return (Math.min(SECTOR_COUNT, this.maxSector + 1) as 1 | 2 | 3)
  }

  get invalidReason(): string {
    return this.currentInvalid
  }

  get invalidText(): string {
    return invalidReasonText(this.currentInvalid)
  }

  get currentReference(): TimeTrialReference {
    return this.reference
  }

  /** True when a rival ghost is the live pace reference. */
  get hasRivalPace(): boolean {
    return !!this.reference.paceGhost
  }

  /** Label for the live gap indicator. */
  get deltaLabel(): string {
    const ref = this.reference
    if (ref.paceGhost) {
      const name = (ref.paceName ?? 'RIVAL').toUpperCase().slice(0, 12)
      return `GAP TO ${name}`
    }
    return 'GAP TO PB'
  }

  /** Cumulative sector times of whichever ghost is the live reference. */
  private referenceCum(): [number, number, number] | null {
    const ref = this.reference
    if (ref.paceGhost) return ref.paceCumMs ?? null
    return ref.pbSectorCumMs
  }

  setReference(reference: TimeTrialReference): void {
    this.reference = reference
  }

  /** Begin timing at the green light. Race time starts at 0. */
  begin(nowMs = 0): void {
    if (this.active || this.finished) return
    this.active = true
    this.lapStartMs = nowMs
    this.lastNowMs = nowMs
    this.prevLapMs = 0
  }

  /** Stop timing (session finished or ended from the pause menu). */
  stop(): void {
    this.active = false
    this.finished = true
  }

  /** Current lap time in ms. */
  currentLapMs(nowMs: number): number {
    if (!this.active) return 0
    return Math.max(0, nowMs - this.lapStartMs)
  }

  /** Remove and return pending events since the last call. */
  drainEvents(): TimingEvent[] {
    if (this.events.length === 0) return []
    const out = this.events
    this.events = []
    return out
  }

  /**
   * Invalidate the current lap, e.g. after a car reset or falling off track.
   * The lap timer keeps running; the lap completes at the line as invalid.
   */
  invalidate(reason: string, trackIndex: number): void {
    if (!this.active || this.finished) return
    if (!this.currentInvalid) this.currentInvalid = reason
    this.prevIndex = Math.max(0, Math.min(this.count - 1, Math.round(trackIndex)))
    this.prevLapMs = Math.max(0, this.lastNowMs - this.lapStartMs)
  }

  private sectorOf(index: number): number {
    if (index < this.boundary1) return 0
    if (index < this.boundary2) return 1
    return 2
  }

  /** One physics step while racing. `nowMs` is the session race time. */
  update(index: number, nowMs: number, speedMph: number): void {
    if (!this.active || this.finished) return
    if (!Number.isFinite(index) || !Number.isFinite(nowMs)) return
    this.lastNowMs = nowMs
    const lapMs = Math.max(0, nowMs - this.lapStartMs)
    this.lapTopMph = Math.max(this.lapTopMph, speedMph)
    const n = this.count
    const idx = Math.max(0, Math.min(n - 1, Math.round(index)))
    const prev = this.prevIndex
    if (idx === prev) return

    const raw = idx - prev
    const wrapped = raw > n / 2 ? raw - n : raw < -n / 2 ? raw + n : raw
    if (Math.abs(wrapped) > this.teleportSamples) {
      // Impossible jump in one step: teleport or a cut across the course.
      if (!this.currentInvalid) this.currentInvalid = 'SHORTCUT'
      this.prevIndex = idx
      this.prevLapMs = lapMs
      return
    }

    const prevLapMs = this.prevLapMs
    this.prevLapMs = lapMs

    // Forward crossing of the start/finish line (index wraps from high to low).
    if (prev > n * 0.7 && idx < n * 0.3) {
      const fraction = (n - prev) / (n - prev + idx || 1)
      const lineMs = prevLapMs + (lapMs - prevLapMs) * Math.max(0, Math.min(1, fraction))
      this.prevIndex = idx
      this.handleLineCrossing(lineMs)
      return
    }
    // Backwards crossing of the line: wrong way, lap is invalid.
    if (prev < n * 0.3 && idx > n * 0.7) {
      if (!this.currentInvalid) this.currentInvalid = 'BACKWARDS'
      this.prevIndex = idx
      return
    }

    this.prevIndex = idx

    const section = this.sectorOf(idx)
    if (section > this.maxSector) {
      if (section > this.maxSector + 1) {
        if (!this.currentInvalid) this.currentInvalid = 'SHORTCUT'
      }
      let fromIdx = prev
      let fromMs = prevLapMs
      for (let s = this.maxSector + 1; s <= section; s++) {
        const boundary = s === 1 ? this.boundary1 : this.boundary2
        const span = idx - fromIdx
        const fraction = span !== 0 ? (boundary - fromIdx) / span : 0
        const splitMs = fromMs + (lapMs - fromMs) * Math.max(0, Math.min(1, fraction))
        this.recordSector((s === 1 ? 1 : 2) as 1 | 2, splitMs, !this.currentInvalid)
        fromIdx = boundary
        fromMs = splitMs
      }
      this.maxSector = section
    }
  }

  private recordSector(sector: 1 | 2 | 3, splitMs: number, valid: boolean): void {
    const prevCum = sector === 1 ? 0 : (this.sectorTimes[sector - 2] ?? 0)
    const sectorMs = Math.max(0, Math.round(splitMs - prevCum))
    const roundedSplit = Math.max(0, Math.round(splitMs))
    this.sectorTimes[sector - 1] = roundedSplit
    const ref = this.reference
    const refCum = this.referenceCum()
    const deltaMs = valid && refCum ? roundedSplit - refCum[sector - 1] : null
    const best = ref.sectorBestMs[sector - 1]
    const isSectorBest = valid && (best === null || sectorMs < best)
    if (valid) this.lastSectorDelta = deltaMs
    const ev: SectorEvent = {
      sector,
      splitMs: roundedSplit,
      sectorMs,
      deltaMs,
      isSectorBest,
      valid,
    }
    this.events.push({ type: 'sector', ...ev })
  }

  private handleLineCrossing(lineMs: number): void {
    const lapMsFinal = Math.max(0, Math.round(lineMs))
    const completedSectors = this.maxSector >= SECTOR_COUNT - 1
    const tooShort = lapMsFinal < this.minLapMs
    if (!completedSectors || tooShort) {
      // Crossing without a full circuit, or faster than any real car can go:
      // the lap is not counted and the next lap is timed from this crossing,
      // so the sector state can never get stuck on the old lap.
      this.startNextLap(lineMs)
      return
    }

    const ref = this.reference
    const valid = !this.currentInvalid
    this.recordSector(3, lineMs, valid)
    const cum1 = this.sectorTimes[0] ?? 0
    const cum2 = this.sectorTimes[1] ?? 0
    const sectorMs: [number, number, number] | null =
      cum1 > 0 && cum2 > cum1 && lapMsFinal > cum2 ? [cum1, cum2 - cum1, lapMsFinal - cum2] : null
    const refCum = this.referenceCum()
    const sectorDeltaMs: [number | null, number | null, number | null] =
      valid && refCum
        ? [cum1 - refCum[0], cum2 - refCum[1], lapMsFinal - refCum[2]]
        : [null, null, null]
    const isPersonalBest = valid && (ref.personalBestMs === null || lapMsFinal < ref.personalBestMs)
    const isSessionBest = valid && (this.sessionBest === null || lapMsFinal < this.sessionBest)

    const result: LapResult = {
      lap: this.lapNum,
      timeMs: lapMsFinal,
      sectorMs,
      sectorDeltaMs,
      valid,
      invalidReason: valid ? '' : this.currentInvalid,
      isPersonalBest,
      isSessionBest,
      topMph: this.lapTopMph,
    }
    this.lapResults.push(result)
    this.lastLap = lapMsFinal
    if (isSessionBest) this.sessionBest = lapMsFinal
    this.events.push({ type: 'lap', lap: result })

    // Start the next lap from the exact line-crossing time.
    this.startNextLap(lineMs)

    if (this.totalLaps > 0 && this.lapResults.length >= this.totalLaps) {
      this.finished = true
      this.active = false
      this.events.push({ type: 'complete' })
    }
  }

  /** Reset the per-lap state; the next lap is timed from the line crossing. */
  private startNextLap(lineMs: number): void {
    this.lapNum += 1
    this.lapStartMs += lineMs
    this.prevLapMs = 0
    this.maxSector = 0
    this.sectorTimes = []
    this.currentInvalid = ''
    this.lapTopMph = 0
    this.lastSectorDelta = null
  }

  /**
   * Live gap to the reference pace (rival ghost when selected, otherwise the
   * personal-best ghost or sector splits). Negative means faster than the
   * reference at this point of the lap.
   */
  liveDeltaMs(nowMs: number, trackIndex: number): number | null {
    if (!this.active || this.finished) return null
    if (this.currentInvalid) return null
    const ref = this.reference
    const elapsed = Math.max(0, nowMs - this.lapStartMs)
    const idx = Math.max(0, Math.min(this.count - 1, trackIndex))
    if (ref.paceGhost) {
      const t = ghostTimeAtProgress(ref.paceGhost, idx)
      return t !== null ? Math.round(elapsed - t) : null
    }
    if (ref.personalBestMs === null) return null
    if (ref.ghost) {
      const t = ghostTimeAtProgress(ref.ghost, idx)
      if (t !== null) return Math.round(elapsed - t)
    }
    return this.lastSectorDelta
  }
}
