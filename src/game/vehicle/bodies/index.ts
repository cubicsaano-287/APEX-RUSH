import type { BodyKind } from '../models'
import type { BodyContext } from './types'
import { buildApexFw, buildApexGp, buildVortexFw } from './f1'
import { buildTalonGt } from './talonGt'
import { buildAureliaRs } from './gt3'
import { buildSovereignS } from './gtS'
import { buildKestrel07 } from './kestrel07'
import { buildKestrelEnduro } from './kestrelEnduro'
import { buildSovereign24 } from './lmh'
import { buildTalonR } from './lmp'
import { buildVesperGt } from './vesperGt'

/** Body builder registry: one entry for every model in the garage. */
const BUILDERS: Record<BodyKind, (ctx: BodyContext) => void> = {
  kestrel: buildKestrel07,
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
  BUILDERS[kind](ctx)
}
