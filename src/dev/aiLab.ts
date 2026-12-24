// @ts-nocheck
// Temporary AI test harness. Delete before commit.
import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d'
import { TrackData } from '../game/trackData'
import { RaceLine } from '../game/RaceLine'
import { AIDriver } from '../game/AIDriver'
import { Vehicle } from '../game/Vehicle'
import { AI_PROFILES, AI_TUNING, getAIDifficulty } from '../game/aiConfig'
import { CAR, FIXED_DT } from '../game/config'
import { getVehicleDefinition } from '../game/vehicles/definitions'

function buildWorld(data) {
  const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  physics.timestep = FIXED_DT
  const fixed = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  physics.createCollider(
    RAPIER.ColliderDesc.cuboid(900, 1, 900).setTranslation(0, -1, 0).setFriction(1.0).setRestitution(0),
    fixed,
  )
  const n = data.count
  const off = (i, side) => {
    const k = data.curvature[i]
    let o = data.barrierOffset
    if (side * k > 0.001) o = Math.min(o, Math.max(data.halfWidth + 0.7, 1 / Math.abs(k) - 1.35))
    return side * o
  }
  const p1 = new THREE.Vector3()
  const p2 = new THREE.Vector3()
  for (const side of [1, -1]) {
    for (let i = 0; i < n; i += 4) {
      const j = (i + 4) % n
      data.point(i, off(i, side), 0, p1)
      data.point(j, off(j, side), 0, p2)
      const dx = p2.x - p1.x
      const dz = p2.z - p1.z
      const len = Math.hypot(dx, dz)
      if (len < 0.01) continue
      const yaw = Math.atan2(dx, dz)
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      physics.createCollider(
        RAPIER.ColliderDesc.cuboid(0.28, 1.05, len * 0.5 + 0.14)
          .setTranslation((p1.x + p2.x) * 0.5, 1.05, (p1.z + p2.z) * 0.5)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.12)
          .setRestitution(0.2),
        fixed,
      )
    }
  }
  return physics
}

/**
 * Run one or more AI cars alone on a layout.
 * opts: { layout, difficulty, profileId, vehicleId, seconds, cars, gripLoss, tuning: {corner, brake, top, exit} }
 */
export function run(opts = {}) {
  const layout = opts.layout ?? 'technical-gp'
  const seconds = opts.seconds ?? 150
  const difficultyId = opts.difficulty ?? 'expert'
  const profileId = opts.profileId ?? 'balanced'
  const vehicleId = opts.vehicleId ?? 'kestrel-07'
  const gripLoss = opts.gripLoss ?? 0
  if (opts.ai) Object.assign(AI_TUNING, opts.ai)
  const data = new TrackData(layout)
  const raceLine = opts.line ? new RaceLine(data, opts.line.anchor, opts.line.margin, opts.line.relax, opts.line.iter, opts.line.scale) : new RaceLine(data)
  const physics = buildWorld(data)
  const scene = new THREE.Scene()
  const profile = AI_PROFILES.find((p) => p.id === profileId) ?? AI_PROFILES[0]
  const def = getVehicleDefinition(vehicleId)
  const carCount = opts.cars ?? 1
  const cars = []
  for (let k = 0; k < carCount; k++) {
    const profileK = profileId === 'field' ? AI_PROFILES[k % AI_PROFILES.length] : profile
    const vehicle = new Vehicle(physics, scene, 1, false, false, def?.physics, { vehicleId, lod: 'ai' })
    const startIdx = ((data.count - 5 - k * 5) % data.count + data.count) % data.count
    const side = k % 2 === 0 ? 1 : -1
    const p = data.point(startIdx, side * 2.35, CAR.spawnHeight, new THREE.Vector3())
    vehicle.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true)
    vehicle.position.set(p.x, p.y, p.z)
    vehicle.trackIndex = startIdx
    vehicle.yawAngle = data.yawAt(startIdx)
    const driver = new AIDriver(vehicle, profileK, raceLine, difficultyId)
    if (opts.look !== undefined) driver.lookBase = opts.look
    if (opts.tuning) {
      const t = opts.tuning
      if (t.corner !== undefined) driver.cornerFactor = t.corner
      if (t.brake !== undefined) driver.brakeFactor = t.brake
      if (t.top !== undefined) driver.topFactor = t.top
      if (t.exit !== undefined) driver.exitSkill = t.exit
      driver.rebuildSpeedProfile()
    }
    if (opts.grad) {
      const gr = opts.grad
      const n = raceLine.count
      const sp = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const k = Math.max(Math.abs(raceLine.curvature[i]), 0.0006)
        const t = Math.max(0, Math.min(1, (k - gr.k0) / (gr.k1 - gr.k0)))
        const g = gr.gLow + (gr.gHigh - gr.gLow) * t
        sp[i] = Math.min(gr.top ?? 56, Math.sqrt(g / k))
      }
      for (let pass = 0; pass < 3; pass++) {
        for (let i = n - 1; i >= 0; i--) {
          const nx = sp[(i + 1) % n]
          const lim = Math.sqrt(nx * nx + 2 * (gr.brake ?? 17) * raceLine.segments[i])
          if (sp[i] > lim) sp[i] = lim
        }
      }
      driver.speedProfile = sp
    }
    if (opts.sp) {
      const s = opts.sp
      driver.speedProfile = raceLine.buildSpeedProfile(
        s.g, s.brake, s.top, s.lineScale ?? 1, s.yawFactor ?? 0, CAR.maxSpeed, s.yawLow ?? 0.82, s.yawHigh ?? 0.44, s.curv ?? 0,
      )
      driver._spLocked = true
    }
    cars.push({
      vehicle,
      driver,
      dec: { t: new Float64Array(10), v: new Float64Array(10), tg: new Float64Array(10), n: new Float64Array(10) },
      stat: { n: 0, sumV: 0, minV: 99, maxV: 0, nitroT: 0, slipMax: 0, steerSat: 0, onTrack: 0, targetGap: 0, latMax: 0, latSum: 0, latN: 0, errSum: 0, errN: 0, bins: {}, thrT: 0, brkT: 0, coastT: 0 },
      prevIdx: startIdx,
      crossings: -1,
      lapStart: 0,
      laps: [],
      offTime: 0,
      recovered: 0,
      resync: false,
      progress: data.distances[startIdx] - data.totalLength,
    })
  }
  const snapshots = []
  let raceTime = 0
  const startDelay = 2.5
  const steps = Math.round((seconds + startDelay) / FIXED_DT)
  for (let s = 0; s < steps; s++) {
    const racing = raceTime > 0 || s * FIXED_DT >= startDelay
    if (racing) raceTime += FIXED_DT
    snapshots.length = 0
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k]
      const v = c.vehicle
      const p = data.points[v.trackIndex]
      const l = data.lefts[v.trackIndex]
      const lat = (v.position.x - p.x) * l.x + (v.position.z - p.z) * l.z
      snapshots.push({
        id: 'car' + k,
        isPlayer: false,
        trackIndex: v.trackIndex,
        lateral: lat,
        forwardSpeed: v.forwardSpeed,
        progress: c.progress,
      })
    }
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k]
      const rivals = []
      for (let j = 0; j < cars.length; j++) if (j !== k) rivals.push(snapshots[j])
      c.driver.step(FIXED_DT, data, raceLine, rivals, c.progress, !racing, gripLoss)
    }
    physics.step()
    if (opts.trace && racing) {
      for (let k = 0; k < cars.length; k++) {
        const c0 = cars[k]
        const v0 = c0.vehicle
        if (!c0.trace) c0.trace = []
        if (c0.crossings >= 0) {
          c0.trace.push([+raceTime.toFixed(2), v0.trackIndex, +(raceLine.curvatureAt(v0.trackIndex) * 1000).toFixed(1), +v0.forwardSpeed.toFixed(1), +c0.driver.targetSpeed.toFixed(1), +c0.vehicle.steerAmount.toFixed(2), +(c0.driver.controls.brake).toFixed(2), +(c0.driver.controls.throttle).toFixed(2), +v0.latAccel.toFixed(1), +(c0.driver.lateral).toFixed(1)])
        }
      }
    }
    for (let k = 0; k < cars.length; k++) {
      const c0 = cars[k]
      if (racing && c0.crossings >= 0) {
        if (c0.driver._spLocked && gripLoss === 0) c0.driver.speedProfile = c0.driver._spLockedProfile ?? c0.driver.speedProfile
        const st = c0.stat
        const v0 = c0.vehicle
        st.n++
        st.sumV += Math.max(0, v0.forwardSpeed)
        st.minV = Math.min(st.minV, Math.abs(v0.forwardSpeed))
        st.maxV = Math.max(st.maxV, v0.forwardSpeed)
        if (c0.driver.nitro.power > 0.1) st.nitroT += FIXED_DT
        st.slipMax = Math.max(st.slipMax, Math.abs(v0.slipAngle))
        if (Math.abs(c0.driver.lastSteer) > 0.97) st.steerSat += FIXED_DT
        st.targetGap += c0.driver.targetSpeed - v0.forwardSpeed
        const rawLat = Math.abs(v0.body.angvel().y * v0.forwardSpeed)
        { const pp0 = data.points[v0.trackIndex]; const ll0 = data.lefts[v0.trackIndex]; const la0 = Math.abs((v0.position.x - pp0.x) * ll0.x + (v0.position.z - pp0.z) * ll0.z); st.maxLat = Math.max(st.maxLat ?? 0, la0) }
        st.rawLatMax = Math.max(st.rawLatMax ?? 0, rawLat)
        st.latMax = Math.max(st.latMax, Math.abs(v0.latAccel))
        const kk = Math.abs(raceLine.curvatureAt(v0.trackIndex))
        if (kk > 0.008) { st.latSum += Math.abs(v0.latAccel); st.latN++ }
        const lineOff = raceLine.offsetAt(v0.trackIndex)
        const pp = data.points[v0.trackIndex]
        const ll = data.lefts[v0.trackIndex]
        const latNow = (v0.position.x - pp.x) * ll.x + (v0.position.z - pp.z) * ll.z
        st.errSum += Math.abs(latNow - lineOff); st.errN++
        if (opts.diag) {
          const di = Math.min(9, Math.floor((v0.trackIndex / data.count) * 10))
          c0.dec.t[di] += FIXED_DT
          c0.dec.v[di] += Math.max(0, v0.forwardSpeed)
          c0.dec.tg[di] += c0.driver.targetSpeed
          c0.dec.n[di]++
        }
        const bin = Math.min(4, Math.floor(kk / 0.01))
        const b = (st.bins[bin] ??= { n: 0, v: 0, t: 0, sp: 0 })
        b.n++; b.v += Math.max(0, v0.forwardSpeed); b.t += c0.driver.targetSpeed; b.sp += Math.abs(c0.vehicle.steerAmount)
        const inp = c0.driver.controls
        if (inp.brake > 0.1 && inp.throttle < 0.05) st.brkT += FIXED_DT
        else if (inp.throttle > 0.9) st.thrT += FIXED_DT
        else st.coastT += FIXED_DT
      }
    }
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k]
      const v = c.vehicle
      const wasRecovered = c.driver.consumeRecovered()
      v.postStep(data)
      if (wasRecovered) {
        c.recovered++
        c.prevIdx = v.trackIndex
        c.resync = true
      }
      const idx = v.trackIndex
      const p = data.points[idx]
      const l = data.lefts[idx]
      const lat = (v.position.x - p.x) * l.x + (v.position.z - p.z) * l.z
      if (Math.abs(lat) > data.halfWidth) c.offTime += FIXED_DT
      if (racing) {
        let delta = 0
        if (c.prevIdx > data.count * 0.7 && idx < data.count * 0.3) delta = 1
        else if (c.prevIdx < data.count * 0.3 && idx > data.count * 0.7) delta = -1
        if (!c.resync && delta > 0) {
          if (c.crossings >= 0) {
            const t = raceTime - c.lapStart
            if (t > 1) c.laps.push(t)
          }
          c.crossings += 1
          c.lapStart = raceTime
        } else if (!c.resync && delta < 0) {
          c.crossings -= 1
        }
        c.resync = false
        c.progress = c.crossings * data.totalLength + data.distances[idx]
        c.prevIdx = idx
      }
    }
  }
  return cars.map((c, k) => {
    const clean = c.laps.slice(1)
    const avg = clean.length ? clean.reduce((a, b) => a + b, 0) / clean.length : null
    // Theoretical lap time of the target speed profile.
    const sp = c.driver.speedProfile
    const rl = raceLine
    let profLap = 0
    for (let i = 0; i < sp.length; i++) profLap += rl.segments[i] / Math.max(1, sp[i])
    return {
      car: k,
      laps: c.laps.map((t) => +t.toFixed(3)),
      avg: avg === null ? null : +avg.toFixed(3),
      best: clean.length ? +Math.min(...clean).toFixed(3) : null,
      profLap: +profLap.toFixed(3),
      diag: opts.diag ? (() => {
        const stepD = data.totalLength / data.count
        const acc = (v) => 6.53 * (1 - Math.pow(v / 56, 2)) - 0.015 * v
        const sp2 = Float64Array.from(sp)
        for (let pp = 0; pp < 4; pp++) for (let i = 0; i < sp2.length; i++) { const j = (i + 1) % sp2.length; const vn = Math.sqrt(sp2[i] * sp2[i] + 2 * acc(sp2[i]) * stepD); if (sp2[j] > vn) sp2[j] = vn }
        const theo = new Float64Array(10); let theoLap = 0
        for (let i = 0; i < sp2.length; i++) { const dt = stepD / Math.max(1, sp2[i]); theo[Math.min(9, Math.floor((i / sp2.length) * 10))] += dt; theoLap += dt }
        const dec = []
        for (let d = 0; d < 10; d++) dec.push([+c.dec.t[d].toFixed(2), +(c.dec.v[d] / Math.max(1, c.dec.n[d])).toFixed(1), +(c.dec.tg[d] / Math.max(1, c.dec.n[d])).toFixed(1), +theo[d].toFixed(2)])
        return { theoLap: +theoLap.toFixed(2), dec }
      })() : undefined,
      offTime: +c.offTime.toFixed(2),
      recovered: c.recovered,
      trace: opts.trace ? compactTrace(c.trace) : undefined,
      stat: {
        avgV: c.stat.n ? +(c.stat.sumV / c.stat.n).toFixed(2) : null,
        maxV: +c.stat.maxV.toFixed(1),
        nitroT: +c.stat.nitroT.toFixed(1),
        slipMax: +c.stat.slipMax.toFixed(2),
        steerSat: +c.stat.steerSat.toFixed(1),
        targetGap: c.stat.n ? +(c.stat.targetGap / c.stat.n).toFixed(2) : null,
        latMax: +c.stat.latMax.toFixed(1),
        rawLatMax: +(c.stat.rawLatMax ?? 0).toFixed(1),
        maxLat: +(c.stat.maxLat ?? 0).toFixed(2),
        latCorner: c.stat.latN ? +(c.stat.latSum / c.stat.latN).toFixed(1) : null,
        lineErr: c.stat.errN ? +(c.stat.errSum / c.stat.errN).toFixed(2) : null,
        thrT: +c.stat.thrT.toFixed(1),
        brkT: +c.stat.brkT.toFixed(1),
        coastT: +c.stat.coastT.toFixed(1),
        bins: Object.fromEntries(Object.entries(c.stat.bins).map(([k, b]) => [k, { v: +(b.v / b.n).toFixed(1), t: +(b.t / b.n).toFixed(1), steer: +(b.sp / b.n).toFixed(2), n: b.n }])),
      },
      cap: {
        corner: +(c.driver.capability.cornerG * c.driver.cornerFactor).toFixed(2),
        brake: +(c.driver.capability.brakeDecel * c.driver.brakeFactor).toFixed(2),
        top: +(c.driver.capability.topSpeed * c.driver.topFactor).toFixed(2),
      },
    }
  })
}

function compactTrace(trace) {
  const out = []
  let last = -1
  // Keep every 6th sample (0.1 s) of the second lap only.
  const t0 = trace.length > 0 ? trace.find((r) => r[0] > 33 && r[1] < 40)?.[0] : 0
  for (const row of trace) {
    if (t0 === undefined || row[0] < t0) continue
    if (row[0] > t0 + 32.5) break
    const idx = row[1]
    if (last >= 0 && ((idx - last + 760) % 760) < 4) continue
    last = idx
    out.push(row)
  }
  return out
}

export function brakeProbe() {
  const data = new TrackData('technical-gp')
  const physics = buildWorld(data)
  const scene = new THREE.Scene()
  const def = getVehicleDefinition('kestrel-07')
  const out = {}
  for (const steer of [0, 0.3, 0.6, 1.0]) {
    const id = ((data.count - 70) % data.count + data.count) % data.count
    const v = new Vehicle(physics, scene, 1, false, false, def.physics, { vehicleId: 'kestrel-07', lod: 'ai' })
    const p = data.point(id, 0, CAR.spawnHeight, new THREE.Vector3())
    const yaw = data.yawAt(id)
    const t = data.tangents[id]
    v.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true)
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    v.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true)
    v.body.setLinvel({ x: t.x * 35, y: 0, z: t.z * 35 }, true)
    v.trackIndex = id
    v.yawAngle = yaw
    const speeds = []
    for (let s = 0; s < 40; s++) {
      v.step(FIXED_DT, { throttle: 0, brake: 1, steer, handbrake: false, nitro: false }, false, 0, 0)
      physics.step()
      v.postStep(data)
      speeds.push(v.forwardSpeed)
    }
    out['s' + steer] = { v0: +speeds[0].toFixed(1), v1: +speeds[10].toFixed(1), v2: +speeds[20].toFixed(1), decel: +((speeds[2] - speeds[18]) / (16 * FIXED_DT)).toFixed(1) }
    physics.removeRigidBody(v.body)
  }
  return out
}

export { TrackData, RaceLine, AIDriver, Vehicle, AI_PROFILES, AI_TUNING, getAIDifficulty, CAR }
