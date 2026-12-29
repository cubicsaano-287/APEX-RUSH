import type { AudioManager } from '../audio/AudioManager'
import type { ClimateSystem } from './ClimateSystem'
import type { FxQuality, TimeMode, WeatherMode } from './types'
import { GRAPHICS_QUALITIES, QUALITY_PROFILES } from '../quality'

const TIME_LABELS: Record<TimeMode, string> = {
  auto: 'AUTO',
  day: 'DAY',
  sunset: 'SUNSET',
  night: 'NIGHT',
}
const WEATHER_LABELS: Record<WeatherMode, string> = { clear: 'CLEAR', rain: 'RAIN' }
const FX_LABELS: Record<FxQuality, string> = { low: 'LOW', medium: 'MED', high: 'HIGH', ultra: 'ULTRA' }

/**
 * Pause-menu climate controls: time of day, weather and effect quality.
 * Changes apply live through ClimateSystem; the world transitions smoothly.
 */
export class ClimatePanel {
  private readonly root: HTMLElement
  private readonly climate: ClimateSystem
  private readonly audio: AudioManager
  private readonly descEl: HTMLElement
  private readonly timeButtons: HTMLButtonElement[] = []
  private readonly weatherButtons: HTMLButtonElement[] = []
  private readonly fxButtons: HTMLButtonElement[] = []
  private readonly unsubscribe: () => void

  constructor(pauseOverlay: HTMLElement, climate: ClimateSystem, audio: AudioManager) {
    this.climate = climate
    this.audio = audio
    const host =
      pauseOverlay.querySelector<HTMLElement>('#pause-menu') ??
      pauseOverlay.querySelector<HTMLElement>('.pause-card') ??
      pauseOverlay
    const wrap = document.createElement('div')
    wrap.id = 'climate-panel'
    wrap.innerHTML = `
      <div class="climate-head">
        <span class="label">WORLD CONDITIONS</span>
        <span class="climate-current"></span>
      </div>
      <div class="climate-row">
        <span class="climate-label">TIME</span>
        <div class="climate-grid" role="group" aria-label="Time of day" data-group="time"></div>
      </div>
      <div class="climate-row">
        <span class="climate-label">WEATHER</span>
        <div class="climate-grid two" role="group" aria-label="Weather" data-group="weather"></div>
        <span class="climate-label">FX</span>
        <div class="climate-grid two" role="group" aria-label="Effect quality" data-group="fx"></div>
      </div>
      <div class="climate-desc"></div>
    `
    const grid = (name: string): HTMLElement => wrap.querySelector<HTMLElement>(`[data-group="${name}"]`)!
    const addButton = (
      parent: HTMLElement,
      label: string,
      title: string,
      onClick: () => void,
      list: HTMLButtonElement[],
      value: string,
    ): void => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'climate-btn'
      btn.textContent = label
      btn.title = title
      btn.dataset.value = value
      btn.addEventListener('click', () => {
        this.audio.playUi('confirm')
        onClick()
      })
      parent.appendChild(btn)
      list.push(btn)
    }

    for (const mode of ['auto', 'day', 'sunset', 'night'] as const) {
      addButton(
        grid('time'),
        TIME_LABELS[mode],
        mode === 'auto' ? 'Slow automatic day/night cycle' : `Set time to ${TIME_LABELS[mode].toLowerCase()}`,
        () => this.climate.setTimeMode(mode),
        this.timeButtons,
        mode,
      )
    }
    for (const mode of ['clear', 'rain'] as const) {
      addButton(
        grid('weather'),
        WEATHER_LABELS[mode],
        mode === 'clear' ? 'Clear weather with a drying road' : 'Rain with wet road and lower grip',
        () => this.climate.setWeatherMode(mode),
        this.weatherButtons,
        mode,
      )
    }
    for (const q of GRAPHICS_QUALITIES) {
      addButton(
        grid('fx'),
        FX_LABELS[q],
        QUALITY_PROFILES[q].desc,
        () => this.climate.setQuality(q),
        this.fxButtons,
        q,
      )
    }

    host.appendChild(wrap)
    this.root = wrap
    this.descEl = wrap.querySelector<HTMLElement>('.climate-desc')!
    this.unsubscribe = climate.subscribe(() => this.render())
    this.render()
  }

  private render(): void {
    const c = this.climate
    for (const btn of this.timeButtons) {
      const active = btn.dataset.value === c.timeMode
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', String(active))
    }
    for (const btn of this.weatherButtons) {
      const active = btn.dataset.value === c.weatherMode
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', String(active))
    }
    for (const btn of this.fxButtons) {
      const active = btn.dataset.value === c.quality
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', String(active))
    }
    const current = this.root.querySelector<HTMLElement>('.climate-current')
    if (current) current.textContent = c.timeMode === 'auto' ? 'AUTO CYCLE' : TIME_LABELS[c.timeMode]
    const pct = Math.round(c.env.weather.rain.wetGrip * 100)
    const rain = c.env.weather.rain
    this.descEl.textContent =
      `Rain lowers grip up to ${pct}% when the road is wet. ` +
      `This venue rain: ${Math.round(rain.scale * 100)}% strength, ${rain.drops} streaks (high), fog closes in. ` +
      `Graphics quality controls rain streaks, shadows, reflections, floodlight pools and resolution. Low is the fastest.`
  }

  dispose(): void {
    this.unsubscribe()
    this.root.remove()
  }
}
