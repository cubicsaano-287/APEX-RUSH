# APEX RUSH — Public Alpha Post-Deployment Validation & Optimisation Report

Date: 26 December 2026
Base: commit `77c5702` on `main` (RC1, v1.0.0-alpha), then commit `7a6ac89`.
Build tested: production static build (`vite preview`, `http://127.0.0.1:4173`),
the `freebuff-sites-build/` Worker output and the live site.

**Status: DEPLOYED TO PRODUCTION AND VERIFIED**

Commit `7a6ac89` was pushed to `main`, then deployed to preview and to
production on 26 December 2026 (section 8). The live site now serves
`assets/index-BmFkzvqx.js`, `assets/index-ocC_lWuO.css` and the new Worker.

---

## 1. Initial audit

Read first: `docs/PUBLIC-ALPHA-RC1-REPORT.md`,
`docs/release/KNOWN-ISSUES.md`, and the related release documents.

Confirmed live state on 26 December 2026:

| Probe | Result |
| --- | --- |
| `https://apex-rush.freebuff.site/` | 200, `Cache-Control: public, max-age=0, must-revalidate`, `CF-Cache-Status: HIT` |
| Served build | RC1: `assets/index-m7N-qUUT.js`, `assets/index-NzCt4TNz.css`; entry JS contains `V1.0.0-ALPHA` twice |
| Asset headers | `Content-Type: text/javascript`, ETag `"54e055d1db57c09b62bb4e6c98fee354"`, `Cache-Control: public, max-age=0, must-revalidate` |
| Revalidation | `If-None-Match` returns `304 Not Modified` with the same ETag |
| `/api/health` | 200, `Cache-Control: no-store` |
| `/api/leaderboard?circuit=coastal` | 200 |
| Deep path `/career/deep-link` | 200 `text/html` (SPA fallback) |
| `/favicon.ico` | 200 `text/html` (SPA fallback, not a file) |

Initial review of the RC1 items:

- **Already fixed in the code, listed as open in the RC1 report:** stat-sheet
  top speed. `src/game/vehicles/stats.ts` computes the real terminal speed
  from the physics and `selfcheck` compares every car with measured in-game
  speeds. The RC1 known-issues entry was stale.
- **Confirmed open:** 17.6 MB model preload before the menu; asset caching;
  large `records-*.js` chunk; Tier S Career header "ALL TIERS UNLOCKED ·
  100%"; `?weather=rain` on `?play=1` overridden by the saved start weather;
  AI traffic/slow laps, wet AI gaps, finished AI circulating; `/favicon.ico`;
  preview-only API 404; test handles in the bundle.
- **Not repeated:** the full 31-round drive, the 20-run AI benchmark and the
  long-distance races (same gameplay code, see RC1 report). Progression was
  re-checked with `careerSim` and `selfcheck`.

## 2. Issues reviewed and decisions

| # | Issue (RC1) | Review | Decision |
| --- | --- | --- | --- |
| 1 | ~17.6 MB of models downloaded before the menu (Medium) | Menu awaited all 11 GLBs; CarModel builds synchronously | **Fixed:** menu waits only for the selected car; the rest load in the background, one at a time; loading notice in the showroom; race waits for all models |
| 2 | Assets cached with `max-age=0, must-revalidate` only (Medium) | Static assets are served through the Worker `ASSETS` binding | **Fixed in Worker:** hashed `/assets/*` get a 1-year immutable cache; HTML, SPA fallback and unhashed files keep revalidation; API stays `no-store`; ETag preserved |
| 3 | Large `records-*.js` chunk 296 kB / 92 kB gzip (Medium) | Chunk held Career screen, Time Trial screen, their data and the menu | **Fixed:** Career and Time Trial screens load on first open; the 296 kB chunk is gone; initial app JS 429 → 363 kB raw, 128 → 111 kB gzip |
| 4 | Tier S header "ALL TIERS UNLOCKED · 100%" with 2 locked cars (Low) | `nextUnlockInfo` returned 100% for Tier S | **Fixed:** Tier S header counts won World titles (0 / 3 to 3 / 3) and names the remaining titles |
| 5 | Stat-sheet top speed ~10% high (Low) | Already fixed before RC1 | **No change needed:** confirmed by `selfcheck` against measured speeds |
| 6 | `?weather=rain` on `?play=1` overridden (Low) | `main.ts` always passed the saved start weather to the climate overrides | **Fixed:** a valid `?weather=` on the direct link wins; without it the saved setting is used |
| 7 | AI traffic incidents and rare slow laps; Hard → Expert gap on Desert 0.9% (Medium) | AI and traffic behaviour; tuning changes shift all race results | **Not changed:** documented; needs a dedicated AI/balance pass |
| 8 | Wet-race AI gaps smaller (Medium) | Same AI area | **Not changed:** documented |
| 9 | Finished AI keep driving (Low) | Cosmetic; results are correct | **Not changed:** documented; touching the AI loop risks the stable result logic |
| 10 | `/favicon.ico`, preview-only API 404, test handles (Low) | Test/hosting artefacts, handles kept for tools | **Not changed:** documented |

## 3. Changes implemented

| File | Change |
| --- | --- |
| `src/game/vehicle/ImportedCar.ts` | Per-model loader with one cached promise per model (`loadImportedModel`), `isImportedModelReady`, `ensureImportedModelForVehicle`, `preloadImportedModels` (all, before a race), `preloadRemainingImportedModels` (background order: small cars first, 7.5 MB `apex-gp.glb` last). No duplicate download: a model already loading or loaded is reused |
| `src/main.ts` | Menu waits for `getSave().garage.selectedVehicleId`'s model only; starts the background preload after the menu is created; removes the boot loader; race start awaits all models; `?weather=` on the direct link overrides the saved start weather; `?tt=1` loads the Time Trial records module on demand; `window.__career` / `window.__timetrial` are getters that return the screen after first open |
| `src/game/menu/CarShowroom.ts` | `applyLook` keeps the current car and shows a loading notice while a newly selected car model loads, then swaps the model and hides the notice. A failed load still falls back to the generated body |
| `src/game/menu/MainMenu.ts` | Career and Time Trial screens are created on first open with dynamic imports (guarded against double clicks and load errors); showroom loading notice wiring; type-only imports of the two screens |
| `src/game/career/labels.ts` (new) | Pure `raceTypeLabel`, so the menu and the game do not load the full career catalogue for one label |
| `src/game/career/catalog.ts` | Re-exports `raceTypeLabel` from `labels.ts`; all existing exports and data unchanged |
| `src/game/Game.ts` | Imports `raceTypeLabel` from `career/labels` |
| `src/game/career/requirements.ts` | `nextUnlockInfo` at Tier S counts won World titles (`finalPosition === 1` for the three Tier S championships) instead of a hard 100% |
| `server/worker.ts` | New `handleAsset`: hashed `/assets/*` (`200` or `304`) get `Cache-Control: public, max-age=31536000, immutable`; HTML, SPA fallback and other files get `public, max-age=0, must-revalidate`; ETag and body are passed through; API routes are unchanged (`no-store`, ghosts keep `max-age=300`) |
| `index.html` | Static boot loader (`APEX RUSH` / `LOADING SHOWROOM…` with a bar) and inline first-paint styles; removed when the menu or the game is ready |
| `src/menu.css` | Style for the showroom `LOADING VEHICLE MODEL…` notice |
| `docs/PUBLIC-ALPHA.md` (new) | Public-facing alpha notes: what is playable, what to expect in an alpha, save data, feedback route, links |
| `README.md` | Public alpha notice at the top with links to the alpha notes and known issues |
| `docs/release/KNOWN-ISSUES.md` | Updated: fixed items moved to "Fixed since RC1", new limits added, open items kept |
| `docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md` (new) | This report |

No gameplay rules, physics, AI values, rewards, prices, save fields, vehicles
or tracks were changed. No existing document was deleted.

## 4. Performance improvements measured

All numbers were measured on the production build in headless Chrome 159 on
Windows, local preview (no real network latency except where stated).

### 4.1 Startup model loading

| Item | RC1 | Now |
| --- | --- | --- |
| Car models requested before the menu is usable | 11 of 11 (about 17.5 MB of GLB) | 1 (selected car; `kestrel-07.glb` 0.36 MB on a new save) |
| Model bytes before the menu | ~17.5 MB | ~0.36 MB |
| Other models | waited before the menu | load in the background after the menu is usable |
| Duplicate downloads | — | none: 11 of 11 models requested exactly once |
| Model bytes of the 11 used GLBs | 18,112,036 bytes | same files, loaded later |

Measured loads (`postPerf.ts`, fresh storage, cache disabled):

- Local unthrottled: menu usable in **0.87 s** and **2.09 s** wall in two runs
  (RC1: 1.6–2.5 s); all 11 models finished loading **2.4–3.4 s** after
  navigation, after the menu was already usable.
- Throttled **600 kbps, 60 ms latency** (CDP network emulation): menu usable
  in **9.75 s** with only `kestrel-07.glb` requested. In RC1 this profile
  waited for all 11 models; the remaining 17.5 MB alone need about 4 minutes
  at 75 kB/s.
- Boot loader: seen before the menu and removed when the menu is shown.
- Garage: selecting an unloaded car (`aurelia-rs`) on the slow profile showed
  `LOADING VEHICLE MODEL…`, kept `kestrel-07` on stage, then swapped to the
  Aurelia RS model and hid the notice. `garage.ts` 9/9 on the desktop build.

### 4.2 Bundle

| File | RC1 | Now |
| --- | --- | --- |
| `records-*.js` | 296 kB (92 kB gzip) | **gone**; content split (see below) |
| Initial app JS (entry + shared menu/save/garage/online chunks, no three/rapier) | 429 kB raw / 128 kB gzip (entry 132 + records 296) | **363 kB raw / 111 kB gzip** (`index` 70.9, `save` 71.1, `garage` 181.6, `TimeTrialOnline` 25.0, `online` 9.8, `requirements` 4.5) |
| Initial JS incl. three vendor chunks | about 1,106 kB raw / 300 kB gzip | about 1,040 kB raw / 281 kB gzip |
| Largest app chunk | `records` 296 kB (92 kB gzip) | `garage` 182 kB (54 kB gzip) |
| Loaded on first Career / Time Trial open | already in the initial chunk | `CareerScreen` 22.7, `ResultsOverlay` 18.4, `TimeTrialScreen` 17.0, `records` 12.2, `requirements`/helper ≈ 4.6 kB (total ≈ 70 kB raw / ≈ 16 kB gzip) |
| CSS | 151 kB (27 kB gzip) | 151 kB (27 kB gzip) |

The initial app JavaScript dropped by **66 kB raw (15%) / 17 kB gzip (13%)**.
Career, online records and Time Trial keep working: `careerSim` 13/13 titles,
`garage` 9/9, `rcCareer` 18/18, `rcSmoke` 20/21, `postPerf` lazy-screen checks
pass.

### 4.3 Asset caching (Worker)

Local Worker test (`postWorkerCache.ts`, mock `ASSETS` binding, 15/15):

| Request | Cache-Control | ETag |
| --- | --- | --- |
| `/assets/index-*.js`, `/assets/*.wasm` (200) | `public, max-age=31536000, immutable` | kept |
| `/assets/index-*.js` with `If-None-Match` (304) | `public, max-age=31536000, immutable` | kept |
| `/`, `/index.html`, SPA deep path | `public, max-age=0, must-revalidate` | kept |
| `/models/cars/*.glb` (unhashed name) | `public, max-age=0, must-revalidate` | kept |
| `/api/*` | `no-store` (unchanged) | — |

Safety: only Vite content-hashed files under `/assets/` are long-cached. A
new build gets new file names, so an old cached file cannot block a release.
HTML always revalidates. Unhashed models revalidate, so a changed model is
picked up. The live host still has the RC1 headers until the new Worker is
deployed.

## 5. Tests performed (final build, 26 December 2026)

The live-site checks in this table were read-only probes of the RC1 host
before the deploy. Section 8 has the checks on the new live build.

Automated checks — all on the final working tree / `vite preview` build:

| Test | What it checks | Result |
| --- | --- | --- |
| `bun run typecheck` | TypeScript | pass |
| `bun run selfcheck` | Save, garage, upgrades, career, rewards, timing, records, ghosts, online validation, top speeds | 786/786 pass |
| `bun run careerSim` | 5 driver profiles, Tier D to Tier S | 5 profiles: 13/13 championships, 37/37 rounds; replays 0/0/0/6/12 |
| `bun run build` | Production build | pass (530 ms) |
| `bun run build:site` | Dist + Worker bundle | pass; `worker.js` 39,091 B, `manifest.json` present |
| `postPerf.ts` (Chrome 159, hardware GL) | Boot loader, models requested at menu time (fast + 600 kbps throttled), one request per model, garage loading notice and swap, `?play=1&weather=rain` / `?play=1`, lazy Career and Time Trial, console errors | 14/14 pass, 0 page errors |
| `postWorkerCache.ts` | Worker cache headers, 304 with ETag, HTML/model revalidate, API no-store, Tier S header logic | 15/15 pass |
| `rcSmoke.ts` Chrome 159 (hardware GL) | Menu, 6 screens, settings, Career, Time Trial, Endless race with real keys, pause/resume, resize, HUD | 20/21 |
| `rcSmoke.ts` Edge 159 (software GL) | Same | 20/21 |
| `rcMobile.ts` (Chromium 390×844, 360×640, 320×568, 844×390 touch emulation) | Menu screens, Career bar, touch controls, rotate, pause, small phones | 18/18 |
| `rcCareer.ts` (Chrome) | Career ENTER RACE dock/bar on desktop and touch sizes, real mouse click starts race | 18/18 |
| `garage.ts` (Chrome) | Garage list, filters, preview, select, persistence, Tier S completion lock message | 9/9 |
| `postShots.ts` + viewed screenshots | Boot loader at 1280×720 and 390×844, menu, garage loading notice, garage after model swap | viewed, fit ok, notice no longer overlaps the drag hint |
| Live read-only probes | Home, served build/version, headers, ETag/304, API health/leaderboard, SPA fallback, favicon | pass; live site is still RC1 |
| Static audit | `dist/index.html` links, all 11 used GLBs present, no source maps, dev audio bench absent | pass |

Failures:

- `rcSmoke` (Chrome and Edge): 1 failed check in each run is the known
  test-environment artefact — `POST /api/players` returns 404 on
  `vite preview` because it has no Worker (Edge also logged the known
  `/favicon.ico` 404 on preview). The same routes answer on the live host.
  It is not a product failure. No other check failed.

Not performed in this pass:

- Full 31-round driving run, 20-run AI benchmark, long-distance races (see
  RC1 report; gameplay code unchanged).
- Chrome software-GL smoke (Edge software GL and Chrome hardware GL were run).
- Live-site smoke of the new build: done after the deploy (section 8).

Needs real devices or human players (not automated):

- Desktop Firefox and Safari; Mobile Safari / iOS; real Android and iOS
  phones (only Chromium device emulation was used).
- Audible audio (headless has no sound device).
- Real-GPU mobile frame rate and real mobile network load times (network
  throttling was used here).
- Human playthrough of the opening Career rounds, handling feel, and the
  loading experience on a real phone.

## 6. Remaining known issues

Full list in `docs/release/KNOWN-ISSUES.md`. Open items after this pass:

- Medium: AI traffic incidents and rare slow laps (Hard → Expert gap 0.9% on
  Desert); smaller wet-race AI gaps. Both need a dedicated AI/balance pass.
- Low: long total career; total car collection cost; finished AI keep
  driving; first Career/Time Trial open loads a small extra script; race
  start waits for models still loading; unhashed `/models/` files are
  revalidated (not long-cached); preview-only API 404; `/favicon.ico` SPA
  fallback; test handles and deep links in the bundle.
- Online limits unchanged: guest identity only, non-unique names, upgrades
  and weather not separated on boards, heuristic validation, no seasonal
  rewards.

## 7. Recommended next milestone

1. **Done — deploy this pass:** commit `7a6ac89` pushed, preview and production
   deployed, live cache headers and live smoke verified (section 8).
2. **Public Alpha RC2 / real-device validation:** test on one real Android
   phone and one real iPhone (load time on mobile data, the showroom loading
   notice, touch controls, rotation, audio), plus desktop Firefox if it is
   supported.
3. **Human playthrough:** opening Career rounds, one Time Trial, one Endless
   Drive race; judge handling feel and the new loading experience.
4. **After that, a dedicated AI/balance pass:** traffic incidents, slow laps,
   Desert Hard → Expert gap, wet gaps, finished AI behaviour. Keep changes
   isolated and re-run the AI benchmark.

## 8. Deploy and live verification (26 December 2026)

- Commit `7a6ac89` ("Post-deployment alpha pass: faster menu start, asset
  cache, lazy screens") pushed to `origin/main` (exit 0).
- `bun run build:site`: exit 0; `worker.js` 39,091 B; new entry
  `assets/index-BmFkzvqx.js`, CSS `assets/index-ocC_lWuO.css`.
- Preview deploy: requestId `apex-rush-7a6ac89-preview-01`, state succeeded,
  completed 23:01:42 UTC; `sites inspect` shows preview `published: true`.
  The preview URL served the new build and the new cache headers (the first
  request after the deploy still returned the old cached HTML once; the next
  request returned the new build).
- Production deploy: requestId `apex-rush-7a6ac89-prod-01`, state succeeded,
  completed 23:02:39 UTC; `sites inspect` shows production `published: true`
  with the new deploy time.
- Live host `https://apex-rush.freebuff.site` after the deploy:

| Request | Result |
| --- | --- |
| `/` | 200, `public, max-age=0, must-revalidate`; links `assets/index-BmFkzvqx.js` and `assets/index-ocC_lWuO.css`; HTML contains the boot loader (`LOADING SHOWROOM`) |
| `/assets/index-BmFkzvqx.js` | 200 `text/javascript`, `Cache-Control: public, max-age=31536000, immutable`, ETag `"09a0f5731369497bfc7ba03ee5f7a934"`; contains `V1.0.0-ALPHA` twice and `LOADING VEHICLE MODEL` |
| Entry JS with `If-None-Match` | 304 Not Modified, same ETag, `public, max-age=31536000, immutable` |
| `/assets/index-ocC_lWuO.css` | 200 `text/css`, `public, max-age=31536000, immutable`, ETag; 304 with the same ETag; contains `mm-showroom-loading` |
| Lazy chunks (`garage`, `CareerScreen`, `TimeTrialScreen`, `save`) | 200, `public, max-age=31536000, immutable` |
| `/models/cars/kestrel-07.glb` | 200, `public, max-age=0, must-revalidate`, ETag |
| `/career/deep-link` (SPA fallback) | 200 `text/html`, `public, max-age=0, must-revalidate` |
| `/api/health` | 200, `Cache-Control: no-store` |
| `/api/leaderboard?circuit=coastal` | 200 |
| `/favicon.ico` / `/favicon.svg` | 200 `text/html` (fallback) / 200 `image/svg+xml` |

- Live smoke tests against `https://apex-rush.freebuff.site/` in headless
  Chrome 159 (hardware GL):
  - `postPerf.ts` with live base: **14/14**, 0 page errors. Boot loader shown
    and removed; menu usable with the selected car before the 11-model
    preload; all 11 models loaded once; throttled 600 kbps load shows only
    `kestrel-07.glb` at menu; garage loading notice and swap work; direct
    link `?play=1&weather=rain` starts in rain and `?play=1` uses the saved
    clear weather; Career and Time Trial open lazily.
  - `rcCareer.ts` with live base: **18/18**. Desktop dock and bottom bar at
    1280×720, 1366×768, 1440×900, 1280×800, 1024×600, 800×600; landscape and
    small-phone touch sizes; a real mouse click on the pinned ENTER RACE at
    1280×720 started the Career race from the deployed build; 0 page errors.
- Remaining on this deploy: the checks above are automated (headless Chrome
  and HTTP probes). Real browsers on real devices, audible audio and a
  human playthrough are still not verified; see section 6 and
  `docs/release/KNOWN-ISSUES.md`.
