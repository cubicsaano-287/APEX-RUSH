import type * as THREE from 'three'
import type { TrackData } from '../trackData'
import type { ClimateFrame } from '../weather/types'

/** IDs of the selectable racing environments. */
export type EnvironmentId = 'coastal' | 'neon' | 'desert' | 'mountain' | 'tropical'

/** Ground surface style used by the terrain colours and texture. */
export type GroundSurface = 'grass' | 'lush' | 'sand' | 'urban' | 'alpine'

/** Ground texture family generated for an environment. */
export type GroundTextureKind = 'grass' | 'sand' | 'urban' | 'alpine'

/** Scene theme used to pick which reusable scenery components to build. */
export type BackdropKind = 'coast' | 'city' | 'desert' | 'mountain' | 'tropical'

export interface SkyConfig {
  top: number
  horizon: number
  bottom: number
  sunColor: number
  /** Direction from the scene toward the sun (or moon). */
  sunDirection: [number, number, number]
  clouds: boolean
  cloudCover: number
  cloudOpacity: number
  cloudTint: [number, number, number]
  cloudShade: [number, number, number]
  /** Warm or glowing haze colour hugging the horizon. */
  haze: number
  hazeStrength: number
  stars: boolean
  exposure: number
  fogColor: number
  fogNear: number
  fogFar: number
  envBottom: number
  envGround: number
}

export interface LightingConfig {
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  sunColor: number
  sunIntensity: number
  fillColor: number
  fillIntensity: number
}

/** Colours and material tuning shared by track, architecture and props. */
export interface ThemeMaterials {
  wall: number
  dark: number
  accent: number
  concrete: number
  bay: number
  glass: number
  glow: number
  glowEmissive: number
  glowIntensity: number
  steel: number
  orange: number
  barrierBase: number
  barrierCap: number
  barrierTop: number
  fenceSteel: number
  boardEmissive: number
  signEmissive: number
  barrierEmissive: number
  lampColor: number
  lampEmissive: number
  lampIntensity: number
  ledColor: number
  ledEmissive: number
  ledIntensity: number
  roadRoughness: number
  roadEnvMap: number
  roadColor: number
  apronColor: number
  kerbColor: number
  lineColor: number
  gravelColor: number
  crowdTint: number
  flags: number[]
  neonPrimary: number
  neonSecondary: number
  /** Add glossy wet patches and stronger road reflections (night city). */
  roadWet: boolean
}

export interface SeaConfig {
  level: number
  /** Horizontal direction from the venue centre toward open water. */
  direction: [number, number]
  /** Distance from the centre where the coastline starts. */
  start: number
  /** Width of the drop from land level to deep water. */
  drop: number
  depth: number
  color: number
  roughness: number
  bump: number
}

export interface TerrainConfig {
  surface: GroundSurface
  texture: GroundTextureKind
  tint: number
  repeat: number
  lowColor: [number, number, number]
  highColor: [number, number, number]
  /** Distance from the track where the ground starts to rise. */
  riseStart: number
  riseEnd: number
  /** Rolling hills amplitude. */
  rollAmp: number
  /** Ridge amplitude. */
  ridgeAmp: number
  /** Extra steep rise far from the venue (mountain walls). */
  steepAmp: number
  sea: SeaConfig | null
  beachColor: [number, number, number] | null
}

export interface HillLayerConfig {
  r0: number
  rMid: number
  r1: number
  base: number
  amp: number
  color: number
  seed: number
  segs: number
  /** Shape exponent: values below 1 make peaks sharper. */
  sharp: number
}

export interface SceneryCounts {
  conifers: number
  broadleaf: number
  bushes: number
  palms: number
  cacti: number
  scrub: number
  flowers: number
  rocks: number
  mesas: number
  buildingsNear: number
  buildingsFar: number
  boats: number
  islands: number
  tunnels: number
}

export interface RainConfig {
  /** Highest rain intensity for this environment, 0..1. */
  scale: number
  /** Rain streaks in high quality (low quality draws about 38%). */
  drops: number
  /** Fall speed of the rain in m/s. */
  speed: number
  /** Visible streak length in metres. */
  length: number
  opacity: number
  /** Wind drift in m/s along world X and Z. */
  wind: [number, number]
  color: number
  /** Grip loss fraction on a fully wet road, e.g. 0.18 = 18% less grip. */
  wetGrip: number
  /** Fog distance multipliers at full rain. */
  fogNear: number
  fogFar: number
  /** Cloud cover target in rain. */
  cloudCover: number
  /** Wetness gain per second in rain and drying per second after rain. */
  wetGain: number
  dryRate: number
}

export interface WeatherConfig {
  /** Clock value at the start of an auto cycle (0 = midnight, 0.5 = noon). */
  startClock: number
  /** Length of one full day/night cycle in seconds. */
  cycleSeconds: number
  rain: RainConfig
}

export interface EnvironmentConfig {
  id: EnvironmentId
  /** Display name, e.g. COASTAL HIGHWAY. */
  name: string
  /** Short label for compact UI chips. */
  short: string
  tagline: string
  description: string
  /** CSS accent colours for the environment selector. */
  accentCss: string
  accentCss2: string
  backdrop: BackdropKind
  sky: SkyConfig
  lighting: LightingConfig
  materials: ThemeMaterials
  terrain: TerrainConfig
  hills: HillLayerConfig[]
  scenery: SceneryCounts
  weather: WeatherConfig
}

/** Materials owned by the track that environment scenery may reuse. */
export interface ArchitectureMaterials {
  wall: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial
  teal: THREE.MeshStandardMaterial
  concrete: THREE.MeshStandardMaterial
  bay: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  glow: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
}

/** Shared context passed from the track to reusable scenery builders. */
export interface SceneryContext {
  group: THREE.Group
  data: TrackData
  env: EnvironmentConfig
  anisotropy: number
  materials: ArchitectureMaterials
  orangeMat: THREE.MeshStandardMaterial
  brightGlowMat: THREE.MeshStandardMaterial
  wallOffset: (i: number, side: 1 | -1) => number
  terrainHeight: (x: number, z: number) => number
  /** Sea drop distance from the venue centre along the sea direction for this layout. */
  seaStart: number
  /** True when a point is clear of the track corridor and all no-build zones. */
  canPlace: (x: number, z: number, minTrackDistance: number, zoneMargin?: number) => boolean
  addNoTreeZone: (x: number, z: number, r: number) => void
}

export interface EnvironmentHandle {
  /** Per-frame animation hook (water scroll, neon pulse). */
  update(dt: number): void
  /** Optional time-of-day hook for lights that must follow daylight. */
  applyClimate?: (frame: ClimateFrame) => void
}
