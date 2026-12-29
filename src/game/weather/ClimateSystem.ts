import * as THREE from 'three'
import type { EnvironmentConfig } from '../environments/types'
import { clamp } from '../utils'
import { GRAPHICS_QUALITIES, qualityProfile } from '../quality'
import type {
  ClimateDebugState,
  ClimateFrame,
  FxQuality,
  SkyMood,
  TimeMode,
  TimeOfDay,
  WeatherMode,
} from './types'

const STORAGE_KEY = 'apex-rush.climate.v1'

interface StoredClimate {
  timeMode: TimeMode
  weatherMode: WeatherMode
  quality: FxQuality
}

/** Optional start overrides passed by the main menu when a drive starts. */
export interface ClimateOverrides {
  timeMode?: TimeMode
  weatherMode?: WeatherMode
  quality?: FxQuality
}

const TIME_MODES: readonly TimeMode[] = ['auto', 'day', 'sunset', 'night']
const WEATHER_MODES: readonly WeatherMode[] = ['clear', 'rain']
const QUALITIES: readonly FxQuality[] = GRAPHICS_QUALITIES

/** Clock values for manual time presets. Night sits just before midnight. */
const TIME_TARGETS: Record<Exclude<TimeMode, 'auto'>, number> = {
  day: 0.5,
  sunset: 0.745,
  night: 0.995,
}

/** Clock seek speed in cycles per second for manual time buttons. */
const SEEK_RATE = 0.14

interface PhasePalette {
  top: THREE.Color
  horizon: THREE.Color
  bottom: THREE.Color
  sunColor: THREE.Color
  sunDir: THREE.Vector3
  clouds: boolean
  cloudCover: number
  cloudOpacity: number
  cloudTint: THREE.Color
  cloudShade: THREE.Color
  haze: THREE.Color
  hazeStrength: number
  stars: number
  exposure: number
  fogColor: THREE.Color
  fogNear: number
  fogFar: number
  envBottom: THREE.Color
  envGround: THREE.Color
  hemiSky: THREE.Color
  hemiGround: THREE.Color
  hemiIntensity: number
  lightColor: THREE.Color
  lightIntensity: number
  fillColor: THREE.Color
  fillIntensity: number
}

type PhaseKey = 'day' | 'sunset' | 'night'

function smoothstep(lo: number, hi: number, x: number): number {
  const t = clamp((x - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}

function color(hex: number): THREE.Color {
  return new THREE.Color(hex)
}

function mixHex(a: number, b: number, t: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1))
}

function wrap01(v: number): number {
  return ((v % 1) + 1) % 1
}

function buildPhase(env: EnvironmentConfig, phase: PhaseKey): PhasePalette {
  const s = env.sky
  const l = env.lighting
  const neon = env.id === 'neon'
  const baseDir = new THREE.Vector3(...s.sunDirection).normalize()
  const len = Math.hypot(baseDir.x, baseDir.z) || 1
  const ax = baseDir.x / len
  const az = baseDir.z / len
  const lowDir = new THREE.Vector3(ax * 0.94, 0.1, az * 0.94).normalize()
  const moonDir = new THREE.Vector3(-ax * 0.8, 0.58, -az * 0.8).normalize()

  if (neon) {
    if (phase === 'night') {
      return {
        top: color(s.top), horizon: color(s.horizon), bottom: color(s.bottom),
        sunColor: color(s.sunColor), sunDir: baseDir.clone(),
        clouds: s.clouds, cloudCover: s.cloudCover, cloudOpacity: s.cloudOpacity,
        cloudTint: new THREE.Color().setRGB(...s.cloudTint), cloudShade: new THREE.Color().setRGB(...s.cloudShade),
        haze: color(s.haze), hazeStrength: s.hazeStrength, stars: 1, exposure: s.exposure,
        fogColor: color(s.fogColor), fogNear: s.fogNear, fogFar: s.fogFar,
        envBottom: color(s.envBottom), envGround: color(s.envGround),
        hemiSky: color(l.hemiSky), hemiGround: color(l.hemiGround), hemiIntensity: l.hemiIntensity,
        lightColor: color(l.sunColor), lightIntensity: l.sunIntensity,
        fillColor: color(l.fillColor), fillIntensity: l.fillIntensity,
      }
    }
    if (phase === 'day') {
      return {
        top: color(0x2f6fb8), horizon: color(0xa9cbe8), bottom: color(0x1a2233),
        sunColor: color(0xfff4dd), sunDir: lowDir.clone().setY(0.58).normalize(),
        clouds: true, cloudCover: 0.34, cloudOpacity: 0.52,
        cloudTint: new THREE.Color().setRGB(1.0, 0.97, 0.92), cloudShade: new THREE.Color().setRGB(0.55, 0.62, 0.75),
        haze: color(0xffe0bc), hazeStrength: 0.34, stars: 0, exposure: 1.0,
        fogColor: color(0x9fb2c8), fogNear: 130, fogFar: 1150,
        envBottom: color(0x223044), envGround: color(0x4a4a55),
        hemiSky: color(0xd8e4ff), hemiGround: color(0x6a6470), hemiIntensity: 1.0,
        lightColor: color(0xfff4e2), lightIntensity: 3.0,
        fillColor: color(0x9db8ff), fillIntensity: 0.4,
      }
    }
    return {
      top: color(0x2b2c6e), horizon: color(0xff9a62), bottom: color(0x160f26),
      sunColor: color(0xffb070), sunDir: lowDir.clone(),
      clouds: true, cloudCover: 0.44, cloudOpacity: 0.56,
      cloudTint: new THREE.Color().setRGB(1.0, 0.74, 0.6), cloudShade: new THREE.Color().setRGB(0.34, 0.27, 0.44),
      haze: color(0xff8a5a), hazeStrength: 0.62, stars: 0.3, exposure: 1.04,
      fogColor: color(0x8f6272), fogNear: 92, fogFar: 820,
      envBottom: color(0x1d162c), envGround: color(0x352b3a),
      hemiSky: color(0xc98a9a), hemiGround: color(0x4a2a3a), hemiIntensity: 0.7,
      lightColor: color(0xffa868), lightIntensity: 1.5,
      fillColor: color(0xff5fc8), fillIntensity: 0.42,
    }
  }

  if (phase === 'day') {
    return {
      top: color(s.top), horizon: color(s.horizon), bottom: color(s.bottom),
      sunColor: color(s.sunColor), sunDir: baseDir.clone(),
      clouds: s.clouds, cloudCover: s.cloudCover, cloudOpacity: s.cloudOpacity,
      cloudTint: new THREE.Color().setRGB(...s.cloudTint), cloudShade: new THREE.Color().setRGB(...s.cloudShade),
      haze: color(s.haze), hazeStrength: s.hazeStrength, stars: 0, exposure: s.exposure,
      fogColor: color(s.fogColor), fogNear: s.fogNear, fogFar: s.fogFar,
      envBottom: color(s.envBottom), envGround: color(s.envGround),
      hemiSky: color(l.hemiSky), hemiGround: color(l.hemiGround), hemiIntensity: l.hemiIntensity,
      lightColor: color(l.sunColor), lightIntensity: l.sunIntensity,
      fillColor: color(l.fillColor), fillIntensity: l.fillIntensity,
    }
  }

  if (phase === 'sunset') {
    return {
      top: mixHex(s.top, 0x33366e, 0.55),
      horizon: mixHex(s.horizon, 0xf59a5e, 0.72),
      bottom: mixHex(s.bottom, 0x2a2430, 0.5),
      sunColor: color(0xffa45c), sunDir: lowDir.clone(),
      clouds: true,
      cloudCover: Math.max(s.cloudCover, 0.45),
      cloudOpacity: Math.max(s.cloudOpacity, 0.56),
      cloudTint: color(0xffc28f),
      cloudShade: new THREE.Color(0x3f3348).lerp(new THREE.Color().setRGB(...s.cloudShade), 0.35),
      haze: mixHex(s.haze, 0xff8f55, 0.65), hazeStrength: Math.max(s.hazeStrength, 0.7),
      stars: 0, exposure: s.exposure * 1.01,
      fogColor: mixHex(s.fogColor, 0xe89a70, 0.65),
      fogNear: s.fogNear * 0.72, fogFar: s.fogFar * 0.72,
      envBottom: mixHex(s.envBottom, 0x302438, 0.5), envGround: mixHex(s.envGround, 0x5a4538, 0.5),
      hemiSky: mixHex(l.hemiSky, 0xffb888, 0.6), hemiGround: mixHex(l.hemiGround, 0x5a3f3a, 0.4),
      hemiIntensity: l.hemiIntensity * 0.72,
      lightColor: color(0xffb070), lightIntensity: l.sunIntensity * 0.7,
      fillColor: mixHex(l.fillColor, 0x8f70ff, 0.4), fillIntensity: l.fillIntensity * 0.6,
    }
  }

  // Night for the daylight environments: moonlit sky, stars and quiet fill light.
  return {
    top: color(0x061027),
    horizon: mixHex(s.horizon, 0x193454, 0.82),
    bottom: color(0x050912),
    sunColor: color(0xbfd2ff), sunDir: moonDir.clone(),
    clouds: s.clouds,
    cloudCover: s.cloudCover * 0.55,
    cloudOpacity: s.cloudOpacity * 0.7,
    cloudTint: new THREE.Color().setRGB(0.22, 0.3, 0.46),
    cloudShade: new THREE.Color().setRGB(0.07, 0.1, 0.17),
    haze: color(0x1e3a60), hazeStrength: 0.32,
    stars: 1, exposure: s.exposure * 0.98,
    fogColor: color(0x0f1c31), fogNear: s.fogNear * 0.68, fogFar: s.fogFar * 0.68,
    envBottom: color(0x0a1424), envGround: mixHex(s.envGround, 0x101a2c, 0.68),
    hemiSky: color(0x6c86d8), hemiGround: color(0x1e2838), hemiIntensity: 0.5,
    lightColor: color(0xa9c0ff), lightIntensity: 0.62,
    fillColor: color(0x7b8dff), fillIntensity: 0.3,
  }
}

/**
 * Owns time of day, weather and effect quality for one environment.
 * Produces a smoothed ClimateFrame each update; World, Track, Vehicle, the
 * rain system and the HUD only read that frame, so visual and handling logic
 * stay separate from the climate logic.
 */
export class ClimateSystem {
  readonly env: EnvironmentConfig
  timeMode: TimeMode
  weatherMode: WeatherMode
  quality: FxQuality
  clock: number
  targetClock: number
  rain = 0
  wetness = 0
  lights = 0

  private readonly palettes: Record<PhaseKey, PhasePalette>
  private readonly overcast: Record<PhaseKey, { top: THREE.Color; horizon: THREE.Color; bottom: THREE.Color; fog: THREE.Color; cloud: THREE.Color; shade: THREE.Color }>
  private readonly listeners = new Set<() => void>()
  private lastLabel = ''
  private lastFrame!: ClimateFrame
  private readonly tmp = new THREE.Color()

  constructor(env: EnvironmentConfig, overrides: ClimateOverrides = {}) {
    this.env = env
    this.palettes = {
      day: buildPhase(env, 'day'),
      sunset: buildPhase(env, 'sunset'),
      night: buildPhase(env, 'night'),
    }
    this.overcast = {
      day: {
        top: color(0x5a6775), horizon: color(0x9aa5af), bottom: color(0x4a535a),
        fog: color(0x89949f), cloud: color(0xc3c9d0), shade: color(0x737d87),
      },
      sunset: {
        top: color(0x393a55), horizon: color(0x8f6c6c), bottom: color(0x24202c),
        fog: color(0x6f5860), cloud: color(0xa38584), shade: color(0x574856),
      },
      night: {
        top: color(0x070b13), horizon: color(0x1a2331), bottom: color(0x05070c),
        fog: color(0x0d1622), cloud: color(0x28303c), shade: color(0x0d121b),
      },
    }

    const stored = this.loadSettings(overrides)
    this.timeMode = stored.timeMode
    this.weatherMode = stored.weatherMode
    this.quality = stored.quality
    this.clock = this.timeMode === 'auto' ? env.weather.startClock : TIME_TARGETS[this.timeMode]
    this.targetClock = this.clock
    // URL or stored rain starts wet right away. UI changes still ramp smoothly.
    if (this.weatherMode === 'rain') {
      this.rain = env.weather.rain.scale
      this.wetness = env.weather.rain.scale
    }
    this.lastFrame = this.buildFrame()
    this.setLightsFromFrame(this.lastFrame)
  }

  // ------------------------------------------------------------- settings
  private loadSettings(overrides: ClimateOverrides = {}): StoredClimate {
    const fallback: StoredClimate = {
      timeMode: 'auto',
      weatherMode: 'clear',
      quality:
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches
          ? 'low'
          : 'high',
    }
    let persisted: Partial<StoredClimate> = {}
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) persisted = JSON.parse(raw) as Partial<StoredClimate>
    } catch {
      persisted = {}
    }
    let fromUrl = new URLSearchParams()
    try {
      fromUrl = new URLSearchParams(window.location.search)
    } catch {
      fromUrl = new URLSearchParams()
    }
    const pick = <T extends string>(value: unknown, allowed: readonly T[], fallbackValue: T): T =>
      typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallbackValue
    return {
      timeMode: pick(overrides.timeMode ?? fromUrl.get('time') ?? persisted.timeMode, TIME_MODES, fallback.timeMode),
      weatherMode: pick(overrides.weatherMode ?? fromUrl.get('weather') ?? persisted.weatherMode, WEATHER_MODES, fallback.weatherMode),
      quality: pick(overrides.quality ?? fromUrl.get('fx') ?? persisted.quality, QUALITIES, fallback.quality),
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ timeMode: this.timeMode, weatherMode: this.weatherMode, quality: this.quality }),
      )
      const url = new URL(window.location.href)
      url.searchParams.set('time', this.timeMode)
      url.searchParams.set('weather', this.weatherMode)
      url.searchParams.set('fx', this.quality)
      window.history.replaceState(null, '', url.toString())
    } catch {
      // Storage or history may be unavailable; keep the choice for this session.
    }
  }

  private emit(): void {
    for (const cb of this.listeners) cb()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setTimeMode(mode: TimeMode): void {
    if (!TIME_MODES.includes(mode)) return
    if (mode !== 'auto') this.targetClock = TIME_TARGETS[mode]
    this.timeMode = mode
    this.save()
    this.emit()
  }

  setWeatherMode(mode: WeatherMode): void {
    if (!WEATHER_MODES.includes(mode)) return
    this.weatherMode = mode
    this.save()
    this.emit()
  }

  setQuality(quality: FxQuality): void {
    if (!QUALITIES.includes(quality)) return
    this.quality = quality
    this.save()
    this.emit()
  }

  // -------------------------------------------------------------- update
  /** Advance climate by dt seconds and return the smoothed frame. */
  update(dt: number): ClimateFrame {
    const step = Math.max(0, Math.min(dt, 0.25))
    const rainCfg = this.env.weather.rain
    if (this.timeMode === 'auto') {
      this.clock = wrap01(this.clock + step / this.env.weather.cycleSeconds)
      this.targetClock = this.clock
    } else if (step > 0) {
      let d = this.targetClock - this.clock
      while (d > 0.5) d -= 1
      while (d < -0.5) d += 1
      if (Math.abs(d) < 1e-4) this.clock = this.targetClock
      else this.clock = wrap01(this.clock + Math.sign(d) * Math.min(Math.abs(d), SEEK_RATE * step))
    }

    const rainTarget = this.weatherMode === 'rain' ? rainCfg.scale : 0
    const rainRate = rainTarget > this.rain ? 0.55 : 0.32
    this.rain += clamp(rainTarget - this.rain, -rainRate * step, rainRate * step)

    const wetTarget = this.rain > 0.02 ? this.rain : 0
    const wetRate = wetTarget > this.wetness ? rainCfg.wetGain : rainCfg.dryRate
    this.wetness += clamp(wetTarget - this.wetness, -wetRate * step, wetRate * step)

    this.lastFrame = this.buildFrame()
    return this.lastFrame
  }

  private setLightsFromFrame(frame: ClimateFrame): void {
    this.lights = frame.lights
  }

  private buildFrame(): ClimateFrame {
    const env = this.env
    const rainCfg = env.weather.rain
    const rain = clamp(this.rain, 0, 1)
    const elev = -Math.cos(this.clock * Math.PI * 2)
    let wDay = smoothstep(0.02, 0.42, elev)
    let wNight = smoothstep(0.02, 0.32, -elev)
    let wSunset = Math.max(0, 1 - wDay - wNight)
    const sum = wDay + wNight + wSunset || 1
    wDay /= sum
    wNight /= sum
    wSunset /= sum

    const pDay = this.palettes.day
    const pSun = this.palettes.sunset
    const pNight = this.palettes.night
    const mix3 = (out: THREE.Color, a: THREE.Color, b: THREE.Color, c: THREE.Color): THREE.Color => {
      out.setRGB(
        a.r * wDay + b.r * wSunset + c.r * wNight,
        a.g * wDay + b.g * wSunset + c.g * wNight,
        a.b * wDay + b.b * wSunset + c.b * wNight,
      )
      return out
    }
    const out = this.tmp

    const top = mix3(new THREE.Color(), pDay.top, pSun.top, pNight.top)
    const horizon = mix3(new THREE.Color(), pDay.horizon, pSun.horizon, pNight.horizon)
    const bottom = mix3(new THREE.Color(), pDay.bottom, pSun.bottom, pNight.bottom)
    const sunColor = mix3(new THREE.Color(), pDay.sunColor, pSun.sunColor, pNight.sunColor)
    const sunDir = new THREE.Vector3()
    const pick = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
      sunDir.set(0, 0, 0).addScaledVector(a, wDay).addScaledVector(b, wSunset).addScaledVector(c, wNight).normalize()
    }
    pick(pDay.sunDir, pSun.sunDir, pNight.sunDir)
    const haze = mix3(new THREE.Color(), pDay.haze, pSun.haze, pNight.haze)
    const fogColor = mix3(new THREE.Color(), pDay.fogColor, pSun.fogColor, pNight.fogColor)
    const envBottom = mix3(new THREE.Color(), pDay.envBottom, pSun.envBottom, pNight.envBottom)
    const envGround = mix3(new THREE.Color(), pDay.envGround, pSun.envGround, pNight.envGround)
    const hemiSky = mix3(new THREE.Color(), pDay.hemiSky, pSun.hemiSky, pNight.hemiSky)
    const hemiGround = mix3(new THREE.Color(), pDay.hemiGround, pSun.hemiGround, pNight.hemiGround)
    const lightColor = mix3(new THREE.Color(), pDay.lightColor, pSun.lightColor, pNight.lightColor)
    const fillColor = mix3(new THREE.Color(), pDay.fillColor, pSun.fillColor, pNight.fillColor)
    const cloudTint = mix3(new THREE.Color(), pDay.cloudTint, pSun.cloudTint, pNight.cloudTint)
    const cloudShade = mix3(new THREE.Color(), pDay.cloudShade, pSun.cloudShade, pNight.cloudShade)
    const mixN = (key: 'cloudCover' | 'cloudOpacity' | 'hazeStrength' | 'exposure' | 'fogNear' | 'fogFar' | 'hemiIntensity' | 'lightIntensity' | 'fillIntensity' | 'stars'): number =>
      pDay[key] * wDay + pSun[key] * wSunset + pNight[key] * wNight
    let cloudCover = mixN('cloudCover')
    let cloudOpacity = mixN('cloudOpacity')
    let hazeStrength = mixN('hazeStrength')
    let exposure = mixN('exposure')
    let fogNear = mixN('fogNear')
    let fogFar = mixN('fogFar')
    let hemiIntensity = mixN('hemiIntensity')
    let lightIntensity = mixN('lightIntensity')
    let fillIntensity = mixN('fillIntensity')
    let stars = mixN('stars')
    let clouds = (wDay > 0.02 && pDay.clouds) || (wSunset > 0.02 && pSun.clouds) || (wNight > 0.02 && pNight.clouds)

    // Rain overcast: grey the sky, lift cloud cover, lower sun, close in fog.
    const over = this.overcast
    const mixOver = (outColor: THREE.Color, key: 'top' | 'horizon' | 'bottom' | 'fog' | 'cloud' | 'shade'): THREE.Color =>
      mix3(outColor, over.day[key], over.sunset[key], over.night[key])
    if (rain > 0.001) {
      const k = rain * 0.84
      top.lerp(mixOver(out, 'top'), k)
      horizon.lerp(mixOver(out, 'horizon'), k)
      bottom.lerp(mixOver(out, 'bottom'), k)
      fogColor.lerp(mixOver(out, 'fog'), rain * 0.86)
      cloudTint.lerp(mixOver(out, 'cloud'), rain * 0.82)
      cloudShade.lerp(mixOver(out, 'shade'), rain * 0.82)
      hazeStrength *= 1 - rain * 0.35
      cloudCover += (rainCfg.cloudCover - cloudCover) * rain
      cloudOpacity += (0.9 - cloudOpacity) * rain
      clouds = true
      stars *= 1 - rain
      exposure *= 1 - rain * 0.05
      fogNear *= 1 + (rainCfg.fogNear - 1) * rain
      fogFar *= 1 + (rainCfg.fogFar - 1) * rain
      hemiIntensity *= 1 - rain * 0.08
      lightIntensity *= 1 - rain * 0.68
      fillIntensity *= 1 - rain * 0.25
    }

    const lightAmt = clamp(wNight + wSunset * 0.55 + rain * 0.5, 0, 1)
    const lights = smoothstep(0.22, 0.72, lightAmt)
    this.lights = lights

    let timeOfDay: TimeOfDay = 'day'
    if (elev <= 0.2 && elev >= -0.14) timeOfDay = 'sunset'
    else if (elev < -0.14) timeOfDay = 'night'
    const phaseLabel = timeOfDay === 'day' ? 'DAY' : timeOfDay === 'sunset' ? 'SUNSET' : 'NIGHT'
    const weatherLabel = this.weatherMode === 'rain' || rain > 0.06 ? 'RAIN' : 'CLEAR'
    this.lastLabel = `${phaseLabel} · ${weatherLabel}`

    const mood: SkyMood = {
      top: top.getHex(),
      horizon: horizon.getHex(),
      bottom: bottom.getHex(),
      sunColor: sunColor.getHex(),
      sunDir: [sunDir.x, sunDir.y, sunDir.z],
      clouds,
      cloudCover: clamp(cloudCover, 0, 1),
      cloudOpacity: clamp(cloudOpacity, 0, 1),
      cloudTint: [cloudTint.r, cloudTint.g, cloudTint.b],
      cloudShade: [cloudShade.r, cloudShade.g, cloudShade.b],
      haze: haze.getHex(),
      hazeStrength: clamp(hazeStrength, 0, 1.5),
      stars: clamp(stars, 0, 1),
      exposure,
      fogColor: fogColor.getHex(),
      fogNear,
      fogFar,
      envBottom: envBottom.getHex(),
      envGround: envGround.getHex(),
      hemiSky: hemiSky.getHex(),
      hemiGround: hemiGround.getHex(),
      hemiIntensity,
      lightColor: lightColor.getHex(),
      lightIntensity,
      fillColor: fillColor.getHex(),
      fillIntensity,
      night: wNight,
    }
    return {
      clock: this.clock,
      timeOfDay,
      timeMode: this.timeMode,
      weatherMode: this.weatherMode,
      quality: this.quality,
      mood,
      rain,
      wetness: clamp(this.wetness, 0, 1),
      lights,
      phaseLabel,
      weatherLabel,
    }
  }

  get frame(): ClimateFrame {
    return this.lastFrame
  }

  get gripLoss(): number {
    return this.wetness * this.env.weather.rain.wetGrip
  }

  get drops(): number {
    const total = this.env.weather.rain.drops
    return Math.max(160, Math.round(total * qualityProfile(this.quality).rainScale))
  }

  getDebugState(): ClimateDebugState {
    const f = this.lastFrame
    const elev = -Math.cos(this.clock * Math.PI * 2)
    return {
      supported: true,
      clock: +this.clock.toFixed(4),
      targetClock: +this.targetClock.toFixed(4),
      timeOfDay: f.timeOfDay,
      timeMode: this.timeMode,
      weatherMode: this.weatherMode,
      quality: this.quality,
      rain: +f.rain.toFixed(3),
      wetness: +f.wetness.toFixed(3),
      lights: +f.lights.toFixed(3),
      gripLoss: +this.gripLoss.toFixed(3),
      fogNear: +f.mood.fogNear.toFixed(1),
      fogFar: +f.mood.fogFar.toFixed(1),
      headlights: this.lights,
      phaseLabel: this.lastLabel,
      weatherLabel: f.weatherLabel,
      rainDrops: this.drops,
      envMapBuilds: 0,
      particleSource: 'gpu-line-segments',
      sunElevation: +elev.toFixed(3),
      mood: f.mood,
    }
  }
}
