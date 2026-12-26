import type { CareerRaceType } from './types'

/**
 * Short race-type label. Pure and dependency-free so the main menu (initial
 * bundle) does not need to load the full career catalogue for one label.
 */
export function raceTypeLabel(type: CareerRaceType): string {
  switch (type) {
    case 'sprint':
      return 'SPRINT'
    case 'feature':
      return 'FEATURE'
    case 'endurance':
      return 'ENDURANCE'
    default:
      return String(type).toUpperCase()
  }
}
