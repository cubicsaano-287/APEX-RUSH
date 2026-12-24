import * as THREE from 'three'
import { CAR, NITRO } from './config'
import {
  AI_TUNING,
  DEFAULT_AI_DIFFICULTY,
  getAIDifficulty,
  type AIDifficulty,
  type AIProfile,
} from './aiConfig'
import { NitroSystem } from './NitroSystem'
import { RaceLine } from './RaceLine'
import type { Input } from './Input'
import type { TrackData } from './trackData'
import type { Vehicle } from './Vehicle'
import type { EffectiveVehicleTuning } from './vehicles/types'
import { clamp, lerp, smooth } from './utils'

/** Snapshot of another car on track, used for passes, defence and avoidance. */
export interface RivalSnapshot {
  id: string
  isPlayer: boolean
  trackIndex: number
  /** Signed lateral offset from the centerline (positive = left). */
  lateral: number
  forwardSpeed: number
  /** Unwrapped race distance (m), including completed laps. */
  progress: number
}

export type AIDriveMode = 'countdown' | 'race' | 'overtake' | 'defend' | 'avoid' | 'reverse' | 'recover'

interface Controls {
  throttle: number
  brake: number
  steer: number
  handbrake: boolean
}

interface NearbyCar extends RivalSnapshot {
  /** Physical gap along the track (m), wrapped at the start line. */
  gap: number
  /** Race-progress gap (m), including completed laps. */
  raceGap: number
}

/** Real handling limits of the car an AI is driving, taken from its tuning. */
export interface AIVehicleCapability {
  /** Top speed the car can reach on a straight (m/s). */
  topSpeed: number
  /** Usable dry cornering acceleration of an untuned Kestrel (m/s^2). */
  cornerG: number
  /** Usable dry braking deceleration (m/s^2). */
  brakeDecel: number
  /** Low-speed engine acceleration (m/s^2). */
  accel0: number
  /** Optional steering-ceiling cap (0 = off: tyre grip and the yaw controller set the pace). */
  yawFactor: number
}

/**
 * Measured limits of the base Kestrel with the stock physics. Every other car
 * scales these by its own tuning, so AI pace follows the real vehicle class.
 */
const BASE_LIMITS = {
  cornerG: 21.2,
  brakeDecel: 16.9,
}

/** Resolve the AI-relevant limits from the vehicle's real tuning. */
export function aiCapabilityFor(t: EffectiveVehicleTuning): AIVehicleCapability {
  return {
    topSpeed: CAR.maxSpeed * t.topSpeedMul,
    cornerG: BASE_LIMITS.cornerG * t.gripMul * (0.92 + 0.08 * t.steerMul),
    brakeDecel: BASE_LIMITS.brakeDecel * t.brakeForceMul,
    accel0: (2 * CAR.maxEngineForce * t.engineForceMul * t.driveMul) / Math.max(400, t.massKg),
    yawFactor: 0,
  }
}

/** Deterministic pseudo-random generator so AI mistakes repeat in tests. */
function makeRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const angleWrap = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * AI driver for one Vehicle. It follows the circuit's minimum-curvature racing
 * line with pure-pursuit steering, brakes for corners from a speed profile
 * built from the car's real tuning and the driver's difficulty/personality,
 * and shifts its line to pass, defend or avoid other cars. The vehicle physics
 * are unchanged; this class only produces throttle, brake and steering inputs.
 */
export class AIDriver {
  readonly vehicle: Vehicle
  readonly profile: AIProfile
  readonly difficulty: AIDifficulty
  readonly capability: AIVehicleCapability
  readonly nitro: NitroSystem
  speedProfile: Float32Array

  mode: AIDriveMode = 'countdown'
  overtaking = false
  defending = false
  lateral = 0
  lateralError = 0
  targetLateral = 0
  targetSpeed = 0
  gapAhead = Infinity
  recovered = false

  // Effective driver behaviour after difficulty, personality and weather.
  private cornerFactor: number
  private brakeFactor: number
  private topFactor: number
  private exitSkill: number
  private aggression: number
  private defendSkill: number
  private risk: number
  private smoothness: number
  private nitroSkill: number
  private consistency: number
  private mistakeRate: number
  private wetAdapt: number
  private launchSkill: number

  private readonly controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }
  private readonly raceLine: RaceLine
  private trafficOffset = 0
  private passSide = 0
  private passTimer = 0
  private passTargetId = ''
  private readonly lookBase: number
  private readonly lookPerSpeed: number
  private readonly steerGain: number
  private launchTimer = 0
  private launchLateral = 0
  private launchSet = false
  private reverseTimer = 0
  private reverseSteer = 0
  private reverseAttempts = 0
  private stuckTimer = 0
  private lastSteer = 0
  private lastThrottle = 0
  private nitroCooldown = 0
  private readonly pacePhase: number
  private clock = 0
  private nitroWasActive = false
  private wetGripLoss = 0
  private wetBuiltLoss = 0
  /** Remaining time of a small pace mistake (early lift / wide exit). */
  private mistakeTimer = 0
  private mistakeCooldown = 4
  private mistakeLift = 0
  private readonly rand: () => number
  private readonly target = new THREE.Vector3()

  constructor(
    vehicle: Vehicle,
    profile: AIProfile,
    raceLine: RaceLine,
    difficultyId: string = DEFAULT_AI_DIFFICULTY,
  ) {
    this.vehicle = vehicle
    this.profile = profile
    this.raceLine = raceLine
    const difficulty = getAIDifficulty(difficultyId)
    this.difficulty = difficulty
    this.capability = aiCapabilityFor(vehicle.tuning)
    // Endless Drive uses the selected difficulty. Career races carry their own
    // balance overlay (tier based) that replaces the difficulty baselines.
    const c = profile.career
    const baseCorner = c ? c.corner : difficulty.corner
    const baseBrake = c ? c.brake : difficulty.brake
    const baseTop = c ? c.top : difficulty.top
    const baseExit = c ? c.exit : difficulty.exit
    const baseAttack = c ? c.attack : difficulty.attack
    const baseDefence = c ? c.defence : difficulty.defence
    const baseConsistency = c ? c.consistency : difficulty.consistency
    const baseMistakes = c ? c.mistakes : difficulty.mistakes
    this.cornerFactor = clamp(baseCorner * profile.cornerBias, 0.4, 1.0)
    this.brakeFactor = clamp(baseBrake * profile.brakeBias, 0.4, 1.0)
    this.topFactor = clamp(baseTop * profile.topBias, 0.5, 1.0)
    this.exitSkill = clamp(baseExit, 0.3, 1)
    this.aggression = clamp(baseAttack * profile.aggression, 0, 1)
    this.defendSkill = clamp(baseDefence * profile.defend, 0, 1)
    this.risk = clamp(profile.risk * (0.65 + 0.35 * baseAttack), 0, 1)
    this.smoothness = clamp(profile.smoothness, 0.2, 1)
    this.nitroSkill = c ? clamp(profile.nitroSkill * c.nitro, 0, 1) : profile.nitroSkill
    this.consistency = clamp(baseConsistency * profile.consistency, 0, 1)
    this.mistakeRate = baseMistakes * (0.75 + 0.5 * (1 - this.smoothness))
    this.wetAdapt = difficulty.wetAdapt
    this.launchSkill = difficulty.launch
    // Smooth drivers look further ahead and steer less sharply (precise, calm
    // inputs); busier drivers react later and use more lock.
    // Long look-ahead cuts corners, so it is only safe where there is run-off
    // between the white line and the barrier. Tight street walls keep a short look.
    const runOffScale = clamp((raceLine.barrierExtra - 0.5) / 2.2, 0.5, 1)
    this.lookBase = Math.max(9, difficulty.look * runOffScale) * (0.94 + 0.1 * this.smoothness)
    this.lookPerSpeed = AI_TUNING.lookPerSpeed
    this.steerGain = AI_TUNING.steerGain * (1.12 - 0.14 * this.smoothness)
    this.nitro = new NitroSystem(vehicle.tuning.nitroCapacityMul, vehicle.tuning.nitroRegenMul)
    this.speedProfile = raceLine.buildSpeedProfile(1, 1, 1)
    this.rebuildSpeedProfile()
    this.pacePhase = [...profile.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) * 0.37
    this.rand = makeRandom([...profile.id].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7))
  }

  /** Rebuild the target-speed curve from the car limits, driver and weather. */
  private rebuildSpeedProfile(): void {
    const cap = this.capability
    const wet = clamp(this.wetGripLoss, 0, 0.35)
    const wetAdapt = this.wetAdapt
    // In rain the driver uses less grip and brakes earlier. Lower wetAdapt
    // means the driver over-estimates the grip left and has to catch slides.
    const cornerWet = 1 - clamp(wet * 1.32 * wetAdapt, 0, 0.5)
    const brakeWet = 1 - clamp(wet * 0.9 * wetAdapt, 0, 0.45)
    const topWet = 1 - clamp(wet * 0.22, 0, 0.08)
    const cornerG = cap.cornerG * this.cornerFactor * cornerWet
    const brake = cap.brakeDecel * this.brakeFactor * brakeWet
    const top = cap.topSpeed * this.topFactor * topWet
    this.speedProfile = this.raceLine.buildSpeedProfile(
      cornerG,
      brake,
      top,
      1,
      cap.yawFactor,
      CAR.maxSpeed,
      CAR.maxYawRateLow,
      CAR.maxYawRateHigh,
    )
    this.wetBuiltLoss = wet
  }

  /** Clear transient driving and traffic states. */
  resetState(): void {
    this.trafficOffset = 0
    this.passSide = 0
    this.passTimer = 0
    this.passTargetId = ''
    this.reverseTimer = 0
    this.reverseSteer = 0
    this.reverseAttempts = 0
    this.stuckTimer = 0
    this.lastSteer = 0
    this.nitro.cancel()
    this.nitroCooldown = 0
    this.nitroWasActive = false
    this.overtaking = false
    this.defending = false
    this.mode = 'race'
    this.recovered = false
    this.mistakeTimer = 0
  }

  consumeRecovered(): boolean {
    if (!this.recovered) return false
    this.recovered = false
    return true
  }

  private speedAt(sample: number): number {
    const n = this.speedProfile.length
    const i = Math.floor(sample)
    const f = sample - i
    return this.speedProfile[((i % n) + n) % n] * (1 - f) + this.speedProfile[(((i + 1) % n) + n) % n] * f
  }

  private applyControls(dt: number, frozen: boolean): void {
    this.vehicle.step(dt, this.controls as unknown as Input, frozen, frozen ? 0 : this.nitro.power, frozen ? 0 : this.wetGripLoss)
  }

  private beginReverse(): void {
    this.reverseAttempts++
    this.reverseTimer = 0.85
    // Back out with opposite lock to straighten the car away from a barrier.
    this.reverseSteer = -clamp(this.lastSteer, -0.8, 0.8)
    this.stuckTimer = 0
    this.trafficOffset = 0
    this.passSide = 0
    this.passTimer = 0
    this.passTargetId = ''
    this.overtaking = false
    this.defending = false
    this.mode = 'reverse'
  }

  /** One fixed physics step (call before world.step). */
  step(
    dt: number,
    data: TrackData,
    raceLine: RaceLine,
    rivals: RivalSnapshot[],
    myProgress: number,
    frozen: boolean,
    gripLoss = 0,
  ): void {
    this.wetGripLoss = gripLoss
    if (Math.abs(gripLoss - this.wetBuiltLoss) > 0.025) this.rebuildSpeedProfile()
    const v = this.vehicle
    const c = this.controls
    c.handbrake = false

    if (frozen) {
      c.throttle = 0
      c.brake = 1
      c.steer = 0
      this.nitro.cancel()
      this.nitroCooldown = 0
      this.nitroWasActive = false
      this.mode = 'countdown'
      this.overtaking = false
      this.defending = false
      this.trafficOffset = 0
      this.passSide = 0
      this.passTimer = 0
      this.passTargetId = ''
      this.launchTimer = 0
      this.launchSet = false
      this.reverseTimer = 0
      this.stuckTimer = 0
      this.reverseAttempts = 0
      this.lastSteer = 0
      this.lastThrottle = 0
      this.mistakeTimer = 0
      this.applyControls(dt, true)
      return
    }

    this.clock += dt
    const speed = Math.max(0, v.forwardSpeed)
    const idx = v.trackIndex
    const stepM = raceLine.step
    const p = data.points[idx]
    const t = data.tangents[idx]
    const l = data.lefts[idx]
    const dx0 = v.position.x - p.x
    const dz0 = v.position.z - p.z
    const along = dx0 * t.x + dz0 * t.z
    const sIdx = idx + clamp(along / stepM, -0.6, 0.6)
    const myLat = dx0 * l.x + dz0 * l.z
    this.lateral = myLat
    if (!this.launchSet) {
      this.launchLateral = myLat
      this.launchSet = true
    }
    if (this.launchTimer < 10) this.launchTimer += dt
    // Weaker drivers hold the grid lane a little longer and get going slower.
    const launchHold = AI_TUNING.launchHoldTime * (1.45 - 0.45 * this.launchSkill)
    const launching = this.launchTimer < launchHold

    const ratio = clamp(speed / CAR.maxSpeed, 0, 1)
    const yawBase = Math.max(0.25, lerp(CAR.yawRateLow, CAR.yawRateHigh, ratio))
    const wet = clamp(this.wetGripLoss, 0, 0.35)
    // Usable road width. The line leaves a safety margin to the road edge;
    // passes may use the remaining width up to a safe distance from barriers.
    const maxLat = Math.max(1.4, Math.min(raceLine.limit + 0.4, data.halfWidth - AI_TUNING.maxLatMargin))

    if (this.passTimer > 0) this.passTimer = Math.max(0, this.passTimer - dt)

    // Stuck detection and short reverse recovery.
    if (Math.abs(v.forwardSpeed) < 1.0) this.stuckTimer += dt
    else {
      this.stuckTimer = 0
      if (speed > 4) this.reverseAttempts = 0
    }

    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt
      c.throttle = 0
      c.brake = 1
      c.steer = this.reverseSteer
      this.nitro.cancel()
      this.nitroWasActive = false
      this.mode = 'reverse'
      this.overtaking = false
      this.defending = false
      this.lastSteer = this.reverseSteer
      this.applyControls(dt, false)
      return
    }
    if (this.stuckTimer > 0.95) {
      if (this.reverseAttempts >= 2 || this.stuckTimer > 3.0) {
        v.recover(data)
        this.resetState()
        this.recovered = true
        this.mode = 'recover'
        c.throttle = 0
        c.brake = 1
        c.steer = 0
        this.applyControls(dt, true)
        return
      }
      this.beginReverse()
      c.throttle = 0
      c.brake = 1
      c.steer = this.reverseSteer
      this.lastSteer = this.reverseSteer
      this.applyControls(dt, false)
      return
    }

    // ------------------------------------------------------------------ traffic
    // Shorten the look-ahead in tight corners so the car turns in earlier and
    // holds the line on narrow circuits, while keeping a long view on straights.
    const cornerTight = clamp(
      Math.max(Math.abs(raceLine.curvatureAt(sIdx + 10 / stepM)), Math.abs(raceLine.curvatureAt(sIdx))) * 26,
      0,
      1,
    )
    let closeTraffic = false
    for (const r of rivals) {
      let localGap = data.distances[r.trackIndex] - data.distances[idx]
      if (localGap > data.totalLength * 0.5) localGap -= data.totalLength
      else if (localGap < -data.totalLength * 0.5) localGap += data.totalLength
      if (localGap > -5 && localGap < 12) {
        closeTraffic = true
        break
      }
    }
    const lookDist =
      clamp(this.lookBase + speed * this.lookPerSpeed, AI_TUNING.lookMin, AI_TUNING.lookMax) *
      (1 - AI_TUNING.cornerLookCut * cornerTight) *
      (closeTraffic ? 1 - AI_TUNING.trafficLookCut : 1)
    const lookIdx = sIdx + lookDist / stepM
    const baseLineHere = raceLine.offsetAt(sIdx)
    const baseLineLook = clamp(raceLine.offsetAt(lookIdx), -maxLat, maxLat)

    const nearby: NearbyCar[] = []
    for (const r of rivals) {
      const raceGap = r.progress - myProgress
      let localGap = data.distances[r.trackIndex] - data.distances[idx]
      if (localGap > data.totalLength * 0.5) localGap -= data.totalLength
      else if (localGap < -data.totalLength * 0.5) localGap += data.totalLength
      if (localGap > -6.5 && localGap < 125.0) nearby.push({ ...r, gap: localGap, raceGap })
    }
    nearby.sort((a, b) => a.gap - b.gap)
    const raceLead = nearby.find((r) => r.gap > 0.3)
    this.gapAhead = raceLead ? raceLead.gap : Infinity

    let speedCap = Infinity
    let targetExtra: number | null = null
    let overtakeNow = false
    let defendNow = false
    let avoidNow = false
    const launchHoldLat = clamp(
      this.launchLateral + Math.sign(this.launchLateral || 1) * AI_TUNING.launchOffset,
      -maxLat,
      maxLat,
    )
    const laneClear = AI_TUNING.lateralClearance + 0.15
    // Wet roads make drivers more careful with overtakes and defending.
    const attackNow = clamp(this.aggression * (1 - wet * 1.5), 0, 1)
    const defendNowSkill = clamp(this.defendSkill * (1 - wet * 0.6), 0, 1)

    // Find the nearest car ahead that conflicts with our lane. Only one lead is
    // handled at a time: pass it if there is room, otherwise follow behind it.
    let blockLead: NearbyCar | null = null
    if (!launching) {
      const planLat = clamp(baseLineLook + this.trafficOffset, -maxLat, maxLat)
      for (const r of nearby) {
        if (r.gap <= 0.3) continue
        const closeNow = Math.abs(myLat - r.lateral) < laneClear && r.gap < 8.0
        const planConflict =
          Math.abs(planLat - r.lateral) < laneClear || Math.abs(baseLineLook - r.lateral) < laneClear
        if (planConflict || closeNow) {
          blockLead = r
          break
        }
      }
    }

    if (blockLead) {
      const leadCar = blockLead
      const closing = speed - leadCar.forwardSpeed
      const isSlow = leadCar.forwardSpeed < 2.0
      const closingPos = Math.max(0, closing)
      // Less willing drivers wait longer before pulling out to pass.
      const closingNeed = Math.max(0.6, this.profile.overtakeClosing * (1.25 - 0.5 * attackNow))
      // Risk-takers start planning passes from further back and commit to tighter gaps.
      const rangeNow = this.profile.overtakeRange * (0.75 + 0.35 * attackNow) + this.risk * 8
      const slowHorizon = Math.min(122, 24 + (closingPos * closingPos) / (2 * this.capability.brakeDecel * 0.7))
      const mustPass = isSlow
        ? leadCar.gap < slowHorizon
        : (closing > closingNeed && leadCar.gap < rangeNow + closingPos * 0.8) ||
          (leadCar.gap < 7 && closing > 0.3)

      if (mustPass) {
        const sep = Math.max(this.profile.passGap + 0.12 - 0.14 * this.risk, 2.45)
        const kAhead = raceLine.curvatureAt(sIdx + 20 / stepM)
        const myOffset = myLat - leadCar.lateral
        const sameSide = Math.abs(myOffset) > 0.8 ? Math.sign(myOffset) : 0
        let bestSide = 0
        let bestScore = Infinity
        for (const side of [-1, 1] as const) {
          const lat = clamp(leadCar.lateral + side * sep, -maxLat + 0.05, maxLat - 0.05)
          if (Math.abs(lat - leadCar.lateral) < 2.2) continue
          // Do not cut across a stopped car's lane at the last moment.
          if (isSlow && sameSide !== 0 && side !== sameSide && leadCar.gap < 42) continue
          let blocked = false
          for (const other of nearby) {
            if (other.id === leadCar.id) continue
            const alongsideUs = Math.abs(other.gap) < 4.2
            const nearLead = Math.abs(other.gap - leadCar.gap) < 4.2
            // A slower or stopped car further ahead in the chosen lane would be
            // hit before the pass finishes, so treat that side as blocked too.
            const aheadHazard =
              other.gap > leadCar.gap &&
              other.gap < leadCar.gap + 60 &&
              other.forwardSpeed < speed - 1.0
            if (!alongsideUs && !nearLead && !aheadHazard) continue
            if (Math.abs(other.lateral - lat) < AI_TUNING.lateralClearance) {
              blocked = true
              break
            }
          }
          if (blocked) continue
          let score = Math.abs(lat - baseLineLook) * 0.25 + Math.abs(lat - myLat) * 0.5
          if (this.passTargetId === leadCar.id && this.passSide === side) score -= 0.7
          if (isSlow && sameSide !== 0 && side === sameSide) score -= 0.6
          // Aggressive drivers prefer the inside when a corner is coming.
          if (attackNow > 0.6 && Math.abs(kAhead) > 0.008 && side === Math.sign(kAhead)) {
            score -= 0.35
          }
          if (score < bestScore) {
            bestScore = score
            bestSide = side
          }
        }
        if (bestSide !== 0) {
          const passLat = clamp(leadCar.lateral + bestSide * sep, -maxLat + 0.05, maxLat - 0.05)
          targetExtra = passLat - baseLineLook
          overtakeNow = true
          this.passTargetId = leadCar.id
          this.passSide = bestSide
          this.passTimer = Math.max(this.passTimer, AI_TUNING.passCommitTime * 0.6)
        } else {
          this.passSide = 0
        }
      } else {
        this.passSide = 0
      }
      if (!overtakeNow) {
        this.passTargetId = leadCar.id
        // Keep a normal following gap; better drivers sit closer before a pass.
        const holdGap = 32 + 22 * attackNow
        if (leadCar.gap < holdGap) {
          // No room to pass: stay in the lead car's lane behind it instead of
          // cutting back to the racing line through slower traffic ahead.
          targetExtra = clamp(leadCar.lateral, -maxLat, maxLat) - baseLineLook
        }
      }
    } else {
      this.passTargetId = ''
      this.passSide = 0
    }
    if (this.passTimer <= 0 && !overtakeNow) this.passSide = 0

    // Longitudinal safety: never close faster than we can still stop before
    // hitting a car that overlaps our lane. Check both where we are and where
    // the planned line is heading, so a late lane change cannot cause a hit.
    const plannedLatForSafety =
      launching && targetExtra === null
        ? launchHoldLat
        : clamp(baseLineLook + this.trafficOffset + (targetExtra ?? 0), -maxLat, maxLat)
    for (const r of nearby) {
      if (r.gap <= 0.2) continue
      const latDiffNow = Math.abs(myLat - r.lateral)
      const latDiffPlan = Math.abs(plannedLatForSafety - r.lateral)
      const passingThis = overtakeNow && this.passTargetId === r.id
      const clearance = passingThis ? AI_TUNING.lateralClearance * 0.92 : AI_TUNING.lateralClearance + 0.05
      // Already physically clear and staying clear: no need to slow.
      const currentlyClear = latDiffNow >= AI_TUNING.lateralClearance * 0.9
      if (currentlyClear && latDiffPlan >= clearance) continue
      const closing = Math.max(0, speed - r.forwardSpeed)
      const minGap = 4.2
      const room = Math.max(0, r.gap - minGap)
      const brakeCap = this.capability.brakeDecel * this.brakeFactor
      let cap = r.forwardSpeed + Math.sqrt(2 * brakeCap * AI_TUNING.followBrakeFactor * room)
      if (passingThis && r.gap > 5.5) cap = Math.max(cap, r.forwardSpeed + 4.8)
      else if (!passingThis) {
        const follow = this.profile.followGap - 0.8 * attackNow
        const margin = follow + closing * 0.32
        if (r.gap < margin) cap = Math.min(cap, r.forwardSpeed - (margin - r.gap) * 1.1)
      }
      if (r.gap < 4.2) cap = Math.min(cap, Math.max(0, r.forwardSpeed - (4.2 - r.gap) * 5.5))
      speedCap = Math.min(speedCap, cap)
    }

    // Cars alongside or nearly alongside: steer away if the planned line would
    // crowd them. This applies during overtakes too. If the outside car is
    // pinned against the edge of the track, it yields by lifting off instead.
    let yieldNow = false
    const plannedLatBeforeAvoid = plannedLatForSafety
    let closestAlongside: NearbyCar | null = null
    for (const r of nearby) {
      if (Math.abs(r.gap) >= 4.8) continue
      const planClose = Math.abs(plannedLatBeforeAvoid - r.lateral) < AI_TUNING.lateralClearance + 0.25
      const actualDanger = Math.abs(myLat - r.lateral) < AI_TUNING.lateralClearance + 0.05 && Math.abs(r.gap) < 3.6
      if (!planClose && !actualDanger) continue
      if (!closestAlongside || Math.abs(r.gap) < Math.abs(closestAlongside.gap)) closestAlongside = r
    }
    if (closestAlongside) {
      const r = closestAlongside
      if (Math.abs(plannedLatBeforeAvoid - r.lateral) < AI_TUNING.lateralClearance + 0.25) {
        const latDiff = myLat - r.lateral
        // If two cars are level, the one behind yields and the one ahead holds.
        const side = Math.abs(latDiff) > 0.08 ? Math.sign(latDiff) : r.gap > 0 ? -1 : 1
        const sepLat = clamp(r.lateral + side * 2.6, -maxLat + 0.05, maxLat - 0.05)
        if (Math.abs(sepLat - r.lateral) >= 2.15) {
          targetExtra = sepLat - baseLineLook
          avoidNow = true
        } else {
          // No room to move away: yield and let the other car go.
          const iAmBehind = r.gap > 0.6 || (Math.abs(r.gap) <= 0.6 && this.profile.id > r.id)
          if (iAmBehind) {
            yieldNow = true
            avoidNow = true
            overtakeNow = false
            targetExtra = clamp(myLat - baseLineLook, -6, 6)
            speedCap = Math.min(speedCap, Math.max(0, r.forwardSpeed - 2.8))
          }
        }
      }
    }

    // Defend: when a car is close behind, cover the inside of the next corner.
    if (!launching && !blockLead && !overtakeNow && !avoidNow && !yieldNow && defendNowSkill > 0.05) {
      let challenger: NearbyCar | null = null
      for (const r of nearby) {
        const gapBehind = -r.gap
        if (gapBehind < 0.8 || gapBehind > 20) continue
        // Do not fight a car that is a lap ahead or a lap down.
        if (Math.abs(r.raceGap) > 40) continue
        const closing = r.forwardSpeed - speed
        if (closing > 0.25 || gapBehind < 7 + 3 * defendNowSkill) {
          if (!challenger || gapBehind < -challenger.gap) challenger = r
        }
      }
      if (challenger) {
        const kAhead = raceLine.curvatureAt(sIdx + 22 / stepM)
        if (Math.abs(kAhead) > 0.006) {
          const inside = Math.sign(kAhead)
          const shift = clamp(inside * defendNowSkill * 1.5, -1.8, 1.8)
          const wantedLat = clamp(baseLineHere + shift, -maxLat + 0.05, maxLat - 0.05)
          const blocked = nearby.some(
            (r) =>
              Math.abs(r.progress - myProgress) < 4.6 &&
              Math.sign(r.lateral - myLat) === inside &&
              Math.abs(r.lateral - wantedLat) < AI_TUNING.lateralClearance,
          )
          const clearOfLine = Math.abs(this.trafficOffset) < 1.6
          if (!blocked && clearOfLine) {
            targetExtra = wantedLat - baseLineLook
            defendNow = true
          }
        }
      }
    }

    if (this.passTimer <= 0) this.passSide = 0

    if (launching && !avoidNow && !yieldNow) {
      // Hold the grid lane briefly off the line instead of cutting straight
      // to the racing line through cars that are still alongside.
      targetExtra = launchHoldLat - baseLineLook
      overtakeNow = false
      defendNow = false
      this.passTargetId = ''
      this.passSide = 0
      this.passTimer = 0
    }

    const desiredExtra = targetExtra === null ? 0 : clamp(targetExtra, -6, 6)
    if (launching && !avoidNow && !yieldNow) {
      // Snap to the launch lane immediately so the car does not drift toward
      // the centerline before the sideways offset has built up.
      this.trafficOffset = desiredExtra
    } else {
      const trafficRate = overtakeNow || avoidNow ? AI_TUNING.trafficMoveRate : AI_TUNING.trafficReturnRate
      this.trafficOffset += (desiredExtra - this.trafficOffset) * smooth(trafficRate, dt)
    }

    const targetLat = clamp(baseLineLook + this.trafficOffset, -maxLat, maxLat)
    this.targetLateral = targetLat
    this.lateralError = myLat - clamp(baseLineHere, -maxLat, maxLat)
    this.overtaking = overtakeNow
    this.defending = defendNow && !overtakeNow
    this.mode = overtakeNow ? 'overtake' : defendNow ? 'defend' : avoidNow ? 'avoid' : 'race'

    // ---------------------------------------------------------------- steering
    // Pure pursuit to the racing line (plus any traffic offset) with a yaw-rate
    // gain matched to this car's steering response.
    const target = raceLine.pointAtOffset(lookIdx, targetLat, this.target)
    const tx = target.x - v.position.x
    const tz = target.z - v.position.z
    const lookActual = Math.max(Math.hypot(tx, tz), 3)
    const desiredYaw = Math.atan2(tx, tz)
    const err = angleWrap(desiredYaw - v.yawAngle)
    let steer = clamp(
      (2 * Math.max(speed, 2) * Math.sin(err) * this.steerGain) / (lookActual * yawBase),
      -1,
      1,
    )
    if (Math.abs(myLat) > data.halfWidth - AI_TUNING.guardMargin) {
      // Barrier guard: if pushed wide, add a direct steer back toward the road.
      const inward = angleWrap(Math.atan2(t.x, t.z) - v.yawAngle + (myLat > 0 ? 0.22 : -0.22))
      steer = clamp(steer + inward * 1.5, -1, 1)
    }
    // Smoothness shapes how quickly the steering input changes.
    const steerRate = 26 - 16 * this.smoothness
    this.lastSteer += (steer - this.lastSteer) * smooth(steerRate, dt)
    steer = this.lastSteer

    // ---------------------------------------------------------- speed control
    // Mistake scheduler: focused drivers almost never make one; weaker drivers
    // occasionally lift early or run a corner a little wide.
    if (this.mistakeTimer > 0) {
      this.mistakeTimer = Math.max(0, this.mistakeTimer - dt)
    } else if (!launching) {
      this.mistakeCooldown -= dt
      if (this.mistakeCooldown <= 0) {
        const perSecond = this.mistakeRate / 60
        this.mistakeCooldown = perSecond > 0 ? clamp(-Math.log(Math.max(1e-6, this.rand())) / perSecond, 6, 90) : 9999
        if (this.rand() < 0.85) {
          this.mistakeTimer = 0.5 + this.rand() * 0.8
          this.mistakeLift = 0.82 + this.rand() * 0.1
        }
      }
    } else {
      this.mistakeCooldown = 3 + this.rand() * 4
    }

    let targetSpeed = this.speedAt(sIdx)
    // Small pace wave for less consistent drivers (never below 91% of target).
    if (this.consistency < 0.999) {
      const wave = 0.5 + 0.5 * Math.sin(this.clock * 0.37 + this.pacePhase)
      targetSpeed *= 1 - (1 - this.consistency) * 0.16 * wave
    }
    if (this.mistakeTimer > 0) targetSpeed *= this.mistakeLift
    // Wet road: the profile already lowers grip and braking; lift a touch more
    // so the throttle never asks for more than the rear tyres can give.
    const safeAbsSpeed = Math.min(targetSpeed, speedCap)
    targetSpeed = isFinite(safeAbsSpeed) ? Math.max(0, safeAbsSpeed) : targetSpeed
    // Outside the white line: ease off to regain grip and steer back on track.
    if (Math.abs(myLat) > data.halfWidth - AI_TUNING.edgeSoft) targetSpeed *= 0.85
    if (Math.abs(myLat) > data.halfWidth + AI_TUNING.edgeHard) targetSpeed *= 0.7

    // Nitro: boost on a clear straight while there is speed room under any
    // traffic cap. The profile still limits corner and traffic speeds.
    this.nitroCooldown = Math.max(0, this.nitroCooldown - dt)
    const nitroCurv = AI_TUNING.nitroMaxCurv
    const straightAhead = Math.abs(raceLine.curvatureAt(sIdx + Math.max(14, speed * AI_TUNING.nitroLookTime) / stepM)) < nitroCurv
    const straightHere = Math.abs(raceLine.curvatureAt(sIdx + AI_TUNING.nitroLookNear / stepM)) < nitroCurv && straightAhead
    const fastEnough = speed > AI_TUNING.nitroMinSpeed && targetSpeed >= this.capability.topSpeed * this.topFactor * AI_TUNING.nitroTopFrac
    const openRoad = !avoidNow && !yieldNow && !launching && speedCap > speed + 2.5
    const wantsNitro =
      this.nitroSkill > 0.05 &&
      openRoad &&
      straightHere &&
      fastEnough &&
      speed < targetSpeed - 0.3 &&
      this.nitroCooldown <= 0 &&
      this.vehicle.forwardSpeed > 0
    const nitroNow = this.nitro.update(dt, wantsNitro)
    if (this.nitroWasActive && !nitroNow) {
      this.nitroCooldown = (NITRO.aiCooldownMin + (1 - this.nitroSkill) * NITRO.aiCooldownRange) * AI_TUNING.nitroCooldownMul
    }
    this.nitroWasActive = nitroNow
    // Nitro adds top-speed headroom: let the car run to the boosted limit on a
    // straight instead of braking back to the non-boosted target.
    if (this.nitro.power > 0.02 && straightHere && openRoad) {
      targetSpeed += NITRO.speedBonus * v.tuning.nitroMul * (0.55 + 0.45 * this.nitroSkill) * this.nitro.power
    }
    this.targetSpeed = targetSpeed

    const error = targetSpeed - speed
    if (error < -0.22) {
      // Over the target: brake smoothly but firmly enough to make the apex.
      c.throttle = 0
      c.brake = clamp(-error * 0.55 + 0.12, 0.12, 1)
    } else if (error > 0.03) {
      // Under the target: feed the throttle in. Smooth drivers roll on, weaker
      // drivers hesitate a little out of slow corners.
      let throttle = clamp(0.42 + error * 1.05, 0.42, 1)
      if (speed < 14) throttle *= 0.72 + 0.28 * this.exitSkill
      if (wet > 0.05 && Math.abs(steer) > 0.35 && speed < 28) throttle *= 1 - wet * 1.6
      // Traction guard: ease off if the rear steps out under power.
      if (v.drifting && Math.abs(v.slipAngle) > 0.16) throttle *= 0.5
      c.throttle = throttle
      c.brake = 0
    } else {
      c.throttle = clamp(0.25 + error * 1.4, 0.1, 0.6)
      c.brake = 0
    }
    const throttleRate = 14 + 14 * this.smoothness
    this.lastThrottle += (c.throttle - this.lastThrottle) * smooth(throttleRate, dt)
    c.throttle = this.lastThrottle
    c.steer = steer
    c.handbrake = false
    this.applyControls(dt, false)
  }
}
