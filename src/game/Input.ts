/** Keyboard, touch and gamepad input. Key bindings can be overridden per action. */

const PREVENT_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace'])
const HOLD_ACTIONS = ['throttle', 'brake', 'left', 'right', 'handbrake', 'nitro', 'lookBack'] as const

// Gamepad layout (standard mapping: Xbox and PlayStation pads in Chrome, Edge and Firefox).
// Right trigger = throttle, left trigger = brake, left stick or D-pad = steer,
// A = drift, X = nitro, RB = look back (hold), Y = camera, Start = pause.
const PAD = {
  drift: 0,
  nitro: 2,
  camera: 3,
  lookBack: 5,
  brakeAxis: 6,
  throttleAxis: 7,
  pause: 9,
  dpadUp: 12,
  dpadDown: 13,
  dpadLeft: 14,
  dpadRight: 15,
} as const
// Stick movement below this is ignored (slight drift on worn sticks).
const PAD_STEER_DEADZONE = 0.15
// Trigger travel below this is ignored, so a resting finger gives no throttle.
const PAD_TRIGGER_DEADZONE = 0.06
// Steering smoothing per second: higher is faster, lower is softer.
const PAD_STEER_SMOOTH_RATE = 14

/** Scale a -1..1 axis past its deadzone back to full range; values inside it become 0. */
const applyDeadzone = (value: number, deadzone: number): number => {
  const abs = Math.min(1, Math.abs(value))
  if (abs <= deadzone) return 0
  return (Math.sign(value) * (abs - deadzone)) / (1 - deadzone)
}
type HoldAction = (typeof HOLD_ACTIONS)[number]
export type InputAction = 'camera' | 'pause' | 'reset'
export type InputBinding = HoldAction | InputAction

/** Gamepad tuning from the controller settings. Omitted fields use the defaults. */
export interface GamepadOptions {
  /** False turns controller input off (the pad is still detected for the UI). */
  enabled?: boolean
  /** Stick travel ignored around the centre, 0..1. */
  steerDeadzone?: number
  /** Trigger travel ignored at rest, 0..1. */
  triggerDeadzone?: number
  /** Steering smoothing per second: higher is faster, lower is softer. */
  steerSmoothRate?: number
}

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
  // Gamepad state, refreshed once per frame by pollGamepad().
  private padSteer = 0
  private padThrottle = 0
  private padBrake = 0
  private padHandbrake = false
  private padNitro = false
  private padLookBack = false
  private padPrevButtons: boolean[] = []
  // After a focus loss, skip button edges once so a held button does not fire.
  private padSkipEdges = false
  private padConnectedFlag = false
  readonly padEnabled: boolean
  private readonly padSteerDeadzone: number
  private readonly padTriggerDeadzone: number
  private readonly padSteerSmoothRate: number
  private touchRoot: HTMLDivElement | null = null
  /** Touch helper: hold the throttle without a finger on GAS. */
  private autoThrottle = false
  private autoThrottleButton: HTMLButtonElement | null = null
  private onAutoThrottleChange?: (on: boolean) => void

  constructor(bindings: InputBindings = {}, pad: GamepadOptions = {}) {
    this.bindings = { ...DEFAULT_BINDINGS, ...bindings }
    this.padEnabled = pad.enabled !== false
    this.padSteerDeadzone = pad.steerDeadzone ?? PAD_STEER_DEADZONE
    this.padTriggerDeadzone = pad.triggerDeadzone ?? PAD_TRIGGER_DEADZONE
    this.padSteerSmoothRate = pad.steerSmoothRate ?? PAD_STEER_SMOOTH_RATE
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
    // Release gamepad holds too, so a held trigger or stick does not stick.
    this.padSteer = 0
    this.padThrottle = 0
    this.padBrake = 0
    this.padHandbrake = false
    this.padNitro = false
    this.padLookBack = false
    this.padSkipEdges = true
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

  /**
   * Read the first connected gamepad. Call once per frame before reading
   * inputs. Keyboard and touch values stay separate and are never changed.
   */
  pollGamepad(dt: number): void {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null
    let pad: Gamepad | null = null
    if (pads) {
      for (const p of pads) {
        if (!p || !p.connected) continue
        // Prefer a standard-mapping pad (Xbox/PlayStation layout).
        if (!pad || p.mapping === 'standard') pad = p
        if (p.mapping === 'standard') break
      }
    }
    // A connected pad is reported even when controller input is off, so the
    // HUD can still show the controller graphic.
    this.padConnectedFlag = pad !== null
    const connected = this.padEnabled && pad !== null
    const buttons = pad ? pad.buttons : []
    const down = (i: number): boolean => {
      const b = buttons[i]
      return !!b && (b.pressed || b.value > 0.5)
    }
    const trigger = (i: number): number => {
      const b = buttons[i]
      return b ? applyDeadzone(b.value, this.padTriggerDeadzone) : 0
    }

    // One-shot actions fire on the press edge only, not while the button is held.
    if (connected) {
      const prev = this.padPrevButtons
      const pressed = buttons.map((_, i) => down(i))
      if (!this.padSkipEdges) {
        if (pressed[PAD.pause] && !prev[PAD.pause]) this.queued.add('pause')
        if (pressed[PAD.camera] && !prev[PAD.camera]) this.queued.add('camera')
      }
      this.padPrevButtons = pressed
      this.padSkipEdges = false
    } else {
      this.padPrevButtons = []
    }

    // Steering: +1 = left, the same sign as the keyboard steer value.
    // Apply the deadzone, then smooth the stick for finer control.
    let targetSteer = connected ? -applyDeadzone(pad?.axes[0] ?? 0, this.padSteerDeadzone) : 0
    if (connected && down(PAD.dpadLeft) !== down(PAD.dpadRight)) {
      targetSteer = down(PAD.dpadLeft) ? 1 : -1
    }
    const blend = 1 - Math.exp(-this.padSteerSmoothRate * Math.max(0, dt))
    this.padSteer += (targetSteer - this.padSteer) * blend
    if (targetSteer === 0 && Math.abs(this.padSteer) < 0.001) this.padSteer = 0

    if (connected) {
      this.padThrottle = down(PAD.dpadUp) ? 1 : trigger(PAD.throttleAxis)
      this.padBrake = down(PAD.dpadDown) ? 1 : trigger(PAD.brakeAxis)
      this.padHandbrake = down(PAD.drift)
      this.padNitro = down(PAD.nitro)
      this.padLookBack = down(PAD.lookBack)
    } else {
      this.padThrottle = 0
      this.padBrake = 0
      this.padHandbrake = false
      this.padNitro = false
      this.padLookBack = false
    }
  }

  /** True while a gamepad is connected, even when controller input is off. */
  get padConnected(): boolean {
    return this.padConnectedFlag
  }

  /** Throttle input, 0..1. Auto gas holds it while the brake is up. */
  get throttle(): number {
    if (this.held('throttle') || this.touch.throttle) return 1
    if (this.autoThrottle && !this.held('brake') && !this.touch.brake && this.padBrake === 0) return 1
    return this.padThrottle
  }

  /** Brake / reverse input, 0..1 */
  get brake(): number {
    if (this.held('brake') || this.touch.brake) return 1
    return this.padBrake
  }

  /** Steering input: +1 = left, -1 = right. The pad gives analog values. */
  get steer(): number {
    const left = this.held('left') || this.touch.left ? 1 : 0
    const right = this.held('right') || this.touch.right ? 1 : 0
    if (left !== right) return left - right
    return this.padSteer
  }

  get handbrake(): boolean {
    return this.held('handbrake') || this.touch.handbrake || this.padHandbrake
  }

  /** True while the nitro control is held (keyboard, touch or gamepad). */
  get nitro(): boolean {
    return this.held('nitro') || this.touch.nitro || this.padNitro
  }

  /** True while the look-back control is held (Backspace key, touch button or pad RB). */
  get lookBack(): boolean {
    return this.held('lookBack') || this.touch.lookBack || this.padLookBack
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
