import type { UiSound } from '../audio/AudioManager'
import type { CameraChoice } from '../menu/save'
import { getSave } from '../menu/save'
import { VEHICLE_DEFINITIONS, getVehicleDefinition } from '../vehicles/definitions'
import type { TimeMode, WeatherMode } from '../weather/types'
import {
  CIRCUITS,
  circuitAllowsVehicle,
  circuitRequirementText,
  circuitsShareLayout,
  formatLapMs,
  getCircuit,
  getCircuitPreview,
  type CircuitDefinition,
} from './circuits'
import { benchmarkResultHtml, getBenchmarkLevels, getBenchmarkWrMs } from './benchmarks'
import {
  getCircuitBest,
  getTimeTrialRecord,
  getTimeTrialSettings,
  prepareTimeTrialRace,
  updateTimeTrialSettings,
} from './records'
import { DIFFICULTY_ORDER, DIFFICULTY_PRESETS } from './saveData'
import { OnlinePanel } from './TimeTrialOnline'
import { getCachedWorldRecords, getRivalSelection } from './online'
import type { TimeTrialConfig, TimeTrialDifficulty } from './types'

export type TimeTrialFocus = 'circuit' | 'vehicle' | 'settings'

export interface TimeTrialScreenCallbacks {
  startRace: (config: TimeTrialConfig) => void | Promise<void>
  onClose: () => void
  onOpenGarage?: (vehicleId?: string) => void
  cue?: (sound: UiSound) => void
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const LAP_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ['0', 'PRACTICE'],
  ['3', '3 LAPS'],
  ['5', '5 LAPS'],
  ['10', '10 LAPS'],
]
const DIFFICULTY_LABELS: Record<TimeTrialDifficulty, string> = {
  assisted: 'ASSISTED',
  standard: 'STANDARD',
  expert: 'EXPERT',
}
const CAMERA_OPTIONS: ReadonlyArray<readonly [CameraChoice, string]> = [
  ['chase', 'CHASE'],
  ['far', 'FAR CHASE'],
  ['hood', 'HOOD'],
]
const TIME_OPTIONS: ReadonlyArray<readonly [TimeMode, string]> = [
  ['auto', 'VENUE AUTO'],
  ['day', 'DAY'],
  ['sunset', 'SUNSET'],
  ['night', 'NIGHT'],
]
const WEATHER_OPTIONS: ReadonlyArray<readonly [WeatherMode, string]> = [
  ['clear', 'CLEAR'],
  ['rain', 'RAIN'],
]

/**
 * Time Trial setup overlay: circuit selection, owned vehicle choice, session
 * settings and the start action. Reuses the existing environment, vehicle and
 * save data. Open from the Play screen or the results screen.
 */
export class TimeTrialScreen {
  private readonly root: HTMLDivElement
  private readonly callbacks: TimeTrialScreenCallbacks
  private openState = false
  private suspended = false
  private launching = false
  private vehicleChoice = ''
  private notice = ''
  private readonly online = new OnlinePanel()

  constructor(parent: HTMLElement, callbacks: TimeTrialScreenCallbacks) {
    this.callbacks = callbacks
    const root = document.createElement('div')
    root.id = 'time-trial-screen'
    root.className = 'tt-root'
    root.hidden = true
    parent.appendChild(root)
    this.root = root
    this.root.addEventListener('click', this.onClick)
    window.addEventListener('keydown', this.onKeyDown)
  }

  get isOpen(): boolean {
    return this.openState
  }

  /** Open the setup screen, optionally focused on a section or vehicle. */
  open(opts: { focus?: TimeTrialFocus | null; vehicleId?: string } = {}): void {
    const save = getSave()
    const owned = save.garage.ownedVehicles
    const preferred = opts.vehicleId && owned.includes(opts.vehicleId)
      ? opts.vehicleId
      : this.vehicleChoice && owned.includes(this.vehicleChoice)
        ? this.vehicleChoice
        : owned.includes(save.garage.selectedVehicleId)
          ? save.garage.selectedVehicleId
          : (owned[0] ?? '')
    this.vehicleChoice = preferred
    this.notice = ''
    this.launching = false
    this.suspended = false
    this.openState = true
    this.root.hidden = false
    document.body.classList.add('tt-open')
    this.render({ scrollSection: opts.focus ?? null })
    this.callbacks.cue?.('confirm')
  }

  /** Hide without firing onClose while the loading screen and race are on top. */
  suspend(): void {
    this.suspended = true
    this.root.hidden = true
  }

  /** Show again after a failed launch. */
  resume(): void {
    if (!this.openState) return
    this.suspended = false
    this.launching = false
    this.root.hidden = false
    this.render()
  }

  /** Close the overlay and return to the main menu. */
  close(): void {
    if (!this.openState) return
    this.openState = false
    this.suspended = false
    this.launching = false
    this.root.hidden = true
    document.body.classList.remove('tt-open')
    this.callbacks.cue?.('back')
    this.callbacks.onClose()
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    this.root.remove()
  }

  // -------------------------------------------------------------- events

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState || this.suspended) return
    if (e.key === 'Escape' && !this.launching) {
      e.preventDefault()
      e.stopPropagation()
      this.close()
    }
  }

  private onClick = (e: MouseEvent): void => {
    if (!this.openState || this.suspended || this.launching) return
    const target = e.target instanceof Element ? e.target : null
    if (!target) return
    const actionEl = target.closest<HTMLElement>('[data-action]')
    if (!actionEl) return
    const action = actionEl.dataset.action
    if (action === 'close') {
      this.close()
      return
    }
    if (action === 'circuit') {
      this.selectCircuit(actionEl.dataset.circuitId ?? '')
      return
    }
    if (action === 'vehicle') {
      this.selectVehicle(actionEl.dataset.vehicleId ?? '')
      return
    }
    if (action === 'setting') {
      this.changeSetting(actionEl.dataset.key ?? '', actionEl.dataset.value ?? '')
      return
    }
    if (action === 'garage') {
      this.callbacks.cue?.('confirm')
      this.callbacks.onOpenGarage?.(this.vehicleChoice || undefined)
      return
    }
    if (action === 'start') {
      this.handleStart()
    }
  }

  private selectedCircuit(): CircuitDefinition {
    const settings = getTimeTrialSettings()
    return getCircuit(settings.circuitId) ?? CIRCUITS[0]
  }

  private selectCircuit(circuitId: string): void {
    const circuit = getCircuit(circuitId)
    if (!circuit) return
    updateTimeTrialSettings({ circuitId: circuit.id })
    const save = getSave()
    const owned = save.garage.ownedVehicles
    const def = getVehicleDefinition(this.vehicleChoice)
    if (!def || !owned.includes(def.id) || !circuitAllowsVehicle(circuit, def).allowed) {
      const fallback = VEHICLE_DEFINITIONS.find(
        (v) => owned.includes(v.id) && circuitAllowsVehicle(circuit, v).allowed,
      )
      this.vehicleChoice = fallback?.id ?? ''
    }
    this.notice = ''
    this.callbacks.cue?.('click')
    this.render({ focusSelector: `[data-action="circuit"][data-circuit-id="${circuit.id}"]` })
  }

  private selectVehicle(vehicleId: string): void {
    const save = getSave()
    const circuit = this.selectedCircuit()
    const def = getVehicleDefinition(vehicleId)
    if (!def || !save.garage.ownedVehicles.includes(vehicleId)) {
      this.callbacks.cue?.('back')
      return
    }
    const check = circuitAllowsVehicle(circuit, def)
    if (!check.allowed) {
      this.notice = check.reason.toUpperCase()
      this.callbacks.cue?.('back')
      this.render()
      return
    }
    this.vehicleChoice = vehicleId
    this.notice = ''
    this.callbacks.cue?.('click')
    this.render({ focusSelector: `[data-action="vehicle"][data-vehicle-id="${vehicleId}"]` })
  }

  private changeSetting(key: string, value: string): void {
    let patch: Parameters<typeof updateTimeTrialSettings>[0] | null = null
    if (key === 'laps') {
      const laps = Number(value)
      if (Number.isFinite(laps)) patch = { laps: Math.round(laps) }
    } else if (key === 'ghost') {
      patch = { ghost: value === '1' }
    } else if (key === 'aiGhost') {
      patch = { aiGhost: value === '1' }
    } else if (key === 'difficulty') {
      if ((DIFFICULTY_ORDER as readonly string[]).includes(value)) patch = { difficulty: value as TimeTrialDifficulty }
    } else if (key === 'camera') {
      const allowed = CAMERA_OPTIONS.map(([v]) => v) as readonly string[]
      if (allowed.includes(value)) patch = { camera: value as CameraChoice }
    } else if (key === 'time') {
      const allowed = TIME_OPTIONS.map(([v]) => v) as readonly string[]
      if (allowed.includes(value)) patch = { timeMode: value as TimeMode }
    } else if (key === 'weather') {
      const allowed = WEATHER_OPTIONS.map(([v]) => v) as readonly string[]
      if (allowed.includes(value)) patch = { weatherMode: value as WeatherMode }
    }
    if (!patch) return
    updateTimeTrialSettings(patch)
    this.notice = ''
    this.callbacks.cue?.('confirm')
    this.render({ focusSelector: `[data-action="setting"][data-key="${key}"][data-value="${value}"]` })
  }

  private handleStart(): void {
    if (this.launching) return
    const circuit = this.selectedCircuit()
    const prepared = prepareTimeTrialRace(circuit.id, this.vehicleChoice)
    if (!prepared.ok || !prepared.config) {
      this.notice = prepared.message || 'CANNOT START THIS SESSION'
      this.callbacks.cue?.('back')
      this.render()
      return
    }
    this.launching = true
    this.notice = ''
    this.callbacks.cue?.('confirm')
    this.render()
    void this.callbacks.startRace(prepared.config)
  }

  // -------------------------------------------------------------- markup

  private settingGroup(
    label: string,
    key: string,
    value: string,
    options: ReadonlyArray<readonly [string, string]>,
    note: string,
    noteId = '',
  ): string {
    const currentLabel = options.find(([v]) => v === value)?.[1] ?? '—'
    const pills = options
      .map(
        ([v, text]) =>
          `<button type="button" class="tt-pill${v === value ? ' is-on' : ''}" role="radio" aria-checked="${v === value}" data-action="setting" data-key="${key}" data-value="${v}">${esc(text)}</button>`,
      )
      .join('')
    return `
      <div class="tt-setting-group">
        <div class="tt-setting-head">
          <span class="tt-setting-label">${esc(label)}</span>
          <span class="tt-setting-value">${esc(currentLabel)}</span>
        </div>
        <div class="tt-pills" role="radiogroup" aria-label="${esc(label)}">${pills}</div>
        <p class="tt-setting-note"${noteId ? ` id="${noteId}"` : ''}>${esc(note)}</p>
      </div>`
  }

  /** Ghost setting note text for the current circuit, car and rival selection. */
  private ghostNoteText(): string {
    const settings = getTimeTrialSettings()
    const circuit = this.selectedCircuit()
    const rival = getRivalSelection(circuit.id)
    const record = getTimeTrialRecord(circuit.id, this.vehicleChoice)
    if (!settings.ghost) return 'Ghost car hidden. New personal-best laps still record a ghost for later.'
    if (rival) {
      return `Rival ghost: ${rival.playerName} (${formatLapMs(rival.lapMs)}, ${rival.vehicleName}). It replaces your PB ghost for this session, and the live gap is measured to it.`
    }
    const aiMs = settings.aiGhost ? getBenchmarkWrMs(circuit.id) : null
    if (aiMs !== null) {
      return `APEX AI ghost: benchmark WR lap ${formatLapMs(aiMs)}. It replaces your PB ghost for this session, and the live gap is measured to it.`
    }
    if (record?.ghost) return 'Your personal-best ghost is ready to race. It is visual only and cannot collide with you.'
    return 'No personal-best ghost yet for this circuit and car. Set a valid lap to record one, or challenge a rival below.'
  }

  /** Note under the APEX AI ghost setting for the selected circuit. */
  private aiGhostNoteText(): string {
    const settings = getTimeTrialSettings()
    const circuit = this.selectedCircuit()
    const wr = getBenchmarkWrMs(circuit.id)
    const t = wr !== null ? formatLapMs(wr) : '—'
    const rival = getRivalSelection(circuit.id)
    if (rival) return `A rival ghost is selected for this circuit, so it is the ghost and pace reference. APEX AI target: ${t}.`
    if (!settings.ghost) return `APEX AI ghost is hidden while ghost car is off. Target lap: ${t}.`
    if (!settings.aiGhost) return `APEX AI ghost is off. Turn it on to race the benchmark WR lap (${t}) on this circuit.`
    return `Race the APEX AI benchmark WR lap (${t}) on this circuit. It replaces your PB ghost and the live gap is measured to it. Turn it off to use your PB ghost.`
  }

  /** Update the rival chips and note after a rival is chosen or cleared. */
  private updateRivalUi(): void {
    const circuit = this.selectedCircuit()
    const settings = getTimeTrialSettings()
    const rival = settings.ghost ? getRivalSelection(circuit.id) : null
    const meta = this.root.querySelector<HTMLElement>('#tt-rival-meta')
    if (meta) {
      const aiMs = !rival && settings.aiGhost ? getBenchmarkWrMs(circuit.id) : null
      meta.textContent = rival
        ? `RIVAL GHOST · ${rival.playerName.toUpperCase()} · ${formatLapMs(rival.lapMs)}`
        : aiMs !== null
          ? `APEX AI GHOST · ${formatLapMs(aiMs)}`
          : 'NO RIVAL GHOST'
    }
    const note = this.root.querySelector<HTMLElement>('#tt-ghost-note')
    if (note) note.textContent = this.ghostNoteText()
    const aiNote = this.root.querySelector<HTMLElement>('#tt-ai-note')
    if (aiNote) aiNote.textContent = this.aiGhostNoteText()
  }

  /** Update world-record lines from the latest leaderboard answers. */
  private updateWorldRecordUi(): void {
    const wrs = getCachedWorldRecords()
    for (const c of CIRCUITS) {
      const el = this.root.querySelector<HTMLElement>(`[data-circuit-wr="${c.id}"]`)
      if (!el) continue
      const wr = wrs[c.id]
      const benchWr = getBenchmarkLevels(c.id)?.find((l) => l.id === 'wr')
      el.textContent = wr
        ? `WR ${formatLapMs(wr.lapMs)} · ${wr.playerName}`
        : benchWr
          ? `BENCHMARK WR ${formatLapMs(benchWr.timeMs)} · APEX AI`
          : 'WR —'
      // A faster online WR also moves the WR benchmark target.
      const benchEl = this.root.querySelector<HTMLElement>(`[data-circuit-bench="${c.id}"]`)
      const best = getCircuitBest(c.id)
      if (benchEl && best) {
        benchEl.innerHTML = benchmarkResultHtml(c.id, best.record.bestMs, wr ? { lapMs: wr.lapMs, playerName: wr.playerName } : null)
      }
    }
    const startWr = this.root.querySelector<HTMLElement>('#tt-start-wr')
    if (startWr) {
      const id = this.selectedCircuit().id
      const wr = wrs[id]
      const benchWr = getBenchmarkLevels(id)?.find((l) => l.id === 'wr')
      startWr.textContent = wr ? formatLapMs(wr.lapMs) : benchWr ? formatLapMs(benchWr.timeMs) : '—'
      const startBench = this.root.querySelector<HTMLElement>('#tt-start-bench')
      const record = getTimeTrialRecord(id, this.vehicleChoice)
      if (startBench && record) {
        startBench.innerHTML = benchmarkResultHtml(id, record.bestMs, wr ? { lapMs: wr.lapMs, playerName: wr.playerName } : null)
      }
    }
  }

  private render(opts: { focusSelector?: string; scrollSection?: TimeTrialFocus | null } = {}): void {
    const save = getSave()
    const settings = getTimeTrialSettings()
    const circuit = getCircuit(settings.circuitId) ?? CIRCUITS[0]
    const owned = new Set(save.garage.ownedVehicles)

    // Keep the chosen car valid for the selected circuit and garage.
    const chosenDef = getVehicleDefinition(this.vehicleChoice)
    if (!chosenDef || !owned.has(chosenDef.id) || !circuitAllowsVehicle(circuit, chosenDef).allowed) {
      const fallback = VEHICLE_DEFINITIONS.find(
        (v) => owned.has(v.id) && circuitAllowsVehicle(circuit, v).allowed,
      )
      this.vehicleChoice = fallback?.id ?? ''
    }
    const chosen = getVehicleDefinition(this.vehicleChoice)
    const record = chosen ? getTimeTrialRecord(circuit.id, chosen.id, save) : null
    const sharedLayout = circuitsShareLayout()
    const worldRecords = getCachedWorldRecords()
    const rival = settings.ghost ? getRivalSelection(circuit.id) : null

    // ---- circuits
    const circuitCards = CIRCUITS.map((c) => {
      const active = c.id === circuit.id
      const best = getCircuitBest(c.id, save)
      // Each card draws its own layout, not the selected circuit's layout.
      const preview = getCircuitPreview(c.layoutId)
      const bestVehicle = best ? getVehicleDefinition(best.vehicleId)?.name ?? best.vehicleId : ''
      const wr = worldRecords[c.id]
      const benchWr = getBenchmarkLevels(c.id)?.find((l) => l.id === 'wr')
      const gold = getBenchmarkLevels(c.id)?.find((l) => l.id === 'gold')
      const wrText = wr
        ? `WR ${formatLapMs(wr.lapMs)} · ${wr.playerName}`
        : benchWr
          ? `BENCHMARK WR ${formatLapMs(benchWr.timeMs)} · APEX AI`
          : 'WR —'
      const benchLine = best
        ? benchmarkResultHtml(c.id, best.record.bestMs, wr ? { lapMs: wr.lapMs, playerName: wr.playerName } : null)
        : `<span class="bench-result is-none">GOLD TARGET ${gold ? formatLapMs(gold.timeMs) : '—'}</span>`
      const marks = preview.sectorMarks
        .map((m) => `<circle class="tt-preview-sector" cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="2.2" />`)
        .join('')
      return `
        <button type="button" class="tt-circuit-card${active ? ' is-active' : ''}" data-action="circuit" data-circuit-id="${c.id}"
          aria-pressed="${active}" style="--tt-env:${c.accentCss};--tt-env2:${c.accentCss2}">
          <span class="tt-circuit-top">
            <span class="tt-circuit-layout">${esc(c.layoutName)}</span>
            <span class="tt-circuit-len">${(c.lengthM / 1000).toFixed(2)} KM</span>
          </span>
          <span class="tt-circuit-preview" aria-hidden="true">
            <svg viewBox="${preview.viewBox}" role="img" aria-label="${esc(c.name)} · ${esc(c.layoutName)} circuit preview">
              <path class="tt-preview-glow" d="${preview.path}" />
              <path class="tt-preview-line" d="${preview.path}" />
              <circle class="tt-preview-start" cx="${preview.startX.toFixed(1)}" cy="${preview.startY.toFixed(1)}" r="3.6" />
              ${marks}
            </svg>
          </span>
          <span class="tt-circuit-name">${esc(c.name)}</span>
          <span class="tt-circuit-sub">${esc(c.short)} · ${esc(c.layoutName)} · ${c.sectors} SECTORS · ${(c.lengthM / 1000).toFixed(2)} KM</span>
          <span class="tt-circuit-pb">
            <span>BEST PERSONAL LAP</span>
            <b data-circuit-pb="${c.id}">${best ? formatLapMs(best.record.bestMs) : '—'}</b>
            <em>${best ? esc(bestVehicle) : 'NO TIME SET'}</em>
          </span>
          <span class="tt-circuit-wr" data-circuit-wr="${c.id}">${esc(wrText)}</span>
          <span class="tt-circuit-bench" data-circuit-bench="${c.id}">${benchLine}</span>
          <span class="tt-circuit-req">REQUIRES · ${esc(circuitRequirementText(c))}</span>
          ${sharedLayout ? `<span class="tt-circuit-shared">SHARED LAYOUT · ${esc(c.layoutId.toUpperCase())}</span>` : ''}
        </button>`
    }).join('')

    // ---- vehicles
    const vehicleCards = VEHICLE_DEFINITIONS.map((v) => {
      const isOwned = owned.has(v.id)
      const check = circuitAllowsVehicle(circuit, v)
      const selectable = isOwned && check.allowed
      const selected = v.id === this.vehicleChoice
      const rec = getTimeTrialRecord(circuit.id, v.id, save)
      const status = !isOwned
        ? 'LOCKED · NOT OWNED'
        : !check.allowed
          ? check.reason.toUpperCase()
          : selected
            ? 'SELECTED'
            : 'SELECT'
      return `
        <button type="button" class="tt-vehicle-btn${selected ? ' is-active' : ''}${selectable ? '' : ' is-locked'}"
          data-action="vehicle" data-vehicle-id="${v.id}" aria-pressed="${selected}" ${selectable ? '' : 'disabled'}>
          <span class="tt-vehicle-radio" aria-hidden="true"></span>
          <span class="tt-vehicle-body">
            <span class="tt-vehicle-name">${esc(v.name)}</span>
            <span class="tt-vehicle-meta">TIER ${v.tier} · ${esc(v.discipline)} · ${esc(v.tagline)}</span>
            <span class="tt-vehicle-pb" data-vehicle-pb="${v.id}">${rec ? `PB ${formatLapMs(rec.bestMs)}` : 'NO TIME'}</span>
          </span>
          <span class="tt-vehicle-status">${esc(status)}</span>
        </button>`
    }).join('')

    // ---- settings notes
    const lapsNote =
      settings.laps === 0
        ? 'Unlimited practice. End the session from the pause menu to see results.'
        : `The session ends after ${settings.laps} completed laps.`
    const ghostNote = this.ghostNoteText()
    const difficultyNote = DIFFICULTY_PRESETS[settings.difficulty].note
    const startWr = worldRecords[circuit.id]
    const startBenchWr = getBenchmarkLevels(circuit.id)?.find((l) => l.id === 'wr')
    const startGold = getBenchmarkLevels(circuit.id)?.find((l) => l.id === 'gold')
    const startBenchLine = record
      ? benchmarkResultHtml(circuit.id, record.bestMs, startWr ? { lapMs: startWr.lapMs, playerName: startWr.playerName } : null)
      : `<span class="bench-result is-none">GOLD TARGET ${startGold ? formatLapMs(startGold.timeMs) : '—'}</span>`

    const startDisabled = !chosen || this.launching
    const pbText = record ? formatLapMs(record.bestMs) : 'NO TIME SET'
    const lapLabel = settings.laps === 0 ? 'UNLIMITED PRACTICE' : `${settings.laps} LAPS`
    const noticeHtml = this.notice ? `<div class="tt-error" role="alert">${esc(this.notice)}</div>` : ''

    this.root.innerHTML = `
      <div class="tt-shell">
        <header class="tt-top">
          <div class="tt-brand">
            <div class="tt-brand-mark" aria-hidden="true"><i></i><i></i><i></i></div>
            <div class="tt-brand-text">
              <div class="tt-brand-line">
                <span class="tt-wordmark">APEX <em>RUSH</em></span>
                <span class="tt-brand-tag">TIME TRIAL</span>
              </div>
              <div class="tt-brand-sub">Solo time attack · personal bests · world leaderboard · rival ghosts</div>
            </div>
          </div>
          <button type="button" class="tt-close" data-action="close">← BACK TO MENU</button>
        </header>

        <div class="tt-scroll" id="tt-scroll">
          <div class="tt-inner">
            <section class="tt-intro">
              <p class="tt-eyebrow">SOLO TIME ATTACK</p>
              <h1 class="tt-title">TIME TRIAL</h1>
              <p class="tt-lede">Pick a venue, choose your car and set the session. Every valid lap counts toward your personal best, sector records and ghost. Compare with the world leaderboard, then challenge a rival ghost and measure the gap lap by lap.</p>
            </section>

            <section class="tt-section" id="tt-sec-circuit" aria-label="Circuit selection">
              <div class="tt-section-head">
                <div>
                  <div class="tt-section-kicker">01 · CIRCUIT</div>
                  <h2 class="tt-section-title">SELECT A CIRCUIT</h2>
                </div>
                <div class="tt-section-sub">${CIRCUITS.length} VENUES · ${circuit.sectors} SECTORS · ${(circuit.lengthM / 1000).toFixed(2)} KM</div>
              </div>
              ${
                sharedLayout
                  ? `<div class="tt-notice" data-shared-layout="true">
                      <b>ONE SHARED CIRCUIT LAYOUT: ${esc(CIRCUITS[0].layoutName)}</b>
                      <span>All five venues currently use the same road layout. Scenery, lighting and weather change by venue. The system supports separate layouts when new circuits are added.</span>
                    </div>`
                  : ''
              }
              <div class="tt-circuit-grid">${circuitCards}</div>
            </section>

            <div class="tt-columns">
              <section class="tt-section tt-panel" id="tt-sec-vehicle" aria-label="Vehicle selection">
                <div class="tt-section-head">
                  <div>
                    <div class="tt-section-kicker">02 · VEHICLE</div>
                    <h2 class="tt-section-title">CHOOSE AN OWNED CAR</h2>
                  </div>
                  <div class="tt-section-sub">${owned.size} OWNED · ${VEHICLE_DEFINITIONS.length} IN CATALOGUE</div>
                </div>
                <div class="tt-vehicle-list" role="group" aria-label="Vehicles">${vehicleCards}</div>
                <div class="tt-vehicle-foot">
                  <span>Upgrades, paint and wheels come from your garage setup.</span>
                  <button type="button" class="tt-linkbtn" data-action="garage">OPEN GARAGE →</button>
                </div>
              </section>

              <section class="tt-section tt-panel" id="tt-sec-settings" aria-label="Session settings">
                <div class="tt-section-head">
                  <div>
                    <div class="tt-section-kicker">03 · SESSION</div>
                    <h2 class="tt-section-title">SESSION SETTINGS</h2>
                  </div>
                  <div class="tt-section-sub">APPLIED TO THIS RUN</div>
                </div>
                <div class="tt-settings">
                  ${this.settingGroup('SESSION LENGTH', 'laps', String(settings.laps), LAP_OPTIONS, lapsNote)}
                  ${this.settingGroup('GHOST CAR', 'ghost', settings.ghost ? '1' : '0', [['1', 'ON'], ['0', 'OFF']], ghostNote, 'tt-ghost-note')}
                  ${this.settingGroup('APEX AI GHOST', 'aiGhost', settings.aiGhost ? '1' : '0', [['1', 'ON'], ['0', 'OFF']], this.aiGhostNoteText(), 'tt-ai-note')}
                  ${this.settingGroup(
                    'DRIVING DIFFICULTY',
                    'difficulty',
                    settings.difficulty,
                    DIFFICULTY_ORDER.map((d) => [d, DIFFICULTY_LABELS[d]] as const),
                    difficultyNote,
                  )}
                  ${this.settingGroup('CAMERA VIEW', 'camera', settings.camera, CAMERA_OPTIONS, 'Starting camera view. Press C during the session to cycle views.')}
                  ${this.settingGroup('TIME OF DAY', 'time', settings.timeMode, TIME_OPTIONS, 'Venue auto follows the venue day cycle. Other choices fix the light for the session.')}
                  ${this.settingGroup('WEATHER', 'weather', settings.weatherMode, WEATHER_OPTIONS, 'Rain lowers grip and changes the scene. Records are saved in every condition.')}
                </div>
              </section>
            </div>

            <section class="tt-section tt-panel tt-online-panel" id="tt-sec-online" aria-label="Online leaderboard">
              <div id="tt-online-host"></div>
            </section>

            <section class="tt-section tt-panel tt-panel--start" aria-label="Start session">
              ${noticeHtml}
              <div class="tt-startbar">
                <div class="tt-start-info">
                  <div class="tt-start-kicker">${esc(circuit.name)} · ${esc(circuit.layoutName)} · ${(circuit.lengthM / 1000).toFixed(2)} KM</div>
                  <div class="tt-start-title">${esc(chosen ? chosen.name : 'NO ELIGIBLE VEHICLE')} <span>·</span> ${esc(lapLabel)}</div>
                  <div class="tt-start-meta">
                    <span>PB <b data-start-pb>${pbText}</b></span>
                    <span>WR <b id="tt-start-wr">${startWr ? formatLapMs(startWr.lapMs) : startBenchWr ? formatLapMs(startBenchWr.timeMs) : '—'}</b></span>
                    <span id="tt-start-bench">${startBenchLine}</span>
                    <span id="tt-rival-meta">${rival ? `RIVAL GHOST · ${esc(rival.playerName.toUpperCase())} · ${formatLapMs(rival.lapMs)}` : settings.ghost && settings.aiGhost && getBenchmarkWrMs(circuit.id) !== null ? `APEX AI GHOST · ${formatLapMs(getBenchmarkWrMs(circuit.id))}` : 'NO RIVAL GHOST'}</span>
                    <span>${esc(DIFFICULTY_LABELS[settings.difficulty])}</span>
                    <span>${esc(CAMERA_OPTIONS.find(([v]) => v === settings.camera)?.[1] ?? settings.camera)}</span>
                    <span>${esc(settings.timeMode.toUpperCase())} · ${esc(settings.weatherMode.toUpperCase())}</span>
                  </div>
                </div>
                <div class="tt-start-actions">
                  <button type="button" class="tt-btn" data-action="garage">GARAGE</button>
                  <button type="button" id="tt-start" class="tt-btn tt-btn--primary tt-btn--start" data-action="start" ${startDisabled ? 'disabled' : ''}>
                    ${this.launching ? 'LOADING GRID…' : 'START TIME TRIAL'} <span aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
              <p class="tt-start-note">Time Trial is open to every player. No Career Mode unlocks are needed. Records are saved for each circuit and car. No XP, credits or championship points are awarded.</p>
            </section>

            <p class="tt-footnote">Sector splits: the circuit is split into ${circuit.sectors} sectors. A lap only counts when all sectors are completed in order and the car crosses the finish line. Resets and shortcuts invalidate the current lap.</p>
          </div>
        </div>
      </div>
    `

    // Online leaderboard panel: separate loading and DOM so a network reply
    // never re-renders the circuit, vehicle or settings controls.
    const onlineHost = this.root.querySelector<HTMLElement>('#tt-online-host')
    if (onlineHost) {
      this.online.mount(onlineHost, {
        getCircuitId: () => this.selectedCircuit().id,
        getCircuitShortName: (id) => getCircuit(id)?.short ?? id.toUpperCase(),
        onBoardUpdated: () => this.updateWorldRecordUi(),
        onRivalChanged: () => this.updateRivalUi(),
        cue: (sound) => this.callbacks.cue?.(sound),
      })
    }

    // Restore focus and scroll after a full re-render.
    window.requestAnimationFrame(() => {
      if (!this.openState || this.suspended) return
      if (opts.scrollSection) {
        const scroller = this.root.querySelector<HTMLElement>('.tt-scroll')
        const section = this.root.querySelector<HTMLElement>(`#tt-sec-${opts.scrollSection}`)
        if (scroller && section) scroller.scrollTop = Math.max(0, section.offsetTop - 16)
        const first = section?.querySelector<HTMLElement>(
          opts.scrollSection === 'vehicle' ? '.tt-vehicle-btn.is-active, .tt-vehicle-btn:not([disabled])' : 'button:not([disabled])',
        )
        first?.focus({ preventScroll: true })
        return
      }
      if (opts.focusSelector) {
        const el = this.root.querySelector<HTMLElement>(opts.focusSelector)
        el?.focus({ preventScroll: true })
        el?.scrollIntoView({ block: 'nearest' })
      }
    })
  }
}
