// Records real gameplay from dist-cg (CrazyGames build) at a given viewport.
// Scenes: 1) Endless Drive start + driving, 2) Time Trial night + rain, 3) Garage.
// Frames come from CDP Page.startScreencast (JPEG). Keys are real keyboard
// events; an in-page autopilot reads the car position and the track racing line
// to steer, brake for corners and use nitro.
import fs from 'node:fs'
import path from 'node:path'
import { openPage, sleep } from './lib.mjs'

const width = Number(process.argv[2] || 1920)
const height = Number(process.argv[3] || 1080)
const outRoot = process.argv[4] || `C:/Users/cubicsaano7832/AppData/Local/Temp/apex-video/cap-${width}`
const profile = `C:/Users/cubicsaano7832/AppData/Local/Temp/apex-video/profile-${width}`
const base = 'http://127.0.0.1:4784/crazygames/apex-rush/'

fs.rmSync(outRoot, { recursive: true, force: true })
fs.mkdirSync(outRoot, { recursive: true })

const BOT = `(() => {
  if (window.__botTimer) clearInterval(window.__botTimer);
  const down = new Set();
  const info = { w: 'KeyW', s: 'KeyS', a: 'KeyA', d: 'KeyD', shift: 'ShiftLeft' };
  const fire = (type, code) => {
    const key = code === 'KeyW' ? 'w' : code === 'KeyS' ? 's' : code === 'KeyA' ? 'a' : code === 'KeyD' ? 'd' : code === 'ShiftLeft' ? 'Shift' : code;
    const vk = code === 'ShiftLeft' ? 16 : code.charCodeAt(3);
    window.dispatchEvent(new KeyboardEvent(type, { code, key, keyCode: vk, which: vk, bubbles: true, cancelable: true }));
  };
  const press = (code) => { if (!down.has(code)) { down.add(code); fire('keydown', code); } };
  const release = (code) => { if (down.has(code)) { down.delete(code); fire('keyup', code); } };
  window.__botRelease = () => {
    for (const c of [...down]) release(c);
    if (window.__botTimer) clearInterval(window.__botTimer);
    window.__botTimer = null;
  };
  let lastIdx = 0, started = false;
  const step = (force) => {
    const a = window.__apex;
    if (!a || !a.vehicle || !a.raceLine || !a.data) return;
    if (a.state !== 'racing') {
      for (const c of [...down]) release(c);
      return;
    }
    const v = a.vehicle, rl = a.raceLine, data = a.data, n = rl.count;
    const px = v.position.x, pz = v.position.z, yaw = v.yawAngle;
    let best = lastIdx, bestD = Infinity;
    const range = started ? 50 : Math.floor(n / 2);
    for (let k = -range; k <= range; k++) {
      const i = ((lastIdx + k) % n + n) % n;
      const p = data.points[i], l = data.lefts[i], off = rl.offsets[i];
      const x = p.x + l.x * off, z = p.z + l.z * off;
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < bestD) { bestD = d; best = i; }
    }
    lastIdx = best; started = true;
    const speed = v.speedKmh / 3.6;
    const lookM = 9 + speed * 0.5;
    const lookIdx = best + lookM / rl.step;
    const bi = Math.floor(lookIdx), wi = ((bi % n) + n) % n, wj = (wi + 1) % n, f = lookIdx - bi;
    const offA = rl.offsets[wi], offB = rl.offsets[wj];
    const pa = data.points[wi], pb = data.points[wj], la = data.lefts[wi], lb = data.lefts[wj];
    const xa = pa.x + la.x * offA, za = pa.z + la.z * offA;
    const xb = pb.x + lb.x * offB, zb = pb.z + lb.z * offB;
    const tx = xa * (1 - f) + xb * f, tz = za * (1 - f) + zb * f;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let dx = tx - px, dz = tz - pz;
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const cross = fx * dz - fz * dx;
    const dot = fx * dx + fz * dz;
    const err = Math.atan2(cross, dot);
    // curvature ahead (near + far)
    const kNear = rl.curvatureAt(best + 14 / rl.step);
    const kFar = rl.curvatureAt(best + 34 / rl.step);
    const kMax = Math.max(Math.abs(kNear), Math.abs(kFar));
    // steering: positive cross = target to the right (+Z when heading +X) = KeyD
    if (err > 0.02) { press('KeyD'); release('KeyA'); }
    else if (err < -0.02) { press('KeyA'); release('KeyD'); }
    else { release('KeyA'); release('KeyD'); }
    // speed target from curvature (lateral accel budget), reduce when off line
    const lat = 20;
    const vMax = Math.sqrt(lat / Math.max(kMax, 0.0008));
    const vTarget = vMax * (Math.abs(err) > 0.35 ? 0.55 : 1);
    if (speed > vTarget + 1.5) { press('KeyS'); release('KeyW'); }
    else { press('KeyW'); release('KeyS'); }
    // nitro in two windows, only when the line is calm and the car is straight
    const boost = (a.raceTime > 0.6 && a.raceTime < 3.1) || (a.raceTime > 5.0 && a.raceTime < 6.2);
    if (boost && kMax < 0.012 && Math.abs(err) < 0.12 && speed > 12) press('ShiftLeft'); else release('ShiftLeft');
    window.__botInfo = { speed: Math.round(v.speedKmh), err: +err.toFixed(3), k: +kMax.toFixed(4), lap: a.lap, time: +a.raceTime.toFixed(2), off: +Math.sqrt(bestD).toFixed(2) };
  };
  window.__botTimer = setInterval(step, 30);
})()`

let sink = null
let activeFrames = []
let activeDir = ''
let frameIndex = 0
let fw = null
const shots = await (async () => null)()
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a)

const { cdp, proc } = await openPage({ width, height, profile, url: 'about:blank' })
cdp.on('Page.screencastFrame', (p) => {
  if (!sink) {
    cdp.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {})
    return
  }
  try {
    const idx = frameIndex++
    fs.writeFileSync(path.join(activeDir, `f_${String(idx).padStart(5, '0')}.jpg`), Buffer.from(p.data, 'base64'))
    activeFrames.push({ i: idx, t: p.metadata.timestamp })
    cdp.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {})
  } catch (e) { console.error('frame write', e) }
})

async function startCapture(dir) {
  fs.mkdirSync(dir, { recursive: true })
  activeDir = dir
  activeFrames = []
  frameIndex = 0
  sink = true
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: Number(process.env.Q || 84), maxWidth: width, maxHeight: height })
}
async function stopCapture(sceneName) {
  await cdp.send('Page.stopScreencast')
  await sleep(250)
  sink = null
  const t0 = activeFrames.length ? activeFrames[0].t : 0
  const manifest = {
    scene: sceneName,
    width,
    height,
    frames: activeFrames.map((f) => ({ i: f.i, t: +(f.t - t0).toFixed(4) })),
    bot: await cdp.eval(`JSON.stringify(window.__botInfo || null)`),
  }
  fs.writeFileSync(path.join(activeDir, 'manifest.json'), JSON.stringify(manifest))
  log(sceneName, 'frames', activeFrames.length, 'dur', manifest.frames.at(-1)?.t, 'bot', manifest.bot)
}

async function waitFor(expr, timeoutMs = 30000, label = '') {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    if (await cdp.eval(expr)) return true
    await sleep(120)
  }
  throw new Error('timeout waiting for ' + (label || expr))
}

try {
  // ---------------- Scene 1: Endless Drive (fresh boot, start + driving) --}}
  log('scene 1: endless drive')
  await cdp.send('Page.navigate', { url: base + '?play=1' })
  await waitFor(`!!window.__apex && !!document.querySelector('#countdown') && !!document.querySelector('#game-canvas')`, 45000, 'endless race')
  await cdp.eval(BOT)
  await sleep(150)
  await startCapture(path.join(outRoot, 's1'))
  await sleep(10200)
  await cdp.eval(`window.__botRelease && window.__botRelease()`)
  await stopCapture('endless')

  await sleep(800)
  // ---------------- Scene 2: Time Trial, Neon City, night, rain -----------
  log('scene 2: time trial night rain')
  await cdp.send('Page.navigate', { url: base + '?tt=1' })
  await waitFor(`(() => { const s = document.querySelector('#time-trial-screen'); return s && !s.hidden && !!s.querySelector('[data-action="circuit"]'); })()`, 30000, 'time trial screen')
  const clickSel = async (sel, label) => {
    const ok = await cdp.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`)
    if (!ok) throw new Error('missing ' + (label || sel))
    await sleep(350)
  }
  await clickSel('[data-action="circuit"][data-circuit-id="neon"]', 'neon circuit')
  await clickSel('[data-action="setting"][data-key="time"][data-value="night"]', 'night')
  await clickSel('[data-action="setting"][data-key="weather"][data-value="rain"]', 'rain')
  log('tt settings:', await cdp.eval(`JSON.stringify({ circuit: document.querySelector('.tt-circuit-card.is-active')?.dataset.circuitId, time: document.querySelector('[data-key="time"].is-on')?.dataset.value, weather: document.querySelector('[data-key="weather"].is-on')?.dataset.value })`))
  await clickSel('#tt-start', 'tt start')
  await waitFor(`!!window.__apex && !!document.querySelector('#countdown') && !!document.querySelector('#game-canvas')`, 45000, 'time trial race')
  await cdp.eval(BOT)
  await sleep(150)
  await startCapture(path.join(outRoot, 's2'))
  await sleep(9000)
  await cdp.eval(`window.__botRelease && window.__botRelease()`)
  await stopCapture('timetrial')

  await sleep(800)
  // ---------------- Scene 3: Garage showroom ------------------------------
  log('scene 3: garage')
  await cdp.send('Page.navigate', { url: base })
  await waitFor(`(() => { const h = document.querySelector('#mm-home'); const l = document.querySelector('#mm-showroom-loading'); return !!h && h.getAttribute('aria-hidden') !== 'true' && !!document.querySelector('#showroom-canvas') && (!l || l.hidden); })()`, 30000, 'main menu')
  await sleep(1200)
  await clickSel('#nav-garage', 'garage nav')
  await waitFor(`(() => { const g = document.querySelector('#mm-garage'); return g && g.getAttribute('aria-hidden') !== 'true'; })()`, 10000, 'garage screen')
  await sleep(1400)
  log('garage visible; start drag')
  await startCapture(path.join(outRoot, 's3'))
  // slow showroom drag to rotate the car
  const cx = Math.round(width / 2), cy = Math.round(height * 0.52)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 })
  const dragMs = 3000
  const tStart = Date.now()
  while (Date.now() - tStart < dragMs) {
    const p = (Date.now() - tStart) / dragMs
    const x = cx + Math.round(Math.sin(p * Math.PI * 2) * width * 0.12)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: cy, button: 'left', buttons: 1 })
    await sleep(33)
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(400)
  await stopCapture('garage')
  log('done')
} catch (e) {
  console.error('RECORD ERROR', e)
  process.exitCode = 1
} finally {
  cdp.close()
  proc.kill()
}
