import { AI_PROFILES, type AIProfile } from '../aiConfig'
import { clamp } from '../utils'
import { RIVAL_NAME } from './catalog'
import type { CareerAIDifficulty } from './types'

/**
 * Derive career AI profiles from the existing four personalities. The base
 * profiles and the AIDriver code are unchanged; career tuning scales pace,
 * cornering, braking, aggression, defence, nitro use and consistency, and
 * gives each rival their championship driver name.
 */
export function buildCareerAIProfiles(ai: CareerAIDifficulty): AIProfile[] {
  return AI_PROFILES.map((base) => ({
    ...base,
    name: RIVAL_NAME[base.id] ?? base.name,
    topSpeed: base.topSpeed * ai.pace,
    lateralG: base.lateralG * ai.grip,
    brakeDecel: base.brakeDecel * ai.brake,
    overtakeRange: base.overtakeRange * (0.9 + 0.15 * ai.aggression),
    overtakeClosing: base.overtakeClosing * (1.15 - 0.3 * ai.aggression),
    defend: clamp(base.defend * ai.defend, 0, 1),
    aggression: clamp(base.aggression * ai.aggression, 0, 1),
    nitroSkill: clamp(base.nitroSkill * ai.nitro, 0, 1),
    consistency: clamp(ai.consistency, 0, 1),
  }))
}
