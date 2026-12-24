import type { TrackData } from '../trackData'
import type { EnvironmentConfig } from './types'

/** Tunnel portal sites shared by the mountain scenery and the rain shelter test. */
export const TUNNEL_SITES: ReadonlyArray<{ idx: number; label: string }> = [
  { idx: 170, label: 'TUNNEL • SECTOR 03' },
  { idx: 565, label: 'TUNNEL • SECTOR 09' },
]

/** Tunnel shell length along the track (metres). */
export const TUNNEL_LENGTH = 16

/** Axis-aligned local space used to test if a point is under a tunnel roof. */
export interface TunnelZone {
  x: number
  z: number
  dirX: number
  dirZ: number
  leftX: number
  leftZ: number
  halfLength: number
  halfWidth: number
  height: number
}

/** Tunnel volumes for one environment. Empty when the venue has no tunnels. */
export function tunnelZonesFor(env: EnvironmentConfig, data: TrackData): TunnelZone[] {
  const count = Math.max(0, Math.min(TUNNEL_SITES.length, env.scenery.tunnels))
  const zones: TunnelZone[] = []
  for (let i = 0; i < count; i++) {
    const idx = TUNNEL_SITES[i].idx
    const p = data.points[idx]
    const l = data.lefts[idx]
    const t = data.tangents[idx]
    zones.push({
      x: p.x,
      z: p.z,
      dirX: t.x,
      dirZ: t.z,
      leftX: l.x,
      leftZ: l.z,
      halfLength: TUNNEL_LENGTH / 2 + 1.0,
      halfWidth: 11.5,
      height: 7.0,
    })
  }
  return zones
}
