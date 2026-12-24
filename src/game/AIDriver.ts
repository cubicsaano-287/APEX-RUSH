import * as THREE from 'three'
import { CAR, NITRO } from './config'
import { AI_TUNING, type AIProfile } from './aiConfig'
import { NitroSystem } from './NitroSystem'
import { RaceLine } from './RaceLine'
import type { Input } from './Input'
import type { TrackData } from './trackData'
import type { Vehicle } from './Vehicle'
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

const angleWrap = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * AI driver for one Vehicle. It follows the precomputed racing line with pure
 * pursuit steering, brakes for corners from its speed profile, and shifts its
 * line to pass, defend or avoid other cars. The vehicle physics are unchanged;
 * this class only produces throttle, brake and steering inputs.
 */
export class AIDriver {
  readonly vehicle: Vehicle
  readonly profile: AIProfile
  readonly speedProfile: Float32Array
  readonly nitro = new NitroSystem()

  mode: AIDriveMode = 'countdown'
  overtaking = false
  defending = false
  lateral = 0
  lateralError = 0
  targetLateral = 0
  targetSpeed = 0
  gapAhead = Infinity
  recovered = false

  private readonly controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }
  private trafficOffset = 0
  private passSide = 0
  private passTimer = 0
  private passTargetId = ''
  private launchTimer = 0
  private launchLateral = 0
  private launchSet = false
  private reverseTimer = 0
  private reverseSteer = 0
  private reverseAttempts = 0
  private stuckTimer = 0
  private lastSteer = 0
  private nitroCooldown = 0
  private readonly consistency: number
  private readonly pacePhase: number
  private clock = 0
  private nitroWasActive = false
  private wetGripLoss = 0
  private readonly target = new THREE.Vector3()

  constructor(vehicle: Vehicle, profile: AIProfile, raceLine: RaceLine) {
    this.vehicle = vehicle
    this.profile = profile
    this.speedProfile = raceLine.buildSpeedProfile(profile.lateralG, profile.brakeDecel, profile.topSpeed, profile.lineScale)
    // Career Mode can set a consistency value. Endless Drive leaves it unset (1 = steady).
    this.consistency = profile.consistency ?? 1
    this.pacePhase = [...profile.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) * 0.37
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
    const launching = this.launchTimer < AI_TUNING.launchHoldTime

    const ratio = clamp(speed / CAR.maxSpeed, 0, 1)
    const yawBase = Math.max(0.25, lerp(CAR.yawRateLow, CAR.yawRateHigh, ratio))
    const profile = this.profile
    const maxLat = AI_TUNING.maxLateral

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
    if (this.stuckTimer > 1.1) {
      if (this.reverseAttempts >= 2 || this.stuckTimer > 3.2) {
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
    const lookDist = clamp(AI_TUNING.lookBase + speed * AI_TUNING.lookPerSpeed, AI_TUNING.lookMin, AI_TUNING.lookMax)
    const lookIdx = sIdx + lookDist / stepM
    const lineScale = profile.lineScale
    const baseLineHere = raceLine.offsetAt(sIdx) * lineScale
    const baseLineLook = clamp(raceLine.offsetAt(lookIdx) * lineScale, -maxLat, maxLat)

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
    const laneClear = AI_TUNING.lateralClearance + 0.25

    // Find the nearest car ahead that conflicts with our lane. Only one lead is
    // handled at a time: pass it if there is room, otherwise follow behind it.
    let blockLead: NearbyCar | null = null
    if (!launching) {
      const planLat = clamp(baseLineLook + this.trafficOffset, -maxLat, maxLat)
      for (const r of nearby) {
        if (r.gap <= 0.3) continue
        const closeNow = Math.abs(myLat - r.lateral) < laneClear && r.gap < 9.0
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
      const slowHorizon = Math.min(122, 24 + (closingPos * closingPos) / (2 * profile.brakeDecel * 0.8))
      const mustPass = isSlow
        ? leadCar.gap < slowHorizon
        : (closing > Math.max(0.8, profile.overtakeClosing) &&
            leadCar.gap < profile.overtakeRange + closingPos * 0.8) ||
          (leadCar.gap < 7 && closing > 0.3)

      if (mustPass) {
        const sep = Math.max(profile.passGap + 0.15, 2.65)
        const kAhead = raceLine.curvatureAt(sIdx + 18 / stepM)
        const myOffset = myLat - leadCar.lateral
        const sameSide = Math.abs(myOffset) > 0.8 ? Math.sign(myOffset) : 0
        let bestSide = 0
        let bestScore = Infinity
        for (const side of [-1, 1] as const) {
          const lat = clamp(leadCar.lateral + side * sep, -maxLat + 0.1, maxLat - 0.1)
          if (Math.abs(lat - leadCar.lateral) < 2.35) continue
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
              other.gap < leadCar.gap + 65 &&
              other.forwardSpeed < speed - 1.0
            if (!alongsideUs && !nearLead && !aheadHazard) continue
            if (Math.abs(other.lateral - lat) < AI_TUNING.lateralClearance + 0.25) {
              blocked = true
              break
            }
          }
          if (blocked) continue
          let score = Math.abs(lat - baseLineLook) * 0.25 + Math.abs(lat - myLat) * 0.5
          if (this.passTargetId === leadCar.id && this.passSide === side) score -= 0.7
          if (isSlow && sameSide !== 0 && side === sameSide) score -= 0.6
          if (profile.aggression > 0.6 && Math.abs(kAhead) > 0.01 && side === Math.sign(kAhead)) {
            score -= 0.35
          }
          if (score < bestScore) {
            bestScore = score
            bestSide = side
          }
        }
        if (bestSide !== 0) {
          const passLat = clamp(leadCar.lateral + bestSide * sep, -maxLat + 0.1, maxLat - 0.1)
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
        if (leadCar.gap < 40) {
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
      const minGap = 5.0
      const room = Math.max(0, r.gap - minGap)
      let cap = r.forwardSpeed + Math.sqrt(2 * profile.brakeDecel * 0.65 * room)
      if (passingThis && r.gap > 6.0) cap = Math.max(cap, r.forwardSpeed + 4.6)
      else if (!passingThis) {
        const margin = profile.followGap + closing * 0.45
        if (r.gap < margin) cap = Math.min(cap, r.forwardSpeed - (margin - r.gap) * 0.8)
      }
      if (r.gap < 4.8) cap = Math.min(cap, Math.max(0, r.forwardSpeed - (4.8 - r.gap) * 5.0))
      speedCap = Math.min(speedCap, cap)
    }

    // Cars alongside or nearly alongside: steer away if the planned line would
    // crowd them. This applies during overtakes too. If the outside car is
    // pinned against the edge of the track, it yields by lifting off instead.
    let yieldNow = false
    const plannedLatBeforeAvoid = plannedLatForSafety
    let closestAlongside: NearbyCar | null = null
    for (const r of nearby) {
      if (Math.abs(r.gap) >= 5.0) continue
      const planClose = Math.abs(plannedLatBeforeAvoid - r.lateral) < AI_TUNING.lateralClearance + 0.3
      const actualDanger = Math.abs(myLat - r.lateral) < AI_TUNING.lateralClearance + 0.1 && Math.abs(r.gap) < 3.6
      if (!planClose && !actualDanger) continue
      if (!closestAlongside || Math.abs(r.gap) < Math.abs(closestAlongside.gap)) closestAlongside = r
    }
    if (closestAlongside) {
      const r = closestAlongside
      if (Math.abs(plannedLatBeforeAvoid - r.lateral) < AI_TUNING.lateralClearance + 0.3) {
        const latDiff = myLat - r.lateral
        // If two cars are level, the one behind yields and the one ahead holds.
        const side = Math.abs(latDiff) > 0.08 ? Math.sign(latDiff) : r.gap > 0 ? -1 : 1
        const sepLat = clamp(r.lateral + side * 2.65, -maxLat + 0.1, maxLat - 0.1)
        if (Math.abs(sepLat - r.lateral) >= 2.2) {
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
    if (!launching && !blockLead && !overtakeNow && !avoidNow && !yieldNow && profile.defend > 0) {
      let challenger: NearbyCar | null = null
      for (const r of nearby) {
        const gapBehind = -r.gap
        if (gapBehind < 0.8 || gapBehind > 18) continue
        // Do not fight a car that is a lap ahead or a lap down.
        if (Math.abs(r.raceGap) > 40) continue
        const closing = r.forwardSpeed - speed
        if (closing > 0.25 || gapBehind < 7) {
          if (!challenger || gapBehind < -challenger.gap) challenger = r
        }
      }
      if (challenger) {
        const kAhead = raceLine.curvatureAt(sIdx + 18 / stepM)
        if (Math.abs(kAhead) > 0.008) {
          const inside = Math.sign(kAhead)
          const shift = clamp(inside * profile.defend * 1.15, -1.2, 1.2)
          const wantedLat = clamp(baseLineHere + shift, -maxLat + 0.1, maxLat - 0.1)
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
    // Pure pursuit to the racing line (plus any traffic offset) with an exact
    // yaw-rate gain for this car's steering response.
    const target = raceLine.pointAtOffset(lookIdx, targetLat, this.target)
    const tx = target.x - v.position.x
    const tz = target.z - v.position.z
    const lookActual = Math.max(Math.hypot(tx, tz), 3)
    const desiredYaw = Math.atan2(tx, tz)
    const err = angleWrap(desiredYaw - v.yawAngle)
    let steer = clamp((2 * Math.max(speed, 2) * Math.sin(err) * 1.3) / (lookActual * yawBase), -1, 1)
    if (Math.abs(myLat) > 4.8) {
      // Barrier guard: if pushed wide, add a direct steer back toward the road.
      const inward = angleWrap(Math.atan2(t.x, t.z) - v.yawAngle + (myLat > 0 ? 0.22 : -0.22))
      steer = clamp(steer + inward * 1.2, -1, 1)
    }

    // ---------------------------------------------------------- speed control
    const baseTarget = this.speedAt(sIdx)
    const safeAbsSpeed = Math.min(baseTarget, speedCap)
    let targetSpeed = isFinite(safeAbsSpeed) ? Math.max(0, safeAbsSpeed) : baseTarget
    if (Math.abs(myLat) > maxLat - 0.05) targetSpeed *= 0.88
    // Lower consistency adds a slow, driver-specific pace drift (never below 91% of target).
    if (this.consistency < 0.999) {
      const wave = 0.5 + 0.5 * Math.sin(this.clock * 0.43 + this.pacePhase)
      targetSpeed *= 1 - (1 - this.consistency) * 0.1 * wave
    }
    // Wet road: ease off slightly so the lower grip stays tidy and controllable.
    targetSpeed *= 1 - clamp(this.wetGripLoss * 0.7, 0, 0.2)

    // Nitro: boost on a clear straight while still accelerating toward the
    // profile speed. The profile still sets the target speed, so corner braking
    // points and traffic safety stay unchanged. Skill sets how often and how
    // early the driver spends the boost.
    this.nitroCooldown = Math.max(0, this.nitroCooldown - dt)
    const skill = profile.nitroSkill
    const clearAhead = Math.abs(raceLine.curvatureAt(sIdx + Math.max(12, speed * 0.8) / stepM)) < 0.008
    const onStraight = Math.abs(raceLine.curvatureAt(sIdx + 8 / stepM)) < 0.008 && clearAhead
    const fastEnough = targetSpeed >= profile.topSpeed * (0.9 - skill * 0.18)
    // Boost only when there is safe speed room under the traffic cap. The cap
    // still limits the target speed, so nitro shortens the time to reach it.
    const openRoad = !avoidNow && !yieldNow && !launching && speedCap > speed + 2
    const wantsNitro =
      skill > 0 &&
      openRoad &&
      onStraight &&
      fastEnough &&
      speed > 10 &&
      speed < targetSpeed - 0.35 &&
      this.nitroCooldown <= 0
    const nitroNow = this.nitro.update(dt, wantsNitro)
    if (this.nitroWasActive && !nitroNow) {
      this.nitroCooldown = NITRO.aiCooldownMin + (1 - skill) * NITRO.aiCooldownRange
    }
    this.nitroWasActive = nitroNow
    this.targetSpeed = targetSpeed

    if (speed > targetSpeed + 0.8) {
      c.throttle = 0
      c.brake = clamp((speed - targetSpeed) * 0.25, 0.15, 1)
    } else if (speed < targetSpeed - 0.15) {
      c.throttle = clamp(0.4 + (targetSpeed - speed) * 0.5, 0.4, 1)
      c.brake = 0
    } else {
      c.throttle = 0
      c.brake = 0
    }
    c.steer = steer
    c.handbrake = false
    this.lastSteer = steer
    this.applyControls(dt, false)
  }
}
