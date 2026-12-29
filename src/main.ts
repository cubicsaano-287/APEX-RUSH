import './style.css'
import './menu.css'
import './career.css'
import './timetrial.css'
import './online.css'
import { AudioManager } from './game/audio/AudioManager'
import { getSave } from './game/menu/save'
import { MainMenu } from './game/menu/MainMenu'
import { showGraphicsSetup } from './game/menu/GraphicsSetup'
import { applyQualityToBody } from './game/quality'
import type { GameLaunch } from './game/career/types'
import {
  ensureImportedModelForVehicle,
  pauseBackgroundModelLoading,
  preloadRemainingImportedModels,
  resumeBackgroundModelLoading,
} from './game/vehicle/ImportedCar'
import { requiredVehicleIds } from './game/vehicle/raceModels'
import type { TimeTrialFocus } from './game/timetrial/TimeTrialScreen'
import { getEnvironment } from './game/environments'

const container = document.getElementById('app')
if (!container) throw new Error('Missing #app container')

function removeBoot(): void {
  document.getElementById('boot')?.remove()
}

let audioInstance: AudioManager | null = null
/** The AudioManager is created on first use, so the audio test bench does not
 *  create a second AudioContext or attach unused game audio nodes. */
function getAudio(): AudioManager {
  if (!audioInstance) audioInstance = new AudioManager()
  return audioInstance
}

// Match CSS cost trims (for example, no blur on the lowest tier) to the saved tier.
applyQualityToBody(getSave().settings.graphics.fx)

const params = new URLSearchParams(window.location.search)
const directPlay = params.get('play') === '1'
// Development-only bench: not reachable in a production build.
const audioDemo = import.meta.env.DEV && params.get('audioDemo') === '1'
const directTimeTrial = params.get('tt') === '1'
const ttTab = params.get('tttab')
const ttFocus: TimeTrialFocus | null = ttTab === 'vehicle' || ttTab === 'circuit' || ttTab === 'settings' ? ttTab : null
// A ?weather= value on a direct link (?play=1&weather=rain) wins over the
// saved "Start weather" setting.
const urlWeather = params.get('weather')
const directWeather = urlWeather === 'clear' || urlWeather === 'rain' ? urlWeather : undefined

/** Load only the models this race shows. The rest keep loading in the background. */
function raceModels(launch?: GameLaunch): Promise<unknown> {
  const selected = getSave().garage.selectedVehicleId
  return Promise.all(requiredVehicleIds(launch, selected).map((id) => ensureImportedModelForVehicle(id)))
}

function showFatal(): void {
  removeBoot()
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
  // Do not let background model downloads compete with the race's own files.
  pauseBackgroundModelLoading()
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
  try {
    // Wait only for the models this race uses (player, rivals, rival ghost).
    // The rest of the car models keep loading in the background.
    const [, { Game }] = await Promise.all([raceModels(launch), import('./game/Game')])
    // Endless Drive can start on the venue picked in the menu; other modes
    // resolve their venue from the launch config or the saved environment.
    const endlessEnv = launch?.endless ? getEnvironment(launch.endless.envId) : undefined
    const game = new Game(container!, canvas, endlessEnv, {
      audio: getAudio(),
      climate: {
        timeMode: g.startTime,
        weatherMode: directWeather ?? g.startWeather,
        quality: g.fx,
      },
      career: race,
      timeTrial,
    })
    game.start()
    removeBoot()
    Object.defineProperty(window, '__apex', { value: game, configurable: true })
  } catch (err) {
    // Remove any partial game DOM so the menu stays usable.
    Array.from(container!.children).forEach((el) => {
      if (!el.classList.contains('mm-root')) el.remove()
    })
    resumeBackgroundModelLoading()
    throw err
  }
}

/**
 * Start the main menu. The menu waits only for the selected showroom car;
 * the other car models load in the background after the menu is usable.
 * Each model is downloaded at most once and is ready before any race starts.
 */
async function startMenu(): Promise<void> {
  try {
    await ensureImportedModelForVehicle(getSave().garage.selectedVehicleId)
    const menu = new MainMenu(container!, getAudio(), { startGame: launchGame })
    removeBoot()
    Object.defineProperty(window, '__menu', { value: menu, configurable: true })
    Object.defineProperty(window, '__career', { get: () => menu.careerScreen, configurable: true })
    Object.defineProperty(window, '__timetrial', { get: () => menu.timeTrialScreen, configurable: true })
    // First open on this device: help the player pick a graphics setting.
    if (!getSave().settings.graphics.setupDone) showGraphicsSetup()
    // Returning from a career race reloads with ?career=1 and reopens Career Mode.
    if (params.get('career') === '1') menu.openCareer()
    // Return links from Time Trial reload with ?timetrial=1 and reopen the setup screen.
    else if (params.get('timetrial') === '1' || directTimeTrial) menu.openTimeTrial(ttFocus)
    // Let the menu settle first, then load the other cars in the background.
    window.setTimeout(() => {
      void preloadRemainingImportedModels()
    }, 1500)
  } catch (err) {
    console.error(err)
    showFatal()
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
  void launchGame().catch((err) => {
    console.error(err)
    showFatal()
  })
} else if (directTimeTrial) {
  // Retry from the Time Trial results screen reloads with the same setup.
  void (async () => {
    try {
      const { clearPendingTimeTrialLaunch, readPendingTimeTrialLaunch } = await import('./game/timetrial/records')
      const pending = readPendingTimeTrialLaunch()
      if (pending) {
        clearPendingTimeTrialLaunch()
        await launchGame({ timeTrial: pending })
      } else {
        await startMenu()
      }
    } catch (err) {
      console.error(err)
      showFatal()
    }
  })()
} else {
  void startMenu()
}
