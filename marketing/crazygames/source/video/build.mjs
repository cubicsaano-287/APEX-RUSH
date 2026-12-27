// Builds concat lists for the landscape and portrait preview videos.
import fs from 'node:fs'
import path from 'node:path'

const base = 'C:/Users/cubicsaano7832/AppData/Local/Temp/apex-video'
const repo = 'C:/Users/cubicsaano7832/Desktop/APEX-RUSH/marketing/crazygames'

function sceneList(capDir, scene, tA, tB) {
  const dir = path.join(base, capDir, scene)
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
  const sel = m.frames.filter((f) => f.t >= tA && f.t <= tB)
  const lines = []
  for (let k = 0; k < sel.length; k++) {
    const f = sel[k]
    const next = sel[k + 1]
    const dt = next ? Math.min(0.25, Math.max(0.005, next.t - f.t)) : 0.04
    lines.push(`file '${dir}/f_${String(f.i).padStart(5, '0')}.jpg'`)
    lines.push(`duration ${dt.toFixed(4)}`)
  }
  return { lines, count: sel.length, dur: (sel.at(-1)?.t ?? 0) - (sel[0]?.t ?? 0), summary: m.bot }
}

function coverLines(file, frames) {
  const lines = []
  for (let i = 0; i < frames; i++) {
    lines.push(`file '${file}'`)
    lines.push(`duration ${(1 / 30).toFixed(4)}`)
  }
  return lines
}

const cuts = {
  s1: [0.9, 9.4],
  s2: [3.0, 8.5],
  s3: [0.3, 3.05],
}

for (const [name, capDir, coverFile, coverFrames] of [
  ['landscape', 'cap-1920', 'C:/Users/cubicsaano7832/AppData/Local/Temp/apex-video/cover-land.jpg', 20],
  ['portrait', 'cap-1080', 'C:/Users/cubicsaano7832/AppData/Local/Temp/apex-video/cover-port.jpg', 20],
]) {
  const lines = [...coverLines(coverFile, coverFrames)]
  let total = coverFrames / 30
  for (const s of ['s1', 's2', 's3']) {
    const r = sceneList(capDir, s, cuts[s][0], cuts[s][1])
    lines.push(...r.lines)
    total += r.dur
    console.log(name, s, 'frames', r.count, 'dur', r.dur.toFixed(2))
  }
  lines.push(...coverLines(coverFile, 15))
  total += 15 / 30
  fs.writeFileSync(path.join(base, `${name}-list.txt`), lines.join('\n') + '\n')
  console.log(name, 'total approx', total.toFixed(2), 's')
}
