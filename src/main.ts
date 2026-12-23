import './style.css'
import { Game } from './game/Game'

const container = document.getElementById('app')
if (!container) throw new Error('Missing #app container')

const canvas = document.createElement('canvas')
canvas.id = 'game-canvas'
canvas.tabIndex = 0
container.appendChild(canvas)

try {
  const game = new Game(container, canvas)
  game.start()
  Object.defineProperty(window, '__apex', { value: game })
} catch (err) {
  console.error(err)
  const fatal = document.createElement('div')
  fatal.id = 'fatal'
  fatal.innerHTML =
    '<div><strong>APEX RUSH could not start.</strong><br/>This game needs a browser with WebGL 2 enabled.</div>'
  container.appendChild(fatal)
}
