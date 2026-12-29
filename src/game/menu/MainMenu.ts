import type { AudioManager, AudioSettings, UiSound } from '../audio/AudioManager'
import { engineProfileForVehicle } from '../audio/engineProfiles'
import { ENVIRONMENT_LIST, getEnvironment, normalizeEnvironmentId, rememberEnvironment, resolveInitialEnvironmentId } from '../environments'
import { CarShowroom } from './CarShowroom'
import {
  formatDuration,
  formatMeters,
  formatNumber,
  getSave,
  levelInfo,
  persistSave,
  setDriverName,
  type ControlPreset,
} from './save'
import {
  PAINT_OPTIONS,
  WHEEL_OPTIONS,
  computeVehicleStats,
  getEffectiveVehicleTuning,
  getFilteredVehicles,
  getGarageCounts,
  getUpgradeOffers,
  getSelectedVehicleId,
  getVehicleLook,
  getVehicleStatus,
  getVehiclePaint,
  getVehicleWheels,
  purchaseUpgrade,
  purchaseVehicle,
  selectVehicle,
  setVehiclePaint,
  setVehicleWheels,
  statRawTexts,
  type VehicleFilter,
} from '../vehicles/garage'
import {
  TIER_LABELS,
  getPaintOption,
  getVehicleDefinition,
  requireVehicleDefinition,
} from '../vehicles/definitions'
import type { WheelStyleId } from '../vehicles/types'
import type { CareerScreen } from '../career/CareerScreen'
import { pauseBackgroundModelLoading, resumeBackgroundModelLoading } from '../vehicle/ImportedCar'
import { raceTypeLabel } from '../career/labels'
import { OnlinePanel } from '../timetrial/TimeTrialOnline'
import { getCachedWorldRecords } from '../timetrial/online'
import type { TimeTrialFocus, TimeTrialScreen } from '../timetrial/TimeTrialScreen'
import type { GameLaunch } from '../career/types'
import { benchmarkChipsHtml, benchmarkResultHtml, getBenchmarkWrMs } from '../timetrial/benchmarks'
import { applyQualityToBody, isGraphicsQuality } from '../quality'
import { showGraphicsSetup } from './GraphicsSetup'

export type MenuScreen = 'home' | 'play' | 'garage' | 'profile' | 'statistics' | 'leaderboards' | 'settings'
type SettingsTab = 'graphics' | 'audio' | 'controls' | 'camera' | 'driving'
type VolumeKey = 'master' | 'music' | 'engine' | 'effects' | 'environment'

const VOLUME_KEYS: VolumeKey[] = ['master', 'music', 'engine', 'effects', 'environment']
const VOLUME_LABELS: Record<VolumeKey, string> = {
  master: 'MASTER VOLUME',
  music: 'MUSIC',
  engine: 'ENGINE',
  effects: 'EFFECTS',
  environment: 'ENVIRONMENT',
}
const SCREEN_ORDER: MenuScreen[] = ['home', 'play', 'garage', 'profile', 'statistics', 'leaderboards', 'settings']
const GARAGE_FILTERS: readonly VehicleFilter[] = ['all', 'owned', 'available', 'locked']
const GARAGE_TABS: readonly GarageTab[] = ['details', 'upgrades', 'customise']
type GarageTab = 'details' | 'upgrades' | 'customise'
const STAT_ROWS: ReadonlyArray<readonly ['topSpeed' | 'acceleration' | 'handling' | 'braking' | 'nitro', string]> = [
  ['topSpeed', 'TOP SPEED'],
  ['acceleration', 'ACCELERATION'],
  ['handling', 'HANDLING'],
  ['braking', 'BRAKING'],
  ['nitro', 'NITRO'],
]

function statRow(key: string, label: string): string {
  return `
    <div class="mm-stat-row">
      <div class="mm-stat-head">
        <span class="mm-stat-name">${label}</span>
        <span class="mm-stat-values"><b data-stat-num="${key}">—</b><em data-stat-raw="${key}">—</em></span>
      </div>
      <div class="mm-stat-track" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-stat-meter="${key}"><span data-stat-bar="${key}"></span></div>
    </div>`
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function formatLap(ms: number): string {
  const total = Math.max(0, ms)
  const minutes = Math.floor(total / 60000)
  const seconds = (total % 60000) / 1000
  return `${minutes}:${seconds.toFixed(2).padStart(5, '0')}`
}

function formatFov(offset: number): string {
  if (offset === 0) return '0°'
  return `${offset > 0 ? '+' : '−'}${Math.abs(offset)}°`
}

function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'D7'
  // Prefer a letter plus the racing number (DRIVER 07 -> D7, Nova 27 -> N2).
  const digit = name.match(/\d/)?.[0]
  const first = words[0]
  if (digit) {
    const letter = first.match(/[A-Za-z]/)?.[0]
    if (letter) return `${letter}${digit}`.toUpperCase()
  }
  if (words.length === 1) return first.slice(0, 2).toUpperCase()
  return (first[0] + words[1][0]).toUpperCase()
}

function seg(
  path: string,
  label: string,
  current: string,
  options: ReadonlyArray<readonly [string, string]>,
): string {
  const buttons = options
    .map(
      ([value, text]) =>
        `<button type="button" class="mm-seg-btn${value === current ? ' is-on' : ''}" role="radio" aria-checked="${value === current}" data-setting="${path}" data-value="${value}">${text}</button>`,
    )
    .join('')
  return `<div class="mm-seg" role="radiogroup" aria-label="${label}">${buttons}</div>`
}

function padRows(): Array<[string, string]> {
  return [
    ['THROTTLE', 'RT / D-PAD ↑'],
    ['BRAKE / REVERSE', 'LT / D-PAD ↓'],
    ['STEER', 'LEFT STICK'],
    ['STEER (D-PAD)', 'D-PAD ← →'],
    ['HANDBRAKE', 'A'],
    ['NITRO', 'X'],
    ['CAMERA', 'Y'],
    ['LOOK BACK', 'HOLD RB'],
    ['PAUSE', 'START'],
  ]
}

function keyRows(preset: ControlPreset): Array<[string, string]> {
  if (preset === 'wasd') {
    return [
      ['THROTTLE', 'W'],
      ['BRAKE / REVERSE', 'S'],
      ['STEER LEFT', 'A'],
      ['STEER RIGHT', 'D'],
      ['HANDBRAKE', 'SPACE'],
      ['NITRO', 'SHIFT'],
      ['CAMERA', 'C'],
      ['LOOK BACK', 'HOLD BACKSPACE'],
      ['PAUSE', 'ESC / P'],
      ['RESET CAR', 'R'],
    ]
  }
  if (preset === 'arrows') {
    return [
      ['THROTTLE', '↑'],
      ['BRAKE / REVERSE', '↓'],
      ['STEER LEFT', '←'],
      ['STEER RIGHT', '→'],
      ['HANDBRAKE', 'SPACE'],
      ['NITRO', 'SHIFT'],
      ['CAMERA', 'C'],
      ['LOOK BACK', 'HOLD BACKSPACE'],
      ['PAUSE', 'ESC / P'],
      ['RESET CAR', 'R'],
    ]
  }
  return [
    ['THROTTLE', 'W / ↑'],
    ['BRAKE / REVERSE', 'S / ↓'],
    ['STEER LEFT', 'A / ←'],
    ['STEER RIGHT', 'D / →'],
    ['HANDBRAKE', 'SPACE'],
    ['NITRO', 'SHIFT'],
    ['CAMERA', 'C'],
    ['PAUSE', 'ESC / P'],
    ['RESET CAR', 'R'],
  ]
}

interface MainMenuCallbacks {
  /** Build and start the game. May load the game module on demand. */
  startGame: (launch?: GameLaunch) => void | Promise<void>
}

/**
 * Full-screen main menu layered over the 3D car showroom. Owns all menu
 * screens, keyboard/touch navigation, settings and the loading transition
 * into Endless Drive.
 */
export class MainMenu {
  readonly showroom: CarShowroom

  private readonly root: HTMLDivElement
  private readonly audio: AudioManager
  private readonly callbacks: MainMenuCallbacks
  private readonly loading: HTMLDivElement

  private screen: MenuScreen = 'home'
  private tab: SettingsTab = 'graphics'
  private garageFilter: VehicleFilter = 'all'
  private garageTab: GarageTab = 'details'
  private garageViewId = ''
  /** Circuit shown on the LEADERBOARDS screen (one circuit per tab). */
  private leaderboardCircuitId: string = ENVIRONMENT_LIST[0]?.id ?? 'coastal'
  private busy = false
  private active = true
  private careerOpen = false
  private timeTrialOpen = false
  // Career and Time Trial screens load on first open so the first download
  // does not carry the full career catalogue and race setup code.
  private career: CareerScreen | null = null
  private timeTrial: TimeTrialScreen | null = null
  private careerLoading = false
  private timeTrialLoading = false
  private pendingCareerOpen: { championshipId?: string; eventId?: string } | null = null
  private pendingTimeTrialOpen: { focus: TimeTrialFocus | null } | null = null
  /** Endless Drive venue picker is open under the mode cards on the Play screen. */
  private endlessPickerOpen = false
  private dragPointer: number | null = null
  private lastDragX = 0
  // Menu navigation with a gamepad: button edges and stick direction repeat.
  private padPrevButtons: boolean[] = []
  private padDirX = 0
  private padDirY = 0
  private padRepeatAt = 0
  private lastHoverAt = 0
  private lastAudioTick = 0
  private toastTimer = 0
  private loadingBackHandler: (() => void) | null = null
  /** Online leaderboard hub on the LEADERBOARDS screen (shared Season 1 panel). */
  private readonly onlineBoard = new OnlinePanel()

  constructor(container: HTMLElement, audio: AudioManager, callbacks: MainMenuCallbacks) {
    this.audio = audio
    this.callbacks = callbacks

    const root = document.createElement('div')
    root.id = 'main-menu'
    root.className = 'mm-root'
    root.dataset.screen = 'home'
    root.innerHTML = this.template()
    container.appendChild(root)
    this.root = root

    const canvas = root.querySelector<HTMLCanvasElement>('#showroom-canvas')
    if (!canvas) throw new Error('Missing showroom canvas')
    this.showroom = new CarShowroom(canvas, (loading) => {
      const notice = this.root.querySelector<HTMLElement>('#mm-showroom-loading')
      if (notice) notice.hidden = !loading
    })

    const loading = root.querySelector<HTMLDivElement>('#mm-loading')
    if (!loading) throw new Error('Missing loading overlay')
    this.loading = loading

    this.bindEvents()
    this.refreshAll()
    this.showScreen('home', { focus: false, sound: false })
    this.showroom.setActive(true)
    // The menu soundtrack plays across every menu screen and the garage.
    this.audio.enterMenu()
    window.requestAnimationFrame(this.padLoop)
  }

  /** Stop menu input and rendering while the drive is on screen. */
  setActive(active: boolean): void {
    this.active = active
    this.showroom.setActive(active && !this.careerOpen && !this.timeTrialOpen)
    if (!active) {
      this.dragPointer = null
      this.showroom.dragEnd()
    }
  }

  get currentScreen(): MenuScreen {
    return this.screen
  }

  /** Career screen; null until Career Mode is first opened. */
  get careerScreen(): CareerScreen | null {
    return this.career
  }

  /** Time Trial screen; null until Time Trial is first opened. */
  get timeTrialScreen(): TimeTrialScreen | null {
    return this.timeTrial
  }

  /** Open the Career Mode overlay. Optionally focus a championship and round. */
  openCareer(championshipId?: string, eventId?: string): void {
    if (!this.active || this.busy) return
    if (!this.careerOpen) {
      this.careerOpen = true
      this.dragPointer = null
      this.showroom.dragEnd()
      this.showroom.setActive(false)
    }
    const target = { championshipId, eventId }
    if (this.career) {
      this.career.open(target)
      return
    }
    if (this.careerLoading) {
      this.pendingCareerOpen = target
      return
    }
    this.careerLoading = true
    void import('../career/CareerScreen')
      .then(({ CareerScreen }) => {
        this.careerLoading = false
        if (!this.career) {
          this.career = new CareerScreen(document.body, {
            startRace: (launch) => this.launchDrive(launch),
            onClose: () => this.handleCareerClosed(),
            onOpenGarage: (vehicleId) => this.openGarageFromCareer(vehicleId),
            cue: (sound) => this.cue(sound),
          })
        }
        const open = this.pendingCareerOpen ?? target
        this.pendingCareerOpen = null
        if (this.careerOpen) this.career.open(open)
      })
      .catch((err) => {
        console.error(err)
        this.careerLoading = false
        this.pendingCareerOpen = null
        this.careerOpen = false
        if (this.active) this.showroom.setActive(true)
        this.toast('CAREER MODE COULD NOT LOAD')
      })
  }

  /** Open the Time Trial setup overlay. Optionally focus one section. */
  openTimeTrial(focus?: TimeTrialFocus | null): void {
    if (!this.active || this.busy) return
    if (!this.timeTrialOpen) {
      this.timeTrialOpen = true
      this.dragPointer = null
      this.showroom.dragEnd()
      this.showroom.setActive(false)
    }
    const target = { focus: focus ?? null }
    if (this.timeTrial) {
      this.timeTrial.open(target)
      return
    }
    if (this.timeTrialLoading) {
      this.pendingTimeTrialOpen = target
      return
    }
    this.timeTrialLoading = true
    void import('../timetrial/TimeTrialScreen')
      .then(({ TimeTrialScreen }) => {
        this.timeTrialLoading = false
        if (!this.timeTrial) {
          this.timeTrial = new TimeTrialScreen(document.body, {
            startRace: (config) => this.launchDrive({ timeTrial: config }),
            onClose: () => this.handleTimeTrialClosed(),
            onOpenGarage: (vehicleId) => this.openGarageFromTimeTrial(vehicleId),
            cue: (sound) => this.cue(sound),
          })
        }
        const open = this.pendingTimeTrialOpen ?? target
        this.pendingTimeTrialOpen = null
        if (this.timeTrialOpen) this.timeTrial.open(open)
      })
      .catch((err) => {
        console.error(err)
        this.timeTrialLoading = false
        this.pendingTimeTrialOpen = null
        this.timeTrialOpen = false
        if (this.active) this.showroom.setActive(true)
        this.toast('TIME TRIAL COULD NOT LOAD')
      })
  }

  private handleCareerClosed(): void {
    this.careerOpen = false
    if (this.active) this.showroom.setActive(true)
    if (this.screen === 'play') {
      window.requestAnimationFrame(() => {
        if (!this.careerOpen && this.screen === 'play') {
          this.focusTarget('play')?.focus({ preventScroll: true })
        }
      })
    }
  }

  private handleTimeTrialClosed(): void {
    this.timeTrialOpen = false
    if (this.active) this.showroom.setActive(true)
    if (this.screen === 'play') {
      window.requestAnimationFrame(() => {
        if (!this.timeTrialOpen && !this.careerOpen && this.screen === 'play') {
          this.focusTarget('play')?.focus({ preventScroll: true })
        }
      })
    }
  }

  private openGarageFromCareer(vehicleId?: string): void {
    this.career?.close()
    this.showScreen('garage')
    if (vehicleId) this.previewGarageVehicle(vehicleId, true)
  }

  private openGarageFromTimeTrial(vehicleId?: string): void {
    this.timeTrial?.close()
    this.showScreen('garage')
    if (vehicleId) this.previewGarageVehicle(vehicleId, true)
  }

  // --------------------------------------------------------------- markup
  private template(): string {
    const save = getSave()
    const s = save.settings
    const st = save.stats
    const lvl = levelInfo(save.profile.xp)
    const au = this.audio.getSettings()

    const navItems: Array<{ id: MenuScreen; label: string; sub: string }> = [
      { id: 'play', label: 'PLAY', sub: 'Career · Endless Drive · Time Trial' },
      { id: 'garage', label: 'GARAGE', sub: 'Browse, buy and customise vehicles' },
      { id: 'profile', label: 'PROFILE', sub: 'Driver identity, level and credits' },
      { id: 'statistics', label: 'STATISTICS', sub: 'Lap records and driving totals' },
      { id: 'leaderboards', label: 'LEADERBOARDS', sub: 'World rankings, records and rival ghosts' },
      { id: 'settings', label: 'SETTINGS', sub: 'Graphics, audio, controls, camera, driving' },
    ]
    const navHtml = navItems
      .map(
        (item, i) => `
        <button type="button" class="mm-item${i === 0 ? ' mm-primary' : ''}" id="nav-${item.id}" data-nav="${item.id}">
          <span class="mm-item-index">${String(i + 1).padStart(2, '0')}</span>
          <span class="mm-item-body">
            <span class="mm-item-label">${item.label}</span>
            <span class="mm-item-sub">${item.sub}</span>
          </span>
          <span class="mm-item-arrow" aria-hidden="true">→</span>
        </button>`,
      )
      .join('')

    const audioRows = VOLUME_KEYS.map((key) => {
      const pct = Math.round(au[key] * 100)
      return `
        <div class="mm-slider-row">
          <label class="mm-label" for="mm-vol-${key}">${VOLUME_LABELS[key]}</label>
          <input id="mm-vol-${key}" data-audio="${key}" type="range" min="0" max="100" step="1" value="${pct}"
            aria-label="${VOLUME_LABELS[key]}" style="--fill:${pct}%" />
          <output id="mm-vol-${key}-value" for="mm-vol-${key}">${pct}%</output>
        </div>`
    }).join('')

    const statTiles: Array<{ key: string; label: string; value: string; accent?: boolean }> = [
      { key: 'laps', label: 'LAPS COMPLETED', value: formatNumber(st.laps) },
      { key: 'cleanLaps', label: 'CLEAN LAPS', value: formatNumber(st.cleanLaps) },
      { key: 'bestLapMs', label: 'BEST LAP', value: st.bestLapMs === null ? '—' : formatLap(st.bestLapMs), accent: true },
      { key: 'topSpeedMph', label: 'TOP SPEED', value: `${Math.round(st.topSpeedMph)} mph` },
      { key: 'distanceM', label: 'DISTANCE DRIVEN', value: formatMeters(st.distanceM) },
      { key: 'driveTimeMs', label: 'DRIVE TIME', value: formatDuration(st.driveTimeMs) },
      { key: 'sessions', label: 'DRIVING SESSIONS', value: formatNumber(st.sessions) },
      { key: 'barrierHits', label: 'BARRIER CONTACTS', value: formatNumber(st.barrierHits) },
    ]
    const statTilesHtml = statTiles
      .map(
        (t) => `
        <div class="mm-panel mm-stat-tile${t.accent ? ' is-accent' : ''}">
          <p class="mm-label">${t.label}</p>
          <div class="mm-stat-value" data-stat="${t.key}">${t.value}</div>
        </div>`,
      )
      .join('')

    return `
      <canvas id="showroom-canvas" aria-hidden="true"></canvas>
      <div class="mm-showroom-loading" id="mm-showroom-loading" role="status" aria-live="polite" hidden><span>LOADING VEHICLE MODEL…</span></div>
      <div class="mm-scrim" aria-hidden="true"></div>
      <div class="mm-vignette" aria-hidden="true"></div>

      <header class="mm-top">
        <div class="mm-brand">
          <div class="mm-brand-bars" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="mm-brand-text">
            <div class="mm-brand-line">
              <h1 class="mm-wordmark">APEX <em>RUSH</em></h1>
              <span class="mm-build">V1.0.0-ALPHA</span>
            </div>
            <p class="mm-tagline">The race is yours.</p>
          </div>
        </div>
        <div class="mm-top-right">
          <div class="mm-pad-chip" id="mm-pad-chip" title="Controller connected" aria-label="Controller connected">
            <svg class="pad-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8h10a4.5 4.5 0 0 1 4.4 5.4l-.6 3.1a2.8 2.8 0 0 1-5 1.2L14.5 16h-5l-1.3 1.7a2.8 2.8 0 0 1-5-1.2l-.6-3.1A4.5 4.5 0 0 1 7 8Z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="15.5" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="17.5" cy="13.5" r="0.9" fill="currentColor" stroke="none"/></svg>
            <span>CONTROLLER</span>
          </div>
          <button type="button" class="mm-sound" id="mm-sound" aria-pressed="${au.muted}">${au.muted ? 'SOUND OFF' : 'SOUND ON'}</button>
          <button type="button" class="mm-chip" id="mm-chip" aria-label="Open driver profile">
            <span class="mm-chip-avatar" data-bind="monogram">${monogram(save.profile.name)}</span>
            <span class="mm-chip-text">
              <span class="mm-chip-name" data-bind="chipName">${save.profile.name}</span>
              <span class="mm-chip-meta" data-bind="chipMeta">LV ${lvl.level} · ${formatNumber(save.profile.credits)} CR</span>
            </span>
          </button>
        </div>
      </header>

      <main class="mm-main">
        <!-- HOME -->
        <section class="mm-screen mm-screen-home" data-screen="home" id="mm-home" aria-label="Main menu">
          <div class="mm-screen-inner mm-home-inner">
            <p class="mm-eyebrow"><span class="mm-eyebrow-line"></span>MAIN MENU</p>
            <nav class="mm-nav" aria-label="Primary menu">${navHtml}</nav>
            <div class="mm-home-note">
              <span><kbd>↑</kbd><kbd>↓</kbd> NAVIGATE</span>
              <span><kbd>ENTER</kbd> SELECT</span>
              <span><kbd>ESC</kbd> BACK</span>
              <span class="mm-pad-only"><kbd>D-PAD</kbd> MOVE</span>
              <span class="mm-pad-only"><kbd>A</kbd> SELECT</span>
              <span class="mm-pad-only"><kbd>B</kbd> BACK</span>
            </div>
          </div>
        </section>

        <!-- PLAY -->
        <section class="mm-screen" data-screen="play" id="mm-play" aria-label="Play modes" aria-hidden="true">
          <div class="mm-screen-inner mm-play-inner">
            <div class="mm-screen-head">
              <button type="button" class="mm-back" data-back>← BACK</button>
              <div>
                <p class="mm-eyebrow">SELECT MODE</p>
                <h2 class="mm-title">PLAY</h2>
                <p class="mm-sub">Choose how you want to race.</p>
              </div>
            </div>
            <div class="mm-play-grid">
              <button type="button" class="mm-mode mm-mode-open" id="play-career">
                <span class="mm-mode-top"><span class="mm-mode-num">01</span><span class="mm-badge">PLAYABLE NOW</span></span>
                <span class="mm-mode-name">CAREER</span>
                <span class="mm-mode-desc">Five tiers, championships and rival crews. Earn XP and credits, unlock new cars and climb from Local Racing to the World Championship.</span>
                <span class="mm-mode-state">START CAREER <span class="mm-arrow" aria-hidden="true">→</span></span>
              </button>
              <button type="button" class="mm-mode mm-mode-open" id="play-endless" aria-expanded="false" aria-controls="mm-endless-picker">
                <span class="mm-mode-top"><span class="mm-mode-num">02</span><span class="mm-badge">PLAYABLE NOW</span></span>
                <span class="mm-mode-name">ENDLESS DRIVE</span>
                <span class="mm-mode-desc">Open lapping on the circuit you pick. Green lights, rivals, traffic, nitro and changing weather. No lap limit.</span>
                <span class="mm-mode-state">CHOOSE VENUE <span class="mm-arrow" aria-hidden="true">→</span></span>
              </button>
              <button type="button" class="mm-mode mm-mode-open" id="play-timetrial">
                <span class="mm-mode-top"><span class="mm-mode-num">03</span><span class="mm-badge">PLAYABLE NOW</span></span>
                <span class="mm-mode-name">TIME TRIAL</span>
                <span class="mm-mode-desc">Solo attack against the clock. Five venues, sector splits, personal-best records and a ghost of your best lap.</span>
                <span class="mm-mode-state">SET A TIME <span class="mm-arrow" aria-hidden="true">→</span></span>
              </button>
            </div>
            <div class="mm-endless-picker" id="mm-endless-picker" hidden>
              <div class="mm-endless-head">
                <div>
                  <p class="mm-eyebrow">ENDLESS DRIVE</p>
                  <h3 class="mm-endless-title">CHOOSE A VENUE</h3>
                </div>
                <button type="button" class="mm-back" id="play-endless-cancel">← CANCEL</button>
              </div>
              <div class="mm-venue-grid" role="group" aria-label="Choose an Endless Drive venue">
                ${ENVIRONMENT_LIST.map((env, i) => {
                  const current = env.id === resolveInitialEnvironmentId()
                  return `
                  <button type="button" class="mm-venue${current ? ' is-current' : ''}" data-endless-env="${env.id}"
                    style="--env-accent:${env.accentCss};--env-accent-2:${env.accentCss2}" aria-label="Endless Drive: ${env.name}">
                    <span class="mm-venue-top">
                      <span class="mm-venue-dot" aria-hidden="true"></span>
                      ${current ? '<span class="mm-venue-badge">LAST DRIVE</span>' : `<span class="mm-venue-num">0${i + 1}</span>`}
                    </span>
                    <span class="mm-venue-body">
                      <span class="mm-venue-name">${env.name}</span>
                      <span class="mm-venue-tag">${env.tagline}</span>
                    </span>
                    <span class="mm-venue-go">DRIVE <span aria-hidden="true">→</span></span>
                  </button>`
                }).join('')}
              </div>
            </div>
            <p class="mm-footnote">All three modes are playable. Time Trial is open from the start and saves records separately from Career.</p>
          </div>
        </section>

        <!-- GARAGE -->
        <section class="mm-screen mm-garage" data-screen="garage" id="mm-garage" aria-label="Garage" aria-hidden="true">
          <div class="mm-garage-inner mm-screen-inner">
            <aside class="mm-panel mm-garage-browser" aria-label="Vehicle browser">
              <div class="mm-garage-head">
                <button type="button" class="mm-back" data-back>← BACK</button>
                <div class="mm-garage-wallet">
                  <span class="mm-label">CREDITS</span>
                  <strong class="mm-garage-credits"><span data-bind="garageCredits">0</span><em>CR</em></strong>
                </div>
              </div>
              <div class="mm-garage-title-row">
                <p class="mm-eyebrow">VEHICLE BROWSER</p>
                <span class="mm-garage-count" data-bind="garageCount">0 OF 0 OWNED</span>
              </div>
              <div class="mm-filters" role="tablist" aria-label="Vehicle filters">
                <button type="button" class="mm-filter is-on" role="tab" aria-selected="true" data-filter="all">ALL<span class="mm-filter-count" data-filter-count="all">0</span></button>
                <button type="button" class="mm-filter" role="tab" aria-selected="false" data-filter="owned">OWNED<span class="mm-filter-count" data-filter-count="owned">0</span></button>
                <button type="button" class="mm-filter" role="tab" aria-selected="false" data-filter="available">AVAILABLE<span class="mm-filter-count" data-filter-count="available">0</span></button>
                <button type="button" class="mm-filter" role="tab" aria-selected="false" data-filter="locked">LOCKED<span class="mm-filter-count" data-filter-count="locked">0</span></button>
              </div>
              <div class="mm-vehicle-list" id="mm-vehicle-list" role="listbox" aria-label="Vehicles"></div>
            </aside>
            <div class="mm-garage-gap">
              <p class="mm-hint mm-garage-hint"><span class="mm-hint-dot"></span>DRAG THE CAR TO ROTATE</p>
            </div>
            <aside class="mm-panel mm-garage-detail" aria-label="Vehicle details">
              <div class="mm-detail-tabs" role="tablist" aria-label="Vehicle information">
                <button type="button" class="mm-detail-tab is-on" role="tab" aria-selected="true" data-garage-tab="details">DETAILS</button>
                <button type="button" class="mm-detail-tab" role="tab" aria-selected="false" data-garage-tab="upgrades">UPGRADES</button>
                <button type="button" class="mm-detail-tab" role="tab" aria-selected="false" data-garage-tab="customise">CUSTOMISE</button>
              </div>
              <div class="mm-detail-pane" data-garage-pane="details">
                <div class="mm-car-title-row">
                  <div class="mm-car-title">
                    <p class="mm-eyebrow" data-bind="carTierLabel">TIER D · GT</p>
                    <h2 class="mm-title mm-title-sm" data-bind="carName">KESTREL 07</h2>
                  </div>
                  <div class="mm-car-tags">
                    <span class="mm-tier-badge tier-d" data-bind="carTier">D</span>
                    <span class="mm-discipline-chip" data-bind="carDiscipline">GT</span>
                  </div>
                </div>
                <p class="mm-car-tagline" data-bind="carTagline"></p>
                <p class="mm-panel-copy mm-car-desc" data-bind="carDesc"></p>
                <div class="mm-unlock-box" id="garage-status"></div>
                <div class="mm-stats" aria-label="Vehicle statistics">
                  ${STAT_ROWS.map(([key, label]) => statRow(key, label)).join('')}
                </div>
                <dl class="mm-spec-grid mm-car-specs">
                  <div><dt>MASS</dt><dd data-bind="specMass">—</dd></div>
                  <div><dt>ENGINE FORCE</dt><dd data-bind="specEngine">—</dd></div>
                  <div><dt>DRIVETRAIN</dt><dd>RWD</dd></div>
                </dl>
              </div>
              <div class="mm-detail-pane" data-garage-pane="upgrades" hidden>
                <p class="mm-label">PERFORMANCE UPGRADES</p>
                <p class="mm-field-note">Upgrades are saved to this vehicle and change its real speed, handling, braking and nitro on the circuit.</p>
                <div class="mm-upgrades" id="garage-upgrades"></div>
              </div>
              <div class="mm-detail-pane" data-garage-pane="customise" hidden>
                <p class="mm-label">BODY PAINT</p>
                <div class="mm-swatches" id="mm-paint-swatches" role="radiogroup" aria-label="Body paint"></div>
                <p class="mm-paint-name" data-bind="paintName">—</p>
                <p class="mm-field-note" data-bind="garageCustomNote">—</p>
                <div class="mm-divider"></div>
                <p class="mm-label">WHEELS</p>
                <div class="mm-wheels" id="mm-wheel-options" role="radiogroup" aria-label="Wheels"></div>
                <div class="mm-divider"></div>
                <p class="mm-label">COSMETICS</p>
                <div class="mm-cosmetic-row"><span>RACING STRIPES</span><span class="mm-lock">COMING SOON</span></div>
                <div class="mm-cosmetic-row"><span>AERO KIT</span><span class="mm-lock">COMING SOON</span></div>
                <div class="mm-cosmetic-row"><span>CALIPER COLOURS</span><span class="mm-lock">COMING SOON</span></div>
                <p class="mm-field-note">Cosmetic parts are planned. Paint and wheels are saved per vehicle and apply to your car on the grid.</p>
              </div>
            </aside>
          </div>
        </section>

        <!-- PROFILE -->
        <section class="mm-screen" data-screen="profile" id="mm-profile" aria-label="Profile" aria-hidden="true">
          <div class="mm-screen-inner mm-sub-inner">
            <button type="button" class="mm-back" data-back>← BACK</button>
            <div class="mm-screen-head mm-screen-head-plain">
              <div>
                <p class="mm-eyebrow">DRIVER PROFILE</p>
                <h2 class="mm-title">PROFILE</h2>
                <p class="mm-sub">Your identity, rank and balance.</p>
              </div>
            </div>
            <div class="mm-profile-grid">
              <div class="mm-panel mm-profile-card">
                <div class="mm-profile-id">
                  <div class="mm-monogram" data-bind="monogram">${monogram(save.profile.name)}</div>
                  <div>
                    <p class="mm-label">DRIVER</p>
                    <h3 class="mm-driver-name" data-bind="profileName">${save.profile.name}</h3>
                    <p class="mm-sub" data-bind="profileSince">APEX RUSH licensed driver</p>
                  </div>
                </div>
                <form class="mm-name-form" id="profile-form">
                  <label class="mm-label" for="profile-name">CALLSIGN</label>
                  <div class="mm-input-row">
                    <input id="profile-name" type="text" maxlength="16" autocomplete="off" spellcheck="false" value="${save.profile.name}" aria-label="Driver name" />
                    <button type="submit" class="mm-btn mm-btn-accent" id="profile-save">SAVE NAME</button>
                  </div>
                  <p class="mm-field-note">1–16 characters. Letters, numbers, spaces, dot and dash.</p>
                </form>
              </div>
              <div class="mm-panel mm-level-card">
                <div class="mm-level-top">
                  <div>
                    <p class="mm-label">DRIVER LEVEL</p>
                    <div class="mm-level-big"><span class="mm-level-tag">LV</span><span data-bind="level">${lvl.level}</span></div>
                  </div>
                  <div class="mm-credit-box">
                    <p class="mm-label">CREDITS</p>
                    <div class="mm-credits"><span data-bind="credits">${formatNumber(save.profile.credits)}</span><span class="mm-cr">CR</span></div>
                  </div>
                </div>
                <div class="mm-xp">
                  <div class="mm-xp-head"><span>XP PROGRESS</span><span data-bind="xpText">${formatNumber(lvl.into)} / ${formatNumber(lvl.need)} XP</span></div>
                  <div class="mm-xp-track" id="xp-bar" role="progressbar" aria-label="XP progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(lvl.pct)}">
                    <span data-bind="xpFill" style="width:${lvl.pct}%"></span>
                  </div>
                  <div class="mm-xp-foot">
                    <span data-bind="xpInto">${formatNumber(lvl.into)} XP into Level ${lvl.level}</span>
                    <span data-bind="xpNext">${formatNumber(lvl.need - lvl.into)} XP to Level ${lvl.level + 1}</span>
                  </div>
                </div>
              </div>
            </div>
            <div class="mm-panel mm-note-panel">
              <span class="mm-label">LICENSE</span>
              <p>APEX RUSH licensed driver. Complete Career Mode races and Endless Drive laps to earn XP and credits. Career pays championship bonuses and objective rewards; clean Endless laps and new personal bests pay more.</p>
            </div>
          </div>
        </section>

        <!-- STATISTICS -->
        <section class="mm-screen" data-screen="statistics" id="mm-stats" aria-label="Statistics" aria-hidden="true">
          <div class="mm-screen-inner mm-sub-inner">
            <button type="button" class="mm-back" data-back>← BACK</button>
            <div class="mm-screen-head mm-screen-head-plain">
              <div>
                <p class="mm-eyebrow">DRIVER DATA</p>
                <h2 class="mm-title">STATISTICS</h2>
                <p class="mm-sub">Every completed lap on this device.</p>
              </div>
            </div>
            <div class="mm-stats-grid">${statTilesHtml}</div>
            <div class="mm-panel mm-empty-note" id="stats-empty"${st.laps > 0 ? ' hidden' : ''}>
              <p><strong>No laps logged yet.</strong> Start an Endless Drive and finish a lap to fill this page. Statistics update after each completed lap.</p>
            </div>
          </div>
        </section>

        <!-- LEADERBOARDS -->
        <section class="mm-screen" data-screen="leaderboards" id="mm-leaderboards" aria-label="Leaderboards" aria-hidden="true">
          <div class="mm-screen-inner mm-sub-inner">
            <button type="button" class="mm-back" data-back>← BACK</button>
            <div class="mm-screen-head mm-screen-head-plain">
              <div>
                <p class="mm-eyebrow">SEASON 1 · ONLINE TIME ATTACK</p>
                <h2 class="mm-title">LEADERBOARDS</h2>
                <p class="mm-sub">Pick a circuit, check its benchmark targets and race for a medal.</p>
              </div>
            </div>
            <div class="mm-lb-tabs" role="tablist" aria-label="Choose circuit">
              ${ENVIRONMENT_LIST.map(
                (env) =>
                  `<button type="button" class="mm-lb-tab" role="tab" aria-selected="false" data-lb-circuit="${env.id}" style="--env-accent:${env.accentCss}">${env.name}</button>`,
              ).join('')}
            </div>
            <div class="mm-panel mm-leaderboard">
              <div class="mm-lb-head" aria-hidden="true">
                <span>#</span><span>VENUE · WORLD RECORD · BENCHMARK TARGETS</span><span>YOUR BEST</span><span>STATUS</span>
              </div>
              <ol class="mm-lb-list" id="lb-rows"></ol>
              <p class="mm-lb-foot">Your personal best is saved on this device. The world record comes from the Season 1 online leaderboard. Rival ghosts chosen below are used when you start a Time Trial on this circuit.</p>
            </div>
            <div class="mm-panel mm-leaderboard mm-online-board">
              <div id="mm-online-host" data-mm-online="leaderboards"></div>
            </div>
          </div>
        </section>

        <!-- SETTINGS -->
        <section class="mm-screen" data-screen="settings" id="mm-settings" aria-label="Settings" aria-hidden="true">
          <div class="mm-screen-inner mm-sub-inner mm-settings-inner">
            <button type="button" class="mm-back" data-back>← BACK</button>
            <div class="mm-screen-head mm-screen-head-plain">
              <div>
                <p class="mm-eyebrow">SYSTEM</p>
                <h2 class="mm-title">SETTINGS</h2>
                <p class="mm-sub">Tune the game to your setup.</p>
              </div>
            </div>
            <div class="mm-panel mm-settings">
              <div class="mm-tabs" role="tablist" aria-label="Settings sections">
                <button type="button" class="mm-tab is-on" id="mm-tab-graphics" role="tab" aria-selected="true" aria-controls="mm-pane-graphics" data-tab="graphics">GRAPHICS</button>
                <button type="button" class="mm-tab" id="mm-tab-audio" role="tab" aria-selected="false" aria-controls="mm-pane-audio" data-tab="audio" tabindex="-1">AUDIO</button>
                <button type="button" class="mm-tab" id="mm-tab-controls" role="tab" aria-selected="false" aria-controls="mm-pane-controls" data-tab="controls" tabindex="-1">CONTROLS</button>
                <button type="button" class="mm-tab" id="mm-tab-camera" role="tab" aria-selected="false" aria-controls="mm-pane-camera" data-tab="camera" tabindex="-1">CAMERA</button>
                <button type="button" class="mm-tab" id="mm-tab-driving" role="tab" aria-selected="false" aria-controls="mm-pane-driving" data-tab="driving" tabindex="-1">DRIVING</button>
              </div>

              <div class="mm-tab-panes">
                <div class="mm-pane" id="mm-pane-graphics" role="tabpanel" aria-labelledby="mm-tab-graphics" data-pane="graphics">
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Graphics quality</div><div class="mm-setting-desc">Low is fastest: no shadows, no reflections and very low resolution. Medium and High add detail. Ultra is sharpest with full resolution and dense rain.</div></div>
                    ${seg('graphics.fx', 'Graphics quality', s.graphics.fx, [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Graphics setup guide</div><div class="mm-setting-desc">Open the graphics popup again to compare the options and pick one.</div></div>
                    <button type="button" class="mm-btn" id="mm-graphics-setup" data-open-graphics-setup>OPEN GRAPHICS SETUP</button>
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Start time</div><div class="mm-setting-desc">Time of day when a drive begins. Auto uses each venue's signature hour.</div></div>
                    ${seg('graphics.startTime', 'Start time', s.graphics.startTime, [['auto', 'AUTO'], ['day', 'DAY'], ['sunset', 'SUNSET'], ['night', 'NIGHT']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Start weather</div><div class="mm-setting-desc">Begin dry or wet. Rain lowers grip. You can still change weather in the pause menu.</div></div>
                    ${seg('graphics.startWeather', 'Start weather', s.graphics.startWeather, [['clear', 'CLEAR'], ['rain', 'RAIN']])}
                  </div>
                  <p class="mm-pane-note">Graphics changes apply the next time you start a drive.</p>
                </div>

                <div class="mm-pane" id="mm-pane-audio" role="tabpanel" aria-labelledby="mm-tab-audio" data-pane="audio" hidden>
                  <div class="mm-audio-sliders">${audioRows}</div>
                  <div class="mm-audio-actions">
                    <button type="button" class="mm-btn" id="mm-audio-music-mute" aria-pressed="${au.musicMuted}">${au.musicMuted ? 'UNMUTE MUSIC' : 'MUTE MUSIC'}</button>
                    <button type="button" class="mm-btn" id="mm-audio-mute">${au.muted ? 'UNMUTE AUDIO' : 'MUTE AUDIO'}</button>
                    <button type="button" class="mm-btn" id="mm-audio-reset">RESET DEFAULTS</button>
                  </div>
                  <p class="mm-pane-note">Audio is shared with the in-game pause menu. Changes apply immediately.</p>
                </div>

                <div class="mm-pane" id="mm-pane-controls" role="tabpanel" aria-labelledby="mm-tab-controls" data-pane="controls" hidden>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Keyboard layout</div><div class="mm-setting-desc">Both accepts WASD and the arrow keys. Choose one to free the other keys.</div></div>
                    ${seg('controls.preset', 'Keyboard layout', s.controls.preset, [['both', 'BOTH'], ['wasd', 'WASD'], ['arrows', 'ARROWS']])}
                  </div>
                  <div class="mm-keymap" id="mm-keymap"></div>
                  <p class="mm-label mm-pad-section-label">CONTROLLER</p>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Controller input</div><div class="mm-setting-desc">Use a gamepad with the standard layout (Xbox or PlayStation). Off ignores the gamepad; the controller graphic still shows the connection.</div></div>
                    ${seg('controls.padEnabled', 'Controller input', s.controls.padEnabled ? 'on' : 'off', [['on', 'ON'], ['off', 'OFF']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Steering deadzone</div><div class="mm-setting-desc">How far the left stick must move before the car turns. Low reacts sooner. High ignores more small stick movement.</div></div>
                    ${seg('controls.padSteerDeadzone', 'Steering deadzone', s.controls.padSteerDeadzone, [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Steering smoothing</div><div class="mm-setting-desc">How quickly the car follows the stick. Low is direct and fast. High is softer and calmer. Smoothing only changes the steering feel, not the full steering range.</div></div>
                    ${seg('controls.padSteerSmoothing', 'Steering smoothing', s.controls.padSteerSmoothing, [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Trigger deadzone</div><div class="mm-setting-desc">How far the triggers must move before throttle or brake starts. Raise it if a resting trigger gives small input.</div></div>
                    ${seg('controls.padTriggerDeadzone', 'Trigger deadzone', s.controls.padTriggerDeadzone, [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']])}
                  </div>
                  <div class="mm-keymap" id="mm-padmap"></div>
                  <p class="mm-pane-note">Touch controls appear automatically on touchscreens: steer, throttle, brake, handbrake and nitro. Keyboard and controller settings apply the next time you start a drive. Press a button on the controller to wake it up.</p>
                </div>

                <div class="mm-pane" id="mm-pane-camera" role="tabpanel" aria-labelledby="mm-tab-camera" data-pane="camera" hidden>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Default camera</div><div class="mm-setting-desc">Camera view used when a drive begins. Press C during a drive to cycle views.</div></div>
                    ${seg('camera.mode', 'Default camera', s.camera.mode, [['chase', 'CHASE'], ['far', 'FAR CHASE'], ['hood', 'HOOD']])}
                  </div>
                  <div class="mm-slider-row mm-fov-row">
                    <label class="mm-label" for="mm-fov">FIELD OF VIEW</label>
                    <input id="mm-fov" type="range" min="-6" max="6" step="1" value="${s.camera.fov}" aria-label="Field of view offset" />
                    <output id="mm-fov-value" for="mm-fov">${formatFov(s.camera.fov)}</output>
                  </div>
                  <p class="mm-setting-desc mm-fov-desc">Adds to every camera preset. Negative values tighten the view. Positive values show more of the road.</p>
                  <p class="mm-pane-note">Camera settings apply the next time you start a drive.</p>
                </div>

                <div class="mm-pane" id="mm-pane-driving" role="tabpanel" aria-labelledby="mm-tab-driving" data-pane="driving" hidden>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Steering response</div><div class="mm-setting-desc">Touring turns in gently for smooth lines. Sharp reacts faster for tight corners.</div></div>
                    ${seg('driving.steering', 'Steering response', s.driving.steering, [['touring', 'TOURING'], ['standard', 'STANDARD'], ['sharp', 'SHARP']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Wet road grip</div><div class="mm-setting-desc">Assisted trims wet-road grip loss so rain is easier to manage. Dry handling is unchanged.</div></div>
                    ${seg('driving.wetAssist', 'Wet road grip', s.driving.wetAssist, [['standard', 'STANDARD'], ['assisted', 'ASSISTED']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">AI difficulty</div><div class="mm-setting-desc">Opponent strength in Endless Drive. Beginner brakes early and holds back. Expert uses late braking, strong cornering and hard but fair racing. Career Mode sets its own rival strength per championship.</div></div>
                    ${seg('driving.aiDifficulty', 'AI difficulty', s.driving.aiDifficulty, [['beginner', 'BEGINNER'], ['normal', 'NORMAL'], ['hard', 'HARD'], ['expert', 'EXPERT']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Damage model</div><div class="mm-setting-desc">Arcade keeps damage cosmetic only. Simulation adds minor mechanical damage after significant hits. Realistic adds full mechanical damage, and impacts add up over a race. Applies to your car and all opponents in every mode.</div></div>
                    ${seg('driving.damageMode', 'Damage model', s.driving.damageMode, [['arcade', 'ARCADE'], ['simulation', 'SIMULATION'], ['realistic', 'REALISTIC']])}
                  </div>
                  <div class="mm-setting-row">
                    <div class="mm-setting-copy"><div class="mm-setting-name">Auto gas (touch)</div><div class="mm-setting-desc">Touch controls hold the throttle for you, so one finger can steer while another presses nitro. You can also toggle it with the AUTO GAS button during a drive.</div></div>
                    ${seg('driving.autoGas', 'Auto gas', s.driving.autoGas ? 'on' : 'off', [['on', 'ON'], ['off', 'OFF']])}
                  </div>
                  <p class="mm-pane-note">Driving settings apply the next time you start a drive.</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer class="mm-footer">
        <span class="mm-footer-brand">APEX RUSH <i>·</i> V1.0.0-ALPHA</span>
        <span class="mm-footer-hints"><span class="mm-key-hints"><kbd>↑</kbd><kbd>↓</kbd> NAVIGATE <kbd>ENTER</kbd> SELECT <kbd>ESC</kbd> BACK</span><span class="mm-pad-hints"><kbd>D-PAD</kbd> MOVE <kbd>A</kbd> SELECT <kbd>B</kbd> BACK</span></span>
        <span class="mm-footer-tag">THE RACE IS YOURS.</span>
      </footer>

      <div class="mm-toast" id="mm-toast" role="status" aria-live="polite"></div>

      <div class="mm-loading" id="mm-loading" aria-live="polite" aria-hidden="true">
        <div class="mm-loading-card">
          <div class="mm-loading-bars" aria-hidden="true"><i></i><i></i><i></i></div>
          <p class="mm-eyebrow">APEX RUSH</p>
          <h2 class="mm-loading-title" id="mm-loading-title">LOADING CIRCUIT</h2>
          <p class="mm-loading-sub" id="mm-loading-sub">ENDLESS DRIVE</p>
          <div class="mm-loading-bar"><span id="mm-loading-fill"></span></div>
          <p class="mm-loading-tip">The race is yours.</p>
          <button type="button" class="mm-btn mm-btn-accent mm-loading-back" id="mm-loading-back" hidden>← BACK TO MENU</button>
        </div>
      </div>
    `
  }

  // ---------------------------------------------------------------- events
  private bindEvents(): void {
    this.root.addEventListener('click', this.onClick)
    this.root.addEventListener('pointerover', this.onPointerOver)
    this.root.addEventListener('focusin', this.onFocusIn)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('pointermove', this.onWindowPointerMove)
    window.addEventListener('pointerup', this.onWindowPointerUp)
    window.addEventListener('pointercancel', this.onWindowPointerUp)
    this.root.addEventListener('pointerdown', this.onGaragePointerDown)

    const form = this.q<HTMLFormElement>('#profile-form')
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const input = this.q<HTMLInputElement>('#profile-name')
      const saved = setDriverName(input.value)
      input.value = saved
      this.audio.playUi('confirm')
      this.refreshAll()
      this.toast(`CALLSIGN SAVED — ${saved.toUpperCase()}`)
    })

    for (const key of VOLUME_KEYS) {
      const input = this.q<HTMLInputElement>(`#mm-vol-${key}`)
      input.addEventListener('input', () => {
        const value = Math.min(100, Math.max(0, Number(input.value))) / 100
        this.audio.setSettings({ [key]: value })
        const now = performance.now()
        if (now - this.lastAudioTick > 70) {
          this.lastAudioTick = now
          this.audio.playUi('navigate')
        }
      })
      input.addEventListener('change', () => this.audio.playUi('confirm'))
    }

    const fov = this.q<HTMLInputElement>('#mm-fov')
    fov.addEventListener('input', () => {
      const value = Math.round(Math.min(6, Math.max(-6, Number(fov.value) || 0)))
      getSave().settings.camera.fov = value
      persistSave()
      this.refreshSettings()
      const now = performance.now()
      if (now - this.lastAudioTick > 70) {
        this.lastAudioTick = now
        this.audio.playUi('navigate')
      }
    })
    fov.addEventListener('change', () => this.audio.playUi('confirm'))

    this.audio.subscribe((settings) => this.renderAudio(settings))
  }

  private cue(sound: UiSound): void {
    this.audio.playUi(sound)
  }

  private onClick = (e: MouseEvent): void => {
    if (!this.active || this.busy || this.careerOpen || this.timeTrialOpen) return
    const target = e.target instanceof Element ? e.target : null
    if (!target) return

    const nav = target.closest<HTMLElement>('[data-nav]')
    if (nav) {
      const to = nav.dataset.nav as MenuScreen | undefined
      if (to && SCREEN_ORDER.includes(to)) {
        this.cue('confirm')
        this.showScreen(to)
      }
      return
    }

    if (target.closest('[data-back]')) {
      this.goHome()
      return
    }

    const tab = target.closest<HTMLElement>('[data-tab]')
    if (tab) {
      const name = tab.dataset.tab as SettingsTab | undefined
      if (name) {
        this.cue('click')
        this.setTab(name)
      }
      return
    }

    if (target.closest('[data-open-graphics-setup]')) {
      this.cue('click')
      showGraphicsSetup({
        initial: getSave().settings.graphics.fx,
        onClose: () => {
          applyQualityToBody(getSave().settings.graphics.fx)
          this.refreshSettings()
        },
      })
      return
    }

    const lbCircuit = target.closest<HTMLElement>('[data-lb-circuit]')
    if (lbCircuit) {
      const id = lbCircuit.dataset.lbCircuit
      if (id && id !== this.leaderboardCircuitId && ENVIRONMENT_LIST.some((e) => e.id === id)) {
        this.leaderboardCircuitId = id
        this.cue('click')
        this.renderLeaderboards()
        this.onlineBoard.setStandaloneCircuit(id)
      }
      return
    }

    const setting = target.closest<HTMLElement>('[data-setting]')
    if (setting) {
      const path = setting.dataset.setting
      const value = setting.dataset.value
      if (path && value !== undefined) {
        this.applySetting(path, value)
        this.cue('confirm')
      }
      return
    }

    const garageTabBtn = target.closest<HTMLElement>('[data-garage-tab]')
    if (garageTabBtn) {
      const name = garageTabBtn.dataset.garageTab as GarageTab | undefined
      if (name && GARAGE_TABS.includes(name)) {
        this.garageTab = name
        this.syncGarageStaticControls()
        this.cue('click')
        this.refreshGarage()
      }
      return
    }

    const filterBtn = target.closest<HTMLElement>('[data-filter]')
    if (filterBtn) {
      const filter = filterBtn.dataset.filter as VehicleFilter | undefined
      if (filter && GARAGE_FILTERS.includes(filter)) {
        this.garageFilter = filter
        this.syncGarageFilterButtons()
        const visible = getFilteredVehicles(filter)
        if (visible.length > 0 && !visible.some((v) => v.id === this.garageViewId)) {
          this.previewGarageVehicle(visible[0].id, true)
        } else {
          this.cue('click')
          this.refreshGarage()
        }
      }
      return
    }

    const vehicleCard = target.closest<HTMLElement>('[data-vehicle-id]')
    if (vehicleCard) {
      const id = vehicleCard.dataset.vehicleId
      if (id && getVehicleDefinition(id)) {
        if (id !== this.garageViewId) this.previewGarageVehicle(id, true)
        this.previewEngineVoice(id)
      }
      return
    }

    if (target.closest('#garage-action')) {
      this.handleGarageAction()
      return
    }

    const upgradeBtn = target.closest<HTMLElement>('[data-upgrade-buy]')
    if (upgradeBtn) {
      this.handleUpgradeBuy(upgradeBtn.dataset.upgradeBuy)
      return
    }

    const paintBtn = target.closest<HTMLElement>('[data-paint]')
    if (paintBtn) {
      const hex = Number(paintBtn.dataset.paint)
      const viewId = this.ensureGarageView()
      const result = setVehiclePaint(viewId, hex)
      if (result.ok) {
        this.showroom.setPaint(hex)
        this.cue('confirm')
        this.refreshAll()
        this.focusGarageControl(`[data-paint="${hex}"]`)
      } else {
        this.cue('back')
      }
      this.toast(result.message)
      return
    }

    const wheelBtn = target.closest<HTMLElement>('[data-wheel]')
    if (wheelBtn) {
      const wheelId = wheelBtn.dataset.wheel
      const viewId = this.ensureGarageView()
      if (wheelId) {
        const result = setVehicleWheels(viewId, wheelId)
        if (result.ok) {
          this.showroom.setWheels(wheelId as WheelStyleId)
          this.cue('confirm')
          this.refreshAll()
          this.focusGarageControl(`[data-wheel="${wheelId}"]`)
        } else {
          this.cue('back')
        }
        this.toast(result.message)
      }
      return
    }

    if (target.closest('#play-endless')) {
      this.setEndlessPickerOpen(!this.endlessPickerOpen)
      return
    }
    if (target.closest('#play-endless-cancel')) {
      this.setEndlessPickerOpen(false)
      this.root.querySelector<HTMLElement>('#play-endless')?.focus({ preventScroll: true })
      return
    }
    const venueBtn = target.closest<HTMLElement>('[data-endless-env]')
    if (venueBtn) {
      const envId = normalizeEnvironmentId(venueBtn.dataset.endlessEnv)
      if (envId) void this.launchDrive({ endless: { envId } })
      return
    }
    if (target.closest('#play-career')) {
      this.openCareer()
      return
    }
    if (target.closest('#play-timetrial')) {
      this.openTimeTrial()
      return
    }

    if (target.closest('#mm-sound')) {
      const settings = this.audio.toggleMute()
      if (!settings.muted) this.cue('confirm')
      return
    }
    if (target.closest('#mm-chip')) {
      this.cue('confirm')
      this.showScreen('profile')
      return
    }
    if (target.closest('#mm-audio-mute')) {
      const settings = this.audio.toggleMute()
      this.toast(settings.muted ? 'AUDIO MUTED' : 'AUDIO ON')
      if (!settings.muted) this.cue('confirm')
      return
    }
    if (target.closest('#mm-audio-music-mute')) {
      const settings = this.audio.toggleMusicMuted()
      this.toast(settings.musicMuted ? 'MUSIC MUTED' : 'MUSIC ON')
      if (!settings.musicMuted) this.cue('confirm')
      return
    }
    if (target.closest('#mm-audio-reset')) {
      this.audio.resetSettings()
      this.cue('confirm')
      this.toast('AUDIO RESET TO DEFAULTS')
      return
    }
    if (target.closest('#mm-loading-back')) {
      this.loadingBackHandler?.()
      return
    }
  }

  private onPointerOver = (e: PointerEvent): void => {
    if (!this.active || this.busy || this.careerOpen || this.timeTrialOpen) return
    const target = e.target instanceof Element ? e.target : null
    const button = target?.closest<HTMLElement>('button')
    if (!button || button.matches(':disabled')) return
    const from = e.relatedTarget instanceof Element ? e.relatedTarget : null
    if (from && button.contains(from)) return
    const now = performance.now()
    if (now - this.lastHoverAt < 50) return
    this.lastHoverAt = now
    this.cue('navigate')
  }

  private onFocusIn = (e: FocusEvent): void => {
    if (!this.active || this.busy || this.careerOpen || this.timeTrialOpen) return
    const target = e.target instanceof Element ? e.target : null
    if (!target || !target.matches('button')) return
    // Only play focus cues for keyboard focus to avoid double sounds on click.
    if (!target.matches(':focus-visible')) return
    this.cue('navigate')
  }

  // ------------------------------------------------------------- navigation
  private showScreen(screen: MenuScreen, opts: { focus?: boolean; sound?: boolean } = {}): void {
    const focus = opts.focus ?? true
    if (screen !== 'play' && this.endlessPickerOpen) this.setEndlessPickerOpen(false, false)
    this.screen = screen
    this.root.dataset.screen = screen
    this.root.scrollTop = 0
    this.root.scrollLeft = 0
    for (const name of SCREEN_ORDER) {
      const section = this.root.querySelector<HTMLElement>(`.mm-screen[data-screen="${name}"]`)
      if (!section) continue
      const on = name === screen
      section.classList.toggle('is-active', on)
      section.setAttribute('aria-hidden', String(!on))
      if (on) section.scrollTop = 0
    }
    this.showroom.setLayout(screen === 'garage' ? 'garage' : 'menu')
    if (screen === 'garage') this.prepareGarage()
    if (screen === 'leaderboards') this.mountOnlineBoard()
    else this.onlineBoard.unmount()
    this.refreshAll()
    if (focus) {
      const el = this.focusTarget(screen)
      if (el) {
        window.requestAnimationFrame(() => {
          if (this.screen !== screen) return
          el.focus({ preventScroll: true })
          this.reveal(el)
        })
      }
    }
  }

  private goHome(): void {
    this.cue('back')
    this.showScreen('home')
  }

  /** Open or close the venue picker for Endless Drive on the Play screen. */
  private setEndlessPickerOpen(open: boolean, sound = true): void {
    this.endlessPickerOpen = open
    const picker = this.root.querySelector<HTMLElement>('#mm-endless-picker')
    const card = this.root.querySelector<HTMLElement>('#play-endless')
    if (picker) picker.hidden = !open
    if (card) {
      card.setAttribute('aria-expanded', String(open))
      card.classList.toggle('is-open', open)
    }
    if (open) {
      if (sound) this.cue('confirm')
      const first = picker?.querySelector<HTMLElement>('[data-endless-env]')
      if (first) {
        window.requestAnimationFrame(() => {
          first.focus({ preventScroll: true })
          this.revealEndlessPicker()
        })
      }
    } else if (sound) {
      this.cue('back')
    }
  }

  /** Keep the venue picker clear of the header when the Play screen scrolls. */
  private revealEndlessPicker(): void {
    const section = this.activeSection()
    const picker = this.root.querySelector<HTMLElement>('#mm-endless-picker')
    if (!section || !picker) return
    const headerH = this.root.querySelector<HTMLElement>('.mm-top')?.getBoundingClientRect().height ?? 0
    const r = picker.getBoundingClientRect()
    if (r.bottom > window.innerHeight - 8 || r.top < headerH + 6) {
      section.scrollTo({ top: Math.max(0, section.scrollTop + r.top - headerH - 8), behavior: 'smooth' })
    }
  }

  private focusTarget(screen: MenuScreen): HTMLElement | null {
    const section = this.activeSection()
    if (!section) return null
    if (screen === 'home') return section.querySelector<HTMLElement>('[data-nav="play"]')
    if (screen === 'play') return section.querySelector<HTMLElement>('#play-career')
    if (screen === 'garage') return section.querySelector<HTMLElement>('.mm-back')
    if (screen === 'settings') return section.querySelector<HTMLElement>(`.mm-tab[data-tab="${this.tab}"]`)
    return section.querySelector<HTMLElement>('.mm-back')
  }

  /** Scroll only the active screen so a focused control stays in view. */
  private reveal(el: HTMLElement): void {
    const section = this.activeSection()
    if (!section) return
    const er = el.getBoundingClientRect()
    const sr = section.getBoundingClientRect()
    if (er.top < sr.top + 74) section.scrollTop -= sr.top + 74 - er.top
    else if (er.bottom > sr.bottom - 24) section.scrollTop += er.bottom - (sr.bottom - 24)
    if (el.closest('.mm-vehicle-list')) el.scrollIntoView({ block: 'nearest' })
  }

  private activeSection(): HTMLElement | null {
    return this.root.querySelector<HTMLElement>(`.mm-screen[data-screen="${this.screen}"]`)
  }

  private screenFocusables(): HTMLElement[] {
    const section = this.activeSection()
    if (!section) return []
    const nodes = Array.from(
      section.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    )
    return nodes.filter(
      (el) =>
        !el.hasAttribute('hidden') &&
        !el.closest('[hidden]') &&
        el.offsetParent !== null &&
        el.tabIndex >= 0 &&
        !el.classList.contains('mm-screen'),
    )
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active || this.busy || this.careerOpen || this.timeTrialOpen) return
    const target = e.target instanceof HTMLElement ? e.target : null
    const isText = target?.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text'
    const isRange = target?.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range'
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null

    if (e.key === 'Escape') {
      if (this.screen === 'play' && this.endlessPickerOpen) {
        e.preventDefault()
        this.setEndlessPickerOpen(false)
        this.root.querySelector<HTMLElement>('#play-endless')?.focus({ preventScroll: true })
        return
      }
      if (this.screen !== 'home') {
        e.preventDefault()
        this.goHome()
      }
      return
    }

    if (isText) return

    const radioBtn = active?.closest<HTMLButtonElement>('.mm-filter, .mm-detail-tab, .mm-swatch, .mm-wheel-btn')
    if (radioBtn) {
      const cls = radioBtn.classList.contains('mm-wheel-btn')
        ? '.mm-wheel-btn'
        : radioBtn.classList.contains('mm-swatch')
          ? '.mm-swatch'
          : radioBtn.classList.contains('mm-filter')
            ? '.mm-filter'
            : '.mm-detail-tab'
      const keys = cls === '.mm-wheel-btn' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
      if (keys.includes(e.key)) {
        e.preventDefault()
        const group = radioBtn.parentElement
        if (!group) return
        const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>(cls))
        const i = buttons.indexOf(radioBtn)
        const next = buttons[(i + (e.key === keys[1] ? 1 : -1) + buttons.length) % buttons.length]
        next.focus({ preventScroll: true })
        next.click()
        return
      }
    }

    const tabBtn = active?.closest<HTMLButtonElement>('.mm-tab')
    if (tabBtn && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const tabs = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.mm-tab'))
      const i = tabs.indexOf(tabBtn)
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]
      const name = next.dataset.tab as SettingsTab | undefined
      if (name) {
        this.setTab(name)
        next.focus({ preventScroll: true })
        this.cue('click')
      }
      return
    }

    const segBtn = active?.closest<HTMLButtonElement>('.mm-seg-btn')
    if (segBtn && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const group = segBtn.parentElement
      if (!group) return
      const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('.mm-seg-btn'))
      const i = buttons.indexOf(segBtn)
      const next = buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]
      next.focus({ preventScroll: true })
      next.click()
      return
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (isRange) return
      const list = this.screenFocusables()
      if (list.length === 0) return
      e.preventDefault()
      let idx = active ? list.indexOf(active) : -1
      if (idx < 0 && active && active !== document.body && !this.activeSection()?.contains(active)) return
      if (idx < 0) idx = e.key === 'ArrowDown' ? -1 : 0
      const next = list[(idx + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]
      next.focus({ preventScroll: true })
      this.reveal(next)
    }
  }

  // ------------------------------------------------------- controller input
  private pickPad(): Gamepad | null {
    if (typeof navigator.getGamepads !== 'function') return null
    const pads = navigator.getGamepads()
    if (!pads) return null
    let pad: Gamepad | null = null
    for (const p of pads) {
      if (!p || !p.connected) continue
      if (!pad || p.mapping === 'standard') pad = p
      if (p.mapping === 'standard') break
    }
    return pad
  }

  private padLoop = (): void => {
    this.pollPadNavigation()
    window.requestAnimationFrame(this.padLoop)
  }

  /** Sync the controller graphic, then run menu navigation from the pad. */
  private pollPadNavigation(): void {
    const pad = this.pickPad()
    const enabled = getSave().settings.controls.padEnabled
    document.body.classList.toggle('has-pad', pad !== null && enabled)
    const usable =
      pad !== null && enabled && this.active && !this.busy && !this.careerOpen && !this.timeTrialOpen
    if (!usable) {
      this.padPrevButtons = []
      this.padDirX = 0
      this.padDirY = 0
      return
    }
    const buttons = pad.buttons
    const down = (i: number): boolean => {
      const b = buttons[i]
      return !!b && (b.pressed || b.value > 0.5)
    }
    const pressed = buttons.map((_, i) => down(i))
    const edge = (i: number): boolean => down(i) && !this.padPrevButtons[i]
    const ax = pad.axes[0] ?? 0
    const ay = pad.axes[1] ?? 0
    let dx = 0
    let dy = 0
    if (down(12) || ay < -0.55) dy = -1
    else if (down(13) || ay > 0.55) dy = 1
    if (down(14) || ax < -0.55) dx = -1
    else if (down(15) || ax > 0.55) dx = 1
    const now = performance.now()
    const changed = dx !== this.padDirX || dy !== this.padDirY
    if ((dx !== 0 || dy !== 0) && (changed || now >= this.padRepeatAt)) {
      this.padNav(dx, dy)
      this.padRepeatAt = now + (changed ? 380 : 140)
    }
    this.padDirX = dx
    this.padDirY = dy
    if (edge(0)) this.padConfirm()
    if (edge(1)) this.padBack()
    this.padPrevButtons = pressed
  }

  /** Move focus with the D-pad or left stick. Sliders step left and right. */
  private padNav(dx: number, dy: number): void {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const inSection = !!active && !!this.activeSection()?.contains(active)
    if (inSection && active.tagName === 'INPUT' && (active as HTMLInputElement).type === 'range' && dx !== 0) {
      const input = active as HTMLInputElement
      const step = Number(input.step) || 1
      const min = Number(input.min)
      const max = Number(input.max)
      const next = Math.min(max, Math.max(min, Number(input.value) + dx * step))
      if (next !== Number(input.value)) {
        input.value = String(next)
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
      }
      return
    }
    const horizontalGroup = '[data-setting], .mm-filter, .mm-detail-tab, .mm-swatch, .mm-wheel-btn, .mm-tab, [data-lb-circuit]'
    let key: string
    if (dy !== 0) key = dy < 0 ? 'ArrowUp' : 'ArrowDown'
    else if (inSection && active.closest(horizontalGroup)) key = dx < 0 ? 'ArrowLeft' : 'ArrowRight'
    else key = dx < 0 ? 'ArrowUp' : 'ArrowDown'
    // Reuse the keyboard navigation handlers for radios, tabs and focus order.
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  }

  /** A / cross: activate the focused control, or focus the first control. */
  private padConfirm(): void {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const btn = active?.closest<HTMLElement>('button')
    if (btn && this.root.contains(btn) && !btn.matches(':disabled')) {
      btn.click()
      return
    }
    if (active && active.matches('input[type="text"], input[type="range"]')) return
    const el = this.focusTarget(this.screen)
    if (el) {
      el.focus({ preventScroll: true })
      this.reveal(el)
    }
  }

  /** B / circle: close the venue picker, go back one screen, or leave a text field. */
  private padBack(): void {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (active && active.matches('input[type="text"]')) {
      active.blur()
      const el = this.focusTarget(this.screen)
      if (el) el.focus({ preventScroll: true })
      return
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  }

  // --------------------------------------------------------------- settings
  private setTab(tab: SettingsTab): void {
    this.tab = tab
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('.mm-tab'))) {
      const on = btn.dataset.tab === tab
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-selected', String(on))
      btn.tabIndex = on ? 0 : -1
    }
    for (const pane of Array.from(this.root.querySelectorAll<HTMLElement>('.mm-pane'))) {
      pane.hidden = pane.dataset.pane !== tab
    }
    this.refreshSettings()
  }

  private applySetting(path: string, raw: string): void {
    const s = getSave().settings
    switch (path) {
      case 'graphics.fx':
        if (isGraphicsQuality(raw)) {
          s.graphics.fx = raw
          applyQualityToBody(raw)
        }
        break
      case 'driving.autoGas':
        if (raw === 'on' || raw === 'off') s.driving.autoGas = raw === 'on'
        break
      case 'graphics.startTime':
        if (raw === 'auto' || raw === 'day' || raw === 'sunset' || raw === 'night') s.graphics.startTime = raw
        break
      case 'graphics.startWeather':
        if (raw === 'clear' || raw === 'rain') s.graphics.startWeather = raw
        break
      case 'controls.preset':
        if (raw === 'both' || raw === 'wasd' || raw === 'arrows') s.controls.preset = raw
        break
      case 'controls.padEnabled':
        if (raw === 'on' || raw === 'off') s.controls.padEnabled = raw === 'on'
        break
      case 'controls.padSteerDeadzone':
        if (raw === 'low' || raw === 'medium' || raw === 'high') s.controls.padSteerDeadzone = raw
        break
      case 'controls.padSteerSmoothing':
        if (raw === 'low' || raw === 'medium' || raw === 'high') s.controls.padSteerSmoothing = raw
        break
      case 'controls.padTriggerDeadzone':
        if (raw === 'low' || raw === 'medium' || raw === 'high') s.controls.padTriggerDeadzone = raw
        break
      case 'camera.mode':
        if (raw === 'chase' || raw === 'far' || raw === 'hood') s.camera.mode = raw
        break
      case 'driving.steering':
        if (raw === 'touring' || raw === 'standard' || raw === 'sharp') s.driving.steering = raw
        break
      case 'driving.wetAssist':
        if (raw === 'standard' || raw === 'assisted') s.driving.wetAssist = raw
        break
      case 'driving.aiDifficulty':
        if (raw === 'beginner' || raw === 'normal' || raw === 'hard' || raw === 'expert') s.driving.aiDifficulty = raw
        break
      case 'driving.damageMode':
        if (raw === 'arcade' || raw === 'simulation' || raw === 'realistic') s.driving.damageMode = raw
        break
      default:
        return
    }
    persistSave()
    this.refreshSettings()
  }

  private refreshSettings(): void {
    const s = getSave().settings
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('.mm-seg-btn'))) {
      const path = btn.dataset.setting
      const val = btn.dataset.value
      if (!path || val === undefined) continue
      const current = this.readSetting(path)
      const on = current === val
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-checked', String(on))
    }
    const fov = this.q<HTMLInputElement>('#mm-fov')
    if (document.activeElement !== fov) fov.value = String(s.camera.fov)
    fov.style.setProperty('--fill', `${((s.camera.fov + 6) / 12) * 100}%`)
    this.q<HTMLOutputElement>('#mm-fov-value').textContent = formatFov(s.camera.fov)
    for (const key of VOLUME_KEYS) {
      const input = this.q<HTMLInputElement>(`#mm-vol-${key}`)
      const pct = Math.round(this.audio.getSettings()[key] * 100)
      if (document.activeElement !== input) input.value = String(pct)
      input.style.setProperty('--fill', `${pct}%`)
      this.q<HTMLOutputElement>(`#mm-vol-${key}-value`).textContent = `${pct}%`
    }
    const rowsHtml = (rows: Array<[string, string]>): string =>
      rows
        .map(
          ([action, keys]) =>
            `<div class="mm-keyrow"><span>${action}</span><span class="mm-keys">${keys
              .split(' ')
              .map((k) => `<kbd>${k}</kbd>`)
              .join('')}</span></div>`,
        )
        .join('')
    this.q<HTMLElement>('#mm-keymap').innerHTML = rowsHtml(keyRows(s.controls.preset))
    this.q<HTMLElement>('#mm-padmap').innerHTML = rowsHtml(padRows())
  }

  private readSetting(path: string): string {
    const s = getSave().settings
    switch (path) {
      case 'graphics.fx':
        return s.graphics.fx
      case 'graphics.startTime':
        return s.graphics.startTime
      case 'graphics.startWeather':
        return s.graphics.startWeather
      case 'controls.preset':
        return s.controls.preset
      case 'controls.padEnabled':
        return s.controls.padEnabled ? 'on' : 'off'
      case 'controls.padSteerDeadzone':
        return s.controls.padSteerDeadzone
      case 'controls.padSteerSmoothing':
        return s.controls.padSteerSmoothing
      case 'controls.padTriggerDeadzone':
        return s.controls.padTriggerDeadzone
      case 'camera.mode':
        return s.camera.mode
      case 'driving.steering':
        return s.driving.steering
      case 'driving.wetAssist':
        return s.driving.wetAssist
      case 'driving.aiDifficulty':
        return s.driving.aiDifficulty
      case 'driving.damageMode':
        return s.driving.damageMode
      case 'driving.autoGas':
        return s.driving.autoGas ? 'on' : 'off'
      default:
        return ''
    }
  }

  // ---------------------------------------------------------------- garage
  private ensureGarageView(): string {
    if (!getVehicleDefinition(this.garageViewId)) this.garageViewId = getSelectedVehicleId()
    return this.garageViewId
  }

  /** Reset garage browsing to the active car whenever the screen opens. */
  private prepareGarage(): void {
    this.garageFilter = 'all'
    this.garageTab = 'details'
    this.garageViewId = getSelectedVehicleId()
    this.syncGarageStaticControls()
    this.showroom.applyLook(getVehicleLook(this.garageViewId), true)
  }

  private syncGarageStaticControls(): void {
    this.syncGarageFilterButtons()
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('.mm-detail-tab'))) {
      const on = btn.dataset.garageTab === this.garageTab
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-selected', String(on))
    }
    for (const pane of Array.from(this.root.querySelectorAll<HTMLElement>('[data-garage-pane]'))) {
      pane.hidden = pane.dataset.garagePane !== this.garageTab
    }
  }

  private syncGarageFilterButtons(): void {
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('.mm-filter'))) {
      const on = btn.dataset.filter === this.garageFilter
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-selected', String(on))
    }
  }

  /** Show another vehicle in the browser without changing the active car. */
  private previewGarageVehicle(id: string, resetRotation: boolean): void {
    if (!getVehicleDefinition(id)) return
    this.garageViewId = id
    this.showroom.applyLook(getVehicleLook(id), resetRotation)
    this.refreshGarage()
  }

  /** Short rev of the selected car's own engine voice for the garage preview. */
  private previewEngineVoice(id: string): void {
    if (!this.audio.previewEngine(engineProfileForVehicle(id))) this.cue('vehicleSelect')
  }

  private focusGarageControl(selector: string): void {
    const el = this.root.querySelector<HTMLElement>(selector)
    if (el) el.focus({ preventScroll: true })
  }

  private handleGarageAction(): void {
    const id = this.ensureGarageView()
    const before = getVehicleStatus(id)
    if (before.owned) {
      if (before.active) {
        this.cue('back')
        this.toast('THIS IS ALREADY YOUR ACTIVE VEHICLE')
        return
      }
      const result = selectVehicle(id)
      if (result.ok) {
        this.showroom.applyLook(getVehicleLook(id), false)
        this.cue('confirm')
      } else {
        this.cue('back')
      }
      this.toast(result.message)
      this.refreshAll()
      this.focusGarageControl('#garage-action')
      return
    }
    const result = purchaseVehicle(id)
    if (result.ok) {
      this.showroom.applyLook(getVehicleLook(id), true)
      // Show the new car in the owned list so it stays visible after buying.
      this.garageFilter = 'owned'
      this.syncGarageFilterButtons()
      this.cue('purchase')
    } else {
      this.cue('back')
    }
    this.toast(result.message)
    this.refreshAll()
    this.focusGarageControl('#garage-action')
  }

  private handleUpgradeBuy(category: string | undefined): void {
    if (!category) return
    const viewId = this.ensureGarageView()
    const result = purchaseUpgrade(viewId, category)
    if (result.ok) this.cue('purchase')
    else this.cue('back')
    this.toast(result.message)
    this.refreshAll()
    this.focusGarageControl(`[data-upgrade-buy="${category}"]`)
  }

  private refreshGarage(): void {
    const save = getSave()
    const viewId = this.ensureGarageView()
    const def = requireVehicleDefinition(viewId)
    const status = getVehicleStatus(viewId)
    const counts = getGarageCounts()
    // Details stats include the upgrades installed on this vehicle.
    const sheet = computeVehicleStats(getEffectiveVehicleTuning(viewId))
    const rawTexts = statRawTexts(sheet)
    const list = this.q<HTMLElement>('#mm-vehicle-list')
    const active = document.activeElement
    const listHadFocus = active instanceof Element && list.contains(active)
    const activeUpgrade = active instanceof HTMLElement ? active.dataset.upgradeBuy : undefined

    this.bindText('garageCredits', formatNumber(save.profile.credits))
    this.bindText('garageCount', `${counts.owned} OF ${counts.all} OWNED`)
    for (const filter of GARAGE_FILTERS) {
      const count = this.root.querySelector<HTMLElement>(`[data-filter-count="${filter}"]`)
      if (count) count.textContent = String(counts[filter])
    }

    this.bindText('carTierLabel', `${TIER_LABELS[def.tier]} · ${def.discipline}`)
    this.bindText('carName', def.name)
    this.bindText('carDiscipline', def.discipline)
    this.bindText('carTagline', def.tagline)
    this.bindText('carDesc', def.description)
    const tierBadge = this.root.querySelector<HTMLElement>('[data-bind="carTier"]')
    if (tierBadge) {
      tierBadge.textContent = def.tier
      tierBadge.className = `mm-tier-badge tier-${def.tier.toLowerCase()}`
    }

    const statusEl = this.q<HTMLElement>('#garage-status')
    const reqHtml = status.requirements
      .map(
        (r) => `
        <li class="mm-req${r.met ? ' is-met' : ''}">
          <span class="mm-req-mark" aria-hidden="true">${r.met ? '✓' : '×'}</span>
          <span class="mm-req-text"><strong>${r.label}</strong><em>${r.detail}</em></span>
        </li>`,
      )
      .join('')
    statusEl.innerHTML = `
      <div class="mm-unlock-head">
        <span class="mm-label">${status.owned ? 'OWNERSHIP' : 'UNLOCK REQUIREMENTS'}</span>
        <span class="mm-status-tag is-${status.status}">${status.statusLabel}</span>
      </div>
      <ul class="mm-req-list">${reqHtml}</ul>
      <button type="button" class="mm-btn mm-car-action tone-${status.actionTone}" id="garage-action">${status.actionLabel}</button>`

    for (const [key] of STAT_ROWS) {
      const value = sheet[key]
      const num = this.root.querySelector<HTMLElement>(`[data-stat-num="${key}"]`)
      if (num) num.textContent = String(value)
      const raw = this.root.querySelector<HTMLElement>(`[data-stat-raw="${key}"]`)
      if (raw) raw.textContent = rawTexts[key]
      const bar = this.root.querySelector<HTMLElement>(`[data-stat-bar="${key}"]`)
      if (bar) bar.style.width = `${value}%`
      const meter = this.root.querySelector<HTMLElement>(`[data-stat-meter="${key}"]`)
      if (meter) meter.setAttribute('aria-valuenow', String(value))
    }
    this.bindText('specMass', `${formatNumber(sheet.raw.massKg)} KG`)
    this.bindText('specEngine', `${formatNumber(sheet.raw.engineForceN)} N`)

    const cards = getFilteredVehicles(this.garageFilter)
      .map((v) => {
        const s = getVehicleStatus(v.id)
        const cls = s.owned
          ? 'is-owned'
          : s.status === 'available'
            ? 'is-available'
            : s.status === 'insufficient'
              ? 'is-insufficient'
              : s.status === 'development'
                ? 'is-dev'
                : 'is-locked'
        const state = s.owned
          ? s.active
            ? 'ACTIVE'
            : 'OWNED'
          : s.status === 'development'
            ? 'IN DEV'
            : s.status === 'locked-level' || s.status === 'locked-championship'
              ? 'LOCKED'
              : s.status === 'insufficient'
                ? 'NEED CR'
                : `${formatNumber(v.unlock.price)} CR`
        const viewed = v.id === viewId
        return `
        <button type="button" class="mm-vehicle-card ${cls}${s.active ? ' is-active' : ''}${viewed ? ' is-viewed' : ''}" role="option" aria-selected="${viewed}" data-vehicle-id="${v.id}">
          <span class="mm-v-tier tier-${v.tier.toLowerCase()}">${v.tier}</span>
          <span class="mm-v-body">
            <span class="mm-v-name">${v.name}</span>
            <span class="mm-v-meta">${v.discipline} · ${TIER_LABELS[v.tier]}</span>
          </span>
          <span class="mm-v-state">${state}</span>
        </button>`
      })
      .join('')
    list.innerHTML = cards || '<p class="mm-empty-list">NO VEHICLES IN THIS VIEW.</p>'
    if (listHadFocus) {
      list.querySelector<HTMLElement>(`[data-vehicle-id="${viewId}"]`)?.focus({ preventScroll: true })
    }

    const locked = !status.owned
    const paint = getVehiclePaint(viewId)
    const wheel = getVehicleWheels(viewId)
    const swatchEl = this.q<HTMLElement>('#mm-paint-swatches')
    swatchEl.innerHTML = PAINT_OPTIONS.map(
      (p) => `
        <button type="button" class="mm-swatch${p.hex === paint ? ' is-on' : ''}${locked ? ' is-disabled' : ''}" role="radio"
          aria-checked="${p.hex === paint}" aria-label="${p.name}" title="${p.name}"${locked ? ' aria-disabled="true"' : ''}
          data-paint="${p.hex}" style="--sw:${p.css}">
          <span class="mm-swatch-dot"></span>
        </button>`,
    ).join('')
    this.bindText('paintName', getPaintOption(paint)?.name ?? 'FACTORY PAINT')
    const wheelsEl = this.q<HTMLElement>('#mm-wheel-options')
    wheelsEl.innerHTML = WHEEL_OPTIONS.map(
      (w) => `
        <button type="button" class="mm-wheel-btn${w.id === wheel ? ' is-on' : ''}${locked ? ' is-disabled' : ''}" role="radio"
          aria-checked="${w.id === wheel}" data-wheel="${w.id}"${locked ? ' aria-disabled="true"' : ''}>
          <span class="mm-wheel-dot" style="--rim:${w.css}"></span>
          <span class="mm-wheel-text"><strong>${w.name}</strong><em>${w.description}</em></span>
        </button>`,
    ).join('')
    this.bindText(
      'garageCustomNote',
      locked
        ? 'Purchase this vehicle to unlock paint and wheels.'
        : `Paint and wheels save to ${def.name} and apply to your car on the grid.`,
    )

    const upgradeEl = this.q<HTMLElement>('#garage-upgrades')
    upgradeEl.innerHTML = getUpgradeOffers(viewId)
      .map((offer) => {
        const cardClass = !status.owned
          ? 'is-locked'
          : offer.nextLevel === null
            ? 'is-maxed'
            : offer.canPurchase
              ? 'is-affordable'
              : 'is-insufficient'
        const pips = Array.from({ length: offer.maxLevel }, (_, i) => {
          const pipClass = i < offer.currentLevel ? 'is-filled' : offer.nextLevel !== null && i === offer.nextLevel - 1 ? 'is-next' : ''
          return `<span class="${pipClass}"></span>`
        }).join('')
        const gains = offer.highlights
          .map(
            (h) =>
              `<span class="mm-upgrade-gain"><em>${h.label}</em><b>${h.from}</b><i aria-hidden="true">→</i><b>${h.to}</b></span>`,
          )
          .join('')
        return `
        <div class="mm-upgrade-card ${cardClass}" data-upgrade-card="${offer.id}">
          <div class="mm-upgrade-head">
            <div class="mm-upgrade-title"><strong>${offer.name}</strong><span class="mm-upgrade-level">LEVEL ${offer.currentLevel} / ${offer.maxLevel}</span></div>
            <span class="mm-upgrade-cost">${offer.costLabel}</span>
          </div>
          <div class="mm-upgrade-pips" aria-hidden="true">${pips}</div>
          <p class="mm-upgrade-desc">${offer.description}</p>
          <p class="mm-upgrade-perlevel">EACH LEVEL: ${offer.perLevel}</p>
          ${gains ? `<div class="mm-upgrade-gains" aria-label="Next level performance change">${gains}</div>` : ''}
          <button type="button" class="mm-btn mm-car-action mm-upgrade-btn tone-${offer.actionTone}" data-upgrade-buy="${offer.id}">${offer.actionLabel}</button>
          ${offer.hint ? `<p class="mm-upgrade-hint">${offer.hint}</p>` : ''}
        </div>`
      })
      .join('')
    if (activeUpgrade) this.focusGarageControl(`[data-upgrade-buy="${activeUpgrade}"]`)
  }

  // ---------------------------------------------------------------- dynamic
  private refreshAll(): void {
    const save = getSave()
    const lvl = levelInfo(save.profile.xp)
    const mono = monogram(save.profile.name)
    this.bindText('monogram', mono)
    this.bindText('chipName', save.profile.name)
    this.bindText('chipMeta', `LV ${lvl.level} · ${formatNumber(save.profile.credits)} CR`)
    this.bindText('profileName', save.profile.name)
    this.bindText('profileSince', 'APEX RUSH licensed driver')
    this.bindText('level', String(lvl.level))
    this.bindText('credits', formatNumber(save.profile.credits))
    this.bindText('xpText', `${formatNumber(lvl.into)} / ${formatNumber(lvl.need)} XP`)
    this.bindText('xpInto', `${formatNumber(lvl.into)} XP into Level ${lvl.level}`)
    this.bindText('xpNext', `${formatNumber(lvl.need - lvl.into)} XP to Level ${lvl.level + 1}`)
    const xpFill = this.root.querySelector<HTMLElement>('[data-bind="xpFill"]')
    if (xpFill) xpFill.style.width = `${lvl.pct}%`
    const xpBar = this.q<HTMLElement>('#xp-bar')
    xpBar.setAttribute('aria-valuenow', String(Math.round(lvl.pct)))
    const nameInput = this.q<HTMLInputElement>('#profile-name')
    if (document.activeElement !== nameInput) nameInput.value = save.profile.name

    this.refreshGarage()

    const st = save.stats
    const stats: Record<string, string> = {
      laps: formatNumber(st.laps),
      cleanLaps: formatNumber(st.cleanLaps),
      bestLapMs: st.bestLapMs === null ? '—' : formatLap(st.bestLapMs),
      topSpeedMph: `${Math.round(st.topSpeedMph)} mph`,
      distanceM: formatMeters(st.distanceM),
      driveTimeMs: formatDuration(st.driveTimeMs),
      sessions: formatNumber(st.sessions),
      barrierHits: formatNumber(st.barrierHits),
    }
    for (const [key, value] of Object.entries(stats)) {
      const el = this.root.querySelector<HTMLElement>(`[data-stat="${key}"]`)
      if (el) el.textContent = value
    }
    const empty = this.root.querySelector<HTMLElement>('#stats-empty')
    if (empty) empty.hidden = st.laps > 0

    this.renderLeaderboards()
    this.refreshSettings()
  }

  /** Mount the online leaderboard hub into the LEADERBOARDS screen (once per visit). */
  private mountOnlineBoard(): void {
    const host = this.root.querySelector<HTMLElement>('#mm-online-host')
    if (!host) return
    this.onlineBoard.mount(host, {
      getCircuitId: () => this.leaderboardCircuitId,
      getCircuitShortName: (id) => getEnvironment(id)?.short ?? id.toUpperCase(),
      onBoardUpdated: () => this.renderLeaderboards(),
      onRivalChanged: () => this.renderLeaderboards(),
      cue: (sound) => this.cue(sound as UiSound),
      mode: 'standalone',
      compactHub: true,
      circuits: ENVIRONMENT_LIST.map((env) => ({ id: env.id, name: env.name, short: env.short })),
    })
    // Keep the open circuit tab after leaving and returning to this screen.
    this.onlineBoard.setStandaloneCircuit(this.leaderboardCircuitId)
  }

  private renderLeaderboards(): void {
    const save = getSave()
    const list = this.root.querySelector<HTMLOListElement>('#lb-rows')
    if (!list) return
    const worldRecords = getCachedWorldRecords()
    const times = ENVIRONMENT_LIST.map((env) => save.bestLaps[env.id]).filter(
      (t): t is number => t !== undefined,
    )
    const best = times.length > 0 ? Math.min(...times) : null
    const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-lb-circuit]'))) {
      const on = btn.dataset.lbCircuit === this.leaderboardCircuitId
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-selected', String(on))
      btn.tabIndex = on ? 0 : -1
    }
    // One circuit per tab: only the selected venue is shown.
    const env = ENVIRONMENT_LIST.find((e) => e.id === this.leaderboardCircuitId) ?? ENVIRONMENT_LIST[0]
    if (!env) {
      list.innerHTML = ''
      return
    }
    const i = ENVIRONMENT_LIST.indexOf(env)
    const t = save.bestLaps[env.id]
    const isTop = t !== undefined && t === best
    const wr = worldRecords[env.id]
    const benchWr = getBenchmarkWrMs(env.id)
    const wrLine = wr
      ? `WORLD RECORD ${formatLap(wr.lapMs)} · ${esc(wr.playerName)} · ${esc(wr.vehicleName)}`
      : `NO ONLINE WORLD RECORD YET · BENCHMARK WR ${benchWr !== null ? formatLap(benchWr) : '—'} · APEX AI`
    const onlineWr = wr ? { lapMs: wr.lapMs, playerName: wr.playerName } : null
    list.innerHTML = `
      <li class="mm-lb-row${isTop ? ' is-top' : ''}" style="--env-accent:${env.accentCss}" data-venue="${esc(env.id)}">
        <span class="mm-lb-rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="mm-lb-env">
          <strong>${esc(env.name)}</strong>
          <em class="mm-lb-wr${wr ? '' : ' is-empty'}">${wrLine}</em>
          <span class="mm-lb-bench" data-bench-venue="${esc(env.id)}">${benchmarkChipsHtml(env.id, { lapMs: t ?? null, onlineWr })}</span>
          ${t !== undefined ? `<span class="mm-lb-medal">${benchmarkResultHtml(env.id, t, onlineWr)}</span>` : ''}
        </span>
        <span class="mm-lb-time${t === undefined ? ' is-empty' : ''}">${t === undefined ? 'NO TIME' : formatLap(t)}</span>
        <span class="mm-lb-status">${t === undefined ? '—' : 'PERSONAL BEST'}</span>
      </li>`
  }

  private renderAudio(settings: AudioSettings): void {
    for (const key of VOLUME_KEYS) {
      const input = this.q<HTMLInputElement>(`#mm-vol-${key}`)
      const pct = Math.round(settings[key] * 100)
      if (document.activeElement !== input) input.value = String(pct)
      input.style.setProperty('--fill', `${pct}%`)
      this.q<HTMLOutputElement>(`#mm-vol-${key}-value`).textContent = `${pct}%`
    }
    const muteBtn = this.q<HTMLButtonElement>('#mm-audio-mute')
    muteBtn.textContent = settings.muted ? 'UNMUTE AUDIO' : 'MUTE AUDIO'
    const musicMuteBtn = this.q<HTMLButtonElement>('#mm-audio-music-mute')
    musicMuteBtn.textContent = settings.musicMuted ? 'UNMUTE MUSIC' : 'MUTE MUSIC'
    musicMuteBtn.setAttribute('aria-pressed', String(settings.musicMuted))
    const sound = this.q<HTMLButtonElement>('#mm-sound')
    sound.textContent = settings.muted ? 'SOUND OFF' : 'SOUND ON'
    sound.setAttribute('aria-pressed', String(settings.muted))
  }

  private bindText(name: string, text: string): void {
    for (const el of Array.from(this.root.querySelectorAll<HTMLElement>(`[data-bind="${name}"]`))) {
      el.textContent = text
    }
  }

  private toast(message: string): void {
    const el = this.q<HTMLElement>('#mm-toast')
    el.textContent = message
    el.classList.add('is-on')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.remove('is-on'), 2300)
  }

  private q<T extends Element>(selector: string): T {
    const el = this.root.querySelector<T>(selector)
    if (!el) throw new Error(`Missing menu element: ${selector}`)
    return el
  }

  // ---------------------------------------------------------------- flow
  /**
   * Show the loading transition, start the game and hide the menu. Without a
   * launch payload this starts Endless Drive; with launch.race it starts a
   * Career Mode race.
   */
  private async launchDrive(launch?: GameLaunch): Promise<void> {
    if (this.busy) return
    this.busy = true
    this.cue('confirm')
    // Fade the menu music out as soon as the race launch begins.
    this.audio.enterRace()
    this.loadingBackHandler = null
    // Hold the background car queue from the moment of the click, so the
    // loading screen and the race's own files get the bandwidth first.
    pauseBackgroundModelLoading()
    const race = launch?.race
    const tt = launch?.timeTrial
    const endlessEnvId = launch?.endless?.envId

    const env = getEnvironment(tt ? tt.envId : race ? race.envId : (endlessEnvId ?? resolveInitialEnvironmentId()))
    if (endlessEnvId) rememberEnvironment(endlessEnvId)
    const title = this.q<HTMLElement>('#mm-loading-title')
    const sub = this.q<HTMLElement>('#mm-loading-sub')
    const fill = this.q<HTMLElement>('#mm-loading-fill')
    const back = this.q<HTMLButtonElement>('#mm-loading-back')

    this.loading.classList.remove('is-done', 'is-error')
    this.loading.classList.add('is-on')
    this.loading.setAttribute('aria-hidden', 'false')
    back.hidden = true
    title.textContent = 'LOADING CIRCUIT'
    sub.textContent = tt
      ? `TIME TRIAL · ${env.name} · ${tt.totalLaps > 0 ? `${tt.totalLaps} LAPS` : 'PRACTICE'}`
      : race
        ? `CAREER · ${race.championshipShort} · ROUND ${race.round} · ${race.eventTitle.toUpperCase()}`
        : `ENDLESS DRIVE · ${env.name}`
    fill.style.width = '0%'
    this.root.classList.add('mm-launching')
    this.showroom.setActive(false)
    // Hide the mode overlay while the loading screen and race are on top.
    if (tt) this.timeTrial?.suspend()
    else if (race) this.career?.suspend()

    try {
      await wait(240)
      fill.style.width = '34%'
      await wait(380)
      fill.style.width = '64%'
      title.textContent = 'PREPARING GRID'
      await wait(280)
      fill.style.width = '88%'
      await wait(80)

      await this.callbacks.startGame(launch)
      this.active = false
      fill.style.width = '100%'
      title.textContent = 'GREEN FLAG'
      sub.textContent = tt
        ? `TIME TRIAL · ${env.name} · ${tt.totalLaps > 0 ? `${tt.totalLaps} LAPS` : 'PRACTICE'}`
        : race
          ? `${race.championshipShort} · ${raceTypeLabel(race.raceType)} · ${race.totalLaps} LAPS · ${race.eventTitle.toUpperCase()}`
          : `ENDLESS DRIVE · ${env.name}`
      await wait(420)

      this.loading.classList.add('is-done')
      this.root.classList.add('mm-hidden')
      await wait(360)
      this.loading.classList.remove('is-on')
      this.loading.setAttribute('aria-hidden', 'true')
      this.root.classList.remove('mm-launching')
    } catch (err) {
      console.error(err)
      resumeBackgroundModelLoading()
      this.root.classList.remove('mm-launching')
      this.loading.classList.add('is-error')
      title.textContent = 'COULD NOT START'
      sub.textContent = 'This game needs WebGL 2. Try another browser or enable hardware acceleration.'
      fill.style.width = '0%'
      back.hidden = false
      this.loadingBackHandler = () => {
        this.loading.classList.remove('is-on', 'is-error')
        this.loading.setAttribute('aria-hidden', 'true')
        this.busy = false
        this.loadingBackHandler = null
        this.audio.enterMenu()
        resumeBackgroundModelLoading()
        if (race && this.careerOpen) {
          this.career?.resume()
        } else if (tt && this.timeTrialOpen) {
          this.timeTrial?.resume()
        } else {
          this.showroom.setActive(this.active && !this.careerOpen && !this.timeTrialOpen)
          this.focusTarget(this.screen)?.focus({ preventScroll: true })
        }
      }
      back.focus()
    }
  }

  // ---------------------------------------------------------- garage drag
  private onWindowPointerMove = (e: PointerEvent): void => {
    if (this.dragPointer !== e.pointerId) return
    const dx = e.clientX - this.lastDragX
    this.lastDragX = e.clientX
    this.showroom.dragMove(dx)
  }

  private onWindowPointerUp = (e: PointerEvent): void => {
    if (this.dragPointer !== e.pointerId) return
    this.dragPointer = null
    this.showroom.dragEnd()
    this.root.classList.remove('is-dragging')
  }

  /** Start dragging the garage turntable when empty space is pressed. */
  private onGaragePointerDown = (e: PointerEvent): void => {
    if (!this.active || this.busy || this.careerOpen || this.timeTrialOpen || this.screen !== 'garage') return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const target = e.target instanceof Element ? e.target : null
    if (!target || target.closest('button, input, select, a, .mm-panel, .mm-back')) return
    if (!target.closest('.mm-garage')) return
    this.dragPointer = e.pointerId
    this.lastDragX = e.clientX
    this.showroom.dragStart()
    this.root.classList.add('is-dragging')
  }
}
