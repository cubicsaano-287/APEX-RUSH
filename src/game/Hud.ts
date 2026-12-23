import { RACE } from './config'
import type { TrackData } from './trackData'
import {
  clamp,
  formatTime,
  gearForSpeed,
  rpmForState,
  RPM_IDLE,
  RPM_MAX,
  RPM_REDLINE,
} from './utils'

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
}

const CX = 130
const CY = 132
const R = 96
const ARC_LEN = 2 * Math.PI * R * 0.75
const MAX_MPH = 150
const RED_ZONE_MPH = 112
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
  private readonly hintEl: HTMLElement
  private readonly pauseEl: HTMLElement
  private readonly camNameEl: HTMLElement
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
  private lastLapTime = ''
  private lastBest = ''
  private lastLast = ''
  private lastRpm = -1
  private rpmSmooth = RPM_IDLE
  private countdownText: string | null = null

  constructor(parent: HTMLElement, data: TrackData) {
    this.root = document.createElement('div')
    this.root.id = 'hud'
    const speedArc = arcPath(R, START_ANGLE, START_ANGLE + SWEEP)
    const redArc = arcPath(R, START_ANGLE + (RED_ZONE_MPH / MAX_MPH) * SWEEP, START_ANGLE + SWEEP)
    this.root.innerHTML = `
      <div id="hud-left">
        <div id="hud-lap" class="panel inline">
          <div class="lap-row"><span class="label">LAP</span><span id="lap-num" class="lap-num">1</span></div>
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
            <div class="nitro-block">
              <div class="nitro-head"><span class="label">NITRO</span><span class="nitro-pct">${Math.round(RACE.nitro * 100)}%</span></div>
              <div class="nitro-bar"><div class="nitro-fill" style="width: ${Math.round(RACE.nitro * 100)}%"></div></div>
            </div>
          </div>
        </div>
      </div>
      <div id="hud-map" class="panel">
        <canvas id="minimap" width="${this.mapSize}" height="${this.mapSize}"></canvas>
        <div id="cam-chip"><span class="cam-dot"></span><span id="cam-name">CHASE</span></div>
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
      <div id="hud-hint">W / S &nbsp;throttle &amp; brake&nbsp;&nbsp;·&nbsp;&nbsp;A / D &nbsp;steer&nbsp;&nbsp;·&nbsp;&nbsp;SPACE &nbsp;drift&nbsp;&nbsp;·&nbsp;&nbsp;C &nbsp;camera&nbsp;&nbsp;·&nbsp;&nbsp;ESC &nbsp;pause&nbsp;&nbsp;·&nbsp;&nbsp;R &nbsp;reset</div>
      <div id="hud-center"><div id="countdown"></div></div>
      <div id="hud-pause" class="hidden">
        <div class="pause-card panel inline">
          <div class="pause-title">PAUSED</div>
          <div class="pause-keys">
            <span><b>ESC</b> resume</span><span><b>C</b> camera</span><span><b>R</b> reset car</span>
          </div>
          <div class="pause-keys touch-pause-keys">
            <span><b>PAUSE</b> resume</span><span><b>CAM</b> camera</span><span><b>RESET</b> car</span>
          </div>
        </div>
      </div>
    `
    parent.appendChild(this.root)

    const q = <T extends Element>(sel: string): T => this.root.querySelector(sel) as T
    this.lapNumEl = q<HTMLElement>('#lap-num')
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
    this.hintEl = q<HTMLElement>('#hud-hint')
    this.pauseEl = q<HTMLElement>('#hud-pause')
    this.camNameEl = q<HTMLElement>('#cam-name')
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

  setCameraName(name: string): void {
    this.camNameEl.textContent = name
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

    const gear = gearForSpeed(s.speedMph)
    if (gear !== this.lastGear) {
      this.lastGear = gear
      this.gearEl.textContent = gear
    }

    // Tachometer
    const rpmTarget = clamp(rpmForState(s.speedMph, s.throttle, gear), RPM_IDLE, RPM_MAX)
    this.rpmSmooth += (rpmTarget - this.rpmSmooth) * 0.4
    const rpmShown = Math.round(this.rpmSmooth / 10) * 10
    if (rpmShown !== this.lastRpm) {
      this.lastRpm = rpmShown
      this.rpmEl.textContent = String(rpmShown)
    }
    this.tachFill.style.width = `${clamp((this.rpmSmooth / RPM_MAX) * 100, 0, 100).toFixed(1)}%`
    this.tachPanel.classList.toggle('shift', this.rpmSmooth >= RPM_REDLINE)

    if (s.lap !== this.lastLap) {
      this.lastLap = s.lap
      this.lapNumEl.textContent = String(s.lap)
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

    // Minimap
    const ctx = this.mapCtx
    ctx.clearRect(0, 0, this.mapSize, this.mapSize)
    ctx.drawImage(this.mapBg, 0, 0)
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
