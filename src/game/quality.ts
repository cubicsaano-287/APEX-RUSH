/**
 * Graphics quality tiers. One setting controls render resolution, shadows,
 * reflections, rain density, sky detail and light pools, so a weak device can
 * cut its rendering cost in one step.
 */

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra'

/** Tiers from fastest to sharpest. */
export const GRAPHICS_QUALITIES: readonly GraphicsQuality[] = ['low', 'medium', 'high', 'ultra']

export interface QualityProfile {
  id: GraphicsQuality
  label: string
  /** Short player-facing description used in the setup popup and settings. */
  desc: string
  /** Cap for the canvas pixel ratio (device pixel ratio is clamped to this). */
  dprCap: number
  /** Multisample antialiasing. Applied when the renderer is created. */
  antialias: boolean
  shadows: boolean
  /** Directional shadow map size in pixels. */
  shadowMapSize: number
  /** Fraction of the venue rain streaks that are drawn. */
  rainScale: number
  /** Realtime reflections: rebuild the sky environment map for glossy surfaces. */
  envMap: boolean
  /** Sky dome geometry width and height segments. */
  skySegments: readonly [number, number]
  /** Colored floodlight pools on the road at night or in rain. */
  lightPools: boolean
  /** Lower the render resolution automatically when the frame rate drops. */
  dynamicResolution: boolean
  /** Showroom pixel ratio cap. */
  showroomDpr: number
}

export const QUALITY_PROFILES: Record<GraphicsQuality, QualityProfile> = {
  low: {
    id: 'low',
    label: 'LOW',
    desc: 'Fastest. No shadows, no reflections, fewer rain drops and very low resolution. Best for older phones and weak laptops.',
    dprCap: 0.75,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    rainScale: 0.28,
    envMap: false,
    skySegments: [24, 12],
    lightPools: false,
    dynamicResolution: true,
    showroomDpr: 0.9,
  },
  medium: {
    id: 'medium',
    label: 'MEDIUM',
    desc: 'Balanced. Simple shadows, fewer rain drops and a lower resolution.',
    dprCap: 1,
    antialias: false,
    shadows: true,
    shadowMapSize: 1024,
    rainScale: 0.55,
    envMap: true,
    skySegments: [32, 16],
    lightPools: false,
    dynamicResolution: true,
    showroomDpr: 1.25,
  },
  high: {
    id: 'high',
    label: 'HIGH',
    desc: 'Full effects with some headroom. Good for most computers and modern phones.',
    dprCap: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    rainScale: 1,
    envMap: true,
    skySegments: [40, 20],
    lightPools: true,
    dynamicResolution: true,
    showroomDpr: 1.5,
  },
  ultra: {
    id: 'ultra',
    label: 'ULTRA',
    desc: 'Sharpest picture. Full resolution, dense rain, full shadows and no automatic resolution drop.',
    dprCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    rainScale: 1,
    envMap: true,
    skySegments: [48, 24],
    lightPools: true,
    dynamicResolution: false,
    showroomDpr: 2,
  },
}

export function isGraphicsQuality(value: unknown): value is GraphicsQuality {
  return typeof value === 'string' && (GRAPHICS_QUALITIES as readonly string[]).includes(value)
}

export function qualityProfile(quality: unknown): QualityProfile {
  return isGraphicsQuality(quality) ? QUALITY_PROFILES[quality] : QUALITY_PROFILES.high
}

/** True on touch-first devices (phones and tablets). */
export function isTouchFirstDevice(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse) and (hover: none)').matches
  )
}

/** A safe starting quality for this device, used before the player chooses. */
export function recommendedQuality(): GraphicsQuality {
  if (typeof window === 'undefined') return 'high'
  if (isTouchFirstDevice()) return 'low'
  const nav = navigator as Navigator & { deviceMemory?: number }
  const cores = nav.hardwareConcurrency ?? 8
  const memory = nav.deviceMemory ?? 8
  if (cores <= 4 || memory <= 4) return 'medium'
  return 'high'
}

/** Expose the active quality on the body for CSS cost trims (e.g. no blur on low). */
export function applyQualityToBody(quality: GraphicsQuality): void {
  if (typeof document === 'undefined') return
  document.body.dataset.quality = quality
}
