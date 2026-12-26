import type { EnvironmentId } from '../environments'
import type { TimeMode, WeatherMode } from '../weather/types'
import type { VehicleDiscipline, VehicleTier } from '../vehicles/types'
import { raceTypeLabel } from './labels'
import type {
  CareerAIDifficulty,
  CareerChampionship,
  CareerObjective,
  CareerRound,
  CareerRaceType,
  CareerTier,
  CareerTierInfo,
} from './types'

/** Championship points for finishing positions 1..10. */
export const CHAMPIONSHIP_POINTS: readonly number[] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]

export function pointsForPosition(position: number): number {
  if (!Number.isFinite(position)) return 0
  const i = Math.round(position) - 1
  return i >= 0 && i < CHAMPIONSHIP_POINTS.length ? CHAMPIONSHIP_POINTS[i] : 0
}

/** Career tiers in progression order. */
export const CAREER_TIER_ORDER: readonly CareerTier[] = ['D', 'C', 'B', 'A', 'S']

export const CAREER_TIERS: Record<CareerTier, CareerTierInfo> = {
  D: {
    tier: 'D',
    name: 'LOCAL RACING',
    tagline: 'Where every driver starts',
    description:
      'Club-level sprint racing on home soil. Learn the circuits, win your first silverware and build a reputation.',
    accent: '#8fb7a4',
  },
  C: {
    tier: 'C',
    name: 'REGIONAL RACING',
    tagline: 'Bigger stages, sharper rivals',
    description:
      'Regional championships with longer races, faster opposition and a paddock that knows your name.',
    accent: '#52d6ff',
  },
  B: {
    tier: 'B',
    name: 'NATIONAL RACING',
    tagline: 'Three disciplines. One national stage',
    description:
      'Choose your path: GT racing, Open Wheel or Endurance. Each discipline has its own title, rivals and machine requirements.',
    accent: '#ffb257',
  },
  A: {
    tier: 'A',
    name: 'EUROPEAN RACING',
    tagline: 'Continental speed and prestige',
    description:
      'Europe’s fastest championships. Wet races, night races and elite rivals demand a complete driver and a serious car.',
    accent: '#c08cff',
  },
  S: {
    tier: 'S',
    name: 'WORLD CHAMPIONSHIP',
    tagline: 'The summit of APEX RUSH',
    description:
      'World titles across GT, Open Wheel and Endurance. The fastest rivals, the biggest rewards and your place in the history books.',
    accent: '#ffd36a',
  },
}

export const TIER_NAMES: Record<CareerTier, string> = {
  D: 'LOCAL RACING',
  C: 'REGIONAL RACING',
  B: 'NATIONAL RACING',
  A: 'EUROPEAN RACING',
  S: 'WORLD CHAMPIONSHIP',
}

/**
 * Career race-distance model.
 *
 * Target lap window per tier (Feature races):
 *   D Local 5-7, C Regional 7-9, B National 9-12, A European 12-15, S World 15-20.
 * Sprint races (3-5 laps) are used for introductory events and selected Open
 * Wheel rounds. Endurance races (15-25 laps) are used for the Endurance
 * championships, scaled by tier. See docs/RACE-DISTANCE-REPORT.md.
 */
export const CAREER_TIER_LAPS: Record<CareerTier, readonly [number, number]> = {
  D: [5, 7],
  C: [7, 9],
  B: [9, 12],
  A: [12, 15],
  S: [15, 20],
}

export const CAREER_RACE_TYPES: Record<
  CareerRaceType,
  { label: string; minLaps: number; maxLaps: number; description: string }
> = {
  sprint: { label: 'SPRINT', minLaps: 3, maxLaps: 5, description: 'Short, intense races.' },
  feature: {
    label: 'FEATURE',
    minLaps: 8,
    maxLaps: 12,
    description: 'Standard championship races: consistency, overtaking and racecraft.',
  },
  endurance: {
    label: 'ENDURANCE',
    minLaps: 15,
    maxLaps: 25,
    description: 'Long races: sustained concentration and consistency.',
  },
}

export const CAREER_RACE_TYPE_ORDER: readonly CareerRaceType[] = ['sprint', 'feature', 'endurance']

// raceTypeLabel lives in ./labels so the main menu can use it without this file.
export { raceTypeLabel }

/**
 * Credits and XP tables by tier. Index 0 = 1st place.
 *
 * Credit tuning (full career model, see docs/CAREER-VALIDATION-REPORT.md):
 * - Position spread is narrower than before, so P2-P5 still pay for the car
 *   they need next.
 * - Higher tiers pay more because the A and S cars cost most of the garage.
 * - XP tables and objective bonuses are unchanged.
 */
export interface CareerTierRewards {
  /** Credits for starting and finishing the race. */
  raceCredits: number
  /** Extra credits by finishing position (1st..5th). */
  positionCredits: readonly number[]
  raceXp: number
  /** Extra XP by finishing position (1st..5th). */
  positionXp: readonly number[]
  /** Championship bonus credits by final championship position (1st..5th). */
  championshipCredits: readonly number[]
  championshipXp: readonly number[]
}

export const CAREER_REWARDS: Record<CareerTier, CareerTierRewards> = {
  D: {
    raceCredits: 900,
    positionCredits: [500, 390, 300, 230, 170],
    raceXp: 110,
    positionXp: [70, 50, 38, 26, 18],
    championshipCredits: [2600, 2100, 1700, 1400, 1150],
    championshipXp: [320, 240, 180, 130, 90],
  },
  C: {
    raceCredits: 1500,
    positionCredits: [750, 600, 470, 360, 270],
    raceXp: 160,
    positionXp: [95, 70, 52, 36, 24],
    championshipCredits: [4600, 3700, 3050, 2500, 2050],
    championshipXp: [450, 340, 250, 180, 125],
  },
  B: {
    raceCredits: 2400,
    positionCredits: [1200, 980, 790, 620, 480],
    raceXp: 230,
    positionXp: [130, 95, 70, 50, 32],
    championshipCredits: [7600, 6200, 5100, 4200, 3450],
    championshipXp: [650, 490, 360, 260, 180],
  },
  A: {
    raceCredits: 4900,
    positionCredits: [2500, 2080, 1700, 1370, 1080],
    raceXp: 320,
    positionXp: [180, 130, 95, 68, 44],
    championshipCredits: [15000, 12400, 10400, 8600, 7100],
    championshipXp: [900, 680, 500, 360, 250],
  },
  S: {
    raceCredits: 5200,
    positionCredits: [2500, 2100, 1750, 1450, 1200],
    raceXp: 440,
    positionXp: [240, 180, 130, 90, 60],
    championshipCredits: [15500, 12800, 10600, 8800, 7300],
    championshipXp: [1250, 940, 700, 500, 350],
  },
}

/** Replays pay a reduced exhibition reward and never pay the championship bonus twice. */
export const REPLAY_REWARD_MULTIPLIER = 0.5

/** Fictional driver names for the four existing AI profiles. */
export const RIVAL_PROFILES: ReadonlyArray<{
  id: 'balanced' | 'aggressive' | 'defensive' | 'skilled'
  name: string
  short: string
  color: string
}> = [
  { id: 'balanced', name: 'MILA VOSS', short: 'VOSS', color: '#5aa9ff' },
  { id: 'aggressive', name: 'DANTE ROURKE', short: 'ROURKE', color: '#ff5a45' },
  { id: 'defensive', name: 'ELIAS BRANDT', short: 'BRANDT', color: '#dfe6ec' },
  { id: 'skilled', name: 'AKIRA NAKAMURA', short: 'NAKAMURA', color: '#b57cff' },
]

export const RIVAL_NAME: Record<string, string> = Object.fromEntries(RIVAL_PROFILES.map((r) => [r.id, r.name]))

// --------------------------------------------------------------- AI profiles

// Career rival strength as fractions of the car's real limits (pace = top
// speed fraction, grip = cornering fraction, brake = braking fraction). The
// fractions are measured against the AI lap benchmark on the stock cars: D
// rivals are beatable club drivers, S rivals drive close to the limit with
// near-perfect consistency. See AIDriver/aiCapabilityFor for the base limits.
const BASE_AI: Record<CareerTier, CareerAIDifficulty> = {
  D: { label: 'ROOKIE', pace: 0.93, grip: 0.82, brake: 0.83, aggression: 0.62, defend: 0.5, nitro: 0.4, consistency: 0.8 },
  C: { label: 'REGIONAL', pace: 0.955, grip: 0.875, brake: 0.88, aggression: 0.78, defend: 0.68, nitro: 0.55, consistency: 0.86 },
  B: { label: 'NATIONAL', pace: 0.98, grip: 0.925, brake: 0.925, aggression: 0.88, defend: 0.82, nitro: 0.72, consistency: 0.9 },
  A: { label: 'EUROPEAN', pace: 0.992, grip: 0.955, brake: 0.955, aggression: 0.95, defend: 0.92, nitro: 0.86, consistency: 0.94 },
  S: { label: 'WORLD', pace: 1.0, grip: 0.985, brake: 0.98, aggression: 1, defend: 1, nitro: 1, consistency: 0.97 },
}

/** Discipline tweaks on top of the tier base. Intended cars are calibrated per discipline. */
const VARIANT_TWEAK: Record<CareerTier, Record<'OPEN WHEEL' | 'ENDURANCE', { pace: number; grip: number }>> = {
  D: { 'OPEN WHEEL': { pace: 1, grip: 1 }, ENDURANCE: { pace: 1, grip: 1 } },
  C: { 'OPEN WHEEL': { pace: 1, grip: 1 }, ENDURANCE: { pace: 1, grip: 1 } },
  B: { 'OPEN WHEEL': { pace: 1.03, grip: 1.03 }, ENDURANCE: { pace: 0.96, grip: 0.97 } },
  A: { 'OPEN WHEEL': { pace: 1.02, grip: 1.02 }, ENDURANCE: { pace: 0.93, grip: 0.94 } },
  S: { 'OPEN WHEEL': { pace: 1.04, grip: 1.04 }, ENDURANCE: { pace: 0.95, grip: 0.96 } },
}

const aiFor = (
  tier: CareerTier,
  variant?: 'GT' | 'OPEN WHEEL' | 'ENDURANCE',
): CareerAIDifficulty => {
  const base = BASE_AI[tier]
  if (variant === 'ENDURANCE') {
    // Endurance rivals are steadier and less reckless; their pace suits the
    // Endurance car class, which has more weight and less raw cornering grip.
    const tweak = VARIANT_TWEAK[tier].ENDURANCE
    return {
      ...base,
      label: `${base.label} ENDURANCE`,
      pace: +(base.pace * tweak.pace).toFixed(3),
      grip: +(base.grip * tweak.grip).toFixed(3),
      aggression: +(base.aggression * 0.82).toFixed(2),
      defend: +(base.defend * 0.9).toFixed(2),
      consistency: +Math.min(0.98, base.consistency + 0.05).toFixed(2),
    }
  }
  if (variant === 'OPEN WHEEL') {
    // Open-wheel rivals lean on precision and nitro use. Their pace matches the
    // lighter Open Wheel cars so stock Apex/Vortex entries have a fair fight.
    const tweak = VARIANT_TWEAK[tier]['OPEN WHEEL']
    return {
      ...base,
      label: `${base.label} OPEN WHEEL`,
      pace: +(base.pace * tweak.pace).toFixed(3),
      grip: +(base.grip * tweak.grip).toFixed(3),
      aggression: +(base.aggression * 0.9).toFixed(2),
      defend: +(base.defend * 0.92).toFixed(2),
      consistency: +Math.min(0.98, base.consistency + 0.03).toFixed(2),
    }
  }
  return { ...base, label: variant ? `${base.label} ${variant}` : base.label }
}

// ------------------------------------------------------------------ helpers

/** Lap target used for lap-time objectives (tuned against real Kestrel laps). */
export const LAP_TARGET_MS: Record<CareerTier, number> = {
  D: 45000,
  C: 43500,
  B: 42000,
  A: 40500,
  S: 40000,
}

/** Objective bonus values by tier. */
const OBJ_REWARD: Record<CareerTier, { credits: number; xp: number }> = {
  D: { credits: 220, xp: 55 },
  C: { credits: 360, xp: 85 },
  B: { credits: 520, xp: 115 },
  A: { credits: 760, xp: 155 },
  S: { credits: 1000, xp: 205 },
}

export function formatLapMs(ms: number): string {
  const total = Math.max(0, Math.round(ms))
  const m = Math.floor(total / 60000)
  const s = Math.floor((total % 60000) / 1000)
  const mil = total % 1000
  return `${m}:${String(s).padStart(2, '0')}.${String(mil).padStart(3, '0')}`
}

const objectives = (
  tier: CareerTier,
  list: Array<
    | { kind: 'podium'; maxPosition?: number }
    | { kind: 'lap'; targetMs?: number }
    | { kind: 'clean' }
    | { kind: 'rival'; rivalId: string }
    | { kind: 'class'; discipline?: VehicleDiscipline; vehicleTier?: VehicleTier }
  >,
): CareerObjective[] =>
  list.map((o) => {
    const reward = OBJ_REWARD[tier]
    if (o.kind === 'podium') {
      const maxPosition = o.maxPosition ?? 3
      return {
        id: 'podium',
        type: 'position',
        maxPosition,
        label: maxPosition === 1 ? 'Win the race' : `Finish in the top ${maxPosition}`,
        detail: maxPosition === 1 ? 'Take the chequered flag first.' : `Finish ${maxPosition}${maxPosition === 3 ? 'rd' : 'th'} or higher.`,
        ...reward,
      }
    }
    if (o.kind === 'lap') {
      const targetMs = o.targetMs ?? LAP_TARGET_MS[tier]
      return {
        id: 'lap-target',
        type: 'lapTime',
        targetMs,
        label: `Set a lap under ${formatLapMs(targetMs)}`,
        detail: 'Any clean flying lap during this race counts.',
        ...reward,
      }
    }
    if (o.kind === 'clean') {
      return {
        id: 'clean-race',
        type: 'cleanRace',
        label: 'Complete the race without a collision',
        detail: 'No contact with barriers or other cars.',
        ...reward,
      }
    }
    if (o.kind === 'rival') {
      const name = RIVAL_NAME[o.rivalId] ?? o.rivalId
      const profile = RIVAL_PROFILES.find((r) => r.id === o.rivalId)
      return {
        id: 'beat-rival',
        type: 'beatRival',
        rivalId: o.rivalId,
        label: `Beat ${name}`,
        detail: `Finish ahead of ${name}${profile ? ` (${profile.short})` : ''}.`,
        ...reward,
      }
    }
    if (o.discipline) {
      return {
        id: 'vehicle-class',
        type: 'vehicleClass',
        discipline: o.discipline,
        label: `Complete the race in a ${o.discipline} car`,
        detail: 'Optional: any eligible car can enter, but the bonus needs this class.',
        ...reward,
      }
    }
    const tierName = o.vehicleTier ?? 'C'
    return {
      id: 'vehicle-class',
      type: 'vehicleClass',
      tier: tierName,
      label: `Complete the race in a Tier ${tierName} car`,
      detail: 'Optional: any eligible car can enter, but the bonus needs this tier.',
      ...reward,
    }
  })

interface RoundSpec {
  id: string
  name: string
  envId: EnvironmentId
  timeMode: TimeMode
  weatherMode: WeatherMode
  raceType: CareerRaceType
  laps: number
  objectives: CareerObjective[]
}

interface ChampionshipSpec {
  id: string
  tier: CareerTier
  discipline: VehicleDiscipline | null
  title: string
  short: string
  tagline: string
  description: string
  minVehicleTier: VehicleTier
  aiVariant?: 'GT' | 'OPEN WHEEL' | 'ENDURANCE'
  rounds: RoundSpec[]
}

const SPECS: ChampionshipSpec[] = [
  // ---------------------------------------------------------- D LOCAL RACING
  // Distance: Sprint 5-lap openers and Feature 6-7 lap finales (tier window 5-7).
  {
    id: 'd-coastal-rookie',
    tier: 'D',
    discipline: null,
    title: 'COASTAL ROOKIE CUP',
    short: 'COASTAL ROOKIE CUP',
    tagline: 'Your first championship',
    description:
      'Two rounds on the Coastal Highway: a five-lap sprint opener and a six-lap sunset feature. Clean driving and a calm head matter more than raw pace here.',
    minVehicleTier: 'D',
    rounds: [
      {
        id: 'd-coastal-r1',
        name: 'Round 1 · Season Opener',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'sprint',
        laps: 5,
        objectives: objectives('D', [{ kind: 'podium' }, { kind: 'lap' }]),
      },
      {
        id: 'd-coastal-r2',
        name: 'Round 2 · Sunset Showdown',
        envId: 'coastal',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 6,
        objectives: objectives('D', [{ kind: 'rival', rivalId: 'balanced' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 'd-neon-club',
    tier: 'D',
    discipline: null,
    title: 'NEON CITY CLUB SERIES',
    short: 'NEON CITY CLUB',
    tagline: 'Lights, night and close racing',
    description:
      'Two night races under the Neon City skyline: a five-lap sprint opener and a seven-lap finale. The club series rewards tidy lines and confident braking.',
    minVehicleTier: 'D',
    rounds: [
      {
        id: 'd-neon-r1',
        name: 'Round 1 · Night Qualifier',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'sprint',
        laps: 5,
        objectives: objectives('D', [{ kind: 'podium' }, { kind: 'clean' }]),
      },
      {
        id: 'd-neon-r2',
        name: 'Round 2 · Neon Finale',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 7,
        objectives: objectives('D', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'defensive' }]),
      },
    ],
  },
  // ------------------------------------------------------- C REGIONAL RACING
  // Distance: Feature rounds of 7, 8 and 9 laps (tier window 7-9).
  {
    id: 'c-regional-circuit',
    tier: 'C',
    discipline: null,
    title: 'REGIONAL CIRCUIT SERIES',
    short: 'REGIONAL CIRCUIT',
    tagline: 'Three venues, one regional crown',
    description:
      'Three feature rounds across Mountain Pass, Neon City and the Coastal Highway, from seven to nine laps. A Tier C car is required.',
    minVehicleTier: 'C',
    rounds: [
      {
        id: 'c-circuit-r1',
        name: 'Round 1 · Alpine Opener',
        envId: 'mountain',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 7,
        objectives: objectives('C', [{ kind: 'podium' }, { kind: 'lap' }]),
      },
      {
        id: 'c-circuit-r2',
        name: 'Round 2 · City Lights',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 8,
        objectives: objectives('C', [{ kind: 'rival', rivalId: 'aggressive' }, { kind: 'clean' }]),
      },
      {
        id: 'c-circuit-r3',
        name: 'Round 3 · Coastal Final',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 9,
        objectives: objectives('C', [{ kind: 'podium' }, { kind: 'class', vehicleTier: 'C' }]),
      },
    ],
  },
  {
    id: 'c-summer-tour',
    tier: 'C',
    discipline: null,
    title: 'REGIONAL SUMMER TOUR',
    short: 'SUMMER TOUR',
    tagline: 'Sun, sand and a wet mountain finale',
    description:
      'Three holiday feature rounds from Tropical Circuit to a rain-soaked Mountain Pass, from seven to nine laps. A Tier C car is required.',
    minVehicleTier: 'C',
    rounds: [
      {
        id: 'c-tour-r1',
        name: 'Round 1 · Island Opener',
        envId: 'tropical',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 7,
        objectives: objectives('C', [{ kind: 'lap' }, { kind: 'clean' }]),
      },
      {
        id: 'c-tour-r2',
        name: 'Round 2 · Desert Heat',
        envId: 'desert',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 9,
        objectives: objectives('C', [{ kind: 'podium' }, { kind: 'rival', rivalId: 'balanced' }]),
      },
      {
        id: 'c-tour-r3',
        name: 'Round 3 · Rain Dance',
        envId: 'mountain',
        timeMode: 'day',
        weatherMode: 'rain',
        raceType: 'feature',
        laps: 8,
        objectives: objectives('C', [{ kind: 'rival', rivalId: 'defensive' }, { kind: 'clean' }]),
      },
    ],
  },
  // -------------------------------------------------------- B NATIONAL RACING
  // GT: Feature 9-11 (tier window 9-12). Open Wheel: one Sprint + Feature 9-10.
  // Endurance: Endurance 15-17.
  {
    id: 'b-gt-sprint',
    tier: 'B',
    discipline: 'GT',
    title: 'NATIONAL GT CUP',
    short: 'GT CUP',
    tagline: 'Production-based power, wheel-to-wheel',
    description:
      'Three national feature rounds for GT cars, from nine to eleven laps. Close racing, late braking and a grid that fights for every metre. Requires a GT car of Tier C or higher.',
    minVehicleTier: 'C',
    aiVariant: 'GT',
    rounds: [
      {
        id: 'b-gt-r1',
        name: 'Round 1 · Coastal National',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 9,
        objectives: objectives('B', [{ kind: 'podium' }, { kind: 'clean' }]),
      },
      {
        id: 'b-gt-r2',
        name: 'Round 2 · Neon National',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 10,
        objectives: objectives('B', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'aggressive' }]),
      },
      {
        id: 'b-gt-r3',
        name: 'Round 3 · Alpine National',
        envId: 'mountain',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 11,
        objectives: objectives('B', [{ kind: 'class', discipline: 'GT' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 'b-open-wheel',
    tier: 'B',
    discipline: 'OPEN WHEEL',
    title: 'NATIONAL OPEN WHEEL SERIES',
    short: 'OPEN WHEEL',
    tagline: 'Precision at speed',
    description:
      'A five-lap sprint opener at Mountain Pass, then feature grand prix rounds of nine and ten laps for open-wheel cars. High cornering speeds and a razor-sharp line reward precision. Requires an Open Wheel car of Tier C or higher.',
    minVehicleTier: 'C',
    aiVariant: 'OPEN WHEEL',
    rounds: [
      {
        id: 'b-ow-r1',
        name: 'Round 1 · Alpine Grand Prix',
        envId: 'mountain',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'sprint',
        laps: 5,
        objectives: objectives('B', [{ kind: 'podium' }, { kind: 'lap' }]),
      },
      {
        id: 'b-ow-r2',
        name: 'Round 2 · Coastal Grand Prix',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 9,
        objectives: objectives('B', [{ kind: 'clean' }, { kind: 'rival', rivalId: 'skilled' }]),
      },
      {
        id: 'b-ow-r3',
        name: 'Round 3 · Neon Grand Prix',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 10,
        objectives: objectives('B', [{ kind: 'class', discipline: 'OPEN WHEEL' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 'b-endurance',
    tier: 'B',
    discipline: 'ENDURANCE',
    title: 'NATIONAL ENDURANCE 300',
    short: 'ENDURANCE 300',
    tagline: 'Long runs, steady hands',
    description:
      'Three endurance rounds of fifteen to seventeen laps. Consistency and a cool head beat one-lap heroics. Requires an Endurance car.',
    minVehicleTier: 'D',
    aiVariant: 'ENDURANCE',
    rounds: [
      {
        id: 'b-end-r1',
        name: 'Round 1 · Island 300',
        envId: 'tropical',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 15,
        objectives: objectives('B', [{ kind: 'clean' }, { kind: 'class', discipline: 'ENDURANCE' }]),
      },
      {
        id: 'b-end-r2',
        name: 'Round 2 · Desert 300',
        envId: 'desert',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 16,
        objectives: objectives('B', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'defensive' }]),
      },
      {
        id: 'b-end-r3',
        name: 'Round 3 · Coast 300',
        envId: 'coastal',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 17,
        objectives: objectives('B', [{ kind: 'podium' }, { kind: 'clean' }]),
      },
    ],
  },
  // ------------------------------------------------------ A EUROPEAN RACING
  // GT: Feature 12-15. Open Wheel: one Sprint + Feature 12-14. Endurance: 18-20.
  {
    id: 'a-gt-europe',
    tier: 'A',
    discipline: 'GT',
    title: 'EUROPEAN GT MASTERS',
    short: 'GT MASTERS',
    tagline: 'Elite GT racing across Europe',
    description:
      'Three feature rounds of twelve to fifteen laps for Tier B or higher GT cars, including a wet Coastal round and a night race in Neon City.',
    minVehicleTier: 'B',
    aiVariant: 'GT',
    rounds: [
      {
        id: 'a-gt-r1',
        name: 'Round 1 · Alpine Masters',
        envId: 'mountain',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 12,
        objectives: objectives('A', [{ kind: 'podium' }, { kind: 'lap' }]),
      },
      {
        id: 'a-gt-r2',
        name: 'Round 2 · Coastal Masters',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'rain',
        raceType: 'feature',
        laps: 13,
        objectives: objectives('A', [{ kind: 'clean' }, { kind: 'rival', rivalId: 'aggressive' }]),
      },
      {
        id: 'a-gt-r3',
        name: 'Round 3 · Neon Masters',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 15,
        objectives: objectives('A', [{ kind: 'class', discipline: 'GT' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 'a-endurance',
    tier: 'A',
    discipline: 'ENDURANCE',
    title: 'EUROPEAN ENDURANCE CLASSIC',
    short: 'ENDURANCE CLASSIC',
    tagline: 'Eighteen to twenty laps of pure concentration',
    description:
      'Three endurance rounds of eighteen to twenty laps for Endurance cars of Tier C or higher, from a sunset island start to a night in the desert.',
    minVehicleTier: 'C',
    aiVariant: 'ENDURANCE',
    rounds: [
      {
        id: 'a-end-r1',
        name: 'Round 1 · Island Classic',
        envId: 'tropical',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 18,
        objectives: objectives('A', [{ kind: 'clean' }, { kind: 'class', discipline: 'ENDURANCE' }]),
      },
      {
        id: 'a-end-r2',
        name: 'Round 2 · Desert Classic',
        envId: 'desert',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 19,
        objectives: objectives('A', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'defensive' }]),
      },
      {
        id: 'a-end-r3',
        name: 'Round 3 · Alpine Classic',
        envId: 'mountain',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 20,
        objectives: objectives('A', [{ kind: 'podium' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 'a-open-wheel',
    tier: 'A',
    discipline: 'OPEN WHEEL',
    title: 'EUROPEAN OPEN WHEEL CUP',
    short: 'OPEN WHEEL CUP',
    tagline: 'Downforce, precision and nerve',
    description:
      'A five-lap sprint at Coastal, then feature rounds of twelve and fourteen laps for Tier A or higher machinery. Every braking point and every exit matters.',
    minVehicleTier: 'A',
    aiVariant: 'OPEN WHEEL',
    rounds: [
      {
        id: 'a-ow-r1',
        name: 'Round 1 · Coastal Cup',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'sprint',
        laps: 5,
        objectives: objectives('A', [{ kind: 'podium' }, { kind: 'clean' }]),
      },
      {
        id: 'a-ow-r2',
        name: 'Round 2 · Alpine Cup',
        envId: 'mountain',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 12,
        objectives: objectives('A', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'skilled' }]),
      },
      {
        id: 'a-ow-r3',
        name: 'Round 3 · Tropical Cup',
        envId: 'tropical',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 14,
        objectives: objectives('A', [{ kind: 'class', discipline: 'OPEN WHEEL' }, { kind: 'clean' }]),
      },
    ],
  },
  // -------------------------------------------------- S WORLD CHAMPIONSHIP
  // GT: Feature 15-20 with a 20-lap finale. Open Wheel: one Sprint + Feature 16-20.
  // Endurance: Endurance 20-25 with the 25-lap World 24 Final.
  {
    id: 's-gt-world',
    tier: 'S',
    discipline: 'GT',
    title: 'APEX GT WORLD CHAMPIONSHIP',
    short: 'GT WORLD',
    tagline: 'The GT crown of APEX RUSH',
    description:
      'Three world feature rounds of fifteen to twenty laps for GT cars of Tier A or higher, with a night rain race in Neon City and a twenty-lap finale. Win it to unlock the Sovereign S.',
    minVehicleTier: 'A',
    aiVariant: 'GT',
    rounds: [
      {
        id: 's-gt-r1',
        name: 'Round 1 · World Opener',
        envId: 'coastal',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 15,
        objectives: objectives('S', [{ kind: 'podium' }, { kind: 'lap' }]),
      },
      {
        id: 's-gt-r2',
        name: 'Round 2 · Neon World',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'rain',
        raceType: 'feature',
        laps: 18,
        objectives: objectives('S', [{ kind: 'clean' }, { kind: 'rival', rivalId: 'aggressive' }]),
      },
      {
        id: 's-gt-r3',
        name: 'Round 3 · World Finale',
        envId: 'mountain',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 20,
        objectives: objectives('S', [{ kind: 'class', discipline: 'GT' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 's-open-wheel',
    tier: 'S',
    discipline: 'OPEN WHEEL',
    title: 'WORLD OPEN WHEEL GRAND PRIX',
    short: 'WORLD OPEN WHEEL',
    tagline: 'The fastest titles in APEX RUSH',
    description:
      'A five-lap sprint at Alpine, then two feature grand prix rounds of sixteen and twenty laps for Open Wheel cars of Tier A or higher. Win the title to unlock the APEX GP.',
    minVehicleTier: 'A',
    aiVariant: 'OPEN WHEEL',
    rounds: [
      {
        id: 's-ow-r1',
        name: 'Round 1 · Alpine World Prix',
        envId: 'mountain',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'sprint',
        laps: 5,
        objectives: objectives('S', [{ kind: 'podium' }, { kind: 'clean' }]),
      },
      {
        id: 's-ow-r2',
        name: 'Round 2 · Coastal World Prix',
        envId: 'coastal',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 16,
        objectives: objectives('S', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'skilled' }]),
      },
      {
        id: 's-ow-r3',
        name: 'Round 3 · Tropical World Prix',
        envId: 'tropical',
        timeMode: 'day',
        weatherMode: 'clear',
        raceType: 'feature',
        laps: 20,
        objectives: objectives('S', [{ kind: 'class', discipline: 'OPEN WHEEL' }, { kind: 'clean' }]),
      },
    ],
  },
  {
    id: 's-endurance',
    tier: 'S',
    discipline: 'ENDURANCE',
    title: '24-HOUR ENDURANCE WORLD FINAL',
    short: '24H WORLD FINAL',
    tagline: 'The ultimate test of stamina',
    description:
      'Three endurance rounds of twenty, twenty-two and twenty-five laps for Endurance cars of Tier B or higher, run from tropical night to a 25-lap finale in the neon city. Win it to unlock the Sovereign 24.',
    minVehicleTier: 'B',
    aiVariant: 'ENDURANCE',
    rounds: [
      {
        id: 's-end-r1',
        name: 'Round 1 · Night 24 Qualifier',
        envId: 'tropical',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 20,
        objectives: objectives('S', [{ kind: 'clean' }, { kind: 'class', discipline: 'ENDURANCE' }]),
      },
      {
        id: 's-end-r2',
        name: 'Round 2 · Sunset 24 Qualifier',
        envId: 'desert',
        timeMode: 'sunset',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 22,
        objectives: objectives('S', [{ kind: 'lap' }, { kind: 'rival', rivalId: 'defensive' }]),
      },
      {
        id: 's-end-r3',
        name: 'Round 3 · World 24 Final',
        envId: 'neon',
        timeMode: 'night',
        weatherMode: 'clear',
        raceType: 'endurance',
        laps: 25,
        objectives: objectives('S', [{ kind: 'podium' }, { kind: 'class', discipline: 'ENDURANCE' }]),
      },
    ],
  },
]

// Attach ids/tier to rounds and build typed championship objects.
export const CAREER_CHAMPIONSHIPS: readonly CareerChampionship[] = SPECS.map((spec) => {
  const rounds: CareerRound[] = spec.rounds.map((r, i) => ({
    ...r,
    championshipId: spec.id,
    round: i + 1,
  }))
  return {
    id: spec.id,
    tier: spec.tier,
    discipline: spec.discipline,
    title: spec.title,
    short: spec.short,
    tagline: spec.tagline,
    description: spec.description,
    minVehicleTier: spec.minVehicleTier,
    ai: aiFor(spec.tier, spec.aiVariant),
    rounds,
  }
})

/**
 * Reward distance factor. Race credits and XP scale with the laps of the
 * event: factor = laps / CAREER_REWARD_REFERENCE_LAPS[tier].
 *
 * The reference is the mean lap count of the tier's own calendar, so one
 * clean pass through a tier pays the same total as before the distance
 * increase (objectives and championship bonuses are unchanged), while inside
 * a tier a longer race pays more than a shorter one: a Sprint pays less than
 * a Feature, an Endurance round pays more.
 */
export const CAREER_REWARD_REFERENCE_LAPS: Record<CareerTier, number> = (() => {
  const out = {} as Record<CareerTier, number>
  for (const tier of CAREER_TIER_ORDER) {
    const rounds = CAREER_CHAMPIONSHIPS.filter((c) => c.tier === tier).flatMap((c) => c.rounds)
    out[tier] = rounds.reduce((sum, r) => sum + r.laps, 0) / Math.max(1, rounds.length)
  }
  return out
})()

/** Total laps of one championship (used to compare formats). */
export function championshipLapSummary(championship: CareerChampionship): string {
  const types = [...new Set(championship.rounds.map((r) => r.raceType))]
  return `${championshipLaps(championship)} LAPS · ${types.map((t) => raceTypeLabel(t)).join(' / ')}`
}

const champById = new Map(CAREER_CHAMPIONSHIPS.map((c) => [c.id, c]))
const eventById = new Map<string, { event: CareerRound; championship: CareerChampionship }>()
for (const c of CAREER_CHAMPIONSHIPS) {
  for (const r of c.rounds) eventById.set(r.id, { event: r, championship: c })
}

export function getChampionship(id: string | null | undefined): CareerChampionship | undefined {
  return id ? champById.get(id) : undefined
}

export function getEvent(id: string | null | undefined): CareerRound | undefined {
  return id ? eventById.get(id)?.event : undefined
}

export function getChampionshipForEvent(id: string | null | undefined): CareerChampionship | undefined {
  return id ? eventById.get(id)?.championship : undefined
}

export function championshipsForTier(tier: CareerTier): CareerChampionship[] {
  return CAREER_CHAMPIONSHIPS.filter((c) => c.tier === tier)
}

export const DEFAULT_CHAMPIONSHIP_ID = CAREER_CHAMPIONSHIPS[0].id
export const DEFAULT_EVENT_ID = CAREER_CHAMPIONSHIPS[0].rounds[0].id

export function tierIndex(tier: CareerTier): number {
  return CAREER_TIER_ORDER.indexOf(tier)
}

export function disciplineName(discipline: VehicleDiscipline | null): string {
  return discipline ?? 'ALL CLASSES'
}

/** Total championship distance in laps, for display. */
export function championshipLaps(championship: CareerChampionship): number {
  return championship.rounds.reduce((sum, r) => sum + r.laps, 0)
}
