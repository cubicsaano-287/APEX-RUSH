/** Keyboard and touch input. Key bindings can be overridden per action. */

const PREVENT_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace'])
const HOLD_ACTIONS = ['throttle', 'brake', 'left', 'right', 'handbrake', 'nitro', 'lookBack'] as const
type HoldAction = (typeof HOLD_ACTIONS)[number]
export type InputAction = 'camera' | 'pause' | 'reset'
export type InputBinding = HoldAction | InputAction

/** Options for the on-screen touch controls. */
export interface TouchControlOptions {
  /** Start with auto gas on (touch players do not need a finger on GAS). */
  autoThrottle?: boolean
  /** Called when the player taps the AUTO GAS button. */
  onAutoThrottleChange?: (on: boolean) => void
}

/** Default keyboard layout. Pass overrides to the Input constructor to remap. */
export const DEFAULT_BINDINGS: Readonly<Record<InputBinding, readonly string[]>> = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  nitro: ['ShiftLeft', 'ShiftRight'],
  // Hold to swing the camera to the front of the car and look back.
  lookBack: ['Backspace'],
  camera: ['KeyC'],
  // P is an alternate pause key: in browser fullscreen Escape leaves fullscreen.
  pause: ['Escape', 'KeyP'],
  reset: ['KeyR'],
}

export type InputBindings = Partial<Record<InputBinding, readonly string[]>>

const isHoldAction = (act: string): act is HoldAction => (HOLD_ACTIONS as readonly string[]).includes(act)

export class Input {
  private keys = new Set<string>()
  private readonly bindings: Record<InputBinding, readonly string[]>
  private touch: Record<HoldAction, boolean> = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
    lookBack: false,
  }
  private queued = new Set<InputAction>()
  private touchRoot: HTMLDivElement | null = null
  /** Touch helper: hold the throttle without a finger on GAS. */
  private autoThrottle = false
  private autoThrottleButton: HTMLButtonElement | null = null
  private onAutoThrottleChange?: (on: boolean) => void

  constructor(bindings: InputBindings = {}) {
    this.bindings = { ...DEFAULT_BINDINGS, ...bindings }
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.clearHeld)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  /** True when any key bound to the action is held. */
  private held(action: InputBinding): boolean {
    for (const code of this.bindings[action]) if (this.keys.has(code)) return true
    return false
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    // Let focused menu controls handle their own keys (Space/Enter activate a
    // button, arrows move a slider or menu focus, Escape still toggles pause).
    const target = e.target instanceof HTMLElement ? e.target : null
    if (target && target.closest('input, textarea, select, button, [contenteditable="true"]')) {
      if (e.repeat) return
      if (this.bindings.pause.includes(e.code)) this.queued.add('pause')
      return
    }
    if (PREVENT_KEYS.has(e.code)) e.preventDefault()
    if (e.repeat) return
    this.keys.add(e.code)
    if (this.bindings.reset.includes(e.code)) this.queued.add('reset')
    if (this.bindings.camera.includes(e.code)) this.queued.add('camera')
    if (this.bindings.pause.includes(e.code)) this.queued.add('pause')
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private clearHeld = (): void => {
    this.keys.clear()
    for (const act of HOLD_ACTIONS) this.touch[act] = false
    this.touchRoot?.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'))
  }

  private onVisibility = (): void => {
    if (document.hidden) this.clearHeld()
  }

  /** Turn auto gas on or off, e.g. from the touch AUTO button. */
  setAutoThrottle(on: boolean, notify = false): void {
    this.autoThrottle = on
    const root = this.touchRoot
    if (root) root.classList.toggle('auto-gas', on)
    const btn = this.autoThrottleButton
    if (btn) {
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-pressed', String(on))
    }
    if (notify) this.onAutoThrottleChange?.(on)
  }

  get autoThrottleOn(): boolean {
    return this.autoThrottle
  }

  /** Throttle input, 0..1. Auto gas holds it while the brake is up. */
  get throttle(): number {
    if (this.held('throttle') || this.touch.throttle) return 1
    if (this.autoThrottle && !this.held('brake') && !this.touch.brake) return 1
    return 0
  }

  /** Brake / reverse input, 0..1 */
  get brake(): number {
    return this.held('brake') || this.touch.brake ? 1 : 0
  }

  /** Steering input: +1 = left, -1 = right. */
  get steer(): number {
    const left = this.held('left') || this.touch.left ? 1 : 0
    const right = this.held('right') || this.touch.right ? 1 : 0
    return left - right
  }

  get handbrake(): boolean {
    return this.held('handbrake') || this.touch.handbrake
  }

  /** True while the nitro control is held (keyboard or touch). */
  get nitro(): boolean {
    return this.held('nitro') || this.touch.nitro
  }

  /** True while the look-back control is held (Backspace key or touch button). */
  get lookBack(): boolean {
    return this.held('lookBack') || this.touch.lookBack
  }

  /** Read and clear a one-shot action (camera, pause, reset). */
  consume(action: InputAction): boolean {
    if (!this.queued.has(action)) return false
    this.queued.delete(action)
    return true
  }

  /** Create on-screen buttons for touch devices. */
  attachTouchControls(parent: HTMLElement, options: TouchControlOptions = {}): void {
    if (this.touchRoot) return
    // Show touch controls only on a touch-first device (phone or tablet).
    // A touchscreen laptop with a mouse reports fine pointer and hover, so it
    // keeps the keyboard controls and is not switched to the mobile layout.
    const isTouch =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse) and (hover: none)').matches
    if (!isTouch) return

    this.onAutoThrottleChange = options.onAutoThrottleChange
    document.body.classList.add('has-touch')
    const root = document.createElement('div')
    root.id = 'touch-ui'
    root.innerHTML = `
      <div class="touch-top">
        <button class="t-btn small" data-act="pause" aria-label="Pause">PAUSE</button>
        <button class="t-btn small" data-act="cam" aria-label="Change camera">CAM</button>
        <button class="t-btn small" data-act="reset" aria-label="Reset car">RESET</button>
        <button class="t-btn small auto" data-act="auto" aria-label="Auto gas" aria-pressed="false">AUTO GAS</button>
      </div>
      <div class="touch-cluster touch-steer">
        <button class="t-btn" data-act="left" aria-label="Steer left">◀</button>
        <button class="t-btn" data-act="right" aria-label="Steer right">▶</button>
      </div>
      <div class="touch-cluster touch-pedals">
        <div class="touch-aux-row">
          <button class="t-btn small nitro" data-act="nitro" aria-label="Nitro boost">NITRO</button>
          <button class="t-btn small" data-act="handbrake" aria-label="Handbrake">DRIFT</button>
          <button class="t-btn small" data-act="lookBack" aria-label="Look back">LOOK</button>
        </div>
        <div class="touch-pedal-row">
          <button class="t-btn" data-act="brake" aria-label="Brake">BRAKE</button>
          <button class="t-btn accent" data-act="throttle" aria-label="Throttle">GAS</button>
        </div>
      </div>
    `
    parent.appendChild(root)
    this.touchRoot = root
    this.autoThrottleButton = root.querySelector<HTMLButtonElement>('[data-act="auto"]')

    root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      const act = btn.dataset.act ?? ''
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        btn.classList.add('pressed')
        if (isHoldAction(act)) {
          try {
            btn.setPointerCapture(e.pointerId)
          } catch {
            // Synthetic pointer events do not have an active pointer to capture.
          }
          this.touch[act] = true
        } else if (act === 'pause' || act === 'cam' || act === 'reset') {
          this.queued.add(act === 'cam' ? 'camera' : act)
        } else if (act === 'auto') {
          this.setAutoThrottle(!this.autoThrottle, true)
        }
      })
      const release = (): void => {
        btn.classList.remove('pressed')
        if (isHoldAction(act)) this.touch[act] = false
      }
      btn.addEventListener('pointerup', release)
      btn.addEventListener('pointercancel', release)
      btn.addEventListener('lostpointercapture', release)
      if (!isHoldAction(act)) btn.addEventListener('pointerleave', release)
      btn.addEventListener('contextmenu', (e) => e.preventDefault())
    })

    this.setAutoThrottle(options.autoThrottle === true)

    // Stop the mobile browser from scrolling, zooming or opening menus while
    // the player touches the car, the HUD or the touch buttons.
    const inGame = (target: EventTarget | null): boolean =>
      target instanceof Element && !!target.closest('#touch-ui, #hud, #game-canvas')
    const stopTouchMove = (e: TouchEvent): void => {
      if (e.cancelable && inGame(e.target)) e.preventDefault()
    }
    const stopGesture = (e: Event): void => {
      if (inGame(e.target)) e.preventDefault()
    }
    document.addEventListener('touchmove', stopTouchMove, { passive: false })
    document.addEventListener('gesturestart', stopGesture, { passive: false })
    document.addEventListener('dblclick', stopGesture, { passive: false })
  }
}
