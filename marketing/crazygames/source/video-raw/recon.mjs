// Recon: frame-stepped autopilot run to check stepping and map the action timeline.
// node recon.mjs <env> <seconds> [car] [extraQuery] [width] [height]
import fs from 'node:fs'
import { openPage, sleep } from './lib.mjs'

const TMP = 'C:/Users/cubicsaano7832/AppData/Local/Temp/apex-cine'
const base = 'http://127.0.0.1:4784/crazygames/apex-rush/'
const env = process.argv[2] || 'coastal'
const secs = Number(process.argv[3] || 16)
const car = process.argv[4] || ''
const extra = process.argv[5] || ''
const width = Number(process.argv[6] || 1280), height = Number(process.argv[7] || 720)
const BOT = fs.readFileSync(TMP + '/inpage.js', 'utf8')
const nitro = process.env.NITRO ? JSON.parse(process.env.NITRO) : undefined
const drift = process.env.DRIFT ? JSON.parse(process.env.DRIFT) : []

const { cdp, proc } = await openPage({ width, height, port: 9339, profile: TMP + '/profile-recon', url: 'about:blank' })
try {
  if (car) {
    const save = JSON.stringify({ version: 1, garage: { selectedVehicleId: car, ownedVehicles: ['kestrel-07', car] } })
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { if (!localStorage.getItem('apex-rush.save.v1')) localStorage.setItem('apex-rush.save.v1', ${JSON.stringify(save)}); } catch (e) {}`,
    })
  }
  await cdp.send('Page.navigate', { url: `${base}?play=1&env=${env}${extra}` })
  const t0 = Date.now()
  while (Date.now() - t0 < 45000) {
    if (await cdp.eval(`!!window.__apex && !!document.querySelector('#game-canvas')`)) break
    await sleep(120)
  }
  await sleep(300)
  console.log('raceField api:', await cdp.eval(`JSON.stringify({ layout: window.__apex.data.layoutId, hw: window.__apex.data.halfWidth, barrier: window.__apex.data.barrierOffset, bh: window.__apex.data.barrierHeight, wind: typeof window.__apex.world.renderer })`))
  console.log('env:', await cdp.eval(`JSON.stringify({ env: window.__apex.environment.id, state: window.__apex.state, car: window.__apex.careerVehicleId, opp: window.__apex.raceField.fieldSize, oppCar: (window.__apex.raceField.drivers && window.__apex.raceField.drivers[1] && window.__apex.raceField.drivers[1].vehicleId) || null, maxSp: window.__apex.vehicle.maxSpeed || null })`))
  await cdp.eval(`window.__apex.running = false; 'ok'`)
  await sleep(120)
  await cdp.eval(`document.querySelector('#hud').style.display='none'; document.querySelector('#countdown').style.display='none'; 'ok'`)
  await cdp.eval(BOT)
  if (nitro) await cdp.eval(`window.__botNitro = ${JSON.stringify(nitro)}; window.__botDrift = ${JSON.stringify(drift)}; 'ok'`)
  const res = await cdp.eval(`(async () => {
    const a = window.__apex; const v = a.vehicle; const rl = a.raceLine;
    const STEP = 1000 / 60; const rows = []; let t0 = performance.now();
    let cur = performance.now();
    for (let i = 0; i < ${Math.round(secs * 60)}; i++) {
      window.__botStep();
      cur += STEP;
      a.running = true; a.frame(cur); a.running = false;
      if (i % 15 === 0) {
        const idx = v.trackIndex; const k = rl.curvatureAt(idx + 20 / rl.step);
        rows.push({ s: +(i / 60).toFixed(2), rt: +a.raceTime.toFixed(2), idx, sp: Math.round(v.speedKmh), k: +k.toFixed(4), x: +v.position.x.toFixed(1), z: +v.position.z.toFixed(1), yaw: +v.yawAngle.toFixed(2), nitro: +a.nitro.power.toFixed(2) });
      }
    }
    const ms = performance.now() - t0;
    return JSON.stringify({ ms: Math.round(ms), perFrame: +(ms / ${Math.round(secs * 60)}).toFixed(1), rows });
  })()`)
  const out = JSON.parse(res)
  console.log('step ms', out.ms, 'per frame', out.perFrame)
  for (const r of out.rows) console.log(JSON.stringify(r))
  fs.writeFileSync(TMP + `/recon-${env}${car ? '-' + car : ''}.json`, JSON.stringify(out, null, 1))
} catch (e) { console.error('RECON ERR', e) } finally { cdp.close(); proc.kill() }
