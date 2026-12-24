/** AI driver profiles and shared tuning values. */

export interface AIProfile {
  id: string
  name: string
  /** Body paint colour (hex) and matching HUD marker colour. */
  color: number
  cssColor: string
  /** Number shown on the side roundels. */
  roundel: string
  /** Scale applied to the base racing line (1 = full line). */
  lineScale: number
  /** Cornering lateral acceleration limit (m/s^2). */
  lateralG: number
  /** Braking deceleration used to calculate braking points (m/s^2). */
  brakeDecel: number
  /** Straight-line speed cap (m/s). */
  topSpeed: number
  /** Distance ahead (m) at which the driver starts to plan a pass. */
  overtakeRange: number
  /** Minimum speed advantage (m/s) needed to start a pass. */
  overtakeClosing: number
  /** Lateral centre-to-centre gap (m) used while passing. */
  passGap: number
  /** Gap (m) kept behind a slower car that is in the way. */
  followGap: number
  /** How strongly the driver covers the inside when challenged (0..1). */
  defend: number
  /** How quickly the driver commits to a pass and how tightly it follows (0..1). */
  aggression: number
  /** How readily the driver uses nitro on clear straights (0..1). */
  nitroSkill: number
  /** Optional career-only steadiness (0..1). Undefined keeps the original endless-drive pace. */
  consistency?: number
}

export const AI_PROFILES: readonly AIProfile[] = [
  {
    id: 'balanced',
    name: 'BALANCED',
    color: 0x2764a8,
    cssColor: '#5aa9ff',
    roundel: '21',
    lineScale: 0.97,
    lateralG: 7.2,
    brakeDecel: 9.8,
    topSpeed: 35.5,
    overtakeRange: 15,
    overtakeClosing: 0.4,
    passGap: 2.6,
    followGap: 6.0,
    defend: 0.35,
    aggression: 0.4,
    nitroSkill: 0.55,
  },
  {
    id: 'aggressive',
    name: 'AGGRESSIVE',
    color: 0xb5322a,
    cssColor: '#ff5a45',
    roundel: '44',
    lineScale: 1.00,
    lateralG: 7.5,
    brakeDecel: 10.2,
    topSpeed: 37.0,
    overtakeRange: 23,
    overtakeClosing: 0.2,
    passGap: 2.7,
    followGap: 5.4,
    defend: 0.15,
    aggression: 0.9,
    nitroSkill: 0.9,
  },
  {
    id: 'defensive',
    name: 'DEFENSIVE',
    color: 0xcfd6dc,
    cssColor: '#eef2f6',
    roundel: '08',
    lineScale: 0.90,
    lateralG: 6.2,
    brakeDecel: 9.2,
    topSpeed: 34.0,
    overtakeRange: 10,
    overtakeClosing: 0.8,
    passGap: 2.5,
    followGap: 6.3,
    defend: 1.0,
    aggression: 0.25,
    nitroSkill: 0.2,
  },
  {
    id: 'skilled',
    name: 'SKILLED',
    color: 0x6a3fa8,
    cssColor: '#b57cff',
    roundel: '77',
    lineScale: 1.04,
    lateralG: 8.4,
    brakeDecel: 11.2,
    topSpeed: 38.5,
    overtakeRange: 17,
    overtakeClosing: 0.35,
    passGap: 2.65,
    followGap: 5.8,
    defend: 0.55,
    aggression: 0.5,
    nitroSkill: 0.8,
  },
]

export const AI_TUNING = {
  /** Grid layout copied from the painted start slots (see Track.ts). */
  gridFirstIndexBack: 5,
  gridSampleGap: 5,
  gridLateral: 2.35,
  /** Largest lateral offset (m) from the centerline that a driver will target. */
  maxLateral: 3.9,
  /** Look-ahead distance = base + speed * perSpeed, clamped (meters). */
  lookBase: 6.0,
  lookPerSpeed: 0.40,
  lookMin: 6.0,
  lookMax: 20.0,
  /** Rate (1/s) at which the traffic offset returns to the racing line. */
  trafficReturnRate: 2.6,
  /** Rate (1/s) at which an overtake or avoidance move builds. */
  trafficMoveRate: 6.5,
  /** Minimum lateral clearance (m) treated as safe between two cars. */
  lateralClearance: 2.25,
  /** Time (s) a pass side stays committed after the condition ends. */
  passCommitTime: 1.1,
  /** Time (s) cars hold their grid lane after the start before merging to the racing line. */
  launchHoldTime: 3.4,
  /** Extra outward offset (m) used while holding the grid lane at the start. */
  launchOffset: 0.24,
} as const

