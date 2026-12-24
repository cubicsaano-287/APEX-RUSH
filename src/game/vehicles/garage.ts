import { formatNumber, getSave, levelInfo, persistSave } from '../menu/save'
import {
  DEFAULT_VEHICLE_ID,
  PAINT_OPTIONS,
  VEHICLE_DEFINITIONS,
  WHEEL_OPTIONS,
  getPaintOption,
  getVehicleDefinition,
  getWheelOption,
  isPaintHex,
  isVehicleId,
  isWheelId,
  requireVehicleDefinition,
} from './definitions'
import {
  MAX_UPGRADE_LEVEL,
  UPGRADE_CATEGORIES,
  applyUpgrades,
  emptyUpgradeLevels,
  getUpgradeHighlights,
  getUpgradeLevelCost,
  isUpgradeCategoryId,
  normalizeUpgradeLevels,
  type UpgradeCategoryConfig,
  type UpgradeHighlight,
} from './upgrades'
import type {
  EffectiveVehicleTuning,
  UpgradeCategoryId,
  VehicleDefinition,
  VehicleLook,
  VehicleUpgradeLevels,
  WheelStyleId,
} from './types'
import { evaluateCareerRequirement } from '../career/requirements'

export type VehicleFilter = 'all' | 'owned' | 'available' | 'locked'

export type VehicleOwnershipStatus =
  | 'active'
  | 'owned'
  | 'available'
  | 'insufficient'
  | 'locked-level'
  | 'locked-championship'
  | 'development'

export interface RequirementLine {
  label: string
  detail: string
  met: boolean
}

export interface VehicleStatusInfo {
  status: VehicleOwnershipStatus
  owned: boolean
  active: boolean
  canPurchase: boolean
  canSelect: boolean
  canCustomise: boolean
  price: number
  shortfall: number
  statusLabel: string
  actionLabel: string
  actionTone: 'active' | 'select' | 'buy' | 'warn' | 'locked' | 'dev'
  requirements: RequirementLine[]
  /** Feedback message used by the UI and by failed purchase attempts. */
  message: string
}

export interface GarageCounts {
  all: number
  owned: number
  available: number
  locked: number
}

export interface GarageResult {
  ok: boolean
  message: string
}

export interface UpgradeOffer {
  id: UpgradeCategoryId
  name: string
  description: string
  perLevel: string
  currentLevel: number
  maxLevel: number
  /** Next level number, or null when the category is already at max level. */
  nextLevel: number | null
  nextCost: number | null
  canPurchase: boolean
  shortfall: number
  costLabel: string
  actionLabel: string
  actionTone: 'buy' | 'warn' | 'active' | 'locked'
  hint: string
  /** Stat changes for the next level, computed from real tuning data. */
  highlights: UpgradeHighlight[]
}

/** Id of the vehicle currently selected for driving. */
export function getSelectedVehicleId(): string {
  const save = getSave()
  const id = save.garage.selectedVehicleId
  if (isVehicleId(id) && save.garage.ownedVehicles.includes(id)) return id
  return DEFAULT_VEHICLE_ID
}

export function getSelectedVehicle(): VehicleDefinition {
  return requireVehicleDefinition(getSelectedVehicleId())
}

export function isVehicleOwned(id: string): boolean {
  return getSave().garage.ownedVehicles.includes(id)
}

/** Saved paint for a vehicle, or its factory paint when none is saved. */
export function getVehiclePaint(id: string = getSelectedVehicleId()): number {
  const def = getVehicleDefinition(id)
  if (!def) return getDefineFallbackPaint()
  const override = getSave().garage.paintByVehicle[id]
  return isPaintHex(override) && getPaintOption(override) ? override : def.defaultPaint
}

function getDefineFallbackPaint(): number {
  return requireVehicleDefinition(DEFAULT_VEHICLE_ID).defaultPaint
}

/** Saved wheel style for a vehicle, or its factory wheels when none is saved. */
export function getVehicleWheels(id: string = getSelectedVehicleId()): WheelStyleId {
  const def = getVehicleDefinition(id) ?? requireVehicleDefinition(DEFAULT_VEHICLE_ID)
  const override = getSave().garage.wheelsByVehicle[id]
  return isWheelId(override) ? override : def.defaultWheels
}

/** Complete visual look for the showroom and the player car. */
export function getVehicleLook(id: string = getSelectedVehicleId()): VehicleLook {
  const def = getVehicleDefinition(id) ?? requireVehicleDefinition(DEFAULT_VEHICLE_ID)
  return {
    id: def.id,
    name: def.name,
    number: def.number,
    paint: getVehiclePaint(def.id),
    wheels: getVehicleWheels(def.id),
  }
}

/**
 * Work out ownership, unlock state, requirements and the available action for
 * one vehicle. This is the single source of truth for UI and purchases.
 */
export function getVehicleStatus(id: string): VehicleStatusInfo {
  const save = getSave()
  const def = requireVehicleDefinition(id)
  const credits = save.profile.credits
  const level = levelInfo(save.profile.xp).level
  const owned = save.garage.ownedVehicles.includes(id)
  const active = owned && save.garage.selectedVehicleId === id
  const dev = def.unlock.development === true
  const minLevel = def.unlock.minLevel ?? 1
  const levelMet = level >= minLevel
  const price = def.unlock.price
  const creditMet = credits >= price
  const shortfall = Math.max(0, price - credits)
  const championship = def.unlock.championship
  const championshipStatus = championship ? evaluateCareerRequirement(save.career, championship) : null

  const requirements: RequirementLine[] = []

  if (owned) {
    requirements.push({
      label: 'Owned',
      detail: active ? 'Active vehicle on the grid' : 'In your garage',
      met: true,
    })
    return {
      status: active ? 'active' : 'owned',
      owned: true,
      active,
      canPurchase: false,
      canSelect: !active,
      canCustomise: true,
      price,
      shortfall: 0,
      statusLabel: active ? 'ACTIVE' : 'OWNED',
      actionLabel: active ? 'ACTIVE VEHICLE' : 'SELECT VEHICLE',
      actionTone: active ? 'active' : 'select',
      requirements,
      message: active ? 'THIS IS YOUR ACTIVE VEHICLE' : 'SELECTED VEHICLE',
    }
  }

  if (dev) {
    requirements.push({
      label: 'Model release',
      detail: '3D model and setup are in development',
      met: false,
    })
    return {
      status: 'development',
      owned: false,
      active: false,
      canPurchase: false,
      canSelect: false,
      canCustomise: false,
      price,
      shortfall: 0,
      statusLabel: 'IN DEVELOPMENT',
      actionLabel: 'IN DEVELOPMENT',
      actionTone: 'dev',
      requirements,
      message: 'MODEL IN DEVELOPMENT — NOT FOR SALE YET',
    }
  }

  requirements.push({
    label: `Buy for ${formatNumber(price)} CR`,
    detail: creditMet ? `Balance ${formatNumber(credits)} CR` : `Need ${formatNumber(shortfall)} more CR`,
    met: creditMet,
  })
  if (def.unlock.minLevel !== undefined) {
    requirements.push({
      label: `Reach Driver Level ${minLevel}`,
      detail: levelMet ? `Level ${level} reached` : `Level ${level} now`,
      met: levelMet,
    })
  }
  if (championship && championshipStatus) {
    requirements.push({
      label: championship,
      detail: championshipStatus.met ? championshipStatus.detail : `Career Mode: ${championshipStatus.detail}`,
      met: championshipStatus.met,
    })
  }

  if (championship && championshipStatus && !championshipStatus.met) {
    return {
      status: 'locked-championship',
      owned: false,
      active: false,
      canPurchase: false,
      canSelect: false,
      canCustomise: false,
      price,
      shortfall,
      statusLabel: 'LOCKED',
      actionLabel: 'LOCKED',
      actionTone: 'locked',
      requirements,
      message: `LOCKED — ${championship.toUpperCase()}: ${championshipStatus.detail.toUpperCase()}`,
    }
  }
  if (!levelMet) {
    return {
      status: 'locked-level',
      owned: false,
      active: false,
      canPurchase: false,
      canSelect: false,
      canCustomise: false,
      price,
      shortfall,
      statusLabel: 'LOCKED',
      actionLabel: 'LOCKED',
      actionTone: 'locked',
      requirements,
      message: `LOCKED — REACH DRIVER LEVEL ${minLevel}`,
    }
  }
  if (!creditMet) {
    return {
      status: 'insufficient',
      owned: false,
      active: false,
      canPurchase: false,
      canSelect: false,
      canCustomise: false,
      price,
      shortfall,
      statusLabel: 'NEED CREDITS',
      actionLabel: `NEED ${formatNumber(shortfall)} MORE CR`,
      actionTone: 'warn',
      requirements,
      message: `NOT ENOUGH CREDITS — NEED ${formatNumber(shortfall)} MORE CR`,
    }
  }
  return {
    status: 'available',
    owned: false,
    active: false,
    canPurchase: true,
    canSelect: false,
    canCustomise: false,
    price,
    shortfall: 0,
    statusLabel: 'FOR SALE',
    actionLabel: `BUY — ${formatNumber(price)} CR`,
    actionTone: 'buy',
    requirements,
    message: '',
  }
}

/** Buy a vehicle with credits, add it to the garage and select it. */
export function purchaseVehicle(id: string): GarageResult {
  const def = getVehicleDefinition(id)
  if (!def) return { ok: false, message: 'VEHICLE NOT FOUND' }
  const save = getSave()
  const status = getVehicleStatus(id)
  if (status.owned) return { ok: false, message: 'VEHICLE ALREADY OWNED' }
  if (status.status === 'development') {
    return { ok: false, message: 'MODEL IN DEVELOPMENT — NOT FOR SALE YET' }
  }
  if (status.status === 'locked-championship' || status.status === 'locked-level') {
    return { ok: false, message: status.message }
  }
  if (status.status === 'insufficient') {
    return { ok: false, message: `NOT ENOUGH CREDITS — NEED ${formatNumber(status.shortfall)} MORE CR` }
  }
  if (status.status !== 'available') {
    return { ok: false, message: 'VEHICLE IS NOT AVAILABLE' }
  }
  save.profile.credits -= def.unlock.price
  if (!save.garage.ownedVehicles.includes(id)) save.garage.ownedVehicles.push(id)
  save.garage.selectedVehicleId = id
  persistSave()
  return {
    ok: true,
    message: `PURCHASED ${def.name} — ${formatNumber(def.unlock.price)} CR SPENT`,
  }
}

/** Select an owned vehicle for the next drive. */
export function selectVehicle(id: string): GarageResult {
  const def = getVehicleDefinition(id)
  if (!def) return { ok: false, message: 'VEHICLE NOT FOUND' }
  const save = getSave()
  if (!save.garage.ownedVehicles.includes(id)) {
    return { ok: false, message: 'VEHICLE IS NOT OWNED' }
  }
  if (save.garage.selectedVehicleId === id) {
    return { ok: true, message: `${def.name} IS ALREADY ACTIVE` }
  }
  save.garage.selectedVehicleId = id
  persistSave()
  return { ok: true, message: `SELECTED — ${def.name}` }
}

/** Save a paint for an owned vehicle. */
export function setVehiclePaint(id: string, hex: number): GarageResult {
  const def = getVehicleDefinition(id)
  if (!def) return { ok: false, message: 'VEHICLE NOT FOUND' }
  if (!isVehicleOwned(id)) return { ok: false, message: 'PURCHASE THIS VEHICLE TO CUSTOMISE IT' }
  const paint = getPaintOption(hex)
  if (!paint) return { ok: false, message: 'PAINT NOT AVAILABLE' }
  getSave().garage.paintByVehicle[id] = hex
  persistSave()
  return { ok: true, message: `PAINT SET — ${paint.name}` }
}

/** Save a wheel style for an owned vehicle. */
export function setVehicleWheels(id: string, wheelId: string): GarageResult {
  const def = getVehicleDefinition(id)
  if (!def) return { ok: false, message: 'VEHICLE NOT FOUND' }
  if (!isVehicleOwned(id)) return { ok: false, message: 'PURCHASE THIS VEHICLE TO CUSTOMISE IT' }
  if (!isWheelId(wheelId)) return { ok: false, message: 'WHEELS NOT AVAILABLE' }
  getSave().garage.wheelsByVehicle[id] = wheelId
  persistSave()
  return { ok: true, message: `WHEELS SET — ${getWheelOption(wheelId).name}` }
}

/** Installed upgrade levels for a vehicle. Missing or bad data becomes 0. */
export function getUpgradeLevels(id: string = getSelectedVehicleId()): VehicleUpgradeLevels {
  const def = getVehicleDefinition(id)
  if (!def) return emptyUpgradeLevels()
  return normalizeUpgradeLevels(getSave().garage.upgradesByVehicle[def.id])
}

/** Resolve base vehicle tuning plus installed upgrades for physics and stats. */
export function getEffectiveVehicleTuning(id: string = getSelectedVehicleId()): EffectiveVehicleTuning {
  const def = getVehicleDefinition(id) ?? requireVehicleDefinition(DEFAULT_VEHICLE_ID)
  if (!isVehicleOwned(def.id)) return applyUpgrades(def.physics, emptyUpgradeLevels())
  return applyUpgrades(def.physics, getUpgradeLevels(def.id))
}

/** Upgrade cards for one vehicle: levels, prices, next-level gains and state. */
export function getUpgradeOffers(id: string): UpgradeOffer[] {
  const save = getSave()
  const def = requireVehicleDefinition(id)
  const owned = save.garage.ownedVehicles.includes(def.id)
  const levels = owned ? getUpgradeLevels(def.id) : emptyUpgradeLevels()
  const credits = save.profile.credits
  const baseTuning = applyUpgrades(def.physics, levels)

  return UPGRADE_CATEGORIES.map((category: UpgradeCategoryConfig): UpgradeOffer => {
    const currentLevel = levels[category.id]
    const hasNext = currentLevel < MAX_UPGRADE_LEVEL
    const nextLevel = hasNext ? currentLevel + 1 : null
    const nextCost = hasNext ? getUpgradeLevelCost(category.id, currentLevel + 1, def.tier) : null
    const nextTuning = nextLevel !== null ? applyUpgrades(def.physics, { ...levels, [category.id]: nextLevel }) : null
    const highlights = nextTuning ? getUpgradeHighlights(category.id, baseTuning, nextTuning) : []
    const shortfall = nextCost !== null ? Math.max(0, nextCost - credits) : 0

    let canPurchase = false
    let costLabel = 'MAX'
    let actionLabel = 'MAX LEVEL REACHED'
    let actionTone: UpgradeOffer['actionTone'] = 'active'
    let hint = hasNext ? '' : 'All levels are installed for this vehicle.'

    if (!owned) {
      costLabel = nextCost !== null ? `${formatNumber(nextCost)} CR` : 'MAX'
      actionLabel = 'PURCHASE VEHICLE FIRST'
      actionTone = 'locked'
      hint = 'Buy this vehicle to install upgrades.'
    } else if (hasNext && nextCost !== null) {
      if (credits >= nextCost) {
        canPurchase = true
        costLabel = `${formatNumber(nextCost)} CR`
        actionLabel = `UPGRADE TO LEVEL ${nextLevel} — ${formatNumber(nextCost)} CR`
        actionTone = 'buy'
        hint = ''
      } else {
        costLabel = `NEED ${formatNumber(shortfall)} CR`
        actionLabel = `NEED ${formatNumber(shortfall)} MORE CR`
        actionTone = 'warn'
        hint = `You have ${formatNumber(credits)} CR. Level ${nextLevel} costs ${formatNumber(nextCost)} CR.`
      }
    }

    return {
      id: category.id,
      name: category.name,
      description: category.description,
      perLevel: category.perLevel,
      currentLevel,
      maxLevel: MAX_UPGRADE_LEVEL,
      nextLevel,
      nextCost,
      canPurchase,
      shortfall,
      costLabel,
      actionLabel,
      actionTone,
      hint,
      highlights,
    }
  })
}

/** Buy the next level of one upgrade for an owned vehicle. */
export function purchaseUpgrade(vehicleId: string, categoryId: string): GarageResult {
  const def = getVehicleDefinition(vehicleId)
  if (!def) return { ok: false, message: 'VEHICLE NOT FOUND' }
  const category = UPGRADE_CATEGORIES.find((c) => c.id === categoryId)
  if (!category || !isUpgradeCategoryId(categoryId)) return { ok: false, message: 'UPGRADE NOT FOUND' }
  const save = getSave()
  if (!save.garage.ownedVehicles.includes(def.id)) {
    return { ok: false, message: 'PURCHASE THIS VEHICLE TO UPGRADE IT' }
  }
  const levels = getUpgradeLevels(def.id)
  const currentLevel = levels[category.id]
  if (currentLevel >= MAX_UPGRADE_LEVEL) {
    return { ok: false, message: `ALREADY AT MAXIMUM LEVEL — ${category.name}` }
  }
  const nextLevel = currentLevel + 1
  const cost = getUpgradeLevelCost(category.id, nextLevel, def.tier)
  if (save.profile.credits < cost) {
    return { ok: false, message: `NOT ENOUGH CREDITS — NEED ${formatNumber(cost - save.profile.credits)} MORE CR` }
  }
  save.profile.credits -= cost
  const bucket = save.garage.upgradesByVehicle[def.id] ?? {}
  bucket[category.id] = nextLevel
  save.garage.upgradesByVehicle[def.id] = bucket
  persistSave()
  return {
    ok: true,
    message: `UPGRADED ${def.name} — ${category.name} LEVEL ${nextLevel} · ${formatNumber(cost)} CR SPENT`,
  }
}

/** Vehicles that match a browser filter, in catalogue order. */
export function getFilteredVehicles(filter: VehicleFilter): VehicleDefinition[] {
  return VEHICLE_DEFINITIONS.filter((def) => {
    if (filter === 'all') return true
    const status = getVehicleStatus(def.id)
    if (filter === 'owned') return status.owned
    if (filter === 'available') return status.status === 'available' || status.status === 'insufficient'
    return !status.owned && !(status.status === 'available' || status.status === 'insufficient')
  })
}

export function getGarageCounts(): GarageCounts {
  let owned = 0
  let available = 0
  let locked = 0
  for (const def of VEHICLE_DEFINITIONS) {
    const status = getVehicleStatus(def.id)
    if (status.owned) owned++
    else if (status.status === 'available' || status.status === 'insufficient') available++
    else locked++
  }
  return { all: VEHICLE_DEFINITIONS.length, owned, available, locked }
}

export { PAINT_OPTIONS, WHEEL_OPTIONS, VEHICLE_DEFINITIONS, DEFAULT_VEHICLE_ID }
export { computeVehicleStats, statRawTexts } from './stats'
export type { UpgradeCategoryId } from './types'
export type { UpgradeHighlight } from './upgrades'
