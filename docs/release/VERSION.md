# APEX RUSH v1.0.0-alpha — Version Information

| Item | Value |
| --- | --- |
| Product name | APEX RUSH |
| Release version | **v1.0.0-alpha** (Public Alpha) |
| Release date | 26 December 2026 |
| Save format | `apex-rush.save.v1` (unchanged) |
| Deployed build | Commit `7a6ac89` on `main` (post-deployment alpha pass), pushed 26 December 2026 |
| Live deploy | Preview 23:01 UTC, production 23:02 UTC, 26 December 2026 |
| Live URL | https://apex-rush.freebuff.site |
| Live assets | `assets/index-BmFkzvqx.js`, `assets/index-ocC_lWuO.css`, Worker `worker.js` 39,091 B |
| Earlier deployed builds | `8752659` (RC1, 22:15 UTC), `2c9149d` |

## Where the version appears

- Main menu build chip: `V1.0.0-ALPHA` (hidden on small screens).
- Main menu footer: `APEX RUSH · V1.0.0-ALPHA`.
- `package.json` and `package-lock.json`: `"version": "1.0.0-alpha"`.
- `package.json` has `"private": true`, so the package is not published to npm.

## Build tooling

| Tool | Version |
| --- | --- |
| Vite | ^8.4.5 |
| TypeScript | ~7.1.2 |
| Three.js | ^0.188.0 |
| Rapier physics | ^0.21.0 |
| Wrangler (local Worker) | 4.148.0 |
| Bun (tests and scripts) | 1.4.2 |
| Node.js | any recent version (README: `npm install`, `npm run dev`) |

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server (unlocks every vehicle; not for requirement tests) |
| `npm run build` | Typecheck and production static build for the public site (`dist/`, 22.97 MB, 36 files) |
| `npm run build:cg` | Typecheck and CrazyGames static build (`dist-cg/`, 22.97 MB, 36 files; relative paths, no online API calls, 11 GLB models; uncommitted remediation, not yet deployed) |
| `npm run preview` | Serve `dist/` locally on port 4173 (static game only, no API) |
| `npm run build:site` | `dist/` plus Worker bundle (`freebuff-sites-build/`, 26 MB) |
| `npm run typecheck` | TypeScript check |
| `npm run selfcheck` | Logic self-check, 786 checks |
| `npm run careerSim` | Career economy and unlock simulator |
| `npm run onlineSmoke` | Online API smoke test (needs Worker `BASE`) |

## Production bundle (`dist/`)

> **Rebuilt after the CrazyGames remediation (26 December 2026, uncommitted):**
> both builds were regenerated after the path, text-size, model-loading and
> pause-key fixes. `dist/` is 22,973,669 B and `dist-cg/` is 22,973,527 B;
> each has 36 files (4.7 MB assets + 18.1 MB of 11 used GLB models + HTML, SVG
> icons and credits). Entries: public `assets/index-dIgqQLcr.js`, CrazyGames
> `assets/index-XOGb1iFU.js`; CSS `assets/index-BGJEAx2a.css` in both. The
> `Game` chunk is `Game-BMFwl7ad.js` (198,135 B, 62,996 B gzip) and the Rapier
> WASM is 3,082,103 B (1,168,731 B gzip). A race now waits only for the cars
> it uses (player, AI rivals, Time Trial vehicle and ghost), 1.99 MB at race
> start on a new save; the other models load in the background after the menu
> (delayed 1.5 s) and pause during a race launch. `dist/models/` holds the 11
> used GLBs under `models/cars/` (8) and `models/formula/` (3). The two unused
> source models now live in `source-models/formula/` and are not in either
> build. See `docs/CRAZYGAMES-COMPLIANCE-REMEDIATION-REPORT.md`.

The table below is the record of the deployed build (`7a6ac89`, 26 December
2026):

| File | Size | Gzip |
| --- | --- | --- |
| `assets/index-*.js` (entry, menu shell) | 71 kB | 20 kB |
| `assets/save-*.js` (save, menu logic, shared data) | 71 kB | 24 kB |
| `assets/garage-*.js` (vehicle catalogue, garage, upgrades) | 182 kB | 54 kB |
| `assets/TimeTrialOnline-*.js` | 25 kB | 7 kB |
| `assets/online-*.js` | 10 kB | 4 kB |
| `assets/requirements-*.js` | 5 kB | 2 kB |
| `assets/three-*.js` (3 chunks) | 53 + 265 + 360 kB | 15 + 70 + 85 kB |
| `assets/rapier-*.js` (3 chunks) | 1 + 101 + 192 kB | 0.5 + 21 + 30 kB |
| `assets/rapier_wasm3d_bg-*.wasm` | 3.1 MB | — |
| `assets/index-*.css` | 151 kB | 27 kB |
| `assets/Game-*.js` (race code, loaded on race start) | 198 kB | 63 kB |
| `assets/CareerScreen-*.js`, `ResultsOverlay-*.js`, `TimeTrialScreen-*.js`, `records-*.js` (loaded on first Career / Time Trial open) | 23 + 18 + 17 + 12 kB | 6 + 6 + 6 + 4 kB |
| `models/` (13 GLB + credits) | 21 MB | — |
| Total `dist/` | 25 MB | — |

The game uses 11 of the 13 GLB models (18.1 MB). `s-open-wheel.glb` and
`f3.glb` are source files, now kept in `source-models/formula/` (not in the
package); the game loads their restyled versions `apex-gp.glb` and
`vortex-fw.glb`.

The first load requests only the selected car model (0.36 MB on a new save);
the other 10 models load in the background after the menu is usable. No
source maps, no devtools, no audio test bench chunk and no
`DEV_UNLOCK_ALL_VEHICLES` are in the production bundle.

## Caching on the live site

- Content-hashed files in `/assets/` (JS, CSS, WASM): `Cache-Control: public,
  max-age=31536000, immutable` with ETag; conditional requests return 304.
- HTML, the SPA fallback and unhashed files (`/models/*.glb`, icons):
  `Cache-Control: public, max-age=0, must-revalidate` with ETag.
- API replies: `no-store` (ghosts: `public, max-age=300`).

Verified on the live site on 26 December 2026. See
`docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md` section 8.
