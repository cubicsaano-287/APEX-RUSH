import { ENVIRONMENT_LIST, environmentUrl, rememberEnvironment } from './environments'
import type { EnvironmentConfig } from './environments'
import { getTrackLayout, layoutForEnvironment } from './trackData'

/**
 * Pause-menu environment selector. Selecting a venue stores the choice and
 * reloads the page with `?env=<id>` so the whole scene is rebuilt cleanly.
 */
export class EnvironmentSwitcher {
  private readonly root: HTMLElement

  constructor(pauseOverlay: HTMLElement, current: EnvironmentConfig) {
    const host =
      pauseOverlay.querySelector<HTMLElement>('#pause-menu') ??
      pauseOverlay.querySelector<HTMLElement>('.pause-card') ??
      pauseOverlay
    const wrap = document.createElement('div')
    wrap.id = 'env-switch'
    wrap.innerHTML = `
      <div class="env-switch-head">
        <span class="label">ENVIRONMENT</span>
        <span class="env-switch-current"></span>
      </div>
      <div class="env-switch-grid" role="group" aria-label="Select environment"></div>
      <div class="env-switch-desc"></div>
    `
    const currentEl = wrap.querySelector<HTMLElement>('.env-switch-current')!
    const descEl = wrap.querySelector<HTMLElement>('.env-switch-desc')!
    currentEl.textContent = current.name
    currentEl.style.color = current.accentCss
    descEl.textContent = `${getTrackLayout(layoutForEnvironment(current.id)).name} · ${current.description}`
    const grid = wrap.querySelector<HTMLElement>('.env-switch-grid')!
    for (const env of ENVIRONMENT_LIST) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `env-btn${env.id === current.id ? ' active' : ''}`
      btn.dataset.env = env.id
      btn.textContent = env.short
      btn.title = `${env.name} — ${getTrackLayout(layoutForEnvironment(env.id)).name} — ${env.tagline}`
      btn.setAttribute('aria-pressed', String(env.id === current.id))
      btn.style.setProperty('--env-accent', env.accentCss)
      btn.addEventListener('click', () => {
        if (env.id === current.id) return
        rememberEnvironment(env.id)
        window.location.href = environmentUrl(env.id)
      })
      grid.appendChild(btn)
    }
    host.appendChild(wrap)
    this.root = wrap
  }

  dispose(): void {
    this.root.remove()
  }
}
