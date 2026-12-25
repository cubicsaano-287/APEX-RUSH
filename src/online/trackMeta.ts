/**
 * Circuit geometry values used by the server-side record validation.
 * Generated from `getTrackData()` in src/game/trackData.ts (760 samples per
 * layout). The matching self-check test compares these values with the live
 * track data, so the two cannot drift apart unnoticed.
 */

export interface TrackMeta {
  id: string
  name: string
  lengthM: number
  count: number
  halfWidth: number
  barrierOffset: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export const TRACK_META: Readonly<Record<string, TrackMeta>> = {
  'high-speed-gp': {
    id: 'high-speed-gp',
    name: 'HIGH-SPEED GP',
    lengthM: 1513.67,
    count: 760,
    halfWidth: 7,
    barrierOffset: 10,
    minX: -204.2,
    maxX: 230,
    minZ: -175.2,
    maxZ: 230.4,
  },
  street: {
    id: 'street',
    name: 'STREET CIRCUIT',
    lengthM: 1071.24,
    count: 760,
    halfWidth: 5,
    barrierOffset: 6.6,
    minX: -233.1,
    maxX: 103.2,
    minZ: -159.2,
    maxZ: 106.3,
  },
  'national-gp': {
    id: 'national-gp',
    name: 'NATIONAL GP',
    lengthM: 1293.21,
    count: 760,
    halfWidth: 6.4,
    barrierOffset: 9.2,
    minX: -214.3,
    maxX: 202.3,
    minZ: -147.8,
    maxZ: 198.1,
  },
  'technical-gp': {
    id: 'technical-gp',
    name: 'TECHNICAL GP',
    lengthM: 904.61,
    count: 760,
    halfWidth: 6.2,
    barrierOffset: 8.9,
    minX: -101.2,
    maxX: 127.1,
    minZ: -95.5,
    maxZ: 124.3,
  },
  endurance: {
    id: 'endurance',
    name: 'ENDURANCE CIRCUIT',
    lengthM: 1803.06,
    count: 760,
    halfWidth: 6.8,
    barrierOffset: 9.7,
    minX: -276.6,
    maxX: 281.1,
    minZ: -230,
    maxZ: 250.4,
  },
}

/** Venue ids (Time Trial circuit ids) and their road layout. */
export const CIRCUIT_LAYOUT: Readonly<Record<string, string>> = {
  coastal: 'high-speed-gp',
  neon: 'street',
  desert: 'national-gp',
  mountain: 'technical-gp',
  tropical: 'endurance',
}
