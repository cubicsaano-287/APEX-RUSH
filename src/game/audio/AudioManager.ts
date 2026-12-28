import { clamp, RPM_IDLE, RPM_MAX } from '../utils'
import { gearForSpeed, rpmForGear } from '../gearbox'
import { AmbienceAudio } from './AmbienceAudio'
import { DriveAudio } from './DriveAudio'
import { EngineAudio } from './EngineAudio'
import { ENGINE_PROFILES, isEngineProfileId, type EngineProfileId } from './engineProfiles'
import {
  createFxBuffers,
  createUiBuffers,
  makeNoiseBuffer,
  type FxBuffers,
  type UiBuffers,
} from './Synth'

export type UiSound = 'navigate' | 'click' | 'confirm' | 'back' | 'vehicleSelect' | 'purchase'

export interface AudioSettings {
  master: number
  /** Main menu music level. Independent of engine, effects and environment. */
  music: number
  engine: number
  effects: number
  environment: number
  muted: boolean
  /** Music-only mute, separate from the master mute. */
  musicMuted: boolean
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.8,
  music: 0.55,
  engine: 0.8,
  effects: 0.8,
  environment: 0.65,
  muted: false,
  musicMuted: false,
}

export const AUDIO_STORAGE_KEY = 'apex-rush.audio.v1'

/** Menu music: one looping file, decoded by the browser through an audio element. */
const MUSIC_FILE = 'audio/headphonk.mp3'
// Garage engine preview timing (seconds): a quick run up to the top, a very
// short peak, then a long, easing drop back to idle. The rev starts and ends
// at idle.
const PREVIEW_REV_UP = 0.24
const PREVIEW_HOLD = 0.06
const PREVIEW_REV_FALL = 1.05
const PREVIEW_TAIL = 0.35
const PREVIEW_TOTAL = PREVIEW_REV_UP + PREVIEW_HOLD + PREVIEW_REV_FALL + PREVIEW_TAIL
const PREVIEW_FADE_IN = 0.03
const PREVIEW_FADE_OUT = 0.3
const PREVIEW_REV_START = 1000
const PREVIEW_REST_RPM = 1100

/** Rpm curve of the garage preview rev. */
function previewRevRpm(t: number, peak: number): number {
  if (t <= 0) return PREVIEW_REV_START
  if (t < PREVIEW_REV_UP) {
    const u = t / PREVIEW_REV_UP
    return PREVIEW_REV_START + (peak - PREVIEW_REV_START) * (1 - Math.pow(1 - u, 2.2))
  }
  if (t < PREVIEW_REV_UP + PREVIEW_HOLD) return peak
  const fall = PREVIEW_REV_UP + PREVIEW_HOLD
  if (t < fall + PREVIEW_REV_FALL) {
    // Eases out: the rev sheds speed at first, then settles slowly to idle.
    const u = (t - fall) / PREVIEW_REV_FALL
    return PREVIEW_REST_RPM + (peak - PREVIEW_REST_RPM) * Math.pow(1 - u, 1.9)
  }
  const settle = Math.min(1, (t - fall - PREVIEW_REV_FALL) / PREVIEW_TAIL)
  return PREVIEW_REST_RPM + (RPM_IDLE - PREVIEW_REST_RPM) * settle
}

/** Throttle load curve of the garage preview rev; closed throttle on the fall. */
function previewRevLoad(t: number): number {
  if (t <= 0) return 0.15
  if (t < PREVIEW_REV_UP) return 0.55 + 0.45 * (t / PREVIEW_REV_UP)
  if (t < PREVIEW_REV_UP + PREVIEW_HOLD) return 0.9
  const off = (t - PREVIEW_REV_UP - PREVIEW_HOLD) / 0.08
  return 0.75 * Math.max(0, 1 - off)
}

const MUSIC_FADE_IN = 1.6
const MUSIC_FADE_OUT = 0.85

export interface MusicDebugState {
  src: string
  mode: 'menu' | 'off'
  created: boolean
  playing: boolean
  starting: boolean
  blocked: boolean
  loop: boolean
  currentTime: number
  duration: number
  fade: number
  level: number
  effective: number
  starts: number
  playAttempts: number
  readyState: number
  error: number | null
}

/** Per-frame snapshot from the game and vehicle. */
export interface AudioTelemetry {
  dt: number
  /** Signed forward speed in m/s. */
  forwardSpeed: number
  /** Signed forward speed in mph (matches the HUD). */
  speedMph: number
  throttle: number
  brake: number
  handbrake: boolean
  braking: boolean
  drifting: boolean
  slipAngle: number
  longAccel: number
  latAccel: number
  nitroActive: boolean
  nitroPower: number
  /** Gear label and continuous rpm from the shared gearbox. */
  gear?: string
  rpm?: number
  racing: boolean
  paused: boolean
}

type VoiceCategory = 'ui' | 'shift' | 'pop' | 'nitro' | 'crash' | 'barrier' | 'bird'

const VOICE_LIMITS: Record<VoiceCategory, number> = {
  ui: 4,
  shift: 1,
  pop: 2,
  nitro: 2,
  crash: 2,
  barrier: 2,
  bird: 1,
}

const UI_MIN_GAP_MS: Record<UiSound, number> = {
  navigate: 28,
  click: 40,
  confirm: 90,
  back: 80,
  vehicleSelect: 180,
  purchase: 200,
}

const UI_GAIN: Record<UiSound, number> = {
  navigate: 0.36,
  click: 0.56,
  confirm: 0.6,
  back: 0.5,
  vehicleSelect: 0.85,
  purchase: 0.8,
}

// Contact force calibration (Newton). Weak contacts only scrape; harder
// impacts trigger a one-shot hit layered over the scrape.
const BARRIER_HIT_FORCE = 25000
const BARRIER_FULL_FORCE = 350000
const CAR_HIT_MIN_FORCE = 12000
const CAR_FULL_FORCE = 250000

export interface AudioLevels {
  rms: number
  peak: number
  centroidHz: number
  dominantHz: number
  binHz: number
}

export interface EnginePreviewDebugState {
  count: number
  active: boolean
  profile: EngineProfileId | null
  peakRpm: number
  voice: ReturnType<EngineAudio['getDebug']> | null
}

export interface AudioDebugState {
  supported: boolean
  contextState: string
  sampleRate: number
  unlocked: boolean
  paused: boolean
  settings: AudioSettings
  effective: { master: number; music: number; engine: number; effects: number; environment: number }
  music: MusicDebugState
  voices: Record<VoiceCategory, number>
  voiceLimits: Record<VoiceCategory, number>
  voiceMaxObserved: number
  activeOneShots: number
  oneShotSourcesCreated: number
  buffers: { ui: string[]; fx: string[]; noiseLoops: number }
  engine: ReturnType<EngineAudio['getDebug']> | null
  enginePreview: EnginePreviewDebugState
  drive: ReturnType<DriveAudio['getDebug']> | null
  ambience: ReturnType<AmbienceAudio['getDebug']> | null
  levels: AudioLevels
  gear: string
  rpmTarget: number
  rpmSmoothed: number
  loadSmoothed: number
  nitroSmoothed: number
  shifts: { up: number; down: number; last: string; cooldown: number }
  nitroEvents: { ignite: number; shutdown: number; last: string }
  counts: Record<string, number>
  uiCounts: Record<UiSound, number>
  collisions: {
    lastBarrierForce: number
    maxBarrierForce: number
    lastCarForce: number
    maxCarForce: number
    barrierContacts: number
    barrierHits: number
    carHits: number
    lastBarrierTimeMs: number
  }
  telemetry: AudioTelemetry | null
}

function emptyVoices(): Record<VoiceCategory, number> {
  return { ui: 0, shift: 0, pop: 0, nitro: 0, crash: 0, barrier: 0, bird: 0 }
}

function emptyUiCounts(): Record<UiSound, number> {
  return { navigate: 0, click: 0, confirm: 0, back: 0, vehicleSelect: 0, purchase: 0 }
}

function isDriveGear(gear: string): boolean {
  return gear >= '1' && gear <= '6'
}

/**
 * Central audio manager for APEX RUSH.
 *
 * Owns one AudioContext and three volume buses (engine, effects, environment)
 * plus a master mute/volume stage. Continuous engine, tyre, road, brake,
 * scrape, nitro and ambience layers are persistent nodes. Short events come
 * from pre-synthesised original buffers, with per-category voice caps and
 * cooldowns so overlapping sounds stay bounded.
 */
export class AudioManager {
  readonly ctx: AudioContext | null = null
  private readonly unlockedListeners: Array<(unlocked: boolean) => void> = []
  private readonly settingsListeners = new Set<(settings: AudioSettings) => void>()

  private settings: AudioSettings
  private unlocked = false
  private paused = false
  private initialized = false
  private disposed = false
  private gestureHandler: (() => void) | null = null
  private musicGestureHandler: (() => void) | null = null

  // Audio graph (only valid when ctx is not null).
  private mixBus!: GainNode
  private compressor!: DynamicsCompressorNode
  private masterGain!: GainNode
  private analyser!: AnalyserNode
  private engineBus!: GainNode
  private effectsBus!: GainNode
  private environmentBus!: GainNode
  private musicLevel!: GainNode
  private musicFade!: GainNode
  private engineGate!: GainNode
  private driveGate!: GainNode

  // Main menu music: a single audio element feeds the music bus. It is created
  // once, so repeated menu changes never create overlapping copies.
  private musicEl: HTMLAudioElement | null = null
  private musicSource: MediaElementAudioSourceNode | null = null
  private musicSrc = ''
  private musicWanted = false
  private musicStarting = false
  private musicPlaying = false
  private musicBlocked = false
  private musicStarts = 0
  private musicPlayAttempts = 0
  private musicStopTimer: number | null = null

  private engineAudio!: EngineAudio
  private engineProfileId: EngineProfileId = 'flat4'
  private whiteNoise: AudioBuffer | null = null
  private pinkNoise: AudioBuffer | null = null
  // Garage engine preview: one short rev on a car's own voice, separate from
  // the live race engine so it never changes the race voice or its state.
  private previewEngineAudio: EngineAudio | null = null
  private previewGain: GainNode | null = null
  private previewTimer: number | null = null
  private previewProfile: EngineProfileId | null = null
  private previewCount = 0
  private previewActive = false
  private previewPeakRpm = 0
  private driveAudio!: DriveAudio
  private ambienceAudio!: AmbienceAudio
  private uiBuffers: UiBuffers | null = null
  private fxBuffers: FxBuffers | null = null

  // Telemetry smoothing and event state.
  private gear = 'N'
  private prevGear: string | null = null
  private rpm = RPM_IDLE
  private rpmTarget = RPM_IDLE
  private loadSmooth = 0
  private nitroSmooth = 0
  private nitroWasActive = false
  private racingWas = false
  private shiftCooldown = 0
  private popTimer = 0.25
  private lastTelemetry: AudioTelemetry | null = null

  // Voice pooling and counters.
  private readonly voices = emptyVoices()
  private readonly uiCounts = emptyUiCounts()
  private readonly lastUi = {} as Record<UiSound, number>
  private readonly counts: Record<string, number> = {
    carHits: 0,
    barrierContacts: 0,
    barrierHits: 0,
    gearUp: 0,
    gearDown: 0,
    pops: 0,
    nitroIgnite: 0,
    nitroShutdown: 0,
    birds: 0,
  }
  private lastCarHitMs = -1e9
  private lastBarrierHitMs = -1e9
  private lastNitroEventMs = -1e9
  private activeOneShots = 0
  private oneShotSourcesCreated = 0
  private voiceMaxObserved = 0

  // Collisions and last-only state for debug/tests.
  private lastBarrierForce = 0
  private maxBarrierForce = 0
  private lastCarForce = 0
  private maxCarForce = 0
  private lastBarrierTimeMs = 0
  private lastShift = 'none'
  private lastNitroEvent = 'none'
  private shiftsUp = 0
  private shiftsDown = 0
  private nitroIgnites = 0
  private nitroShutdowns = 0
  private readonly timeBuf = new Float32Array(2048)
  private readonly freqBuf = new Float32Array(1024)

  constructor() {
    this.settings = this.loadSettings()
    this.ctx = this.createContext()
    if (this.ctx) this.buildGraph()
    this.attachGestures()
  }

  // ------------------------------------------------------------- creation
  private createContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
    const Ctor = w.AudioContext ?? w.webkitAudioContext
    if (!Ctor) return null
    try {
      return new Ctor({ latencyHint: 'interactive' })
    } catch {
      return null
    }
  }

  private buildGraph(): void {
    const ctx = this.ctx
    if (!ctx) return
    this.mixBus = ctx.createGain()
    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -18
    this.compressor.knee.value = 18
    this.compressor.ratio.value = 5
    this.compressor.attack.value = 0.004
    this.compressor.release.value = 0.22
    this.masterGain = ctx.createGain()
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.5
    this.analyser.minDecibels = -100
    this.analyser.maxDecibels = -10

    this.mixBus.connect(this.compressor).connect(this.masterGain).connect(this.analyser).connect(ctx.destination)

    this.engineBus = ctx.createGain()
    this.effectsBus = ctx.createGain()
    this.environmentBus = ctx.createGain()
    this.engineBus.connect(this.mixBus)
    this.effectsBus.connect(this.mixBus)
    this.environmentBus.connect(this.mixBus)

    // Music has its own level and fade stage and joins after the compressor.
    // It never drives the compressor, so it cannot duck engine or effect sounds.
    this.musicLevel = ctx.createGain()
    this.musicFade = ctx.createGain()
    this.musicLevel.gain.value = this.settings.musicMuted ? 0 : this.settings.music
    this.musicFade.gain.value = 0
    this.musicLevel.connect(this.musicFade).connect(this.masterGain)

    // Pause gates for continuous driving layers. UI and one-shots connect
    // directly to the effects bus so they still play in the pause menu.
    this.engineGate = ctx.createGain()
    this.driveGate = ctx.createGain()
    this.engineGate.gain.value = 1
    this.driveGate.gain.value = 1
    this.engineGate.connect(this.engineBus)
    this.driveGate.connect(this.effectsBus)

    this.engineBus.gain.value = this.settings.engine * 0.92
    this.effectsBus.gain.value = this.settings.effects * 0.95
    this.environmentBus.gain.value = this.settings.environment * 0.9
    this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.master

    const white = makeNoiseBuffer(ctx, 2.6, 1, 101, false)
    const pink = makeNoiseBuffer(ctx, 3.0, 1, 202, true)
    const crowd = makeNoiseBuffer(ctx, 3.6, 2, 303, true)
    this.whiteNoise = white
    this.pinkNoise = pink

    this.engineAudio = new EngineAudio(ctx, this.engineGate, white, pink, this.engineProfileId)
    this.driveAudio = new DriveAudio(ctx, this.driveGate, white)
    this.ambienceAudio = new AmbienceAudio(ctx, this.environmentBus, white, pink, crowd, (pan) => this.playBird(pan))
    this.uiBuffers = createUiBuffers(ctx)
    this.fxBuffers = createFxBuffers(ctx)
  }

  // ------------------------------------------------------- unlock / browser
  private attachGestures(): void {
    if (typeof window === 'undefined') return
    this.gestureHandler = () => this.unlock()
    for (const ev of ['pointerdown', 'touchstart', 'keydown', 'mousedown']) {
      window.addEventListener(ev, this.gestureHandler, { capture: true, passive: true })
    }
    // Browsers grant playback permission on gesture completion (mouse pointer
    // up, touch end, key down). Retry blocked menu music there: one attempt per
    // gesture, never a timer loop.
    this.musicGestureHandler = () => {
      if (this.musicWanted && this.musicEl && this.musicEl.paused && !this.musicStarting) {
        this.tryStartMusic()
      }
    }
    for (const ev of ['pointerup', 'touchend', 'keydown']) {
      window.addEventListener(ev, this.musicGestureHandler, { capture: true, passive: true })
    }
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  private onVisibility = (): void => {
    const ctx = this.ctx
    if (!ctx) return
    if (document.hidden) {
      ctx.suspend().catch(() => {})
    } else if (this.unlocked) {
      ctx.resume().catch(() => {})
    }
  }

  /** Called by the first user gesture (pointer, touch or key). */
  unlock(): void {
    const ctx = this.ctx
    if (ctx) {
      if (!this.unlocked) {
        this.unlocked = true
        for (const cb of this.unlockedListeners) cb(true)
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {})
    }
  }

  // ------------------------------------------------------------------- music
  private musicUrl(): string {
    if (typeof document === 'undefined') return MUSIC_FILE
    try {
      return new URL(MUSIC_FILE, document.baseURI).href
    } catch {
      return MUSIC_FILE
    }
  }

  /** Create the one audio element and connect it to the music bus (once). */
  private ensureMusic(): void {
    if (this.musicEl || typeof Audio === 'undefined' || this.disposed) return
    const ctx = this.ctx
    const el = new Audio()
    el.preload = 'auto'
    el.loop = true
    this.musicSrc = this.musicUrl()
    el.src = this.musicSrc
    if (ctx) {
      try {
        this.musicSource = ctx.createMediaElementSource(el)
        this.musicSource.connect(this.musicLevel)
      } catch {
        this.musicSource = null
      }
    }
    el.addEventListener('error', () => {
      this.musicBlocked = true
    })
    this.musicEl = el
  }

  /**
   * Start (or keep) the main menu soundtrack. Safe to call on every menu
   * screen change: a playing track is never restarted or reloaded.
   */
  enterMenu(): void {
    if (this.disposed) return
    this.ensureMusic()
    if (this.musicStopTimer !== null) {
      window.clearTimeout(this.musicStopTimer)
      this.musicStopTimer = null
    }
    this.musicWanted = true
    const el = this.musicEl
    if (!el) return
    if (!el.paused) {
      // Already playing: keep the position and let the fade finish.
      this.fadeMusicIn()
      return
    }
    // Start the fade-in from silence when playback begins.
    this.setMusicFade(0)
    this.tryStartMusic()
  }

  /** Fade the soundtrack out and stop it when an actual race begins. */
  enterRace(): void {
    this.musicWanted = false
    if (this.musicStopTimer !== null) {
      window.clearTimeout(this.musicStopTimer)
      this.musicStopTimer = null
    }
    const el = this.musicEl
    if (!el) return
    const ctx = this.ctx
    if (el.paused && !this.musicStarting) {
      this.setMusicFade(0)
      return
    }
    if (ctx && this.musicFade) {
      const now = ctx.currentTime
      const param = this.musicFade.gain
      param.cancelScheduledValues(now)
      param.setValueAtTime(param.value, now)
      param.linearRampToValueAtTime(0, now + MUSIC_FADE_OUT)
    }
    this.musicStopTimer = window.setTimeout(() => {
      this.musicStopTimer = null
      if (this.musicWanted) return
      this.musicStarting = false
      if (this.musicEl) {
        try {
          this.musicEl.pause()
        } catch {
          // Already stopped.
        }
      }
      this.musicPlaying = false
    }, Math.round((MUSIC_FADE_OUT + 0.05) * 1000))
  }

  /** Request playback once. A blocked autoplay waits for the next user gesture. */
  private tryStartMusic(): void {
    const el = this.musicEl
    if (!el || !this.musicWanted || this.musicStarting || this.disposed) return
    if (!el.paused) {
      this.musicPlaying = true
      return
    }
    const ctx = this.ctx
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {})
    this.musicStarting = true
    this.musicPlayAttempts++
    let result: Promise<void> | undefined
    try {
      result = el.play()
    } catch {
      result = undefined
    }
    if (!result || typeof result.then !== 'function') {
      // Old browsers without a play() promise.
      this.musicStarting = false
      this.musicPlaying = !el.paused
      if (this.musicPlaying) {
        this.musicStarts++
        this.fadeMusicIn()
      }
      return
    }
    result
      .then(() => {
        this.musicStarting = false
        if (!this.musicWanted || this.disposed) {
          this.musicPlaying = false
          try {
            el.pause()
          } catch {
            // Already stopped.
          }
          return
        }
        this.musicPlaying = !el.paused
        this.musicBlocked = false
        this.musicStarts++
        this.fadeMusicIn()
      })
      .catch(() => {
        // Autoplay blocked. Do not retry in a loop; the next completed user
        // gesture (pointer up, touch end or key down) tries once more.
        this.musicStarting = false
        this.musicPlaying = false
        this.musicBlocked = true
      })
  }

  private fadeMusicIn(): void {
    const ctx = this.ctx
    if (!ctx || !this.musicFade) return
    const now = ctx.currentTime
    const param = this.musicFade.gain
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(1, now + MUSIC_FADE_IN)
  }

  private setMusicFade(value: number): void {
    const ctx = this.ctx
    if (!ctx || !this.musicFade) return
    const now = ctx.currentTime
    const param = this.musicFade.gain
    param.cancelScheduledValues(now)
    param.setValueAtTime(value, now)
  }

  get isUnlocked(): boolean {
    return this.unlocked
  }

  onUnlock(listener: (unlocked: boolean) => void): () => void {
    this.unlockedListeners.push(listener)
    if (this.unlocked) listener(true)
    return () => {
      const i = this.unlockedListeners.indexOf(listener)
      if (i >= 0) this.unlockedListeners.splice(i, 1)
    }
  }

  // ---------------------------------------------------------------- settings
  private loadSettings(): AudioSettings {
    const fallback = { ...DEFAULT_AUDIO_SETTINGS }
    try {
      const raw = localStorage.getItem(AUDIO_STORAGE_KEY)
      if (!raw) return fallback
      const data = JSON.parse(raw) as Partial<AudioSettings>
      const num = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 1) : def)
      return {
        master: num(data.master, fallback.master),
        music: num(data.music, fallback.music),
        engine: num(data.engine, fallback.engine),
        effects: num(data.effects, fallback.effects),
        environment: num(data.environment, fallback.environment),
        muted: data.muted === true,
        musicMuted: data.musicMuted === true,
      }
    } catch {
      return fallback
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings))
    } catch {
      // Private mode or storage disabled: keep settings for this session only.
    }
  }

  private emitSettings(): void {
    const copy = this.getSettings()
    for (const cb of this.settingsListeners) cb(copy)
  }

  getSettings(): AudioSettings {
    return { ...this.settings }
  }

  subscribe(listener: (settings: AudioSettings) => void): () => void {
    this.settingsListeners.add(listener)
    return () => this.settingsListeners.delete(listener)
  }

  private applyBusGains(immediate = false): void {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    const set = (param: AudioParam, value: number, tau: number): void => {
      if (immediate) param.value = value
      else param.setTargetAtTime(value, now, tau)
    }
    set(this.musicLevel.gain, this.settings.musicMuted ? 0 : this.settings.music, 0.04)
    set(this.engineBus.gain, this.settings.engine * 0.92, 0.035)
    set(this.effectsBus.gain, this.settings.effects * 0.95, 0.035)
    set(this.environmentBus.gain, this.settings.environment * 0.9, 0.035)
    set(this.masterGain.gain, this.settings.muted ? 0 : this.settings.master, 0.025)
  }

  /** Change the engine voice (for example when a different car is selected). */
  setEngineProfile(id: EngineProfileId): void {
    if (!isEngineProfileId(id)) return
    this.engineProfileId = id
    if (this.engineAudio) this.engineAudio.setProfile(id)
  }

  get engineProfile(): EngineProfileId {
    return this.engineProfileId
  }

  /**
   * Play one short rev of a car's own engine voice for the garage preview.
   * Uses a temporary EngineAudio voice on the chosen profile, routed to the
   * engine bus, so the volume and mute settings apply. Returns false when
   * audio is not ready so the caller can fall back to a menu cue.
   */
  previewEngine(id: EngineProfileId): boolean {
    const ctx = this.ctx
    if (!ctx || !isEngineProfileId(id)) return false
    if (!this.unlocked || this.disposed || !this.whiteNoise || !this.pinkNoise) return false
    if (ctx.state === 'closed' || !this.engineBus) return false
    this.stopEnginePreview(0.03)
    const voice = ENGINE_PROFILES[id]
    const gain = ctx.createGain()
    const engine = new EngineAudio(ctx, gain, this.whiteNoise, this.pinkNoise, id)
    gain.connect(this.engineBus)
    // Rev envelope: quick pull to near the limiter, very short peak, then a
    // long easing drop to idle. The envelope runs on accumulated frame time
    // (clamped per step) so
    // a busy frame during a car model swap cannot cut the rev short.
    const peak = Math.min(RPM_MAX - 150, voice.limiterStart - 300)
    const total = PREVIEW_TOTAL
    const g = gain.gain
    g.value = 0
    let elapsed = 0
    let last = performance.now()
    this.previewEngineAudio = engine
    this.previewGain = gain
    this.previewProfile = id
    this.previewPeakRpm = RPM_IDLE
    this.previewActive = true
    this.previewCount++
    const tick = (): void => {
      if (this.previewEngineAudio !== engine) return
      const nowMs = performance.now()
      const step = Math.min(0.05, Math.max(0, (nowMs - last) / 1000))
      last = nowMs
      elapsed = Math.min(total, elapsed + step)
      const t = elapsed
      const rpm = previewRevRpm(t, peak)
      const load = previewRevLoad(t)
      engine.update(step, rpm, load, 0)
      const level = Math.max(0, Math.min(1, t / PREVIEW_FADE_IN, (total - t) / PREVIEW_FADE_OUT))
      if (ctx.state !== 'closed') g.setTargetAtTime(level, ctx.currentTime, 0.012)
      if (rpm > this.previewPeakRpm) this.previewPeakRpm = rpm
      if (t >= total) this.stopEnginePreview(0.02)
    }
    this.previewTimer = window.setInterval(tick, 16)
    tick()
    return true
  }

  /** Stop the garage engine preview. The fade avoids a click on a cut. */
  private stopEnginePreview(fadeSeconds: number): void {
    if (this.previewTimer !== null) {
      window.clearInterval(this.previewTimer)
      this.previewTimer = null
    }
    const engine = this.previewEngineAudio
    const gain = this.previewGain
    this.previewEngineAudio = null
    this.previewGain = null
    this.previewActive = false
    if (!engine || !gain) return
    const ctx = this.ctx
    const fade = Math.max(0.01, fadeSeconds)
    if (ctx && ctx.state !== 'closed') {
      const now = ctx.currentTime
      const g = gain.gain
      g.cancelScheduledValues(now)
      g.setValueAtTime(g.value, now)
      g.linearRampToValueAtTime(0, now + fade)
    }
    window.setTimeout(() => {
      engine.dispose()
      try {
        gain.disconnect()
      } catch {
        // Already disconnected.
      }
    }, Math.round((fade + 0.04) * 1000))
  }

  /** Update one or more volume/mute settings. Values are clamped to 0..1. */
  setSettings(patch: Partial<AudioSettings>): AudioSettings {
    const next = { ...this.settings }
    for (const key of ['master', 'music', 'engine', 'effects', 'environment'] as const) {
      const value = patch[key]
      if (value !== undefined) {
        if (typeof value === 'number' && Number.isFinite(value)) next[key] = clamp(value, 0, 1)
      }
    }
    if (patch.muted !== undefined) next.muted = !!patch.muted
    if (patch.musicMuted !== undefined) next.musicMuted = !!patch.musicMuted
    this.settings = next
    this.saveSettings()
    this.applyBusGains()
    this.emitSettings()
    return this.getSettings()
  }

  setMuted(muted: boolean): AudioSettings {
    return this.setSettings({ muted })
  }

  toggleMute(): AudioSettings {
    return this.setSettings({ muted: !this.settings.muted })
  }

  toggleMusicMuted(): AudioSettings {
    return this.setSettings({ musicMuted: !this.settings.musicMuted })
  }

  resetSettings(): AudioSettings {
    this.settings = { ...DEFAULT_AUDIO_SETTINGS }
    this.saveSettings()
    this.applyBusGains()
    this.emitSettings()
    return this.getSettings()
  }

  // --------------------------------------------------------------- one-shots
  private playVoice(
    category: VoiceCategory,
    buffer: AudioBuffer,
    gain: number,
    options: { pan?: number; rate?: number; delay?: number; bus?: 'effects' | 'environment' } = {},
  ): boolean {
    const ctx = this.ctx
    if (!ctx || !this.unlocked || document.hidden || this.disposed) return false
    if (ctx.state === 'closed') return false
    if (this.voices[category] >= VOICE_LIMITS[category]) return false
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = clamp(options.rate ?? 1, 0.5, 2)
    const g = ctx.createGain()
    g.gain.value = Math.max(0, gain)
    src.connect(g)
    let tail: AudioNode = g
    const pan = options.pan ?? 0
    if (Math.abs(pan) > 0.01) {
      const panner = ctx.createStereoPanner()
      panner.pan.value = clamp(pan, -1, 1)
      g.connect(panner)
      tail = panner
    }
    tail.connect(options.bus === 'environment' ? this.environmentBus : this.effectsBus)
    const startAt = ctx.currentTime + Math.max(0, options.delay ?? 0)
    src.start(startAt)
    this.voices[category]++
    this.voiceMaxObserved = Math.max(this.voiceMaxObserved, this.activeOneShotTotal())
    this.activeOneShots++
    this.oneShotSourcesCreated++
    src.onended = () => {
      this.voices[category] = Math.max(0, this.voices[category] - 1)
      this.activeOneShots = Math.max(0, this.activeOneShots - 1)
      try {
        src.disconnect()
        g.disconnect()
        if (tail !== g) tail.disconnect()
      } catch {
        // Already disconnected during dispose.
      }
    }
    return true
  }

  private activeOneShotTotal(): number {
    let total = 0
    for (const k of Object.keys(this.voices) as VoiceCategory[]) total += this.voices[k]
    return total
  }

  /** Play an interface cue. Safe to call from any menu or button handler. */
  playUi(sound: UiSound): boolean {
    if (!this.ctx || !this.uiBuffers) return false
    const now = performance.now()
    const last = this.lastUi[sound] ?? -1e9
    if (now - last < UI_MIN_GAP_MS[sound]) return false
    const buffer = this.uiBuffers[sound]
    const rate = sound === 'navigate' || sound === 'click' ? 0.97 + Math.random() * 0.06 : 1
    const played = this.playVoice('ui', buffer, UI_GAIN[sound], { rate })
    if (played) {
      this.lastUi[sound] = now
      this.uiCounts[sound]++
    }
    return played
  }

  private playBird(pan: number): void {
    if (!this.fxBuffers) return
    const list = this.fxBuffers.birds
    const buffer = list[Math.floor(Math.random() * list.length)]
    const played = this.playVoice('bird', buffer, 0.17, { pan, rate: 0.9 + Math.random() * 0.2, bus: 'environment' })
    if (played) this.counts.birds++
  }

  // ------------------------------------------------------------- collision API
  /** Report a contact with a static barrier or scenery collider. */
  onBarrierContact(force: number): void {
    if (!this.ctx || !this.fxBuffers || !Number.isFinite(force) || force <= 0) return
    const now = performance.now()
    this.lastBarrierForce = force
    this.lastBarrierTimeMs = now
    if (force > this.maxBarrierForce) this.maxBarrierForce = force
    this.counts.barrierContacts++
    if (this.driveAudio) this.driveAudio.triggerScrape(clamp(force / 8000, 0.22, 1))
    if (force >= BARRIER_HIT_FORCE && now - this.lastBarrierHitMs >= 130) {
      const strength = clamp((force - BARRIER_HIT_FORCE) / (BARRIER_FULL_FORCE - BARRIER_HIT_FORCE), 0, 1)
      const list = this.fxBuffers.barrierHits
      const buffer = list[Math.floor(Math.random() * list.length)]
      const played = this.playVoice('barrier', buffer, 0.35 + 0.55 * strength, {
        pan: (Math.random() * 2 - 1) * 0.3,
        rate: 0.93 + Math.random() * 0.14,
      })
      if (played) {
        this.lastBarrierHitMs = now
        this.counts.barrierHits++
      }
    }
  }

  /** Report a contact with another car. */
  onCarContact(force: number): void {
    if (!this.ctx || !this.fxBuffers || !Number.isFinite(force) || force < CAR_HIT_MIN_FORCE) return
    const now = performance.now()
    this.lastCarForce = force
    if (force > this.maxCarForce) this.maxCarForce = force
    if (now - this.lastCarHitMs < 120) return
    const strength = clamp((force - CAR_HIT_MIN_FORCE) / (CAR_FULL_FORCE - CAR_HIT_MIN_FORCE), 0, 1)
    const list = this.fxBuffers.crashes
    const buffer = list[Math.floor(Math.random() * list.length)]
    const played = this.playVoice('crash', buffer, 0.32 + 0.6 * strength, {
      pan: (Math.random() * 2 - 1) * 0.35,
      rate: 0.92 + Math.random() * 0.16,
    })
    if (played) {
      this.lastCarHitMs = now
      this.counts.carHits++
    }
  }

  /** Clear transient vehicle sounds after a reset/recover. */
  onVehicleReset(): void {
    if (this.ctx && this.driveAudio) this.driveAudio.reset()
    this.popTimer = 0.3
    this.shiftCooldown = 0
    this.rpm = RPM_IDLE
    this.loadSmooth = 0
    this.nitroSmooth = 0
    this.nitroWasActive = false
  }

  // ------------------------------------------------------------ pause / update
  setPaused(paused: boolean): void {
    this.paused = paused
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    const target = paused ? 0 : 1
    const tau = paused ? 0.05 : 0.12
    this.engineGate.gain.setTargetAtTime(target, now, tau)
    this.driveGate.gain.setTargetAtTime(target, now, tau)
    if (paused && this.driveAudio) this.driveAudio.reset()
    if (!paused) this.popTimer = Math.max(this.popTimer, 0.25)
  }

  /**
   * Per-frame audio update. Call once per rendered frame with the player's
   * telemetry. Continuous sounds update their parameters; event sounds fire
   * only on state edges and cooldowns.
   */
  update(telemetry: AudioTelemetry): void {
    const ctx = this.ctx
    if (!ctx) return
    this.lastTelemetry = telemetry
    this.paused = telemetry.paused

    if (telemetry.paused) {
      // Ambience stays alive at a quiet bed; driving layers and engine are
      // gated off by setPaused. No telemetry smoothing runs while paused.
      if (this.ambienceAudio) this.ambienceAudio.update(0, telemetry.racing, true)
      return
    }
    if (!this.unlocked || this.disposed) return
    const dt = clamp(telemetry.dt, 0, 0.05)
    if (dt <= 0) return

    // ----- smoothed loads
    const loadTarget = clamp(telemetry.throttle, 0, 1)
    const loadTau = loadTarget > this.loadSmooth ? 0.035 : 0.11
    this.loadSmooth += (loadTarget - this.loadSmooth) * (1 - Math.exp(-dt / loadTau))

    const nitroTarget = telemetry.nitroActive ? clamp(telemetry.nitroPower, 0, 1) : 0
    const nitroTau = nitroTarget > this.nitroSmooth ? 0.06 : 0.14
    this.nitroSmooth += (nitroTarget - this.nitroSmooth) * (1 - Math.exp(-dt / nitroTau))

    // ----- gear / rpm (shared gearbox rpm when provided by the game)
    const hasGearbox = typeof telemetry.rpm === 'number' && Number.isFinite(telemetry.rpm)
    const gear = telemetry.gear ?? gearForSpeed(telemetry.speedMph)
    let target: number
    if (hasGearbox) {
      target = telemetry.rpm as number
    } else {
      target = rpmForGear(telemetry.speedMph, gear)
      if (telemetry.racing && gear !== 'N' && gear !== 'R') target += this.nitroSmooth * 300
    }
    target = clamp(target, RPM_IDLE, RPM_MAX)

    if (!this.initialized) {
      this.initialized = true
      this.rpm = target
      this.prevGear = gear
      this.racingWas = telemetry.racing
    }

    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt)
    if (this.prevGear !== null && gear !== this.prevGear) {
      const from = this.prevGear
      if (
        telemetry.racing &&
        isDriveGear(from) &&
        isDriveGear(gear) &&
        Math.abs(telemetry.speedMph) > 4 &&
        this.shiftCooldown <= 0 &&
        this.fxBuffers
      ) {
        const up = parseInt(gear, 10) > parseInt(from, 10)
        const buffer = up ? this.fxBuffers.gearUp : this.fxBuffers.gearDown
        const played = this.playVoice('shift', buffer, up ? 0.56 : 0.44, { rate: 0.97 + Math.random() * 0.06 })
        if (played) {
          this.engineAudio.onShift()
          this.shiftCooldown = 0.3
          this.lastShift = up ? 'up' : 'down'
          if (up) {
            this.shiftsUp++
            this.counts.gearUp++
          } else {
            this.shiftsDown++
            this.counts.gearDown++
          }
        }
      }
      this.prevGear = gear
    }
    this.gear = gear
    this.rpmTarget = target
    // The gearbox rpm is already continuous. A short audio-only follow smooths
    // frame steps without hiding the real shift drop.
    const rpmTau = hasGearbox ? (target < this.rpm ? 0.03 : 0.04) : target < this.rpm ? 0.045 : 0.065
    this.rpm += (target - this.rpm) * (1 - Math.exp(-dt / rpmTau))

    // ----- nitro transitions
    const nitroActive = telemetry.nitroActive && telemetry.racing
    if (nitroActive !== this.nitroWasActive) {
      const now = performance.now()
      if (nitroActive && this.fxBuffers && now - this.lastNitroEventMs > 150) {
        const played = this.playVoice('nitro', this.fxBuffers.nitroIgnite, 0.82, { rate: 0.98 + Math.random() * 0.04 })
        if (played) {
          this.nitroIgnites++
          this.counts.nitroIgnite++
          this.lastNitroEvent = 'ignite'
          this.lastNitroEventMs = now
          this.ambienceAudio.swell(0.7)
        }
      } else if (!nitroActive && this.fxBuffers && now - this.lastNitroEventMs > 120) {
        const played = this.playVoice('nitro', this.fxBuffers.nitroShutdown, 0.52, { rate: 0.98 + Math.random() * 0.04 })
        if (played) {
          this.nitroShutdowns++
          this.counts.nitroShutdown++
          this.lastNitroEvent = 'shutdown'
          this.lastNitroEventMs = now
        }
      }
    }
    this.nitroWasActive = nitroActive

    if (telemetry.racing && !this.racingWas) this.ambienceAudio.swell(0.9)
    this.racingWas = telemetry.racing

    // ----- engine and boost layers
    this.engineAudio.update(dt, this.rpm, this.loadSmooth, this.nitroSmooth)

    // ----- overrun crackles on a closed throttle at high rpm
    const rpmNorm = clamp((this.rpm - RPM_IDLE) / (RPM_MAX - RPM_IDLE), 0, 1)
    const overrun =
      telemetry.racing &&
      !nitroActive &&
      telemetry.throttle < 0.08 &&
      this.rpm > 2500 &&
      Math.abs(telemetry.forwardSpeed) > 8
    if (overrun && this.fxBuffers) {
      this.popTimer -= dt
      if (this.popTimer <= 0) {
        const list = this.fxBuffers.pops
        const buffer = list[Math.floor(Math.random() * list.length)]
        const played = this.playVoice('pop', buffer, 0.16 + 0.22 * rpmNorm, {
          pan: (Math.random() * 2 - 1) * 0.3,
          rate: 0.85 + Math.random() * 0.3,
        })
        if (played) {
          this.counts.pops++
          this.popTimer = (0.09 + Math.random() * 0.3) * (1.25 - rpmNorm * 0.55)
        } else {
          this.popTimer = 0.05
        }
      }
    } else {
      this.popTimer = Math.min(this.popTimer, 0.06)
    }

    // ----- continuous driving layers
    this.driveAudio.update(dt, {
      forwardSpeed: telemetry.forwardSpeed,
      slipAngle: telemetry.slipAngle,
      drifting: telemetry.drifting,
      braking: telemetry.braking,
      throttle: telemetry.throttle,
      brake: telemetry.brake,
      handbrake: telemetry.handbrake,
      latAccel: telemetry.latAccel,
      longAccel: telemetry.longAccel,
      nitroPower: this.nitroSmooth,
    })

    // ----- environment
    this.ambienceAudio.update(dt, telemetry.racing, telemetry.paused)
  }

  // ----------------------------------------------------------------- debug
  getLevels(): AudioLevels {
    const ctx = this.ctx
    if (!ctx) return { rms: 0, peak: 0, centroidHz: 0, dominantHz: 0, binHz: 0 }
    this.analyser.getFloatTimeDomainData(this.timeBuf)
    let sum = 0
    let peak = 0
    for (let i = 0; i < this.timeBuf.length; i++) {
      const v = this.timeBuf[i]
      sum += v * v
      const a = Math.abs(v)
      if (a > peak) peak = a
    }
    const rms = Math.sqrt(sum / this.timeBuf.length)
    this.analyser.getFloatFrequencyData(this.freqBuf)
    const binHz = ctx.sampleRate / this.analyser.fftSize
    let weighted = 0
    let total = 0
    let dominant = 0
    let maxMag = -1
    for (let i = 1; i < this.freqBuf.length; i++) {
      const mag = Math.pow(10, this.freqBuf[i] / 20)
      const f = i * binHz
      weighted += f * mag
      total += mag
      if (mag > maxMag) {
        maxMag = mag
        dominant = i
      }
    }
    return {
      rms: +rms.toFixed(5),
      peak: +peak.toFixed(4),
      centroidHz: total > 0 ? Math.round(weighted / total) : 0,
      dominantHz: Math.round(dominant * binHz),
      binHz: +binHz.toFixed(2),
    }
  }

  getDebugState(): AudioDebugState {
    const ctx = this.ctx
    const levels = this.getLevels()
    const ui = this.uiBuffers
    const fx = this.fxBuffers
    return {
      supported: ctx !== null,
      contextState: ctx ? ctx.state : 'none',
      sampleRate: ctx ? ctx.sampleRate : 0,
      unlocked: this.unlocked,
      paused: this.paused,
      settings: this.getSettings(),
      effective: {
        master: this.masterGain ? +this.masterGain.gain.value.toFixed(4) : 0,
        music: this.musicLevel ? +(this.musicLevel.gain.value * this.musicFade.gain.value).toFixed(4) : 0,
        engine: this.engineBus ? +this.engineBus.gain.value.toFixed(4) : 0,
        effects: this.effectsBus ? +this.effectsBus.gain.value.toFixed(4) : 0,
        environment: this.environmentBus ? +this.environmentBus.gain.value.toFixed(4) : 0,
      },
      music: {
        src: this.musicSrc,
        mode: this.musicWanted ? 'menu' : 'off',
        created: this.musicEl !== null,
        playing: this.musicEl ? !this.musicEl.paused : false,
        starting: this.musicStarting,
        blocked: this.musicBlocked,
        loop: this.musicEl?.loop ?? false,
        currentTime: +(this.musicEl?.currentTime ?? 0).toFixed(2),
        duration: +(this.musicEl && Number.isFinite(this.musicEl.duration) ? this.musicEl.duration : 0).toFixed(2),
        fade: this.musicFade ? +this.musicFade.gain.value.toFixed(3) : 0,
        level: this.musicLevel ? +this.musicLevel.gain.value.toFixed(3) : 0,
        effective:
          this.musicLevel && this.musicFade
            ? +(this.musicLevel.gain.value * this.musicFade.gain.value).toFixed(3)
            : 0,
        starts: this.musicStarts,
        playAttempts: this.musicPlayAttempts,
        readyState: this.musicEl?.readyState ?? 0,
        error: this.musicEl?.error?.code ?? null,
      },
      voices: { ...this.voices },
      voiceLimits: { ...VOICE_LIMITS },
      voiceMaxObserved: this.voiceMaxObserved,
      activeOneShots: this.activeOneShots,
      oneShotSourcesCreated: this.oneShotSourcesCreated,
      buffers: {
        ui: ui ? Object.keys(ui) : [],
        fx: fx
          ? [
              'gearUp',
              'gearDown',
              ...fx.pops.map((_, i) => `pop${i + 1}`),
              'nitroIgnite',
              'nitroShutdown',
              ...fx.crashes.map((_, i) => `crash${i + 1}`),
              ...fx.barrierHits.map((_, i) => `barrierHit${i + 1}`),
              ...fx.birds.map((_, i) => `bird${i + 1}`),
            ]
          : [],
        noiseLoops: 6,
      },
      engine: this.engineAudio ? this.engineAudio.getDebug() : null,
      enginePreview: {
        count: this.previewCount,
        active: this.previewActive,
        profile: this.previewProfile,
        peakRpm: +this.previewPeakRpm.toFixed(0),
        voice: this.previewEngineAudio ? this.previewEngineAudio.getDebug() : null,
      },
      drive: this.driveAudio ? this.driveAudio.getDebug() : null,
      ambience: this.ambienceAudio ? this.ambienceAudio.getDebug() : null,
      levels,
      gear: this.gear,
      rpmTarget: +this.rpmTarget.toFixed(1),
      rpmSmoothed: +this.rpm.toFixed(1),
      loadSmoothed: +this.loadSmooth.toFixed(3),
      nitroSmoothed: +this.nitroSmooth.toFixed(3),
      shifts: { up: this.shiftsUp, down: this.shiftsDown, last: this.lastShift, cooldown: +this.shiftCooldown.toFixed(3) },
      nitroEvents: { ignite: this.nitroIgnites, shutdown: this.nitroShutdowns, last: this.lastNitroEvent },
      counts: { ...this.counts },
      uiCounts: { ...this.uiCounts },
      collisions: {
        lastBarrierForce: +this.lastBarrierForce.toFixed(0),
        maxBarrierForce: +this.maxBarrierForce.toFixed(0),
        lastCarForce: +this.lastCarForce.toFixed(0),
        maxCarForce: +this.maxCarForce.toFixed(0),
        barrierContacts: this.counts.barrierContacts,
        barrierHits: this.counts.barrierHits,
        carHits: this.counts.carHits,
        lastBarrierTimeMs: this.lastBarrierTimeMs,
      },
      telemetry: this.lastTelemetry ? { ...this.lastTelemetry } : null,
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.musicStopTimer !== null) {
      window.clearTimeout(this.musicStopTimer)
      this.musicStopTimer = null
    }
    if (this.musicEl) {
      try {
        this.musicEl.pause()
      } catch {
        // Already stopped.
      }
    }
    if (this.musicSource) {
      try {
        this.musicSource.disconnect()
      } catch {
        // Already disconnected.
      }
    }
    if (this.gestureHandler && typeof window !== 'undefined') {
      for (const ev of ['pointerdown', 'touchstart', 'keydown', 'mousedown']) {
        window.removeEventListener(ev, this.gestureHandler, { capture: true })
      }
    }
    if (this.musicGestureHandler && typeof window !== 'undefined') {
      for (const ev of ['pointerup', 'touchend', 'keydown']) {
        window.removeEventListener(ev, this.musicGestureHandler, { capture: true })
      }
    }
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility)
    this.stopEnginePreview(0.01)
    if (this.engineAudio) this.engineAudio.dispose()
    if (this.driveAudio) this.driveAudio.dispose()
    if (this.ambienceAudio) this.ambienceAudio.dispose()
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {})
    this.settingsListeners.clear()
    this.unlockedListeners.length = 0
  }
}
