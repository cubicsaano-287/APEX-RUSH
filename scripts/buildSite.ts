/**
 * Build the Freebuff Sites deploy folder for the online-enabled game.
 * Run through `bun run build:site` (tsc + vite build + this script).
 *
 * Output in freebuff-sites-build/:
 * - assets/    static Vite build (copied from dist/)
 * - worker.js  bundled online API + static asset fallback (from server/worker.ts)
 * - manifest.json  deploy manifest for `sites deploy`
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dir, '..')
const dist = join(root, 'dist')
const out = join(root, 'freebuff-sites-build')
const assets = join(out, 'assets')

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html missing. Run `vite build` first.')
  process.exit(1)
}

rmSync(assets, { recursive: true, force: true })
mkdirSync(assets, { recursive: true })
cpSync(dist, assets, { recursive: true })

const result = await Bun.build({
  entrypoints: [join(root, 'server', 'worker.ts')],
  outdir: out,
  naming: { entry: 'worker.js' },
  format: 'esm',
  target: 'browser',
  minify: false,
  sourcemap: 'none',
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}

const manifest = {
  entrypoint: 'worker.js',
  compatibilityDate: '2026-10-01',
  compatibilityFlags: [],
  modules: [{ name: 'worker.js', type: 'esm', path: 'worker.js' }],
  assetsDirectory: 'assets',
  spa: true,
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
writeFileSync(join(out, '.freebuff-generated'), 'Freebuff Sites build output\n')
console.log('Site build ready: freebuff-sites-build/ (worker.js + assets + manifest.json)')
