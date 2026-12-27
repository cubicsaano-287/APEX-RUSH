// Frame-stepped raw clip recorder.
// node record.mjs <clip> <env> <rig> <rigJson> <preFrames> <frames> [extraQuery] [width] [height] [car]
// Opens the CrazyGames build in headless Chrome, hides the HUD, drives the car
// with an autopilot, steps the game at a fixed 1/60 s per frame, moves the
// camera with a cinematic rig and saves every frame as JPEG q=0.97.
import fs from 'node:fs'
import { openPage, sleep } from './lib.mjs'

const TMP = 'C:/Users/cubicsaano7832/AppData/Local/Temp/apex-cine'
const base = 'http://127.0.0.1:4784/crazygames/apex-rush/'
const [clip, env, rigName, rigJson, preS, framesS, extra = ''] = process.argv.slice(2)
const pre = Number(preS), frames = Number(framesS)
const width = Number(process.argv[9] || 1920), height = Number(process.argv[10] || 1080)
const car = process.argv[11] || ''
const BOT = fs.readFileSync(TMP + '/inpage.js', 'utf8')
const RIGS = fs.readFileSync(TMP + '/rigs.js', 'utf8')
const nitro = process.env.NITRO ? JSON.parse(process.env.NITRO) : undefined
const drift = process.env.DRIFT ? JSON.parse(process.env.DRIFT) : []

fs.rmSync(`${TMP}/takes/${clip}`, { recursive: true, force: true })
fs.mkdirSync(`${TMP}/takes/${clip}`, { recursive: true })
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), clip, ...a)

const { cdp, proc } = await openPage({ width, height, port: 9339, profile: `${TMP}/profile-${clip}`, url: 'about:blank' })
try {
  if (car) {
    // Select the capture car in the browser save (localStorage) before the game boots.
    // No game file or build is changed; this is the same choice the Garage screen makes.
    const save = JSON.stringify({ version: 1, garage: { selectedVehicleId: car, ownedVehicles: ['kestrel-07', car] } })
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { if (!localStorage.getItem('apex-rush.save.v1')) localStorage.setItem('apex-rush.save.v1', ${JSON.stringify(save)}); } catch (e) {}`,
    })
  }
  await cdp.send('Page.navigate', { url: `${base}?play=1&env=${env}${extra}` })
  const t0 = Date.now()
  while (Date.now() - t0 < 60000) {
    if (await cdp.eval(`!!window.__apex && !!document.querySelector('#game-canvas')`)) break
    await sleep(120)
  }
  await sleep(300)
  log('loaded', await cdp.eval(`JSON.stringify({ env: window.__apex.environment.id, layout: window.__apex.data.layoutId, state: window.__apex.state, car: window.__apex.careerVehicleId, opp: window.__apex.raceField.fieldSize })`))
  await cdp.eval(`window.__apex.running = false; 'ok'`)
  await sleep(150)
  // Clean plate: no HUD, no countdown text.
  await cdp.eval(`(() => { for (const id of ['hud','countdown']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; } return 'ok' })()`)
  await cdp.eval(BOT)
  if (nitro) await cdp.eval(`window.__botNitro = ${JSON.stringify(nitro)}; window.__botDrift = ${JSON.stringify(drift)}; 'ok'`)
  await cdp.eval(RIGS)
  await cdp.eval(`window.__makeRig(${JSON.stringify(rigName)}, ${rigJson}); 'ok'`)

  const res = await cdp.eval(`(async () => {
    const a = window.__apex; const cam = a.world.camera; const v = a.vehicle; const canvas = document.querySelector('#game-canvas');
    const STEP = 1000 / 60; const log = [];
    const snap = (tag) => ({ tag, f: window.__recFrame || 0, rt: +a.raceTime.toFixed(2), st: a.state, sp: Math.round(v.speedKmh), idx: v.trackIndex, x: +v.position.x.toFixed(1), z: +v.position.z.toFixed(1), rig: window.__rigInfo || null, nitro: +a.nitro.power.toFixed(2) });
    let cur = performance.now();
    let t0 = performance.now();
    const step = () => { window.__botStep(); cur += STEP; a.running = true; a.frame(cur); a.running = false; };
    for (let i = 0; i < ${pre}; i++) { step(); if (i % 30 === 0) log.push(snap('pre')); }
    const uniq = (buf) => { let hh = 2166136261; for (let k = 0; k < buf.length; k += 97) { hh ^= buf[k]; hh = Math.imul(hh, 16777619); } return hh >>> 0; };
    const tCap = performance.now();
    let prevH = 0, same = 0, black = 0;
    // WebGL readback: the canvas buffer is cleared by compositing before an async toBlob,
    // so copy pixels right after render, flip rows and encode from a 2D canvas.
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const W = canvas.width, H = canvas.height, row = W * 4;
    const px = new Uint8Array(W * H * 4);
    const oc = new OffscreenCanvas(W, H); const octx = oc.getContext('2d');
    const img = octx.createImageData(W, H);
    for (let i = 0; i < ${frames}; i++) {
      window.__recFrame = i;
      step();
      if (i % 30 === 0) log.push(snap('cap'));
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (i === 0 || i === ${frames - 1}) { let ss = 0; for (let k = 0; k < px.length; k += 4000) ss += px[k] + px[k + 1] + px[k + 2]; window.__mean0 = +(ss / (px.length / 4000 * 3)).toFixed(2); log.push({ tag: 'pxmean', i, mean: window.__mean0, W, H }); }
      for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * row, (H - y) * row), y * row);
      octx.putImageData(img, 0, 0);
      const blob = await oc.convertToBlob({ type: 'image/jpeg', quality: 0.97 });
      const buf = new Uint8Array(await blob.arrayBuffer());
      const r2 = await fetch('/upload?name=${encodeURIComponent(clip)}/f_' + String(i).padStart(5, '0') + '.jpg', { method: 'POST', body: buf });
      if (!r2.ok) throw new Error('upload failed ' + r2.status);
      const hh = uniq(buf); if (hh === prevH) same++; prevH = hh;
    }
    log.push(snap('end'));
    const capMs = performance.now() - tCap;
    return JSON.stringify({ clip: '${clip}', pre: ${pre}, frames: ${frames}, capMs: Math.round(capMs), msPerFrame: +(capMs / ${frames}).toFixed(1), sameAsPrev: same, black, log });
  })()`).catch(async (e) => { log('EVAL ERR', e.message); try { return await cdp.eval(`JSON.stringify({ error: String(window.__lastErr || 'unknown') })`); } catch { return '{}' } })

  let out
  try { out = JSON.parse(res) } catch { log('RAW', res); throw new Error('bad result') }
  fs.writeFileSync(`${TMP}/takes/${clip}/info.json`, JSON.stringify(out, null, 1))
  const files = fs.readdirSync(`${TMP}/takes/${clip}`).filter((f) => f.endsWith('.jpg')).sort()
  let bytes = 0; for (const f of files) bytes += fs.statSync(`${TMP}/takes/${clip}/${f}`).size
  log('frames on disk', files.length, 'bytes', bytes, 'ms/frame', out.msPerFrame, 'sameAsPrev', out.sameAsPrev, 'black', out.black)
  for (const r of out.log || []) log(JSON.stringify(r))
  if (out.error) throw new Error(out.error)
  if (files.length !== frames) throw new Error('frame count mismatch ' + files.length + ' != ' + frames)
} catch (e) {
  console.error('RECORD ERROR', e)
  process.exitCode = 1
} finally {
  cdp.close()
  proc.kill()
}
