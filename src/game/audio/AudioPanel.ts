import type { AudioManager, AudioSettings, UiSound } from './AudioManager'

type VolumeKey = 'master' | 'music' | 'engine' | 'effects' | 'environment'

const VOLUME_KEYS: VolumeKey[] = ['master', 'music', 'engine', 'effects', 'environment']

interface PanelCallbacks {
  onResume: () => void
  onExit?: () => void
  /** Label for the exit button. Defaults to EXIT TO MENU. */
  exitLabel?: string
  /** Optional extra action, e.g. ending a Time Trial session early. */
  onFinish?: () => void
  finishLabel?: string
}

/**
 * Pause menu controls for audio settings. Exposes volume sliders, mute and
 * reset defaults, and routes button interactions through the AudioManager's
 * interface cues.
 */
export class AudioPanel {
  private readonly audio: AudioManager
  private readonly callbacks: PanelCallbacks
  private readonly menu: HTMLDivElement
  private readonly audioButton: HTMLButtonElement
  private readonly resumeButton: HTMLButtonElement
  private readonly exitButton: HTMLButtonElement
  private readonly finishButton: HTMLButtonElement | null = null
  private readonly panel: HTMLDivElement
  private readonly musicMuteButton: HTMLButtonElement
  private readonly muteButton: HTMLButtonElement
  private readonly defaultsButton: HTMLButtonElement
  private readonly doneButton: HTMLButtonElement
  private readonly sliders: Record<VolumeKey, HTMLInputElement>
  private readonly outputs: Record<VolumeKey, HTMLOutputElement>
  private readonly unsubscribe: () => void
  private lastTickMs = 0
  private open = false

  constructor(pauseOverlay: HTMLElement, audio: AudioManager, callbacks: PanelCallbacks) {
    this.audio = audio
    this.callbacks = callbacks

    const card = pauseOverlay.querySelector<HTMLElement>('.pause-card') ?? pauseOverlay
    const menu = document.createElement('div')
    menu.id = 'pause-menu'
    menu.innerHTML = `
      <div class="pause-actions">
        <button type="button" class="menu-btn primary" id="pause-resume">RESUME</button>
        <button type="button" class="menu-btn" id="pause-audio" aria-expanded="false" aria-controls="audio-panel">AUDIO SETTINGS</button>
        ${callbacks.onFinish ? `<button type="button" class="menu-btn accent" id="pause-finish">${callbacks.finishLabel ?? 'END SESSION'}</button>` : ''}
        <button type="button" class="menu-btn" id="pause-exit">${callbacks.exitLabel ?? 'EXIT TO MENU'}</button>
      </div>
      <div id="audio-panel" role="group" aria-label="Audio settings" hidden>
        <div class="audio-panel-head"><span class="label">AUDIO SETTINGS</span><span class="audio-hint">DRAG TO ADJUST</span></div>
        <div class="audio-row">
          <label for="audio-master">MASTER</label>
          <input id="audio-master" data-setting="master" type="range" min="0" max="100" step="1" value="80" />
          <output id="audio-master-value" for="audio-master">80%</output>
        </div>
        <div class="audio-row">
          <label for="audio-music">MUSIC</label>
          <input id="audio-music" data-setting="music" type="range" min="0" max="100" step="1" value="55" />
          <output id="audio-music-value" for="audio-music">55%</output>
        </div>
        <div class="audio-row">
          <label for="audio-engine">ENGINE</label>
          <input id="audio-engine" data-setting="engine" type="range" min="0" max="100" step="1" value="80" />
          <output id="audio-engine-value" for="audio-engine">80%</output>
        </div>
        <div class="audio-row">
          <label for="audio-effects">EFFECTS</label>
          <input id="audio-effects" data-setting="effects" type="range" min="0" max="100" step="1" value="80" />
          <output id="audio-effects-value" for="audio-effects">80%</output>
        </div>
        <div class="audio-row">
          <label for="audio-environment">ENVIRONMENT</label>
          <input id="audio-environment" data-setting="environment" type="range" min="0" max="100" step="1" value="65" />
          <output id="audio-environment-value" for="audio-environment">65%</output>
        </div>
        <div class="audio-actions">
          <button type="button" class="menu-btn small" id="audio-music-mute" aria-pressed="false">MUTE MUSIC</button>
          <button type="button" class="menu-btn small" id="audio-mute" aria-pressed="false">MUTE</button>
          <button type="button" class="menu-btn small" id="audio-defaults">DEFAULTS</button>
          <button type="button" class="menu-btn small accent" id="audio-done">DONE</button>
        </div>
      </div>
    `
    const keys = card.querySelector<HTMLElement>('.pause-keys')
    if (keys) card.insertBefore(menu, keys)
    else card.appendChild(menu)
    this.menu = menu

    const q = <T extends Element>(sel: string): T => menu.querySelector(sel) as T
    this.resumeButton = q<HTMLButtonElement>('#pause-resume')
    this.exitButton = q<HTMLButtonElement>('#pause-exit')
    this.finishButton = callbacks.onFinish ? q<HTMLButtonElement>('#pause-finish') : null
    this.audioButton = q<HTMLButtonElement>('#pause-audio')
    this.panel = q<HTMLDivElement>('#audio-panel')
    this.musicMuteButton = q<HTMLButtonElement>('#audio-music-mute')
    this.muteButton = q<HTMLButtonElement>('#audio-mute')
    this.defaultsButton = q<HTMLButtonElement>('#audio-defaults')
    this.doneButton = q<HTMLButtonElement>('#audio-done')
    this.sliders = {
      master: q<HTMLInputElement>('#audio-master'),
      music: q<HTMLInputElement>('#audio-music'),
      engine: q<HTMLInputElement>('#audio-engine'),
      effects: q<HTMLInputElement>('#audio-effects'),
      environment: q<HTMLInputElement>('#audio-environment'),
    }
    this.outputs = {
      master: q<HTMLOutputElement>('#audio-master-value'),
      music: q<HTMLOutputElement>('#audio-music-value'),
      engine: q<HTMLOutputElement>('#audio-engine-value'),
      effects: q<HTMLOutputElement>('#audio-effects-value'),
      environment: q<HTMLOutputElement>('#audio-environment-value'),
    }

    this.bindButtons()
    this.bindSliders()
    this.bindNavigation()
    this.unsubscribe = this.audio.subscribe((settings) => this.render(settings))
    this.render(this.audio.getSettings())
  }

  private cue(sound: UiSound): void {
    this.audio.playUi(sound)
  }

  private bindButtons(): void {
    const menuButtons = [
      this.resumeButton,
      this.exitButton,
      ...(this.finishButton ? [this.finishButton] : []),
      this.audioButton,
      this.musicMuteButton,
      this.muteButton,
      this.defaultsButton,
      this.doneButton,
    ]
    for (const btn of menuButtons) {
      btn.addEventListener('pointerdown', () => this.cue('click'))
      btn.addEventListener('pointerenter', () => this.cue('navigate'))
      btn.addEventListener('focus', () => this.cue('navigate'))
    }

    this.resumeButton.addEventListener('click', () => {
      this.cue('confirm')
      this.close()
      this.callbacks.onResume()
    })

    this.exitButton.addEventListener('click', () => {
      this.cue('back')
      this.close()
      this.callbacks.onExit?.()
    })

    this.finishButton?.addEventListener('click', () => {
      this.cue('confirm')
      this.close()
      this.callbacks.onFinish?.()
    })

    this.audioButton.addEventListener('click', () => {
      this.setOpen(!this.open)
      this.cue(this.open ? 'confirm' : 'back')
    })

    this.musicMuteButton.addEventListener('click', () => {
      const settings = this.audio.toggleMusicMuted()
      this.cue(settings.musicMuted ? 'back' : 'confirm')
    })

    this.muteButton.addEventListener('click', () => {
      const settings = this.audio.toggleMute()
      this.cue(settings.muted ? 'back' : 'confirm')
    })

    this.defaultsButton.addEventListener('click', () => {
      this.audio.resetSettings()
      this.cue('confirm')
    })

    this.doneButton.addEventListener('click', () => {
      this.setOpen(false)
      this.cue('back')
    })
  }

  private bindSliders(): void {
    for (const key of VOLUME_KEYS) {
      const input = this.sliders[key]
      input.addEventListener('pointerdown', () => this.cue('click'))
      input.addEventListener('focus', () => this.cue('navigate'))
      input.addEventListener('input', () => {
        const value = Math.min(100, Math.max(0, Number(input.value))) / 100
        this.audio.setSettings({ [key]: value })
        const now = performance.now()
        if (now - this.lastTickMs > 75) {
          this.lastTickMs = now
          this.cue('navigate')
        }
      })
      input.addEventListener('change', () => this.cue('confirm'))
    }
  }

  private bindNavigation(): void {
    this.menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const focusables = Array.from(
        this.menu.querySelectorAll<HTMLElement>('button:not([disabled]), input[type="range"]:not([disabled])'),
      ).filter((el) => el.offsetParent !== null)
      if (focusables.length === 0) return
      const active = document.activeElement as HTMLElement | null
      const index = active ? focusables.indexOf(active) : -1
      if (index < 0 && active && !this.menu.contains(active)) return
      e.preventDefault()
      e.stopPropagation()
      const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + focusables.length) % focusables.length
      focusables[next].focus()
    })
  }

  private setOpen(open: boolean): void {
    this.open = open
    this.panel.hidden = !open
    this.audioButton.setAttribute('aria-expanded', String(open))
    this.audioButton.textContent = open ? 'AUDIO SETTINGS ▲' : 'AUDIO SETTINGS'
  }

  /** Close the expanded panel (called when the game resumes). */
  close(): void {
    this.setOpen(false)
  }

  /** Reflect the current settings in sliders, percentages and mute state. */
  private render(settings: AudioSettings): void {
    for (const key of VOLUME_KEYS) {
      const pct = Math.round(settings[key] * 100)
      this.sliders[key].value = String(pct)
      this.outputs[key].textContent = `${pct}%`
    }
    this.sliders.master.disabled = settings.muted
    this.musicMuteButton.textContent = settings.musicMuted ? 'MUSIC OFF' : 'MUTE MUSIC'
    this.musicMuteButton.setAttribute('aria-pressed', String(settings.musicMuted))
    this.musicMuteButton.classList.toggle('active', settings.musicMuted)
    this.muteButton.textContent = settings.muted ? 'MUTED' : 'MUTE'
    this.muteButton.setAttribute('aria-pressed', String(settings.muted))
    this.muteButton.classList.toggle('active', settings.muted)
  }

  dispose(): void {
    this.unsubscribe()
    this.menu.remove()
  }
}
