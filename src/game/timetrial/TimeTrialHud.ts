import { formatGapMs, formatLapMs } from './circuits'
import { invalidReasonText } from './timing'
import type { LapResult, SectorEvent, TimeTrialConfig } from './types'

export interface TimeTrialHudState {
  sessionMs: number
  lap: number
  currentLapMs: number
  lastLapMs: number | null
  sessionBestMs: number | null
  personalBestMs: number | null
  deltaMs: number | null
  currentSector: 1 | 2 | 3
  sectorSplits: ReadonlyArray<number>
  sectorBestMs: [number | null, number | null, number | null]
  ghostState: 'on' | 'off' | 'none'
  /** Label for the live gap, e.g. "GAP TO PB" or "GAP TO ALEX". */
  deltaLabel?: string
  /** Short chip text: "GHOST ON", "RIVAL GHOST", "GHOST OFF" or "NO GHOST". */
  ghostLabel?: string
  invalidText: string
}

type FlashTone = 'pb' | 'session' | 'invalid'

/**
 * Dedicated Time Trial HUD. It sits over the existing speed, tach, nitro and
 * minimap HUD and replaces the race lap/position panels.
 */
export class TimeTrialHud {
  private readonly root: HTMLDivElement
  private readonly sessionEl: HTMLElement
  private readonly lapEl: HTMLElement
  private readonly currentEl: HTMLElement
  private readonly lastEl: HTMLElement
  private readonly bestEl: HTMLElement
  private readonly pbEl: HTMLElement
  private readonly deltaEl: HTMLElement
  private readonly deltaLabelEl: HTMLElement
  private readonly ghostEl: HTMLElement
  private readonly invalidEl: HTMLElement
  private readonly sectorCurrentEl: HTMLElement
  private readonly sectorLiveEl: HTMLElement
  private readonly flashEl: HTMLElement
  private readonly cells: Array<{
    time: HTMLElement
    delta: HTMLElement
    pb: HTMLElement
    root: HTMLElement
  }> = []
  private readonly totalLaps: number
  private readonly pendingSectors: Array<{ splitMs: number; deltaMs: number | null; isSectorBest: boolean } | null> = [
    null,
    null,
    null,
  ]
  private lastLapSeen = 1
  private flashTimer = 0
  private lastDeltaText = ''
  private lastDeltaClass = ''

  constructor(host: HTMLElement, config: TimeTrialConfig) {
    this.totalLaps = config.totalLaps
    const sectorCells = [1, 2, 3]
      .map(
        (s) => `
          <div class="tt-hud-sec" data-tt-sector="${s}">
            <div class="tt-hud-sec-top"><span>S${s}</span><em class="tt-sec-delta"></em></div>
            <b class="tt-sec-time">—</b>
            <small class="tt-sec-pb">BEST —</small>
          </div>`,
      )
      .join('')
    const root = document.createElement('div')
    root.id = 'tt-hud'
    root.innerHTML = `
      <div class="tt-hud-panel tt-hud-main">
        <div class="tt-hud-top">
          <span class="tt-hud-kicker">TIME TRIAL</span>
          <span id="tt-lap" class="tt-hud-lap">LAP 1</span>
        </div>
        <div id="tt-session" class="tt-hud-session">SESSION 0:00.000</div>
        <div class="tt-hud-current-row">
          <span class="tt-hud-label">LAP TIME</span>
          <b id="tt-current" class="tt-hud-current">0:00.000</b>
        </div>
        <div class="tt-hud-times">
          <div><span>LAST</span><b id="tt-last">--:--.---</b></div>
          <div><span>BEST</span><b id="tt-best">--:--.---</b></div>
          <div><span>PB</span><b id="tt-pb">--:--.---</b></div>
        </div>
        <div class="tt-hud-delta-row">
          <span id="tt-delta-label" class="tt-hud-label">GAP TO PB</span>
          <b id="tt-delta" class="tt-delta">—</b>
          <span id="tt-ghost" class="tt-ghost-chip">GHOST ON</span>
        </div>
        <div id="tt-invalid" class="tt-hud-invalid" hidden></div>
      </div>
      <div class="tt-hud-panel tt-hud-sectors">
        <div class="tt-hud-sec-head">
          <span id="tt-sec-current">SECTOR 1</span>
          <b id="tt-sec-live">0:00.000</b>
        </div>
        <div class="tt-hud-sec-grid">${sectorCells}</div>
      </div>
      <div id="tt-flash" class="tt-hud-flash" aria-live="polite"></div>
    `
    host.appendChild(root)
    this.root = root
    const q = <T extends Element>(sel: string): T => root.querySelector(sel) as T
    this.sessionEl = q<HTMLElement>('#tt-session')
    this.lapEl = q<HTMLElement>('#tt-lap')
    this.currentEl = q<HTMLElement>('#tt-current')
    this.lastEl = q<HTMLElement>('#tt-last')
    this.bestEl = q<HTMLElement>('#tt-best')
    this.pbEl = q<HTMLElement>('#tt-pb')
    this.deltaEl = q<HTMLElement>('#tt-delta')
    this.deltaLabelEl = q<HTMLElement>('#tt-delta-label')
    this.ghostEl = q<HTMLElement>('#tt-ghost')
    this.invalidEl = q<HTMLElement>('#tt-invalid')
    this.sectorCurrentEl = q<HTMLElement>('#tt-sec-current')
    this.sectorLiveEl = q<HTMLElement>('#tt-sec-live')
    this.flashEl = q<HTMLElement>('#tt-flash')
    for (let i = 0; i < 3; i++) {
      const cell = root.querySelector<HTMLElement>(`.tt-hud-sec[data-tt-sector="${i + 1}"]`)
      if (!cell) continue
      this.cells.push({
        root: cell,
        time: cell.querySelector<HTMLElement>('.tt-sec-time') as HTMLElement,
        delta: cell.querySelector<HTMLElement>('.tt-sec-delta') as HTMLElement,
        pb: cell.querySelector<HTMLElement>('.tt-sec-pb') as HTMLElement,
      })
    }
  }

  get element(): HTMLElement {
    return this.root
  }

  /** Update live timing values once per frame. */
  update(s: TimeTrialHudState): void {
    if (s.lap !== this.lastLapSeen) {
      this.lastLapSeen = s.lap
      for (let i = 0; i < 3; i++) this.pendingSectors[i] = null
    }
    this.sessionEl.textContent = `SESSION ${formatLapMs(s.sessionMs)}`
    this.currentEl.textContent = formatLapMs(s.currentLapMs)
    this.lastEl.textContent = formatLapMs(s.lastLapMs)
    this.bestEl.textContent = formatLapMs(s.sessionBestMs)
    this.pbEl.textContent = formatLapMs(s.personalBestMs)
    this.lapEl.textContent = this.totalLaps > 0 ? `LAP ${Math.min(s.lap, this.totalLaps)} / ${this.totalLaps}` : `LAP ${s.lap} · PRACTICE`

    // Live gap to personal-best pace.
    let deltaText = '—'
    let deltaClass = 'tt-delta'
    if (s.deltaMs !== null) {
      deltaText = formatGapMs(s.deltaMs)
      deltaClass = `tt-delta ${s.deltaMs <= 0 ? 'is-ahead' : 'is-behind'}`
    }
    if (deltaText !== this.lastDeltaText) {
      this.lastDeltaText = deltaText
      this.deltaEl.textContent = deltaText
    }
    if (deltaClass !== this.lastDeltaClass) {
      this.lastDeltaClass = deltaClass
      this.deltaEl.className = deltaClass
    }

    const ghostText =
      s.ghostLabel ?? (s.ghostState === 'on' ? 'GHOST ON' : s.ghostState === 'off' ? 'GHOST OFF' : 'NO GHOST')
    if (this.ghostEl.textContent !== ghostText) this.ghostEl.textContent = ghostText
    if (this.ghostEl.dataset.ghostState !== s.ghostState) this.ghostEl.dataset.ghostState = s.ghostState
    const deltaLabel = s.deltaLabel ?? 'GAP TO PB'
    if (this.deltaLabelEl.textContent !== deltaLabel) this.deltaLabelEl.textContent = deltaLabel

    if (s.invalidText) {
      this.invalidEl.hidden = false
      this.invalidEl.textContent = s.invalidText
    } else {
      this.invalidEl.hidden = true
      this.invalidEl.textContent = ''
    }

    // Current sector running time and the three sector cells.
    const sectorIndex = Math.max(0, Math.min(2, s.currentSector - 1))
    const completedCum = s.sectorSplits.length > 0 ? s.sectorSplits[s.sectorSplits.length - 1] : 0
    this.sectorCurrentEl.textContent = `SECTOR ${sectorIndex + 1}`
    this.sectorLiveEl.textContent = formatLapMs(Math.max(0, s.currentLapMs - completedCum))
    for (let i = 0; i < 3; i++) {
      const cell = this.cells[i]
      if (!cell) continue
      cell.root.classList.toggle('is-active', i === sectorIndex && !s.invalidText)
      const pending = this.pendingSectors[i]
      const splitFromTiming = i < 2 ? s.sectorSplits[i] : undefined
      const splitMs = pending?.splitMs ?? splitFromTiming
      cell.time.textContent = splitMs !== undefined ? formatLapMs(splitMs) : '—'
      cell.pb.textContent = `BEST ${formatLapMs(s.sectorBestMs[i])}`
      if (pending && pending.deltaMs !== null) {
        cell.delta.textContent = formatGapMs(pending.deltaMs)
        cell.delta.className = `tt-sec-delta ${pending.deltaMs <= 0 ? 'is-ahead' : 'is-behind'}`
      } else if (pending?.isSectorBest) {
        cell.delta.textContent = 'BEST'
        cell.delta.className = 'tt-sec-delta is-ahead'
      } else {
        cell.delta.textContent = ''
        cell.delta.className = 'tt-sec-delta'
      }
    }
  }

  /** Flash a split when a sector boundary is crossed. */
  onSector(ev: SectorEvent): void {
    this.pendingSectors[ev.sector - 1] = {
      splitMs: ev.splitMs,
      deltaMs: ev.deltaMs,
      isSectorBest: ev.isSectorBest,
    }
    const cell = this.cells[ev.sector - 1]
    if (cell) {
      cell.root.classList.remove('is-flash')
      void cell.root.offsetWidth
      cell.root.classList.add('is-flash')
    }
  }

  /** Show lap completion feedback, including new personal bests. */
  onLap(lap: LapResult, previousBestMs: number | null): void {
    if (!lap.valid) {
      this.flash(`LAP ${lap.lap} INVALID · ${invalidReasonText(lap.invalidReason).replace('LAP INVALID · ', '')}`, 'invalid')
      return
    }
    if (lap.isPersonalBest) {
      const gain =
        previousBestMs !== null && lap.timeMs < previousBestMs
          ? ` · ${formatGapMs(lap.timeMs - previousBestMs)}`
          : ' · FIRST RECORD'
      this.flash(`NEW PERSONAL BEST · ${formatLapMs(lap.timeMs)}${gain}`, 'pb')
      return
    }
    if (lap.isSessionBest) {
      this.flash(`SESSION BEST · ${formatLapMs(lap.timeMs)}`, 'session')
    }
  }

  flash(text: string, tone: FlashTone = 'pb'): void {
    this.flashEl.textContent = text
    this.flashEl.className = 'tt-hud-flash'
    void this.flashEl.offsetWidth
    this.flashEl.className = `tt-hud-flash is-on is-${tone}`
    window.clearTimeout(this.flashTimer)
    this.flashTimer = window.setTimeout(() => {
      this.flashEl.className = 'tt-hud-flash'
    }, 3000)
  }

  dispose(): void {
    window.clearTimeout(this.flashTimer)
    this.root.remove()
  }
}
