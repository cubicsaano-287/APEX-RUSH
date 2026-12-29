import { RACE } from './config'
import type { TrackData } from './trackData'
import type { EnvironmentConfig } from './environments/types'
import { clamp, formatTime, RPM_IDLE, RPM_MAX, RPM_REDLINE } from './utils'
import { gearForSpeed, rpmForGear } from './gearbox'
import type { DamageSnapshot } from './damage/DamageState'

export interface HudState {
  /** Signed forward speed in miles per hour. */
  speedMph: number
  /** Throttle input 0..1 (used for RPM flare). */
  throttle: number
  lap: number
  lapTimeMs: number
  bestMs: number | null
  lastMs: number | null
  carX: number
  carZ: number
  carYaw: number
  /** Current race position (1 = first). */
  position: number
  /** Total number of cars in the race. */
  fieldSize: number
  /** Opponent markers drawn on the minimap. */
  opponents: ReadonlyArray<{ x: number; z: number; color: string }>
  /** Remaining nitro energy, 0..1. */
  nitro: number
  /** True while nitro is consuming energy and boosting. */
  nitroActive: boolean
  /** Smoothed boost power, 0..1, for the edge glow. */
  nitroPower: number
  /** Gear label from the shared gearbox (optional fallback computes it). */
  gear?: string
  /** Continuous engine rpm from the shared gearbox. */
  rpm?: number
  /** Vehicle damage snapshot (player car). */
  damage?: DamageSnapshot
}

const CX = 130
const CY = 132
const R = 96
const ARC_LEN = 2 * Math.PI * R * 0.75
const MAX_MPH = 200
const RED_ZONE_MPH = 160
const START_ANGLE = 135
const SWEEP = 270

function polar(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180
  return [CX + Math.cos(a) * r, CY + Math.sin(a) * r]
}

function arcPath(r: number, fromDeg: number, toDeg: number): string {
  const [x0, y0] = polar(fromDeg, r)
  const [x1, y1] = polar(toDeg, r)
  const large = toDeg - fromDeg > 180 ? 1 : 0
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

/** DOM and canvas based racing HUD: speedometer, tach, timing, minimap, overlays. */
export class Hud {
  private readonly root: HTMLDivElement
  private readonly lapNumEl: HTMLElement
  private readonly posNumEl: HTMLElement
  private readonly posTotalEl: HTMLElement
  private readonly lapTimeEl: HTMLElement
  private readonly bestEl: HTMLElement
  private readonly lastEl: HTMLElement
  private readonly speedEl: HTMLElement
  private readonly gearEl: HTMLElement
  private readonly rpmEl: HTMLElement
  private readonly tachFill: HTMLElement
  private readonly tachPanel: HTMLElement
  private readonly needleEl: SVGGElement
  private readonly gaugeArc: SVGPathElement
  private readonly countdownEl: HTMLElement
  private readonly nitroBlockEl: HTMLElement
  private readonly nitroBarEl: HTMLElement
  private readonly nitroFillEl: HTMLElement
  private readonly nitroPctEl: HTMLElement
  private readonly nitroStateEl: HTMLElement
  private readonly nitroFxEl: HTMLElement
  private readonly damagePanelEl: HTMLElement
  private readonly damageOverallEl: HTMLElement
  private readonly damageFillEl: HTMLElement
  private readonly damageDetailEl: HTMLElement
  private readonly damageRows: Array<{
    key: 'engine' | 'suspension' | 'steering' | 'brakes' | 'transmission'
    row: HTMLElement
    bar: HTMLElement
    val: HTMLElement
  }> = []
  private lastDamageKey = ''
  private readonly hintEl: HTMLElement
  private readonly pauseEl: HTMLElement
  private readonly padChipEl: HTMLElement
  private readonly camNameEl: HTMLElement
  private readonly climateChipEl: HTMLElement
  private readonly climateNameEl: HTMLElement
  private lastClimate = ''
  private readonly mapCanvas: HTMLCanvasElement
  private readonly mapCtx: CanvasRenderingContext2D
  private readonly mapBg: HTMLCanvasElement
  private readonly mapScale: number
  private readonly mapOffX: number
  private readonly mapOffY: number
  private readonly mapSize = 176

  private lastSpeed = -1
  private lastGear = ''
  private lastLap = -1
  private totalLaps: number | null = null
  private readonly raceTypeEl: HTMLElement
  private lastPosition = -1
  private lastFieldSize = -1
  private lastLapTime = ''
  private lastBest = ''
  private lastLast = ''
  private lastRpm = -1
  private rpmSmooth = RPM_IDLE
  private countdownText: string | null = null
  private lastNitroPct = -1
  private lastNitroFill = -1
  private lastNitroState = ''
  private lastNitroActive = false
  private lastNitroFx = -1

  constructor(parent: HTMLElement, data: TrackData, env: EnvironmentConfig) {
    this.root = document.createElement('div')
    this.root.id = 'hud'
    const speedArc = arcPath(R, START_ANGLE, START_ANGLE + SWEEP)
    const redArc = arcPath(R, START_ANGLE + (RED_ZONE_MPH / MAX_MPH) * SWEEP, START_ANGLE + SWEEP)
    this.root.innerHTML = `
      <div id="nitro-fx"></div>
      <div id="hud-left">
        <div id="hud-lap" class="panel inline">
          <div class="lap-row"><span class="label">LAP</span><span id="lap-num" class="lap-num">1</span></div>
          <div id="lap-race-type" class="lap-race-type"></div>
          <div class="time-row"><span class="label">TIME</span><span id="lap-time" class="time-main">0:00.000</span></div>
          <div class="time-row sub"><span class="label">BEST</span><span id="best-time">--:--.---</span></div>
          <div class="time-row sub"><span class="label">LAST</span><span id="last-time">--:--.---</span></div>
        </div>
        <div id="hud-status" class="panel inline">
          <div class="status-row">
            <div class="pos-block">
              <span class="label">POSITION</span>
              <div class="pos-value"><span id="pos-num">${RACE.position}</span><small id="pos-total">/ ${RACE.fieldSize}</small></div>
            </div>
            <div class="nitro-block" id="nitro-block">
              <div class="nitro-head">
                <span class="label">NITRO <em id="nitro-state">READY</em></span>
                <span class="nitro-pct" id="nitro-pct">100%</span>
              </div>
              <div class="nitro-bar" id="nitro-bar" role="progressbar" aria-label="Nitro energy" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
                <div class="nitro-fill" id="nitro-fill" style="width: 100%"></div>
              </div>
            </div>
          </div>
        </div>
        <div id="hud-damage" class="panel inline" data-state="ok" aria-label="Vehicle condition">
          <div class="dmg-head"><span class="label">CONDITION</span><span class="dmg-pct" id="dmg-overall">100%</span></div>
          <div class="dmg-bar"><div class="dmg-fill" id="dmg-fill"></div></div>
          <div class="dmg-detail" id="dmg-detail" hidden>
            <div class="dmg-row" data-dmg-row="engine"><span class="dmg-name">ENGINE</span><span class="dmg-track"><i id="dmg-engine"></i></span><span class="dmg-val" id="dmg-engine-val">100%</span></div>
            <div class="dmg-row" data-dmg-row="suspension"><span class="dmg-name">SUSPENSION</span><span class="dmg-track"><i id="dmg-suspension"></i></span><span class="dmg-val" id="dmg-suspension-val">100%</span></div>
            <div class="dmg-row" data-dmg-row="steering"><span class="dmg-name">STEERING</span><span class="dmg-track"><i id="dmg-steering"></i></span><span class="dmg-val" id="dmg-steering-val">100%</span></div>
            <div class="dmg-row" data-dmg-row="brakes"><span class="dmg-name">BRAKES</span><span class="dmg-track"><i id="dmg-brakes"></i></span><span class="dmg-val" id="dmg-brakes-val">100%</span></div>
            <div class="dmg-row" data-dmg-row="transmission"><span class="dmg-name">TRANSMISSION</span><span class="dmg-track"><i id="dmg-transmission"></i></span><span class="dmg-val" id="dmg-transmission-val">100%</span></div>
          </div>
        </div>
      </div>
      <div id="hud-map" class="panel">
        <canvas id="minimap" width="${this.mapSize}" height="${this.mapSize}"></canvas>
        <div id="cam-chip"><span class="cam-dot"></span><span id="cam-name">CHASE</span></div>
        <div id="pad-chip" title="Controller connected" aria-label="Controller connected">
          <svg class="pad-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8h10a4.5 4.5 0 0 1 4.4 5.4l-.6 3.1a2.8 2.8 0 0 1-5 1.2L14.5 16h-5l-1.3 1.7a2.8 2.8 0 0 1-5-1.2l-.6-3.1A4.5 4.5 0 0 1 7 8Z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="15.5" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="17.5" cy="13.5" r="0.9" fill="currentColor" stroke="none"/></svg>
          <span>CONTROLLER</span>
        </div>
        <div id="env-chip" title="${env.name} · ${data.layout.name}" style="--env-accent:${env.accentCss}"><span class="env-dot"></span><span id="env-name">${env.short}</span></div>
        <div id="climate-chip" title="Time and weather"><span class="climate-dot"></span><span id="climate-name">DAY · CLEAR</span></div>
      </div>
      <div id="hud-speed-cluster">
        <div id="hud-tach" class="panel inline">
          <div class="tach-head"><span class="label">RPM</span><span id="rpm-value" class="rpm-value">0</span></div>
          <div class="tach-bar">
            <div id="tach-fill" class="tach-fill"></div>
            <div class="tach-red"></div>
          </div>
        </div>
        <div id="hud-speedo" class="panel inline">
          <svg viewBox="0 0 260 236" class="speedo-svg" aria-hidden="true">
            <defs>
              <linearGradient id="gaugeGrad" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stop-color="#d9c9a6"/>
                <stop offset="0.55" stop-color="#ffb257"/>
                <stop offset="1" stop-color="#ff5a36"/>
              </linearGradient>
            </defs>
            <path class="gauge-track" d="${speedArc}"/>
            <path class="gauge-red" d="${redArc}"/>
            <path id="gauge-arc" class="gauge-arc" d="${speedArc}"/>
            <g id="gauge-ticks"></g>
            <g id="needle-group"><line x1="${CX}" y1="${CY}" x2="${CX}" y2="54" class="needle"/></g>
            <circle cx="${CX}" cy="${CY}" r="9" class="needle-hub"/>
            <circle cx="${CX}" cy="${CY}" r="3.2" class="needle-hub-inner"/>
          </svg>
          <div class="speedo-readout">
            <div id="speed-value">0</div>
            <div class="speed-unit">MPH</div>
          </div>
          <div class="speedo-gear"><span class="gear-label">GEAR</span><span id="gear-value">N</span></div>
        </div>
      </div>
      <div id="hud-hint"><span class="hint-keys">W / S &nbsp;throttle &amp; brake&nbsp;&nbsp;·&nbsp;&nbsp;A / D &nbsp;steer&nbsp;&nbsp;·&nbsp;&nbsp;SHIFT &nbsp;nitro&nbsp;&nbsp;·&nbsp;&nbsp;SPACE &nbsp;drift&nbsp;&nbsp;·&nbsp;&nbsp;C &nbsp;camera&nbsp;&nbsp;·&nbsp;&nbsp;BACKSPACE &nbsp;look back&nbsp;&nbsp;·&nbsp;&nbsp;ESC / P &nbsp;pause&nbsp;&nbsp;·&nbsp;&nbsp;R &nbsp;reset</span><span class="hint-pad">RT &nbsp;throttle&nbsp;&nbsp;·&nbsp;&nbsp;LT &nbsp;brake&nbsp;&nbsp;·&nbsp;&nbsp;L STICK / D-PAD &nbsp;steer&nbsp;&nbsp;·&nbsp;&nbsp;A &nbsp;drift&nbsp;&nbsp;·&nbsp;&nbsp;X &nbsp;nitro&nbsp;&nbsp;·&nbsp;&nbsp;RB &nbsp;hold look back&nbsp;&nbsp;·&nbsp;&nbsp;Y &nbsp;camera&nbsp;&nbsp;·&nbsp;&nbsp;START &nbsp;pause</span></div>
      <div id="hud-center"><div id="countdown"></div></div>
      <div id="hud-pause" class="hidden">
        <div class="pause-card panel inline">
          <div class="pause-title">PAUSED</div>
          <div class="pause-keys">
            <span><b>ESC / P</b> resume</span><span><b>C</b> camera</span><span><b>BACKSPACE</b> hold to look back</span><span><b>R</b> reset car</span>
          </div>
          <div class="pause-keys pad-pause-keys">
            <span><b>START</b> resume</span><span><b>Y</b> camera</span><span><b>RB</b> hold to look back</span><span><b>X</b> nitro</span><span><b>A</b> drift</span>
          </div>
          <div class="pause-keys touch-pause-keys">
            <span><b>PAUSE</b> resume</span><span><b>CAM</b> camera</span><span><b>LOOK</b> hold to look back</span><span><b>RESET</b> car</span><span><b>AUTO GAS</b> on / off</span>
          </div>
        </div>
      </div>
    `
    parent.appendChild(this.root)

    const q = <T extends Element>(sel: string): T => this.root.querySelector(sel) as T
    this.lapNumEl = q<HTMLElement>('#lap-num')
    this.raceTypeEl = q<HTMLElement>('#lap-race-type')
    this.posNumEl = q<HTMLElement>('#pos-num')
    this.posTotalEl = q<HTMLElement>('#pos-total')
    this.lapTimeEl = q<HTMLElement>('#lap-time')
    this.bestEl = q<HTMLElement>('#best-time')
    this.lastEl = q<HTMLElement>('#last-time')
    this.speedEl = q<HTMLElement>('#speed-value')
    this.gearEl = q<HTMLElement>('#gear-value')
    this.rpmEl = q<HTMLElement>('#rpm-value')
    this.tachFill = q<HTMLElement>('#tach-fill')
    this.tachPanel = q<HTMLElement>('#hud-tach')
    this.needleEl = q<SVGGElement>('#needle-group')
    this.gaugeArc = q<SVGPathElement>('#gauge-arc')
    this.countdownEl = q<HTMLElement>('#countdown')
    this.nitroBlockEl = q<HTMLElement>('#nitro-block')
    this.nitroBarEl = q<HTMLElement>('#nitro-bar')
    this.nitroFillEl = q<HTMLElement>('#nitro-fill')
    this.nitroPctEl = q<HTMLElement>('#nitro-pct')
    this.nitroStateEl = q<HTMLElement>('#nitro-state')
    this.nitroFxEl = q<HTMLElement>('#nitro-fx')
    this.damagePanelEl = q<HTMLElement>('#hud-damage')
    this.damageOverallEl = q<HTMLElement>('#dmg-overall')
    this.damageFillEl = q<HTMLElement>('#dmg-fill')
    this.damageDetailEl = q<HTMLElement>('#dmg-detail')
    for (const key of ['engine', 'suspension', 'steering', 'brakes', 'transmission'] as const) {
      this.damageRows.push({
        key,
        row: q<HTMLElement>(`[data-dmg-row="${key}"]`),
        bar: q<HTMLElement>(`#dmg-${key}`),
        val: q<HTMLElement>(`#dmg-${key}-val`),
      })
    }
    this.hintEl = q<HTMLElement>('#hud-hint')
    this.pauseEl = q<HTMLElement>('#hud-pause')
    this.padChipEl = q<HTMLElement>('#pad-chip')
    this.camNameEl = q<HTMLElement>('#cam-name')
    this.climateChipEl = q<HTMLElement>('#climate-chip')
    this.climateNameEl = q<HTMLElement>('#climate-name')
    this.mapCanvas = q<HTMLCanvasElement>('#minimap')
    this.mapCtx = this.mapCanvas.getContext('2d')!

    // Speedometer ticks (MPH)
    const ticks = q<SVGGElement>('#gauge-ticks')
    const ns = 'http://www.w3.org/2000/svg'
    for (let v = 0; v <= MAX_MPH; v += 5) {
      const angle = ((START_ANGLE + (v / MAX_MPH) * SWEEP) * Math.PI) / 180
      const major = v % 10 === 0
      const r1 = major ? 82 : 86.5
      const r2 = 90
      const line = document.createElementNS(ns, 'line')
      line.setAttribute('x1', String(CX + Math.cos(angle) * r1))
      line.setAttribute('y1', String(CY + Math.sin(angle) * r1))
      line.setAttribute('x2', String(CX + Math.cos(angle) * r2))
      line.setAttribute('y2', String(CY + Math.sin(angle) * r2))
      line.setAttribute('stroke', v >= RED_ZONE_MPH ? 'rgba(255,120,80,0.9)' : 'rgba(240,232,214,0.75)')
      line.setAttribute('stroke-width', major ? '2' : '1.1')
      ticks.appendChild(line)
      if (v % 30 === 0) {
        const label = document.createElementNS(ns, 'text')
        label.setAttribute('x', String(CX + Math.cos(angle) * 69))
        label.setAttribute('y', String(CY + Math.sin(angle) * 69 + 4.5))
        label.setAttribute('text-anchor', 'middle')
        label.setAttribute('class', 'gauge-label')
        label.textContent = String(v)
        ticks.appendChild(label)
      }
    }
    this.gaugeArc.style.strokeDasharray = `${ARC_LEN} ${ARC_LEN}`
    this.gaugeArc.style.strokeDashoffset = String(ARC_LEN)
    this.tachFill.style.width = '0%'

    // Minimap background (pre-rendered once)
    const s = this.mapSize
    this.mapBg = document.createElement('canvas')
    this.mapBg.width = s
    this.mapBg.height = s
    const bg = this.mapBg.getContext('2d')!
    const pad = 15
    const w = data.bounds.max.x - data.bounds.min.x
    const h = data.bounds.max.y - data.bounds.min.y
    this.mapScale = Math.min((s - pad * 2) / w, (s - pad * 2) / h)
    this.mapOffX = (s - w * this.mapScale) / 2 - data.bounds.min.x * this.mapScale
    this.mapOffY = (s - h * this.mapScale) / 2 - data.bounds.min.y * this.mapScale

    const mx = (x: number) => this.mapOffX + x * this.mapScale
    const my = (z: number) => this.mapOffY + z * this.mapScale
    bg.lineJoin = 'round'
    bg.lineCap = 'round'
    bg.beginPath()
    for (let i = 0; i <= data.count; i++) {
      const p = data.points[i % data.count]
      if (i === 0) bg.moveTo(mx(p.x), my(p.z))
      else bg.lineTo(mx(p.x), my(p.z))
    }
    bg.closePath()
    bg.strokeStyle = 'rgba(244,238,226,0.92)'
    bg.lineWidth = 7.5
    bg.stroke()
    bg.strokeStyle = '#20262d'
    bg.lineWidth = 4.2
    bg.stroke()
    const p0 = data.points[0]
    const l0 = data.lefts[0]
    bg.beginPath()
    bg.moveTo(mx(p0.x + l0.x * 10.5), my(p0.z + l0.z * 10.5))
    bg.lineTo(mx(p0.x - l0.x * 10.5), my(p0.z - l0.z * 10.5))
    bg.strokeStyle = '#ff9a3c'
    bg.lineWidth = 3
    bg.stroke()
  }

  /** The Time Trial overlay replaces the lap and position panels. */
  setTimeTrialMode(): void {
    this.root.classList.add('tt-mode')
  }

  /** Root HUD element, used to host the Time Trial overlay. */
  get element(): HTMLElement {
    return this.root
  }

  /**
   * Career races show "lap/total" and the race type (SPRINT / FEATURE /
   * ENDURANCE) in the lap panel. Pass null to clear.
   */
  setTotalLaps(total: number | null, raceTypeLabel?: string): void {
    this.totalLaps = total !== null && total > 0 ? Math.round(total) : null
    this.lastLap = -1
    const label = this.totalLaps && raceTypeLabel ? raceTypeLabel : ''
    this.raceTypeEl.textContent = label
    this.raceTypeEl.style.display = label ? '' : 'none'
  }

  setCountdown(text: string | null): void {
    if (text === this.countdownText) return
    this.countdownText = text
    if (!text) {
      this.countdownEl.className = ''
      this.countdownEl.textContent = ''
      return
    }
    this.countdownEl.textContent = text
    this.countdownEl.className = ''
    // Restart the CSS animation.
    void this.countdownEl.offsetWidth
    this.countdownEl.className = text === 'GO!' ? 'go' : 'count'
  }

  dismissHint(): void {
    this.hintEl.classList.add('hidden')
  }

  setPaused(paused: boolean): void {
    this.pauseEl.classList.toggle('hidden', !paused)
  }

  /** Overlay element used to mount the pause menu and audio settings panel. */
  get pauseOverlay(): HTMLElement {
    return this.pauseEl
  }

  /** Show the controller graphic and swap hints to the pad layout. */
  setPadConnected(connected: boolean): void {
    this.padChipEl.classList.toggle('is-on', connected)
    document.body.classList.toggle('has-pad', connected)
  }

  setCameraName(name: string): void {
    this.camNameEl.textContent = name
  }

  /** Update the time/weather chip, e.g. "NIGHT · RAIN". */
  setClimate(label: string, wet: boolean): void {
    const key = label + (wet ? '|wet' : '|dry')
    if (key === this.lastClimate) return
    this.lastClimate = key
    this.climateNameEl.textContent = label
    this.climateChipEl.classList.toggle('rain', wet)
  }

  private updateDamage(d: DamageSnapshot): void {
    const pct = (v: number): number => Math.round(clamp(v, 0, 1) * 100)
    const vals = this.damageRows.map((r) => pct(d[r.key]))
    const overall = pct(d.overall)
    const detail = overall < 100 || vals.some((v) => v < 100)
    const key = `${overall}|${vals.join(',')}|${detail ? 1 : 0}`
    if (key === this.lastDamageKey) return
    this.lastDamageKey = key
    this.damageOverallEl.textContent = `${overall}%`
    this.damageFillEl.style.width = `${overall}%`
    this.damagePanelEl.dataset.state = overall <= 40 ? 'critical' : overall <= 72 ? 'warn' : 'ok'
    this.damageDetailEl.hidden = !detail
    for (let i = 0; i < this.damageRows.length; i++) {
      const r = this.damageRows[i]
      const v = vals[i]
      r.bar.style.width = `${v}%`
      r.val.textContent = `${v}%`
      r.row.classList.toggle('low', v <= 60 && v > 30)
      r.row.classList.toggle('critical', v <= 30)
    }
  }

  update(s: HudState): void {
    const absMph = Math.abs(s.speedMph)
    const shown = Math.round(absMph)
    if (shown !== this.lastSpeed) {
      this.lastSpeed = shown
      this.speedEl.textContent = String(shown)
    }
    const t = clamp(absMph / MAX_MPH, 0, 1)
    this.gaugeArc.style.strokeDashoffset = String(ARC_LEN * (1 - t))
    this.needleEl.setAttribute('transform', `rotate(${-135 + t * SWEEP} ${CX} ${CY})`)

    const gear = s.gear ?? gearForSpeed(s.speedMph)
    if (gear !== this.lastGear) {
      this.lastGear = gear
      this.gearEl.textContent = gear
    }

    // Tachometer: the gearbox rpm is already continuous; this only softens display steps.
    const rpmTarget = clamp(s.rpm ?? rpmForGear(s.speedMph, gear), RPM_IDLE, RPM_MAX)
    this.rpmSmooth += (rpmTarget - this.rpmSmooth) * 0.5
    const rpmShown = Math.round(this.rpmSmooth / 10) * 10
    if (rpmShown !== this.lastRpm) {
      this.lastRpm = rpmShown
      this.rpmEl.textContent = String(rpmShown)
    }
    this.tachFill.style.width = `${clamp((this.rpmSmooth / RPM_MAX) * 100, 0, 100).toFixed(1)}%`
    this.tachPanel.classList.toggle('shift', this.rpmSmooth >= RPM_REDLINE)

    if (s.lap !== this.lastLap) {
      this.lastLap = s.lap
      this.lapNumEl.textContent = this.totalLaps
        ? `${Math.min(s.lap, this.totalLaps)}/${this.totalLaps}`
        : String(s.lap)
    }
    if (s.position !== this.lastPosition || s.fieldSize !== this.lastFieldSize) {
      this.lastPosition = s.position
      this.lastFieldSize = s.fieldSize
      this.posNumEl.textContent = String(s.position)
      this.posTotalEl.textContent = `/ ${s.fieldSize}`
    }
    const lapStr = formatTime(s.lapTimeMs)
    if (lapStr !== this.lastLapTime) {
      this.lastLapTime = lapStr
      this.lapTimeEl.textContent = lapStr
    }
    const bestStr = formatTime(s.bestMs)
    if (bestStr !== this.lastBest) {
      this.lastBest = bestStr
      this.bestEl.textContent = bestStr
    }
    const lastStr = formatTime(s.lastMs)
    if (lastStr !== this.lastLast) {
      this.lastLast = lastStr
      this.lastEl.textContent = lastStr
    }

    // Nitro meter: live energy fill, percent, active state and boost glow.
    const energy = clamp(s.nitro, 0, 1)
    const pct = Math.round(energy * 100)
    if (pct !== this.lastNitroPct) {
      this.lastNitroPct = pct
      this.nitroPctEl.textContent = `${pct}%`
      this.nitroBarEl.setAttribute('aria-valuenow', String(pct))
    }
    const fill = Math.round(energy * 1000) / 10
    if (fill !== this.lastNitroFill) {
      this.lastNitroFill = fill
      this.nitroFillEl.style.width = `${fill}%`
    }
    const nitroState = s.nitroActive ? 'BOOST' : energy <= 0.001 ? 'EMPTY' : energy >= 0.999 ? 'READY' : 'CHARGING'
    if (nitroState !== this.lastNitroState) {
      this.lastNitroState = nitroState
      this.nitroStateEl.textContent = nitroState
    }
    if (s.nitroActive !== this.lastNitroActive) {
      this.lastNitroActive = s.nitroActive
      this.nitroBlockEl.classList.toggle('active', s.nitroActive)
      this.root.classList.toggle('nitro-on', s.nitroActive)
    }
    this.nitroBlockEl.classList.toggle('low', !s.nitroActive && energy > 0.001 && energy < 0.25)
    this.nitroBlockEl.classList.toggle('empty', energy <= 0.001)
    const fx = Math.round(clamp(s.nitroPower, 0, 1) * 100) / 100
    if (fx !== this.lastNitroFx) {
      this.lastNitroFx = fx
      this.nitroFxEl.style.opacity = String(fx * 0.9)
    }

    // Vehicle condition: compact overall bar, with system rows only once damaged.
    if (s.damage) this.updateDamage(s.damage)

    // Minimap
    const ctx = this.mapCtx
    ctx.clearRect(0, 0, this.mapSize, this.mapSize)
    ctx.drawImage(this.mapBg, 0, 0)
    // Opponent markers in their body colours.
    for (const o of s.opponents) {
      const ox = this.mapOffX + o.x * this.mapScale
      const oy = this.mapOffY + o.z * this.mapScale
      ctx.beginPath()
      ctx.arc(ox, oy, 4.1, 0, Math.PI * 2)
      ctx.fillStyle = o.color
      ctx.fill()
      ctx.lineWidth = 1.4
      ctx.strokeStyle = 'rgba(10,14,18,0.92)'
      ctx.stroke()
    }
    const x = this.mapOffX + s.carX * this.mapScale
    const y = this.mapOffY + s.carZ * this.mapScale
    const dx = Math.sin(s.carYaw)
    const dy = Math.cos(s.carYaw)
    const rot = Math.atan2(dx, -dy)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    ctx.beginPath()
    ctx.moveTo(0, -7.5)
    ctx.lineTo(5, 5.5)
    ctx.lineTo(0, 3)
    ctx.lineTo(-5, 5.5)
    ctx.closePath()
    ctx.fillStyle = '#ff9a3c'
    ctx.strokeStyle = 'rgba(10,14,18,0.9)'
    ctx.lineWidth = 1.6
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
}
