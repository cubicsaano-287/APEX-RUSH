// In-page autopilot for AI rivals/Endless Drive. Drives with real KeyboardEvents.
// Exposes window.__botStep() (call once per rendered frame before stepping) and window.__botRelease().
(() => {
  if (window.__botStep) { try { window.__botRelease(); } catch {} }
  const down = new Set();
  const fire = (type, code) => {
    const key = code === 'KeyW' ? 'w' : code === 'KeyS' ? 's' : code === 'KeyA' ? 'a' : code === 'KeyD' ? 'd' : code === 'ShiftLeft' ? 'Shift' : code === 'Space' ? ' ' : code;
    const vk = code === 'ShiftLeft' ? 16 : code === 'Space' ? 32 : code.charCodeAt(3);
    window.dispatchEvent(new KeyboardEvent(type, { code, key, keyCode: vk, which: vk, bubbles: true, cancelable: true }));
  };
  const press = (code) => { if (!down.has(code)) { down.add(code); fire('keydown', code); } };
  const release = (code) => { if (down.has(code)) { down.delete(code); fire('keyup', code); } };
  window.__botRelease = () => { for (const c of [...down]) release(c); };
  let lastIdx = 0, started = false;
  // Nitro windows (race seconds) and drift windows, set by the capture script.
  if (!window.__botNitro) window.__botNitro = [[0.6, 3.2], [4.6, 6.4], [8.2, 10.2]];
  if (!window.__botDrift) window.__botDrift = [];
  window.__botStep = () => {
    const a = window.__apex;
    if (!a || !a.vehicle || !a.raceLine || !a.data) return;
    if (a.state !== 'racing') { for (const c of [...down]) release(c); lastIdx = a.vehicle.trackIndex || 0; started = false; return; }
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
    const kNear = rl.curvatureAt(best + 14 / rl.step);
    const kFar = rl.curvatureAt(best + 34 / rl.step);
    const kMax = Math.max(Math.abs(kNear), Math.abs(kFar));
    if (err > 0.02) { press('KeyD'); release('KeyA'); }
    else if (err < -0.02) { press('KeyA'); release('KeyD'); }
    else { release('KeyA'); release('KeyD'); }
    const lat = 20;
    const vMax = Math.sqrt(lat / Math.max(kMax, 0.0008));
    const vTarget = vMax * (Math.abs(err) > 0.35 ? 0.55 : 1);
    if (speed > vTarget + 1.5) { press('KeyS'); release('KeyW'); }
    else { press('KeyW'); release('KeyS'); }
    const t = a.raceTime;
    let boost = false;
    for (const w of window.__botNitro) if (t > w[0] && t < w[1]) boost = true;
    if (boost && kMax < 0.012 && Math.abs(err) < 0.12 && speed > 12) press('ShiftLeft'); else release('ShiftLeft');
    let drift = false;
    for (const w of window.__botDrift) if (t > w[0] && t < w[1]) drift = true;
    if (drift && kMax > 0.02 && speed > 14) press('Space'); else release('Space');
    window.__botInfo = { speed: Math.round(v.speedKmh), err: +err.toFixed(3), k: +kMax.toFixed(4), lap: a.lap, time: +t.toFixed(2), off: +Math.sqrt(bestD).toFixed(2), idx: best };
  };
})()
