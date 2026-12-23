/** Keyboard and touch input. */

const PREVENT_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])
const HOLD_ACTIONS = ['throttle', 'brake', 'left', 'right', 'handbrake'] as const
const QUEUED_ACTIONS: Record<string, InputAction> = { cam: 'camera', pause: 'pause', reset: 'reset' }

type HoldAction = (typeof HOLD_ACTIONS)[number]
export type InputAction = 'camera' | 'pause' | 'reset'

const isHoldAction = (act: string): act is HoldAction => (HOLD_ACTIONS as readonly string[]).includes(act)

export class Input {
  private keys = new Set<string>()
  private touch: Record<HoldAction, boolean> = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
  }
  private queued = new Set<InputAction>()
  private touchRoot: HTMLDivElement | null = null

  constructor() {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.clearHeld)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (PREVENT_KEYS.has(e.code)) e.preventDefault()
    if (e.repeat) return
    this.keys.add(e.code)
    if (e.code === 'KeyR') this.queued.add('reset')
    if (e.code === 'KeyC') this.queued.add('camera')
    if (e.code === 'Escape') this.queued.add('pause')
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

  /** Throttle input, 0..1 */
  get throttle(): number {
    return this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.throttle ? 1 : 0
  }

  /** Brake / reverse input, 0..1 */
  get brake(): number {
    return this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake ? 1 : 0
  }

  /** Steering input: +1 = left, -1 = right. */
  get steer(): number {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left ? 1 : 0
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right ? 1 : 0
    return left - right
  }

  get handbrake(): boolean {
    return this.keys.has('Space') || this.touch.handbrake
  }

  /** Read and clear a one-shot action (camera, pause, reset). */
  consume(action: InputAction): boolean {
    if (!this.queued.has(action)) return false
    this.queued.delete(action)
    return true
  }

  /** Create on-screen buttons for touch devices. */
  attachTouchControls(parent: HTMLElement): void {
    if (this.touchRoot) return
    const isTouch =
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
    if (!isTouch) return

    document.body.classList.add('has-touch')
    const root = document.createElement('div')
    root.id = 'touch-ui'
    root.innerHTML = `
      <div class="touch-top">
        <button class="t-btn small" data-act="pause" aria-label="Pause">PAUSE</button>
        <button class="t-btn small" data-act="cam" aria-label="Change camera">CAM</button>
        <button class="t-btn small" data-act="reset" aria-label="Reset car">RESET</button>
      </div>
      <div class="touch-cluster touch-steer">
        <button class="t-btn" data-act="left" aria-label="Steer left">◀</button>
        <button class="t-btn" data-act="right" aria-label="Steer right">▶</button>
      </div>
      <div class="touch-cluster touch-pedals">
        <button class="t-btn small" data-act="handbrake" aria-label="Handbrake">DRIFT</button>
        <div class="touch-pedal-row">
          <button class="t-btn" data-act="brake" aria-label="Brake">BRAKE</button>
          <button class="t-btn accent" data-act="throttle" aria-label="Throttle">GAS</button>
        </div>
      </div>
    `
    parent.appendChild(root)
    this.touchRoot = root

    root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      const act = btn.dataset.act ?? ''
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        btn.classList.add('pressed')
        if (isHoldAction(act)) {
          btn.setPointerCapture(e.pointerId)
          this.touch[act] = true
        } else if (QUEUED_ACTIONS[act]) {
          this.queued.add(QUEUED_ACTIONS[act])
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
  }
}
