import type { BodyKind } from '../models'
import type { BodyContext } from './types'
import { buildApexFw, buildApexGp, buildVortexFw } from './openWheel'
import { buildAureliaRs, buildKestrelEnduro, buildSovereignS, buildTalonGt, buildVesperGt } from './gt'
import { buildSovereign24, buildTalonR } from './prototype'

/** Body builders for every model except the original Kestrel 07 (built by CarModel). */
const BUILDERS: Partial<Record<BodyKind, (ctx: BodyContext) => void>> = {
  kestrelEnduro: buildKestrelEnduro,
  vesperGt: buildVesperGt,
  talonGt: buildTalonGt,
  aureliaRs: buildAureliaRs,
  sovereignS: buildSovereignS,
  talonR: buildTalonR,
  sovereign24: buildSovereign24,
  vortexFw: buildVortexFw,
  apexFw: buildApexFw,
  apexGp: buildApexGp,
}

export function buildVehicleBody(kind: BodyKind, ctx: BodyContext): void {
  const builder = BUILDERS[kind]
  if (!builder) throw new Error(`No body builder for ${kind}`)
  builder(ctx)
}
