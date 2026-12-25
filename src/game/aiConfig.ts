/** AI driver personalities, difficulty levels and shared tuning values. */

/** Behavioural style of an AI driver. Personality values shape real decisions. */
export type AIPersonality = 'balanced' | 'aggressive' | 'defensive' | 'smooth' | 'risktaker'

/** Selectable AI strength. Values scale driving behaviour, not vehicle physics. */
export type AIDifficultyId = 'beginner' | 'normal' | 'hard' | 'expert'

export interface AIDifficulty {
  id: AIDifficultyId
  label: string
  description: string
  /** Fraction of the car's cornering limit the driver uses. */
  corner: number
  /** Fraction of the car's braking limit the driver uses. */
  brake: number
  /** Fraction of the car's top speed the driver uses on straights. */
  top: number
  /** Throttle discipline out of corners (higher = earlier and firmer throttle). */
  exit: number
  /** Overtaking aggression multiplier applied to the personality. */
  attack: number
  /** Defending multiplier applied to the personality. */
  defence: number
  /** Minor mistakes per minute (wide exits, early lifts, missed apexes). */
  mistakes: number
  /** Launch quality 0..1: slow starts for weaker levels. */
  launch: number
  /** Pace steadiness (1 = metronomic, lower = drifting pace). */
  consistency: number
  /**
   * How much of the car's wet-weather grip loss the driver adapts for. All
   * levels use the same value: a different value per level compressed the
   * level gaps in the rain (Normal nearly matched Hard), so every level now
   * slows by the same wet factor and keeps its dry pace step on a wet track.
   */
  wetAdapt: number
  /** Look-ahead multiplier applied to the circuit's Expert look-ahead base. */
  look: number
}

export const AI_DIFFICULTY_ORDER: readonly AIDifficultyId[] = ['beginner', 'normal', 'hard', 'expert']

/**
 * Pace factor of the slowest level (Beginner). Expert is 1.0. The levels sit
 * at equal ratios above this value (see AI_PACE).
 */
const AI_MIN_PACE = 0.905

/**
 * Build one difficulty from a single pace factor. Speed on straights scales
 * with pace, corner and braking limits scale with pace squared (so corner and
 * braking speeds also scale with pace), and look-ahead grows with the same
 * normalized pace. Because every limit moves by the same ratio per level, the
 * lap-time gap between two levels is the same share on fast and technical
 * circuits, and the level order stays the same. Race craft values (attack,
 * defence, mistakes, launch, consistency, wet adaptation) are set per level.
 */
function pacedDifficulty(base: {
  id: AIDifficultyId
  label: string
  description: string
  /** Speed factor of the level on straights (Expert = 1). */
  pace: number
  attack: number
  defence: number
  mistakes: number
  launch: number
  consistency: number
}): AIDifficulty {
  const round3 = (n: number) => Math.round(n * 1000) / 1000
  const t = (base.pace - AI_MIN_PACE) / (1 - AI_MIN_PACE)
  return {
    id: base.id,
    label: base.label,
    description: base.description,
    corner: round3(0.975 * base.pace * base.pace),
    brake: round3(0.975 * base.pace * base.pace),
    top: round3(base.pace),
    exit: round3(Math.pow(base.pace, 2.6)),
    attack: base.attack,
    defence: base.defence,
    mistakes: base.mistakes,
    launch: base.launch,
    consistency: base.consistency,
    wetAdapt: 1.0,
    look: round3(0.55 + 0.45 * t),
  }
}

/**
 * Single pace factor per level. These values give about the same lap-time
 * step (about 3%) between every pair of levels on all five circuits: speed
 * gains from the pace factor shrink near the car's physical limit, so Hard
 * sits a little lower than an even pace split would put it.
 */
export const AI_PACE: Record<AIDifficultyId, number> = {
  beginner: 0.905,
  normal: 0.942,
  hard: 0.962,
  expert: 1.0,
}

/**
 * Difficulty presets. Each one changes how close a driver gets to the car's
 * real limits: braking points, corner speed, throttle use, mistakes and race
 * craft. Vehicle power, grip and weight are never changed.
 */
export const AI_DIFFICULTIES: Record<AIDifficultyId, AIDifficulty> = {
  beginner: pacedDifficulty({
    id: 'beginner',
    label: 'BEGINNER',
    description: 'Slower pace, early braking, careful corners and few overtaking moves.',
    pace: AI_PACE.beginner,
    attack: 0.55,
    defence: 0.55,
    mistakes: 0.9,
    launch: 0.72,
    consistency: 0.86,
  }),
  normal: pacedDifficulty({
    id: 'normal',
    label: 'NORMAL',
    description: 'Competent racing lines, sensible corner speeds and occasional mistakes.',
    pace: AI_PACE.normal,
    attack: 0.78,
    defence: 0.78,
    mistakes: 0.5,
    launch: 0.88,
    consistency: 0.93,
  }),
  hard: pacedDifficulty({
    id: 'hard',
    label: 'HARD',
    description: 'Competitive braking, strong corners, better passing and faster laps.',
    pace: AI_PACE.hard,
    attack: 0.92,
    defence: 0.92,
    mistakes: 0.16,
    launch: 0.97,
    consistency: 0.97,
  }),
  expert: pacedDifficulty({
    id: 'expert',
    label: 'EXPERT',
    description: 'Optimised lines, late braking, hard clean racing and near-limit pace.',
    pace: AI_PACE.expert,
    attack: 1.0,
    defence: 1.0,
    mistakes: 0.06,
    launch: 1.0,
    consistency: 0.99,
  }),
}

export const DEFAULT_AI_DIFFICULTY: AIDifficultyId = 'normal'

export function isAIDifficultyId(value: unknown): value is AIDifficultyId {
  return value === 'beginner' || value === 'normal' || value === 'hard' || value === 'expert'
}

/** Resolve a difficulty preset, falling back to the default for unknown ids. */
export function getAIDifficulty(id: string | null | undefined): AIDifficulty {
  return AI_DIFFICULTIES[isAIDifficultyId(id) ? id : DEFAULT_AI_DIFFICULTY]
}

export interface AIProfile {
  id: string
  name: string
  personality: AIPersonality
  /** Body paint colour (hex) and matching HUD marker colour. */
  color: number
  cssColor: string
  /** Number shown on the side roundels. */
  roundel: string
  /** Personal cornering aptitude relative to the difficulty baseline. */
  cornerBias: number
  /** Personal braking style: above 1 brakes later and harder. */
  brakeBias: number
  /** Personal top-speed usage on straights. */
  topBias: number
  /** How hard the driver attacks passes (0..1). */
  aggression: number
  /** How hard the driver defends a position (0..1). */
  defend: number
  /** Willingness to take risk: tighter passes, late lunges (0..1). */
  risk: number
  /** Steering and throttle smoothness (0..1). Low = busier, more impulsive. */
  smoothness: number
  /** How readily the driver uses nitro on clear straights (0..1). */
  nitroSkill: number
  /** Pace steadiness inside the selected difficulty (0..1). */
  consistency: number
  /** Distance ahead (m) at which the driver starts to plan a pass. */
  overtakeRange: number
  /** Minimum speed advantage (m/s) needed to start a pass. */
  overtakeClosing: number
  /** Lateral centre-to-centre gap (m) used while passing. */
  passGap: number
  /** Gap (m) kept behind a slower car that is in the way. */
  followGap: number
  /** Optional Career Mode balance overlay. Replaces the difficulty baseline. */
  career?: {
    corner: number
    brake: number
    top: number
    exit: number
    attack: number
    defence: number
    nitro: number
    consistency: number
    mistakes: number
  }
}

/**
 * Five driver personalities. The pace biases are small: the difficulty sets
 * the overall limit and the personality changes how the driver uses it.
 */
export const AI_PROFILES: readonly AIProfile[] = [
  {
    id: 'balanced',
    name: 'BALANCED',
    personality: 'balanced',
    color: 0x2764a8,
    cssColor: '#5aa9ff',
    roundel: '21',
    cornerBias: 1.0,
    brakeBias: 1.0,
    topBias: 1.0,
    aggression: 0.5,
    defend: 0.5,
    risk: 0.4,
    smoothness: 0.8,
    nitroSkill: 0.6,
    consistency: 0.95,
    overtakeRange: 22,
    overtakeClosing: 0.35,
    passGap: 2.6,
    followGap: 5.0,
  },
  {
    id: 'aggressive',
    name: 'AGGRESSIVE',
    personality: 'aggressive',
    color: 0xb5322a,
    cssColor: '#ff5a45',
    roundel: '44',
    cornerBias: 1.0,
    brakeBias: 1.03,
    topBias: 1.0,
    aggression: 0.95,
    defend: 0.35,
    risk: 0.75,
    smoothness: 0.55,
    nitroSkill: 0.9,
    consistency: 0.9,
    overtakeRange: 30,
    overtakeClosing: 0.15,
    passGap: 2.65,
    followGap: 4.4,
  },
  {
    id: 'defensive',
    name: 'DEFENSIVE',
    personality: 'defensive',
    color: 0xcfd6dc,
    cssColor: '#eef2f6',
    roundel: '08',
    cornerBias: 0.985,
    brakeBias: 0.97,
    topBias: 0.995,
    aggression: 0.22,
    defend: 1.0,
    risk: 0.2,
    smoothness: 0.85,
    nitroSkill: 0.3,
    consistency: 0.97,
    overtakeRange: 14,
    overtakeClosing: 0.7,
    passGap: 2.55,
    followGap: 5.4,
  },
  {
    id: 'smooth',
    name: 'SMOOTH',
    personality: 'smooth',
    color: 0x1c8f7a,
    cssColor: '#4fe0c0',
    roundel: '33',
    cornerBias: 1.005,
    brakeBias: 1.0,
    topBias: 1.0,
    aggression: 0.4,
    defend: 0.45,
    risk: 0.3,
    smoothness: 0.98,
    nitroSkill: 0.65,
    consistency: 0.99,
    overtakeRange: 20,
    overtakeClosing: 0.45,
    passGap: 2.6,
    followGap: 5.0,
  },
  {
    id: 'skilled',
    name: 'RISK-TAKER',
    personality: 'risktaker',
    color: 0x6a3fa8,
    cssColor: '#b57cff',
    roundel: '77',
    cornerBias: 1.02,
    brakeBias: 1.02,
    topBias: 1.0,
    aggression: 0.85,
    defend: 0.45,
    risk: 0.95,
    smoothness: 0.62,
    nitroSkill: 0.8,
    consistency: 0.88,
    overtakeRange: 26,
    overtakeClosing: 0.25,
    passGap: 2.55,
    followGap: 4.7,
  },
]

/** Career Mode rivals keep the four named championship drivers. */
export const CAREER_AI_PROFILE_IDS: readonly string[] = ['balanced', 'aggressive', 'defensive', 'skilled']

export const AI_TUNING = {
  /** Grid layout copied from the painted start slots (see Track.ts). */
  gridFirstIndexBack: 5,
  gridSampleGap: 5,
  gridLateral: 2.35,
  /** Look-ahead distance along the line = base + speed * perSpeed (m). */
  lookPerSpeed: 0.4,
  lookMin: 8.4,
  lookMax: 30.0,
  /** Pure-pursuit steering gain (higher = tighter tracking). */
  steerGain: 1.0,
  /** Fraction the look-ahead shrinks by in tight corners. */
  cornerLookCut: 0.38,
  /** Rate (1/s) at which the traffic offset returns to the racing line. */
  trafficReturnRate: 3.2,
  /** Rate (1/s) at which an overtake or avoidance move builds. */
  trafficMoveRate: 7.5,
  /** Minimum lateral clearance (m) treated as safe between two cars. */
  lateralClearance: 2.25,
  /** Time (s) a pass side stays committed after the condition ends. */
  passCommitTime: 1.2,
  /** Time (s) cars hold their grid lane after the start before merging to the racing line. */
  launchHoldTime: 2.2,
  /** Extra outward offset (m) used while holding the grid lane at the start. */
  launchOffset: 0.24,
  /** Reach of the soft speed cap that keeps a chasing car from hitting a slower car. */
  followBrakeFactor: 0.72,
  /** Nitro trigger: max line curvature, minimum speed, top-speed fraction and look-ahead. */
  nitroMaxCurv: 0.012,
  nitroMinSpeed: 10,
  nitroTopFrac: 0.5,
  nitroLookTime: 1.5,
  nitroLookNear: 14,
  /** Multiplier on the AI nitro cooldown after a boost ends. */
  nitroCooldownMul: 0.2,
  /** Road-edge guard: barrier steer-back margin (m) and slow-down offsets from the white line. */
  guardMargin: 0.9,
  edgeSoft: 0.4,
  edgeHard: 0,
  /** Fraction the look-ahead shrinks by when another car is close. */
  trafficLookCut: 0.6,
  /** Distance (m) from the white line kept by lateral targets (passes, defence, avoidance). */
  maxLatMargin: 1.3,
} as const
