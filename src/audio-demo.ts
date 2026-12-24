import { EngineAudio, type EngineDebug } from './game/audio/EngineAudio'
import { ENGINE_PROFILES, ENGINE_PROFILE_ORDER, type EngineProfileId } from './game/audio/engineProfiles'
import { makeNoiseBuffer } from './game/audio/Synth'
import { clamp, lerp } from './game/utils'

interface StagePoint {
  rpm: number
  load: number
  nitro?: number
}

interface DemoStage {
  name: string
  detail: string
  duration: number
  shiftAtStart?: boolean
  at: (u: number) => StagePoint
}

const ease = (t: number): number => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

/**
 * Test-bench RPM/load schedule. These values drive the real EngineAudio voice
 * only; they do not touch the game gearbox or physics.
 */
const STAGES: DemoStage[] = [
  {
    name: 'Idle',
    detail: 'Closed throttle, 950 rpm. Listen for the lumpy low burble.',
    duration: 3.0,
    at: () => ({ rpm: 950, load: 0 }),
  },
  {
    name: 'Gentle acceleration — low RPM',
    detail: 'Light throttle, 950 → 2700 rpm.',
    duration: 4.2,
    at: (u) => ({
      rpm: lerp(950, 2700, ease(clamp(u / 0.72, 0, 1))),
      load: lerp(0.02, 0.3, ease(clamp(u / 0.25, 0, 1))),
    }),
  },
  {
    name: 'Mid RPM',
    detail: 'Half throttle, 2700 → 4600 rpm.',
    duration: 3.4,
    at: (u) => ({
      rpm: lerp(2700, 4600, ease(clamp(u / 0.7, 0, 1))),
      load: lerp(0.3, 0.55, ease(clamp(u / 0.4, 0, 1))),
    }),
  },
  {
    name: 'Full throttle — high RPM',
    detail: 'Throttle to the floor, 4600 → 6400 rpm.',
    duration: 3.8,
    at: (u) => ({
      rpm: lerp(4600, 6400, ease(clamp(u / 0.72, 0, 1))),
      load: lerp(0.55, 1, ease(clamp(u / 0.25, 0, 1))),
    }),
  },
  {
    name: 'Nitro boost — full throttle',
    detail: 'Full throttle with nitro from 5200 → 6600 rpm. Listen for the boost pitch and jet.',
    duration: 2.8,
    at: (u) => ({
      rpm: lerp(5200, 6600, ease(clamp(u / 0.6, 0, 1))),
      load: 1,
      nitro: ease(clamp(u / 0.15, 0, 1)),
    }),
  },
  {
    name: 'Rev limiter — held at redline',
    detail: 'Full throttle near 7,300 rpm. Hear this profile\'s limiter chop and buzz.',
    duration: 2.4,
    at: (u) => ({ rpm: 7300 + 60 * Math.sin(u * 18), load: 1, nitro: 0 }),
  },
  {
    name: 'Upshift — full-throttle pull',
    detail: '6400 → 5000 rpm torque cut, then pull back to 6300 rpm.',
    duration: 3.0,
    shiftAtStart: true,
    at: (u) => {
      const p = u * 3.0
      if (p < 0.24) {
        const q = ease(p / 0.24)
        return { rpm: lerp(6400, 5000, q), load: lerp(1, 0.78, q) }
      }
      const q = ease((p - 0.24) / 2.76)
      return { rpm: lerp(5000, 6300, q), load: lerp(0.78, 1, q) }
    },
  },
  {
    name: 'Throttle release — engine braking',
    detail: 'Lift off at 6300 rpm and coast down to 2700 rpm.',
    duration: 3.4,
    at: (u) => {
      const p = u * 3.4
      const q = clamp(p / 3.4, 0, 1)
      return {
        rpm: lerp(6300, 2700, 1 - Math.pow(1 - q, 1.2)),
        load: 1 - ease(clamp(p / 0.14, 0, 1)),
      }
    },
  },
  {
    name: 'Downshift — return to idle',
    detail: 'Blip 2700 → 3700 rpm, then settle to 950 rpm.',
    duration: 2.6,
    shiftAtStart: true,
    at: (u) => {
      const p = u * 2.6
      if (p < 0.2) {
        return { rpm: lerp(2700, 3700, ease(p / 0.2)), load: 0.02 }
      }
      const q = ease((p - 0.2) / 2.4)
      return { rpm: lerp(3700, 950, q), load: 0 }
    },
  },
]

const STYLE = `
.aud-root{min-height:100vh;box-sizing:border-box;padding:clamp(18px,4vw,48px);display:flex;flex-direction:column;align-items:center;gap:18px;
  background:radial-gradient(1200px 700px at 50% -10%,#2a1a12 0%,#0b0c10 55%,#07080b 100%);color:#f2f3f5;
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;}
.aud-root *{box-sizing:border-box;}
.aud-head{width:min(820px,100%);display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;}
.aud-kicker{margin:0 0 6px;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#ff8a4c;font-weight:700;}
.aud-head h1{margin:0;font-size:clamp(24px,4vw,38px);line-height:1.02;font-weight:800;letter-spacing:-.02em;text-transform:uppercase;}
.aud-head p{margin:8px 0 0;max-width:600px;color:#a6adb8;font-size:14px;line-height:1.5;}
.aud-back{flex:none;color:#f2f3f5;text-decoration:none;border:1px solid #33363f;border-radius:10px;padding:10px 14px;font-size:13px;font-weight:600;background:#13151b;}
.aud-back:hover{border-color:#ff6b2c;color:#ffb38a;}
.aud-card{width:min(820px,100%);border:1px solid #262a33;border-radius:18px;padding:clamp(16px,3vw,28px);
  background:linear-gradient(180deg,rgba(23,26,33,.96),rgba(12,14,19,.96));box-shadow:0 24px 60px rgba(0,0,0,.45);}
.aud-top{display:flex;gap:20px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;}
.aud-phase{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#ff8a4c;font-weight:700;}
.aud-name{font-size:clamp(20px,3vw,28px);font-weight:800;margin:4px 0 4px;letter-spacing:-.01em;}
.aud-detail{margin:0;color:#9aa2ae;font-size:13px;line-height:1.45;max-width:470px;}
.aud-rpm{display:flex;align-items:baseline;gap:8px;font-variant-numeric:tabular-nums;}
.aud-rpm strong{font-size:clamp(44px,8vw,72px);line-height:.9;font-weight:800;letter-spacing:-.04em;color:#fff;}
.aud-rpm span{font-size:12px;letter-spacing:.18em;color:#8b93a0;font-weight:700;}
.aud-meters{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:18px;}
.aud-meter{background:#0b0d12;border:1px solid #1f232c;border-radius:10px;padding:10px 12px;}
.aud-meter div{display:flex;justify-content:space-between;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#8b93a0;font-weight:700;}
.aud-meter b{color:#e8ebf0;font-variant-numeric:tabular-nums;letter-spacing:0;font-size:12px;}
.aud-track{height:6px;border-radius:4px;background:#1c2029;margin-top:8px;overflow:hidden;}
.aud-fill{height:100%;width:0%;border-radius:4px;background:linear-gradient(90deg,#ff8a4c,#ff4d1a);transition:width .08s linear;}
.aud-fill.load{background:linear-gradient(90deg,#54c8ff,#2d7dff);}
.aud-scope{display:block;width:100%;height:132px;margin-top:16px;border-radius:12px;border:1px solid #1f232c;background:#07090d;}
.aud-controls{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;align-items:center;}
.aud-btn{appearance:none;border:0;border-radius:10px;padding:13px 22px;font-size:14px;font-weight:800;letter-spacing:.02em;cursor:pointer;
  background:linear-gradient(180deg,#ff8a4c,#ff5a1f);color:#160b06;box-shadow:0 8px 24px rgba(255,90,31,.28);}
.aud-btn:hover{filter:brightness(1.07);}
.aud-btn:focus-visible,.aud-stage:focus-visible,.aud-back:focus-visible{outline:2px solid #ffd0b8;outline-offset:3px;}
.aud-btn[disabled]{opacity:.45;cursor:default;filter:none;box-shadow:none;}
.aud-btn.ghost{background:#171a21;color:#e8ebf0;border:1px solid #323743;box-shadow:none;}
.aud-note{color:#7f8794;font-size:12px;line-height:1.45;margin:0 0 0 auto;max-width:300px;}
.aud-stages{list-style:none;padding:0;margin:20px 0 0;display:grid;gap:6px;}
.aud-stage{width:100%;display:flex;align-items:center;gap:12px;text-align:left;background:transparent;border:1px solid transparent;border-radius:10px;
  padding:9px 12px;color:#aab1bd;font:inherit;font-size:13px;cursor:pointer;}
.aud-stage:hover{background:#12151c;color:#e8ebf0;}
.aud-stage .num{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:#1a1e27;color:#8b93a0;font-size:11px;font-weight:800;}
.aud-stage.on{background:#1a1410;border-color:#5a3522;color:#fff;}
.aud-stage.on .num{background:#ff6b2c;color:#170a04;}
.aud-stage .hint{margin-left:auto;color:#6f7784;font-size:11px;text-align:right;}
.aud-profile-row{margin-top:18px;padding-top:16px;border-top:1px solid #1f232c;}
.aud-profiles{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px;}
.aud-chip{appearance:none;border:1px solid #2d3340;border-radius:999px;padding:7px 12px;background:#12151c;color:#aab1bd;font:inherit;font-size:12px;font-weight:700;cursor:pointer;}
.aud-chip:hover{border-color:#ff8a4c;color:#ffd0b8;}
.aud-chip[aria-pressed="true"]{background:linear-gradient(180deg,#ff8a4c,#ff5a1f);border-color:#ff7a3c;color:#170a04;}
.aud-chip:focus-visible{outline:2px solid #ffd0b8;outline-offset:2px;}
.aud-profile-note{margin:10px 0 0;color:#9aa2ae;font-size:12.5px;line-height:1.45;}
.aud-foot{color:#69717e;font-size:12px;text-align:center;max-width:820px;line-height:1.5;margin:0;}
@media (max-width:560px){.aud-meters{grid-template-columns:1fr;}.aud-note{margin-left:0;}.aud-stage .hint{display:none;}}
`

function ensureStyle(): void {
  if (document.getElementById('aud-style')) return
  const style = document.createElement('style')
  style.id = 'aud-style'
  style.textContent = STYLE
  document.head.appendChild(style)
}

/**
 * Temporary engine audio test bench at ?audioDemo=1.
 * It uses the exact EngineAudio class and waveforms from the game, driven by
 * an RPM/load schedule instead of the vehicle. No recordings are used.
 */
export function startAudioDemo(container: HTMLElement): void {
  ensureStyle()
  const root = document.createElement('div')
  root.className = 'aud-root'
  root.innerHTML = `
    <header class="aud-head">
      <div>
        <p class="aud-kicker">APEX RUSH · Audio test bench</p>
        <h1>Engine sound lab</h1>
        <p>The exact layered engine voice from the game, without music, tyres or wind. It runs a repeating idle → low → mid → high → upshift → lift-off → downshift loop. You can jump to any stage.</p>
      </div>
      <a class="aud-back" href="./">← Back to game</a>
    </header>
    <section class="aud-card" aria-label="Engine audio demo">
      <div class="aud-top">
        <div>
          <div class="aud-phase">Stage <span id="aud-phase">1 / ${STAGES.length}</span> · <span id="aud-state">Stopped</span></div>
          <div class="aud-name" id="aud-name">Idle</div>
          <p class="aud-detail" id="aud-detail">Press Start, then listen with headphones or full-range speakers.</p>
        </div>
        <div class="aud-rpm"><strong id="aud-rpm">950</strong><span>RPM</span></div>
      </div>
      <div class="aud-meters">
        <div class="aud-meter"><div><span>RPM range</span><b id="aud-rpm-label">950 / 8000</b></div><div class="aud-track"><div class="aud-fill" id="aud-rpm-bar"></div></div></div>
        <div class="aud-meter"><div><span>Throttle load</span><b id="aud-load-label">0%</b></div><div class="aud-track"><div class="aud-fill load" id="aud-load-bar"></div></div></div>
        <div class="aud-meter"><div><span>Firing frequency</span><b id="aud-firing">47.5 Hz</b></div><div class="aud-track"><div class="aud-fill" id="aud-stage-bar"></div></div></div>
        <div class="aud-meter"><div><span>Output level</span><b id="aud-level">— dBFS peak</b></div><div class="aud-track"><div class="aud-fill load" id="aud-peak-bar"></div></div></div>
      </div>
      <canvas class="aud-scope" id="aud-scope" width="760" height="264" aria-label="Engine waveform scope"></canvas>
      <div class="aud-controls">
        <button type="button" class="aud-btn" id="aud-start">Start engine demo</button>
        <button type="button" class="aud-btn ghost" id="aud-stop" disabled>Stop</button>
        <p class="aud-note">Procedural synthesis only — no samples or recordings. Audio starts after you press Start. A stage click starts the engine at that stage.</p>
      </div>
      <div class="aud-profile-row">
        <div class="aud-phase">Engine profile</div>
        <div class="aud-profiles" id="aud-profiles" role="group" aria-label="Engine profile"></div>
        <p class="aud-profile-note" id="aud-profile-note"></p>
      </div>
      <ol class="aud-stages" id="aud-stages"></ol>
    </section>
    <p class="aud-foot">Test bench only: this page drives EngineAudio directly and does not change the gearbox, vehicle physics or normal game flow.</p>
  `
  container.replaceChildren(root)

  const el = <T extends HTMLElement>(id: string): T => root.querySelector(`#${id}`) as T
  const phaseEl = el('aud-phase')
  const stateEl = el('aud-state')
  const nameEl = el('aud-name')
  const detailEl = el('aud-detail')
  const rpmEl = el('aud-rpm')
  const rpmLabel = el('aud-rpm-label')
  const rpmBar = el('aud-rpm-bar')
  const loadLabel = el('aud-load-label')
  const loadBar = el('aud-load-bar')
  const firingEl = el('aud-firing')
  const stageBar = el('aud-stage-bar')
  const levelEl = el('aud-level')
  const peakBar = el('aud-peak-bar')
  const scope = el<HTMLCanvasElement>('aud-scope')
  const startBtn = el<HTMLButtonElement>('aud-start')
  const stopBtn = el<HTMLButtonElement>('aud-stop')
  const stagesEl = el('aud-stages')
  const scopeCtx = scope.getContext('2d')

  const profileEl = el('aud-profiles')
  const profileNote = el('aud-profile-note')
  let activeProfile: EngineProfileId = 'flat4'
  const profileButtons: HTMLButtonElement[] = []
  for (const key of ENGINE_PROFILE_ORDER) {
    const def = ENGINE_PROFILES[key]
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'aud-chip'
    btn.dataset.profile = key
    btn.textContent = def.label
    btn.setAttribute('aria-pressed', String(key === activeProfile))
    btn.addEventListener('click', () => {
      activeProfile = key
      engine?.setProfile(key)
      updateProfileUI()
    })
    profileEl.appendChild(btn)
    profileButtons.push(btn)
  }
  function updateProfileUI(): void {
    for (const btn of profileButtons) btn.setAttribute('aria-pressed', String(btn.dataset.profile === activeProfile))
    const def = ENGINE_PROFILES[activeProfile]
    profileNote.textContent = `${def.label} — ${def.character}. Used by: ${def.vehicles}.`
  }
  updateProfileUI()

  const stageButtons: HTMLButtonElement[] = []
  STAGES.forEach((stage, i) => {
    const li = document.createElement('li')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'aud-stage'
    btn.id = `aud-stage-${i}`
    btn.innerHTML = `<span class="num">${i + 1}</span><span>${stage.name}</span><span class="hint">${stage.duration.toFixed(1)} s</span>`
    btn.addEventListener('click', () => {
      if (running) {
        jumpTo(i)
      } else {
        void start(i)
      }
    })
    li.appendChild(btn)
    stagesEl.appendChild(li)
    stageButtons.push(btn)
  })

  let ctx: AudioContext | null = null
  let engine: EngineAudio | null = null
  let analyser: AnalyserNode | null = null
  let timeData: Float32Array<ArrayBuffer> | null = null
  let running = false
  let raf = 0
  let stageIdx = 0
  let stageTime = 0
  let lastTs = 0

  function updateStageUI(): void {
    const stage = STAGES[stageIdx]
    phaseEl.textContent = `${stageIdx + 1} / ${STAGES.length}`
    nameEl.textContent = stage.name
    detailEl.textContent = stage.detail
    stageButtons.forEach((b, i) => b.classList.toggle('on', i === stageIdx))
  }

  function jumpTo(index: number): void {
    stageIdx = ((index % STAGES.length) + STAGES.length) % STAGES.length
    stageTime = 0
    if (STAGES[stageIdx].shiftAtStart) engine?.onShift()
    updateStageUI()
  }

  function drawScope(an: AnalyserNode): void {
    if (!scopeCtx || !timeData) return
    an.getFloatTimeDomainData(timeData)
    const w = scope.width
    const h = scope.height
    scopeCtx.clearRect(0, 0, w, h)
    scopeCtx.fillStyle = '#07090d'
    scopeCtx.fillRect(0, 0, w, h)
    scopeCtx.strokeStyle = 'rgba(255,255,255,0.07)'
    scopeCtx.lineWidth = 1
    scopeCtx.beginPath()
    scopeCtx.moveTo(0, h / 2)
    scopeCtx.lineTo(w, h / 2)
    scopeCtx.stroke()
    let peak = 0
    for (let i = 0; i < timeData.length; i++) {
      const a = Math.abs(timeData[i])
      if (a > peak) peak = a
    }
    // Normalise the trace to fit inside the scope without touching the edges.
    const maxHeight = h / 2 - 8
    const gain = (maxHeight * 0.94) / Math.max(0.06, peak)
    scopeCtx.strokeStyle = '#ff7a3c'
    scopeCtx.lineWidth = 2
    scopeCtx.lineJoin = 'round'
    scopeCtx.beginPath()
    const n = timeData.length
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * w
      const y = h / 2 - clamp(timeData[i] * gain, -maxHeight, maxHeight)
      if (i === 0) scopeCtx.moveTo(x, y)
      else scopeCtx.lineTo(x, y)
    }
    scopeCtx.stroke()
  }

  function readPeak(an: AnalyserNode): number {
    if (!timeData) return 0
    an.getFloatTimeDomainData(timeData)
    let peak = 0
    for (let i = 0; i < timeData.length; i++) {
      const a = Math.abs(timeData[i])
      if (a > peak) peak = a
    }
    return peak
  }

  function tick(ts: number): void {
    if (!running || !ctx || !engine || !analyser) return
    const dt = clamp((ts - lastTs) / 1000, 0, 0.05)
    lastTs = ts
    stageTime += dt
    let stage = STAGES[stageIdx]
    if (stageTime >= stage.duration) {
      stageIdx = (stageIdx + 1) % STAGES.length
      stageTime = 0
      stage = STAGES[stageIdx]
      if (stage.shiftAtStart) engine.onShift()
      updateStageUI()
    }
    const u = clamp(stageTime / stage.duration, 0, 1)
    const { rpm, load, nitro } = stage.at(u)
    engine.update(dt, rpm, load, nitro ?? 0)

    const dbg: EngineDebug = engine.getDebug()
    rpmEl.textContent = String(Math.round(rpm))
    rpmLabel.textContent = `${Math.round(rpm)} / 8000`
    rpmBar.style.width = `${clamp((rpm - 950) / (8000 - 950), 0, 1) * 100}%`
    loadLabel.textContent = `${Math.round(load * 100)}%`
    loadBar.style.width = `${Math.round(load * 100)}%`
    firingEl.textContent = `${dbg.firingHz.toFixed(1)} Hz`
    stageBar.style.width = `${(u * 100).toFixed(1)}%`
    const peak = readPeak(analyser)
    const db = peak > 0 ? 20 * Math.log10(peak) : -120
    levelEl.textContent = `${db.toFixed(1)} dBFS peak`
    peakBar.style.width = `${clamp((db + 60) / 60, 0, 1) * 100}%`
    drawScope(analyser)
    raf = requestAnimationFrame(tick)
  }

  async function start(startAt = 0): Promise<void> {
    if (running) return
    startBtn.disabled = true
    try {
      if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AC) throw new Error('Web Audio is not supported in this browser')
        ctx = new AC()
        const white = makeNoiseBuffer(ctx, 2.6, 1, 101, false)
        const pink = makeNoiseBuffer(ctx, 3.0, 1, 202, true)
        const bus = ctx.createGain()
        bus.gain.value = 0.92
        const compressor = ctx.createDynamicsCompressor()
        compressor.threshold.value = -18
        compressor.knee.value = 18
        compressor.ratio.value = 5
        compressor.attack.value = 0.004
        compressor.release.value = 0.22
        const master = ctx.createGain()
        master.gain.value = 0.9
        analyser = ctx.createAnalyser()
        analyser.fftSize = 2048
        analyser.smoothingTimeConstant = 0.6
        engine = new EngineAudio(ctx, bus, white, pink, activeProfile)
        bus.connect(compressor).connect(master).connect(analyser).connect(ctx.destination)
        timeData = new Float32Array(analyser.fftSize)
      }
      await ctx.resume()
      stageIdx = ((startAt % STAGES.length) + STAGES.length) % STAGES.length
      stageTime = 0
      if (STAGES[stageIdx].shiftAtStart) engine?.onShift()
      running = true
      updateStageUI()
      stateEl.textContent = 'Playing'
      stopBtn.disabled = false
      startBtn.textContent = 'Restart loop'
      startBtn.disabled = false
      lastTs = performance.now()
      raf = requestAnimationFrame(tick)
    } catch (err) {
      console.error(err)
      stateEl.textContent = 'Audio failed to start'
      startBtn.disabled = false
    }
  }

  function stop(): void {
    running = false
    cancelAnimationFrame(raf)
    if (engine) {
      engine.dispose()
      engine = null
    }
    if (ctx) {
      void ctx.close().catch(() => {})
      ctx = null
    }
    analyser = null
    timeData = null
    stateEl.textContent = 'Stopped'
    startBtn.textContent = 'Start engine demo'
    startBtn.disabled = false
    stopBtn.disabled = true
    rpmEl.textContent = '950'
    levelEl.textContent = '— dBFS peak'
    peakBar.style.width = '0%'
    if (scopeCtx) {
      scopeCtx.fillStyle = '#07090d'
      scopeCtx.fillRect(0, 0, scope.width, scope.height)
    }
  }

  startBtn.addEventListener('click', () => {
    if (running) jumpTo(0)
    else void start(0)
  })
  stopBtn.addEventListener('click', stop)

  updateStageUI()
  ;(window as unknown as { __audioDemo?: unknown }).__audioDemo = {
    getState: () => {
      const dbg = engine?.getDebug() ?? null
      const peak = analyser ? readPeak(analyser) : 0
      return {
        running,
        engineProfile: activeProfile,
        stage: stageIdx,
        stageName: STAGES[stageIdx].name,
        stageTime,
        contextState: ctx?.state ?? 'none',
        targetRpm: rpmEl.textContent,
        targetLoad: loadLabel.textContent,
        peak,
        engine: dbg,
      }
    },
    start,
    stop,
    jumpTo,
  }
}
