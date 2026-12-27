// Minimal CDP client + headless Chrome launcher for capture.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

export async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

export class CDP {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); this.handlers = new Map() }
  async open() {
    this.ws = new WebSocket(this.url)
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = (e) => rej(new Error('ws error')) })
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString())
      if (m.id) {
        const p = this.pending.get(m.id)
        this.pending.delete(m.id)
        if (p) m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result)
      } else {
        const hs = this.handlers.get(m.method)
        if (hs) for (const h of hs) { try { h(m.params) } catch (e) { console.error('handler', e) } }
      }
    }
  }
  send(method, params = {}) {
    const id = ++this.id
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, [])
    this.handlers.get(method).push(fn)
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails))
    return r.result.value
  }
  close() { try { this.ws.close() } catch {} }
}

export async function launchChrome({ width, height, port = 9339, profile, extraArgs = [] }) {
  fs.rmSync(profile, { recursive: true, force: true })
  const args = [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--force-device-scale-factor=1', `--window-size=${width},${height}`,
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist',
    '--enable-gpu', '--use-angle=d3d11', '--enable-webgl',
    ...extraArgs,
    'about:blank',
  ]
  const proc = spawn(CHROME, args, { stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    await sleep(150)
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return { proc, wsUrl: page.webSocketDebuggerUrl }
    } catch {}
  }
  proc.kill()
  throw new Error('Chrome did not start')
}

export async function openPage({ width, height, port = 9339, profile, url, mobile = false }) {
  const { proc, wsUrl } = await launchChrome({ width, height, port, profile })
  const cdp = new CDP(wsUrl)
  await cdp.open()
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
  await cdp.send('Page.navigate', { url })
  return { cdp, proc }
}
