import { seededRandom } from '../utils'
import type { ClimateFrame } from '../weather/types'
import type { EnvironmentHandle, SceneryContext } from './types'
import {
  buildBoats,
  buildCacti,
  buildCity,
  buildCoastCliffs,
  buildFlowers,
  buildIslands,
  buildLighthouse,
  buildMesas,
  buildPalms,
  buildRidgeBackdrop,
  buildRockField,
  buildScrub,
  buildTrees,
  buildTunnels,
  buildWater,
} from './components'

const SEEDS: Record<string, number> = {
  coastal: 97,
  neon: 211,
  desert: 307,
  mountain: 401,
  tropical: 503,
}

/**
 * Build all theme scenery for an environment on top of the shared circuit.
 * Road, barriers, stands, pit complex and all physics colliders are owned by
 * Track and stay identical for every environment.
 */
export function buildEnvironment(ctx: SceneryContext): EnvironmentHandle {
  const env = ctx.env
  const rng = seededRandom(SEEDS[env.id] ?? 97)
  const updates: Array<(dt: number) => void> = []
  const climateUpdates: Array<(frame: ClimateFrame) => void> = []

  // Water is built first so shoreline props sit correctly against it.
  updates.push(buildWater(ctx))
  buildRidgeBackdrop(ctx)

  switch (env.id) {
    case 'coastal': {
      buildTrees(ctx, rng, {
        conifers: env.scenery.conifers,
        broadleaf: env.scenery.broadleaf,
        bushes: env.scenery.bushes,
        coniferScale: [0.9, 1.7],
        broadleafScale: [0.85, 1.5],
        coniferColor: [0.34, 0.3, 0.1, 0.12, 0.05],
        broadleafColor: [0.24, 0.32, 0.12, 0.16, 0.07],
        warmChance: 0.28,
        warmColor: [0.1, 0.42, 0.08, 0.24, 0.06],
        bushColor: [0.25, 0.3, 0.1, 0.16, 0.07],
        minTrackDist: 17.2,
        bushTrackDist: 13.0,
        range: 150,
        coastMargin: 12,
      })
      buildRockField(ctx, rng, {
        count: env.scenery.rocks,
        minTrackDist: 23,
        range: 135,
        size: [0.7, 2.3],
        colors: [0x767a70, 0x8a887a, 0x656b66],
        groves: true,
      })
      buildCoastCliffs(ctx, rng)
      buildIslands(ctx, rng)
      buildBoats(ctx, rng)
      buildLighthouse(ctx, rng)
      break
    }
    case 'neon': {
      const city = buildCity(ctx, rng)
      updates.push(city.update)
      climateUpdates.push(city.applyClimate)
      break
    }
    case 'desert': {
      buildCacti(ctx, rng)
      buildScrub(ctx, rng)
      buildRockField(ctx, rng, {
        count: env.scenery.rocks,
        minTrackDist: 19,
        range: 145,
        size: [0.9, 3.3],
        colors: [0xa9603c, 0xb96f45, 0x955435, 0xc88254],
        groves: true,
      })
      buildMesas(ctx, rng)
      break
    }
    case 'mountain': {
      buildTrees(ctx, rng, {
        conifers: env.scenery.conifers,
        broadleaf: env.scenery.broadleaf,
        bushes: env.scenery.bushes,
        coniferScale: [1.05, 2.15],
        broadleafScale: [0.8, 1.35],
        coniferColor: [0.36, 0.28, 0.1, 0.085, 0.045],
        broadleafColor: [0.28, 0.3, 0.1, 0.13, 0.06],
        warmChance: 0.18,
        warmColor: [0.08, 0.42, 0.06, 0.22, 0.06],
        bushColor: [0.3, 0.28, 0.1, 0.11, 0.05],
        minTrackDist: 17.2,
        bushTrackDist: 13.0,
        range: 155,
      })
      buildRockField(ctx, rng, {
        count: env.scenery.rocks,
        minTrackDist: 18.6,
        range: 145,
        size: [0.9, 4.2],
        heightScale: 1.0,
        colors: [0x757a7c, 0x898b88, 0x62686c, 0x9b988f, 0x6f7476],
        groves: true,
      })
      buildTunnels(ctx)
      break
    }
    case 'tropical': {
      buildTrees(ctx, rng, {
        conifers: 0,
        broadleaf: env.scenery.broadleaf,
        bushes: env.scenery.bushes,
        coniferScale: [1, 1],
        broadleafScale: [0.95, 1.75],
        coniferColor: [0.34, 0.3, 0.1, 0.12, 0.05],
        broadleafColor: [0.27, 0.38, 0.16, 0.16, 0.09],
        warmChance: 0.04,
        warmColor: [0.14, 0.4, 0.08, 0.25, 0.05],
        bushColor: [0.29, 0.36, 0.16, 0.15, 0.08],
        minTrackDist: 17.0,
        bushTrackDist: 12.9,
        range: 150,
      })
      buildPalms(ctx, rng)
      buildFlowers(ctx, rng)
      buildRockField(ctx, rng, {
        count: env.scenery.rocks,
        minTrackDist: 24,
        range: 125,
        size: [0.7, 1.9],
        colors: [0x6b7463, 0x7b806c, 0x596557],
        groves: true,
      })
      buildCoastCliffs(ctx, rng)
      buildIslands(ctx, rng)
      buildBoats(ctx, rng)
      break
    }
  }

  return {
    update(dt: number): void {
      for (const fn of updates) fn(dt)
    },
    applyClimate(frame: ClimateFrame): void {
      for (const fn of climateUpdates) fn(frame)
    },
  }
}
