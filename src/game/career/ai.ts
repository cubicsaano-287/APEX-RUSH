import { AI_PROFILES, CAREER_AI_PROFILE_IDS, type AIProfile } from '../aiConfig'
import { clamp } from '../utils'
import { RIVAL_NAME } from './catalog'
import type { CareerAIDifficulty } from './types'

/**
 * Build the four Career Mode rivals from the shared personalities. The
 * championship AI values are fractions of each car's real handling limits;
 * they are passed as a `career` overlay so AIDriver replaces its Endless Drive
 * difficulty baseline with the tier balance, keeps the personality traits
 * (brake/corner bias, aggression, defence, risk, smoothness) and gives each
 * rival their championship driver name.
 */
export function buildCareerAIProfiles(ai: CareerAIDifficulty): AIProfile[] {
  return AI_PROFILES.filter((p) => CAREER_AI_PROFILE_IDS.includes(p.id)).map((base) => ({
    ...base,
    name: RIVAL_NAME[base.id] ?? base.name,
    career: {
      corner: clamp(ai.grip, 0.4, 1),
      brake: clamp(ai.brake, 0.4, 1),
      top: clamp(ai.pace, 0.5, 1),
      exit: clamp(0.72 + 0.26 * ai.consistency, 0.6, 1),
      attack: clamp(ai.aggression, 0, 1),
      defence: clamp(ai.defend, 0, 1),
      nitro: clamp(ai.nitro, 0, 1),
      consistency: clamp(ai.consistency, 0, 1),
      // Steady drivers make very few pace mistakes; rookies make a few per race.
      mistakes: clamp((1 - ai.consistency) * 1.8, 0.05, 1.5),
    },
  }))
}
