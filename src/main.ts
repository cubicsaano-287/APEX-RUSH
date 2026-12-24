import './style.css'
import './menu.css'
import { AudioManager } from './game/audio/AudioManager'
import { getSave } from './game/menu/save'
import { MainMenu } from './game/menu/MainMenu'

const container = document.getElementById('app')
if (!container) throw new Error('Missing #app container')

const audio = new AudioManager()
const params = new URLSearchParams(window.location.search)
const directPlay = params.get('play') === '1'

function showFatal(): void {
  const fatal = document.createElement('div')
  fatal.id = 'fatal'
  fatal.innerHTML =
    '<div><strong>APEX RUSH could not start.</strong><br/>This game needs a browser with WebGL 2 enabled.</div>'
  container!.appendChild(fatal)
}

/**
 * Build the game canvas, load the game module on demand, start the race and
 * expose the debug handle. The dynamic import keeps Rapier WASM and the racing
 * scene code out of the first menu download.
 */
async function launchGame(): Promise<void> {
  let canvas = container!.querySelector<HTMLCanvasElement>('#game-canvas')
  if (canvas) canvas.remove()
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.id = 'game-canvas'
    canvas.tabIndex = 0
    container!.appendChild(canvas)
  }
  const g = getSave().settings.graphics
  try {
    const { Game } = await import('./game/Game')
    const game = new Game(container!, canvas, undefined, {
      audio,
      climate: {
        timeMode: g.startTime,
        weatherMode: g.startWeather,
        quality: g.fx,
      },
    })
    game.start()
    Object.defineProperty(window, '__apex', { value: game, configurable: true })
  } catch (err) {
    // Remove any partial game DOM so the menu stays usable.
    Array.from(container!.children).forEach((el) => {
      if (!el.classList.contains('mm-root')) el.remove()
    })
    throw err
  }
}

if (directPlay) {
  // Deep link for tests and tools: ?play=1 boots straight into Endless Drive.
  launchGame().catch((err) => {
    console.error(err)
    showFatal()
  })
} else {
  try {
    const menu = new MainMenu(container, audio, { startGame: launchGame })
    Object.defineProperty(window, '__menu', { value: menu, configurable: true })
  } catch (err) {
    console.error(err)
    showFatal()
  }
}
