# APEX RUSH v1.0.0-alpha — Release Checklist

Date: 26 December 2026. This checklist was first written for RC1 on top of
commit `2c9149d` and was updated for the deployed post-deployment build
(commit `7a6ac89`, live since 23:02 UTC on 26 December 2026). Test scripts and
JSON output are in `C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/career-out/`
(not in the repository).

Result: **PASS** = checked in this pass or in a named earlier report on the
same code; **FAIL** = check failed; **UNVERIFIED** = no test was possible.

## 1. Automated logic checks (run today on the RC tree)

| Check | Result | Evidence |
| --- | --- | --- |
| `bun run typecheck` | PASS | exit 0 |
| `bun run selfcheck` | PASS | 786 checks passed |
| `bun run careerSim` | PASS | 5 profiles: 13/13 titles, 37/37 rounds; replays 0 / 0 / 0 / 6 / 12 |
| `bun run build` | PASS | exit 0, 574 ms |
| `bun run build:site` | PASS | exit 0, `freebuff-sites-build/` rebuilt |

## 2. Gameplay regression

| Area | Result | Evidence |
| --- | --- | --- |
| Career progression D → S | PASS | `careerSim` today (5 profiles reach S). Full 31-round automated drive at `2c9149d` (strong, average), see `docs/CAREER-PLAYTHROUGH-REPORT.md` §2, §9. Not re-driven on the RC build |
| Championship unlock requirements | PASS | `selfcheck` today; `openwheel.ts` 6/6 at `2c9149d` (APEX FW after National Open Wheel Series, APEX GP win-gated, A/S open-wheel enterable) |
| XP and CR rewards | PASS | `selfcheck` today; `econcalc.ts` replay at `2c9149d` |
| Vehicle purchase and upgrade costs | PASS | `selfcheck` today; `garage.ts` 9/9 today on the RC build |
| Replay rewards (50%) and stored best results | PASS | `selfcheck` today; replay checks in the full drive at `2c9149d` |
| Stored personal bests and ghosts | PASS | `selfcheck` today |
| AI difficulty progression | PASS | `aidiff.ts` 20 runs (5 circuits × 4 settings) at `2c9149d`; AI code unchanged since. See playthrough report §5. Not repeated |
| Long-distance races (15–25 laps) | PASS | `docs/RACE-DISTANCE-REPORT.md`; 20 strong / 24 average races of 15+ laps in the full drive. Not repeated |
| Open-wheel championship progression | PASS | `careerSim` today; `openwheel.ts` 6/6 at `2c9149d` |
| Garage | PASS | `garage.ts` re-run today on the RC build: 9/9 (catalogue, preview, select, persistence, credits) |
| Career ENTER RACE on desktop (720p fix) | PASS | `rcCareer.ts` 18/18 on the RC build: 1280×720, 1366×768, 1440×900, 1280×800 pinned dock in view and clickable at first load; 1024×600, 800×600 and 844×390 one-column bottom bar in view and clickable; real mouse click starts a Career race; 390×844, 360×640, 320×568 bottom bar unchanged |
| Save data persistence | PASS | `selfcheck`; `rcSmoke` today: a settings change survives reload; Career/end-of-run saves reload in the full drive |
| Browser console errors | PASS with note | Desktop `rcSmoke` today: 0 exceptions, 0 failed requests; the only console error is `POST /api/players` 404 on `vite preview` (no Worker there; expected, not a product bug). Mobile: 0 errors. Live site: 0 errors (`live.ts` 3/3 at `2c9149d`) |
| Runtime exceptions | PASS | 0 in desktop and mobile RC runs |
| Loading failures | PASS | All index assets and the 11 used GLB models present and loaded; `netFails` empty on local and live runs |
| Lazy Career / Time Trial screens | PASS | `postPerf.ts` 14/14 local and 14/14 live; Career and Time Trial open from the menu after lazy load |
| Direct-link weather (`?weather=rain`) | PASS | `postPerf.ts` live: rain on the link, saved weather without the parameter |
| Tier S Career header | PASS | `postWorkerCache.ts` 15/15 logic checks (0 / 3 = 0%, 1 / 3 = 33%, 3 / 3 = 100%) |

## 3. Cross-platform checks

| Check | Result | Evidence |
| --- | --- | --- |
| Desktop Chrome 159 (software GL) | PASS (20/21) | `rc-smoke-chrome.json`; re-run on the final RC build; the 1 fail is the expected preview API 404 |
| Desktop Chrome 159 (hardware GL) | PASS (20/21) | `rc-smoke-chrome-gpu.json`; re-run on the final RC build; 59.7 fps at 1280×720 |
| Desktop Edge 159 | PASS (20/21) | `rc-smoke-edge.json`; re-run on the final RC build; the 1 fail is the expected preview API 404 |
| Desktop Firefox | UNVERIFIED | Firefox is not installed on the test machine |
| Mobile Chrome on Android | UNVERIFIED (real device). Emulation PASS | `rcMobile.ts` 18/18 on Chromium emulation (touch events, 390×844, 360×640, 320×568, 844×390) |
| Mobile Safari on iOS | UNVERIFIED | No Safari or iOS device |
| Responsive layouts | PASS | Desktop menu screens at 1280×720 and 800×600 / 1024×600 in game; Career ENTER control in view at first load at 1280×720, 1366×768, 1440×900, 1280×800 (pinned dock), 1024×600, 800×600, 844×390 (bottom bar), 390×844, 360×640, 320×568; mobile menu screens, small phones |
| Touch controls | PASS (emulation) | 9 touch buttons in viewport portrait and landscape; GAS, steer, pause by real touch events |
| Menu navigation | PASS | All 6 menu screens open with a real click, with content and no horizontal overflow (Chrome, Edge, GPU Chrome, mobile emulation) |
| HUD positioning | PASS | HUD panels in viewport at 1280×720, 1024×600, 800×600, 390×844, 844×390 |
| Performance and loading | PASS with limits | 59.7 fps hardware GL desktop (RC pass); menu waits only for the selected car (0.36 MB); the other 10 models load in the background; 600 kbps throttled menu 9.75 s; real mobile fps not measured |
| Audio behaviour | PARTIAL / UNVERIFIED audible output | AudioContext exists and is `running`, no exceptions; headless has no sound device, so audible playback was not checked |
| Screen resizing and orientation | PASS | Desktop in-race resize 800×600 → 1024×600 → 1280×720; mobile rotation 390×844 ↔ 844×390 while racing (canvas, HUD, touch layer) |

## 4. Performance and stability

| Check | Result | Evidence |
| --- | --- | --- |
| Initial loading | PASS | Menu usable in 0.87–2.09 s wall on local preview (GPU Chrome) with only the selected car model; all 11 models load once in the background; 600 kbps throttled menu usable in 9.75 s with 1 model; live menu reached in 2.09 s in the accessibility check |
| Asset loading and caching | PASS | Live site: hashed `/assets/*` return `public, max-age=31536000, immutable` with ETag and `304 Not Modified` on revalidation; HTML, SPA fallback and `/models/*` return `public, max-age=0, must-revalidate` with ETag; API `no-store` |
| Memory usage | PASS (headless) | JS heap 31.5 MB used / 84.7 MB total after race start (GPU Chrome); 14.0 MB used with software GL; 2,679–2,966 DOM nodes |
| Rendering performance | PASS (desktop headless) | 59.7 fps at 1280×720 with hardware GL; software GL about 0.7–1 fps (test-environment limit) |
| Frame-rate stability | PASS (headless) | 3 s sample; `rcSmoke` measurement |
| Physics performance | PASS (from earlier report) | 0.29–1.14 ms per `driver.step` + `fixedStep` for all cars (`docs/CAREER-PLAYTHROUGH-REPORT.md` §4, §5). 16.7 ms budget at 60 Hz |
| AI performance | PASS (from earlier report) | Included in the step cost above; no permanent stalls in 38/42 races |
| Mobile performance | UNVERIFIED | Only desktop-Chromium emulation was possible; no real Android/iOS device |
| Production bundle size | PASS with note | `dist/` 25 MB: assets 4.7 MB (JS/CSS) + models 21 MB. First-load app JS about 363 kB (111 kB gzip), down from 429 kB (128 kB gzip); the 296 kB `records` chunk is gone; largest app chunk `garage` 182 kB (54 kB gzip) |

## 5. Production build

| Check | Result | Evidence |
| --- | --- | --- |
| Production build completes | PASS | `bun run build` exit 0; `bun run build:site` exit 0 |
| TypeScript checks pass | PASS | `bun run typecheck` exit 0 |
| Required assets included | PASS | 16 public files all in `dist/`; index references exist; 13 GLB models present |
| No missing imports or broken asset paths | PASS | All `dist/index.html` script/CSS links exist; all GLB paths resolve; no `loadingFailed` in browser runs |
| Game launches from the production build | PASS | Chrome, Edge, GPU Chrome: menu, Career, Time Trial, Endless Drive race start |
| Routing and refresh work | PASS | `?career=1` reload path and deep links return 200 (SPA fallback) on preview and on the live site; in-game menu reload tested |
| No dev-only dependencies or debug interfaces | PASS with note | No source maps; no `@vitejs/devtools` or `react-refresh`; `DEV_UNLOCK_ALL_VEHICLES` false in prod; audio bench now dev-only and removed from bundle. Test handles (`window.__apex`, `__menu`, deep links) remain on purpose; see known issues |
| Version marks | PASS | Menu chip and footer `V1.0.0-ALPHA` on desktop and mobile; `package.json` `1.0.0-alpha` |

## 6. Documentation and versioning

| Item | Result | File |
| --- | --- | --- |
| Public Alpha release notes | DONE | `docs/release/RELEASE-NOTES-v1.0.0-alpha.md` |
| Feature overview | DONE | `docs/release/FEATURES.md` |
| Known issues and limitations | DONE | `docs/release/KNOWN-ISSUES.md` |
| Controls guide | DONE | `docs/release/CONTROLS.md` |
| Browser and device requirements | DONE | `docs/release/REQUIREMENTS.md` |
| Version information | DONE | `docs/release/VERSION.md` |
| Release checklist | DONE | this file |
| RC1 report | DONE | `docs/PUBLIC-ALPHA-RC1-REPORT.md` |
| Existing documentation preserved | PASS | No existing doc changed or removed |
| Public alpha notes | DONE | `docs/PUBLIC-ALPHA.md` |
| External tester guide | DONE | `docs/EXTERNAL-TESTING-GUIDE.md` |
| External testing feedback template | DONE | `docs/EXTERNAL-TESTING-FEEDBACK.md` |
| External testing preparation report | DONE | `docs/EXTERNAL-TESTING-PREPARATION-REPORT.md` |
| Commit / push / deploy | DONE | Approved by the user. RC1 `8752659` deployed at 22:15 UTC; post-deployment commit `7a6ac89` pushed to `main`, preview `23:01:42 UTC`, production `23:02:39 UTC` on 26 December 2026; docs commit `19a475f` pushed |
| Live site after deploy | PASS | `https://apex-rush.freebuff.site` serves `assets/index-BmFkzvqx.js` + `assets/index-ocC_lWuO.css` (commit `7a6ac89`), `published: true`; `/api/health` 200, leaderboard 200, deep path 200; `postPerf.ts` live 14/14; `rcCareer.ts` live 18/18; external accessibility check `externalCheck.ts` live 23/23 (desktop + mobile emulation, controls, no dev text) |
| GitHub release | NOT CREATED | Not requested |

## 7. Open items before or during public alpha

1. Test on at least one real Android phone and one real iPhone (and Firefox
   on desktop if Firefox is supported).
2. Listen to the audio on a real device (load, engine, ambience, UI).
3. Run the external testing sessions and collect real tester feedback
   (guides prepared; no external testers have tested yet).
4. Create a GitHub release entry for v1.0.0-alpha if wanted (not created).

Resolved since RC1: the ~17.6 MB model preload is now progressive (menu waits
only for the selected car) and the Worker sets safe cache headers for
versioned assets; see `docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md`.
