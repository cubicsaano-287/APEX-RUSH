import type * as THREE from 'three'

export type TimeMode = 'auto' | 'day' | 'sunset' | 'night'
export type WeatherMode = 'clear' | 'rain'
import type { GraphicsQuality } from '../quality'

export type FxQuality = GraphicsQuality
export type TimeOfDay = 'day' | 'sunset' | 'night'

/** Fully resolved sky and lighting values for one instant of the climate. */
export interface SkyMood {
  top: number
  horizon: number
  bottom: number
  sunColor: number
  sunDir: [number, number, number]
  clouds: boolean
  cloudCover: number
  cloudOpacity: number
  cloudTint: [number, number, number]
  cloudShade: [number, number, number]
  haze: number
  hazeStrength: number
  /** Star brightness, 0..1. */
  stars: number
  exposure: number
  fogColor: number
  fogNear: number
  fogFar: number
  envBottom: number
  envGround: number
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  lightColor: number
  lightIntensity: number
  fillColor: number
  fillIntensity: number
  /** 0 = full daylight, 1 = full night. */
  night: number
}

/** Per-frame climate snapshot shared by world, track, vehicles, rain and HUD. */
export interface ClimateFrame {
  clock: number
  timeOfDay: TimeOfDay
  timeMode: TimeMode
  weatherMode: WeatherMode
  quality: FxQuality
  mood: SkyMood
  /** Current visible rain strength, 0..1. */
  rain: number
  /** Road wetness, 0..1. Lags behind rain and dries slowly. */
  wetness: number
  /** 0..1 intensity for headlights, floodlights and wet reflections. */
  lights: number
  /** Human readable labels, e.g. "NIGHT" and "RAIN". */
  phaseLabel: string
  weatherLabel: string
}

export interface ClimateDebugState {
  supported: boolean
  clock: number
  targetClock: number
  timeOfDay: TimeOfDay
  timeMode: TimeMode
  weatherMode: WeatherMode
  quality: FxQuality
  rain: number
  wetness: number
  lights: number
  gripLoss: number
  fogNear: number
  fogFar: number
  headlights: number
  phaseLabel: string
  weatherLabel: string
  rainDrops: number
  envMapBuilds: number
  particleSource: string
  sunElevation: number
  mood: SkyMood
}

export interface RainUniforms {
  [uniform: string]: THREE.IUniform<unknown>
}
