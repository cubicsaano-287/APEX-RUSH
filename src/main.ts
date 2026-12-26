import './style.css'
import './menu.css'
import './career.css'
import './timetrial.css'
import './online.css'
import { AudioManager } from './game/audio/AudioManager'
import { getSave } from './game/menu/save'
import { MainMenu } from './game/menu/MainMenu'
import type { GameLaunch } from './game/career/types'
import { clearPendingTimeTrialLaunch, readPendingTimeTrialLaunch } from './game/timetrial/records'
import { preloadImportedModels } from './game/vehicle/ImportedCar'
import type { TimeTrialFocus } from './game/timetrial/TimeTrialScreen'

const container = document.getElementById('app')
if (!container) throw new Error('Missing #app container')

// Start loading the imported car models now. CarModel construction is
// synchronous, so menu and game creation wait for this promise. A failed load
// falls back to the generated body and never blocks the game.
const importedModelsReady = preloadImportedModels()

let audioInstance: AudioManager | null = null
/** The AudioManager is created on first use, so the audio test bench does not
 *  create a second AudioContext or attach unused game audio nodes. */
function getAudio(): AudioManager {
  if (!audioInstance) audioInstance = new AudioManager()
  return audioInstance
}

const params = new URLSearchParams(window.location.search)
const directPlay = params.get('play') === '1'
// Development-only bench: not reachable in a production build.
const audioDemo = import.meta.env.DEV && params.get('audioDemo') === '1'
const directTimeTrial = params.get('tt') === '1'
const pendingTimeTrial = directTimeTrial ? readPendingTimeTrialLaunch() : null
const ttTab = params.get('tttab')
const ttFocus: TimeTrialFocus | null = ttTab === 'vehicle' || ttTab === 'circuit' || ttTab === 'settings' ? ttTab : null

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
 * scene code out of the first menu download. A launch payload with a career
 * race starts a Career Mode event; otherwise it starts Endless Drive.
 */
async function launchGame(launch?: GameLaunch): Promise<void> {
  let canvas = container!.querySelector<HTMLCanvasElement>('#game-canvas')
  if (canvas) canvas.remove()
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.id = 'game-canvas'
    canvas.tabIndex = 0
    container!.appendChild(canvas)
  }
      const g = getSave().settings.graphics
  const race = launch?.race
  const timeTrial = launch?.timeTrial
  await importedModelsReady
  try {
    const { Game } = await import('./game/Game')
    const game = new Game(container!, canvas, undefined, {
      audio: getAudio(),
      climate: {
        timeMode: g.startTime,
        weatherMode: g.startWeather,
        quality: g.fx,
      },
      career: race,
      timeTrial,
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

if (audioDemo) {
  // Temporary audio test bench: ?audioDemo=1
  import('./audio-demo')
    .then((m) => m.startAudioDemo(container))
    .catch((err) => {
      console.error(err)
      showFatal()
    })
} else if (directPlay) {
  // Deep link for tests and tools: ?play=1 boots straight into Endless Drive.
  launchGame().catch((err) => {
    console.error(err)
    showFatal()
  })
} else if (pendingTimeTrial) {
  // Retry from the Time Trial results screen reloads with the same setup.
  clearPendingTimeTrialLaunch()
  launchGame({ timeTrial: pendingTimeTrial }).catch((err) => {
    console.error(err)
    showFatal()
  })
} else {
  void (async () => {
    await importedModelsReady
    try {
      const menu = new MainMenu(container, getAudio(), { startGame: launchGame })
      Object.defineProperty(window, '__menu', { value: menu, configurable: true })
      Object.defineProperty(window, '__career', { value: menu.careerScreen, configurable: true })
      Object.defineProperty(window, '__timetrial', { value: menu.timeTrialScreen, configurable: true })
      // Returning from a career race reloads with ?career=1 and reopens Career Mode.
      if (params.get('career') === '1') menu.openCareer()
      // Return links from Time Trial reload with ?timetrial=1 and reopen the setup screen.
      else if (params.get('timetrial') === '1' || directTimeTrial) menu.openTimeTrial(ttFocus)
    } catch (err) {
      console.error(err)
      showFatal()
    }
  })()
}
