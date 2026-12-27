// Cinematic camera rigs for raw clip capture. Runtime only: wraps chase.update
// so the game keeps running normally and the camera is moved after it.
// Rigs: chase, heli, trackside, side (also dolly/front/wheel), orbit.
(() => {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
  window.__makeRig = (name, p) => {
    const a = window.__apex;
    const d = a.data;
    const rl = a.raceLine;
    const cam = a.world.camera;
    const n = d.count;
    if (!window.__rigInstalled) {
      const orig = a.chase.update.bind(a.chase);
      a.chase.update = (dt, v) => {
        orig(dt, v);
        if (window.__rig) window.__rig(dt, a, window.__recFrame || 0);
      };
      window.__rigInstalled = true;
    }
    const sf = (rate, dt) => 1 - Math.exp(-rate * dt);
    const S = { init: false, seeded: false, px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0 };
    const P = (i, lat, y) => {
      const k = ((i % n) + n) % n;
      const pt = d.points[k];
      const lf = d.lefts[k];
      return [pt.x + lf.x * lat, y, pt.z + lf.z * lat];
    };
    const VX = (v) => (v.velocity ? v.velocity.x : 0);
    const VZ = (v) => (v.velocity ? v.velocity.z : 0);
    const rigs = {
      // Low, close, aggressive chase camera. Speed widens the view.
      chase(p, dt, f) {
        const v = a.vehicle;
        const yaw = v.yawAngle, fx = Math.sin(yaw), fz = Math.cos(yaw);
        const sp = Math.max(0, v.forwardSpeed), r = clamp(sp / 56, 0, 1);
        const tx = v.position.x - fx * p.dist, ty = v.position.y + p.height, tz = v.position.z - fz * p.dist;
        const la = p.lookAhead + sp * (p.lookSpeed ?? 0.14);
        const gx = v.position.x + fx * la, gy = v.position.y + p.lookUp, gz = v.position.z + fz * la;
        if (!S.init) { S.px = tx; S.py = ty; S.pz = tz; S.lx = gx; S.ly = gy; S.lz = gz; S.init = true; }
        const k = sf(p.lag ?? 10, dt), kl = sf((p.lag ?? 10) * 1.3, dt);
        S.px += (tx - S.px) * k; S.py += (ty - S.py) * k; S.pz += (tz - S.pz) * k;
        S.lx += (gx - S.lx) * kl; S.ly += (gy - S.ly) * kl; S.lz += (gz - S.lz) * kl;
        const tt = f / 60, sh = (p.shake || 0) * Math.min(1, sp / 40);
        cam.position.set(S.px + Math.sin(tt * 53) * sh, S.py + Math.sin(tt * 41 + 1) * sh * 0.8, S.pz);
        cam.up.set(0, 1, 0);
        cam.lookAt(S.lx, S.ly, S.lz);
        cam.fov = p.fov + (p.fovSpeed || 0) * r + 5 * clamp(a.nitro.power, 0, 1);
        cam.updateProjectionMatrix();
        window.__rigInfo = { fov: +cam.fov.toFixed(1), d: +Math.hypot(S.px - v.position.x, S.pz - v.position.z).toFixed(1) };
      },
      // Drone / helicopter follow: high, behind and to the side, soft lag.
      heli(p, dt, f) {
        const v = a.vehicle;
        const yaw = v.yawAngle, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = fz, lz = -fx;
        const tt = f / 60;
        const side = p.side + (p.sideSwing || 0) * Math.sin(tt * 0.55 + (p.phase || 0));
        const back = p.back + (p.backSwing || 0) * Math.cos(tt * 0.4);
        const tx = v.position.x - fx * back + lx * side, ty = v.position.y + p.height, tz = v.position.z - fz * back + lz * side;
        const gx = v.position.x + fx * p.lookAhead, gy = v.position.y + p.lookUp, gz = v.position.z + fz * p.lookAhead;
        const ff = p.ff ?? 0.93;
        if (!S.init) { S.px = tx; S.py = ty; S.pz = tz; S.lx = gx; S.ly = gy; S.lz = gz; S.init = true; }
        S.px += VX(v) * dt * ff; S.pz += VZ(v) * dt * ff;
        const k = sf(p.rate ?? 2.6, dt), kl = sf((p.rate ?? 2.6) * 2.0, dt);
        S.px += (tx - S.px) * k; S.py += (ty - S.py) * k; S.pz += (tz - S.pz) * k;
        S.lx += (gx - S.lx) * kl; S.ly += (gy - S.ly) * kl; S.lz += (gz - S.lz) * kl;
        cam.position.set(S.px, S.py, S.pz);
        cam.up.set(0, 1, 0);
        cam.lookAt(S.lx, S.ly, S.lz);
        cam.fov = p.fov;
        cam.updateProjectionMatrix();
        window.__rigInfo = { fov: cam.fov, d: +Math.hypot(S.px - v.position.x, S.pz - v.position.z).toFixed(1) };
      },
      // Fixed trackside camera: telephoto pan, or ground-level pass-by.
      trackside(p, dt, f) {
        if (!S.init) {
          const at = (p.at % n + n) % n;
          const lat = p.latFromLine !== undefined ? rl.offsets[at] + p.latFromLine : p.lat;
          const q = P(at, lat, p.height);
          S.px = q[0]; S.py = q[1]; S.pz = q[2]; S.init = true;
        }
        const v = a.vehicle;
        const gx = v.position.x, gy = v.position.y + (p.lookUp ?? 0.85), gz = v.position.z;
        if (!S.seeded) { S.lx = gx; S.ly = gy; S.lz = gz; S.seeded = true; }
        const kl = sf(p.pan ?? 9, dt);
        S.lx += (gx - S.lx) * kl; S.ly += (gy - S.ly) * kl; S.lz += (gz - S.lz) * kl;
        cam.position.set(S.px, S.py, S.pz);
        cam.up.set(0, 1, 0);
        cam.lookAt(S.lx, S.ly, S.lz);
        cam.fov = p.fov;
        cam.updateProjectionMatrix();
        window.__rigInfo = { fov: cam.fov, d: +Math.hypot(S.px - v.position.x, S.pz - v.position.z).toFixed(1) };
      },
      // Camera-car style: side dolly, front tracking, or low rear wheel.
      // fwd sweeps from fwdFrom to fwdTo over f0..f1 frames; lat = side offset (m).
      side(p, dt, f) {
        const v = a.vehicle;
        const yaw = v.yawAngle, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = fz, lz = -fx;
        const prog = clamp((f - (p.f0 || 0)) / Math.max(1, (p.f1 || 360) - (p.f0 || 0)), 0, 1);
        const fwd = p.fwdFrom + (p.fwdTo - p.fwdFrom) * ease(prog);
        const sd = p.side ?? 1;
        const lat = p.lat + (p.latTo !== undefined ? (p.latTo - p.lat) * ease(prog) : 0);
        const tx = v.position.x + fx * fwd + lx * lat * sd;
        const ty = v.position.y + p.height;
        const tz = v.position.z + fz * fwd + lz * lat * sd;
        const lf = p.lookFwd || 0;
        const gx = v.position.x + fx * lf, gy = v.position.y + (p.lookUp ?? 0.55), gz = v.position.z + fz * lf;
        const ff = p.ff ?? 0.9;
        if (!S.init) { S.px = tx; S.py = ty; S.pz = tz; S.lx = gx; S.ly = gy; S.lz = gz; S.init = true; }
        S.px += VX(v) * dt * ff; S.pz += VZ(v) * dt * ff;
        const k = sf(p.rate ?? 5, dt), kl = sf((p.rate ?? 5) * 1.7, dt);
        S.px += (tx - S.px) * k; S.py += (ty - S.py) * k; S.pz += (tz - S.pz) * k;
        S.lx += (gx - S.lx) * kl; S.ly += (gy - S.ly) * kl; S.lz += (gz - S.lz) * kl;
        const sp = Math.max(0, v.forwardSpeed), r = clamp(sp / 56, 0, 1);
        cam.position.set(S.px, S.py, S.pz);
        cam.up.set(0, 1, 0);
        cam.lookAt(S.lx, S.ly, S.lz);
        cam.fov = p.fov + (p.fovSpeed || 0) * r + 3 * clamp(a.nitro.power, 0, 1) * (p.nitroFov ?? 0);
        cam.updateProjectionMatrix();
        window.__rigInfo = { fov: +cam.fov.toFixed(1), d: +Math.hypot(S.px - v.position.x, S.pz - v.position.z).toFixed(1) };
      },
      // Orbiting camera around the car (grid walk / launch).
      orbit(p, dt, f) {
        const v = a.vehicle;
        const t = f / 60;
        const ang = ((p.ang0 || 0) + (p.rate || 0) * t) * Math.PI / 180;
        const r = p.radius ?? 6.5;
        const h = p.h0 + (p.h1 || 0) * clamp(t / (p.dur || 5), 0, 1);
        const tx = v.position.x + Math.cos(ang) * r, ty = v.position.y + h, tz = v.position.z + Math.sin(ang) * r;
        const gx = v.position.x, gy = v.position.y + (p.lookUp ?? 0.62), gz = v.position.z;
        const ff = p.ff ?? 0.9;
        if (!S.init) { S.px = tx; S.py = ty; S.pz = tz; S.lx = gx; S.ly = gy; S.lz = gz; S.init = true; }
        S.px += VX(v) * dt * ff; S.pz += VZ(v) * dt * ff;
        const k = sf(p.rate2 ?? 8, dt), kl = sf((p.rate2 ?? 8) * 1.7, dt);
        S.px += (tx - S.px) * k; S.py += (ty - S.py) * k; S.pz += (tz - S.pz) * k;
        S.lx += (gx - S.lx) * kl; S.ly += (gy - S.ly) * kl; S.lz += (gz - S.lz) * kl;
        cam.position.set(S.px, S.py, S.pz);
        cam.up.set(0, 1, 0);
        cam.lookAt(S.lx, S.ly, S.lz);
        cam.fov = p.fov;
        cam.updateProjectionMatrix();
        window.__rigInfo = { fov: cam.fov, d: +Math.hypot(S.px - v.position.x, S.pz - v.position.z).toFixed(1) };
      },
    };
    if (!rigs[name]) throw new Error('unknown rig ' + name);
    const fn = rigs[name];
    window.__rig = (dt, aa, f) => fn(p, dt, f);
    return 'rig:' + name;
  };
})()
