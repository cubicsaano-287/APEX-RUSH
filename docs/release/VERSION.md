# APEX RUSH v1.0.0-alpha — Version Information

| Item | Value |
| --- | --- |
| Product name | APEX RUSH |
| Release version | **v1.0.0-alpha** (Public Alpha Release Candidate 1) |
| Release date | 26 December 2026 |
| Previous version mark | V1.0 (menu text), package version `0.0.0` |
| Save format | `apex-rush.save.v1` (unchanged) |
| Git base | `main` at commit `8752659` (RC1 commit on top of `2c9149d`), pushed 26 December 2026 |
| RC changes | `package.json`, `package-lock.json`, `src/main.ts`, `src/game/menu/MainMenu.ts`, `src/game/career/CareerScreen.ts`, `src/career.css`, `docs/release/*`, `docs/PUBLIC-ALPHA-RC1-REPORT.md` |
| Deployed | Preview and production (`https://apex-rush.freebuff.site`), 26 December 2026, 22:15 UTC |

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
| `npm run dev` | Development server |
| `npm run build` | Typecheck and production static build (`dist/`, 25 MB) |
| `npm run preview` | Serve `dist/` locally on port 4173 |
| `npm run build:site` | `dist/` plus Worker bundle (`freebuff-sites-build/`, 26 MB) |
| `npm run typecheck` | TypeScript check |
| `npm run selfcheck` | Logic self-check, 786 checks |
| `npm run careerSim` | Career economy and unlock simulator |
| `npm run onlineSmoke` | Online API smoke test (needs Worker `BASE`) |

## Production bundle (`dist/`)

| File | Size | Gzip |
| --- | --- | --- |
| `assets/index-*.js` (entry, menu, garage, save) | 132 kB | 36 kB |
| `assets/records-*.js` (career data and UI) | 296 kB | 92 kB |
| `assets/Game-*.js` (race code) | 198 kB | 64 kB |
| `assets/three-*.js` (3 chunks) | 53 + 265 + 360 kB | 15 + 71 + 86 kB |
| `assets/rapier-*.js` (3 chunks) | 1 + 101 + 192 kB | 0.5 + 21 + 30 kB |
| `assets/EngineAudio-*.js` | 33 kB | 10 kB |
| `assets/rapier_wasm3d_bg-*.wasm` | 3.1 MB | — |
| `assets/index-*.css` | 151 kB | 27 kB |
| `models/` (13 GLB + credits) | 21 MB | — |
| Total `dist/` | 25 MB | — |

No source maps. No devtools, no audio test bench chunk, no
`DEV_UNLOCK_ALL_VEHICLES` in the production bundle.
