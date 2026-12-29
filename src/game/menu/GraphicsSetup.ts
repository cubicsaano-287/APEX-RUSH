import {
  applyQualityToBody,
  GRAPHICS_QUALITIES,
  QUALITY_PROFILES,
  recommendedQuality,
  type GraphicsQuality,
} from '../quality'
import { getSave, persistSave } from './save'

export interface GraphicsSetupOptions {
  /** Preselected tier. Defaults to the tier recommended for this device. */
  initial?: GraphicsQuality
  /** Called after the player continues with a tier. */
  onClose?: (quality: GraphicsQuality) => void
}

/**
 * First-run graphics popup. The player picks a quality tier with a short
 * description of each, and the choice is saved. Settings can reopen it.
 */
export function showGraphicsSetup(options: GraphicsSetupOptions = {}): void {
  document.getElementById('gfx-setup')?.remove()
  const save = getSave()
  const recommended = recommendedQuality()
  let selected: GraphicsQuality = options.initial ?? recommended

  const overlay = document.createElement('div')
  overlay.id = 'gfx-setup'
  overlay.className = 'gfx-setup'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-labelledby', 'gfx-setup-title')
  overlay.innerHTML = `
    <div class="gfx-setup-card">
      <p class="gfx-setup-eyebrow">GRAPHICS SETUP</p>
      <h2 class="gfx-setup-title" id="gfx-setup-title">CHOOSE YOUR GRAPHICS</h2>
      <p class="gfx-setup-sub">Pick a setting for this device. You can change it later in Settings, or in the pause menu during a drive.</p>
      <div class="gfx-setup-list" role="radiogroup" aria-label="Graphics quality">
        ${GRAPHICS_QUALITIES.map((q) => {
          const p = QUALITY_PROFILES[q]
          const badge = q === recommended ? '<span class="gfx-setup-badge">RECOMMENDED</span>' : ''
          return `<button type="button" class="gfx-setup-opt" role="radio" aria-checked="false" data-quality="${q}">
            <span class="gfx-setup-opt-head"><span class="gfx-setup-opt-name">${p.label}</span>${badge}</span>
            <span class="gfx-setup-opt-desc">${p.desc}</span>
          </button>`
        }).join('')}
      </div>
      <div class="gfx-setup-foot">
        <span class="gfx-setup-note">You can change this any time.</span>
        <button type="button" class="gfx-setup-go" id="gfx-setup-go">CONTINUE</button>
      </div>
    </div>
  `
  document.body.appendChild(overlay)

  const buttons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('[data-quality]'))
  const sync = (): void => {
    for (const btn of buttons) {
      const on = btn.dataset.quality === selected
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-checked', String(on))
    }
  }
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality
      if (!q || !(GRAPHICS_QUALITIES as readonly string[]).includes(q)) return
      selected = q as GraphicsQuality
      sync()
    })
  }
  sync()

  const close = (): void => {
    save.settings.graphics.fx = selected
    save.settings.graphics.setupDone = true
    persistSave()
    applyQualityToBody(selected)
    window.removeEventListener('keydown', onKey, true)
    overlay.remove()
    options.onClose?.(selected)
  }
  const onKey = (e: KeyboardEvent): void => {
    // Keep menu shortcuts from firing behind the popup.
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const idx = GRAPHICS_QUALITIES.indexOf(selected)
      const next = (idx + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + GRAPHICS_QUALITIES.length) % GRAPHICS_QUALITIES.length
      selected = GRAPHICS_QUALITIES[next]
      sync()
    }
  }
  window.addEventListener('keydown', onKey, true)
  overlay.querySelector<HTMLButtonElement>('#gfx-setup-go')?.addEventListener('click', close)
  buttons.find((b) => b.dataset.quality === selected)?.focus({ preventScroll: true })
}
