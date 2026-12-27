import { AI_PROFILES, CAREER_AI_PROFILE_IDS } from '../aiConfig'
import type { GameLaunch } from '../career/types'
import { aiModelCycleFor } from './models'

/**
 * Garage vehicle ids whose imported models a race needs before it can start:
 * the player's car, every AI rival's car (cycled from the player's own class
 * or tier, exactly as RaceField assigns them) and, in Time Trial, the rival
 * ghost's car when one is selected. Models not in this list keep loading in
 * the background and never hold up a race.
 */
export function requiredVehicleIds(launch: GameLaunch | undefined, selectedVehicleId: string): string[] {
  const ids = new Set<string>()
  ids.add(selectedVehicleId)
  const tt = launch?.timeTrial
  if (tt) {
    ids.add(tt.vehicleId)
    if (tt.ghostEnabled && tt.rival?.vehicleId) ids.add(tt.rival.vehicleId)
    return [...ids]
  }
  // RaceField gives each rival the next car from the cycle for the player's
  // class or tier (k % cycle.length), with AI_PROFILES rivals in Endless Drive
  // and CAREER_AI_PROFILE_IDS rivals in Career Mode.
  const cycle = aiModelCycleFor(selectedVehicleId)
  const rivals = launch?.race ? CAREER_AI_PROFILE_IDS.length : AI_PROFILES.length
  for (let k = 0; k < rivals; k++) ids.add(cycle[k % cycle.length])
  return [...ids]
}
