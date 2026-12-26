# APEX RUSH — Public Alpha RC1 Report

Date: 26 December 2026
Release prepared: **APEX RUSH v1.0.0-alpha** (Public Alpha Release Candidate 1)
Base: commit `8752659` on `main` (the RC1 commit on top of `2c9149d`), pushed and
deployed to `https://apex-rush.freebuff.site` on 26 December 2026.
Build tested: production static build (`vite preview`, `http://127.0.0.1:4173`)
and the hosted Worker build where noted.

**Final status: READY WITH KNOWN LIMITATIONS**

No Critical or High issue was found in this pass. The release is ready for a
public alpha with the limits in this report. The main limits: tests were
automated only (no human playthrough), desktop Firefox and Safari/iOS were not
tested, real Android and iOS devices were not tested, and audible sound was not
confirmed. The Medium desktop Career ENTER RACE issue from the first RC pass was
fixed and verified (section 5).

---

## 1. Overall release-readiness assessment

The game is stable and playable on desktop Chromium and in mobile Chromium
emulation. All logic checks pass, the production build passes, every required
asset is present, and the game boots, navigates, saves, starts races, pauses,
resumes and resizes with no runtime exception on the tested browsers. The
online API answers on the live host.

Three items demand a decision before a wider launch, but none of them blocks
the automated Play/build checks:

- No human playthrough and no real-phone or Firefox/Safari test was possible
  in this environment.
- The first load downloads about 17.6 MB of car models before the menu is
  usable.
- Hosted assets are cached with revalidation only (`max-age=0,
  must-revalidate`, ETag / 304).

What was not re-tested in this pass: the full 31-round driving run, the
20-run AI difficulty benchmark and the long-distance races. Those tests are
reported in existing reports on the same gameplay code (`2c9149d`); the RC
changes do not touch gameplay. Progression was re-checked with `careerSim`
and `selfcheck`.

## 2. Tests performed

New in this RC pass (all on the production build and the RC working tree):

| Test | What it does | Result |
| --- | --- | --- |
| `bun run typecheck` | TypeScript check | pass |
| `bun run selfcheck` | Logic checks: save, garage, upgrades, career, rewards, timing, records, ghosts, online validation | 786/786 pass |
| `bun run careerSim` | Career model from Tier D to Tier S, 5 driver profiles | pass, all profiles |
| `bun run build` | Production static build | pass |
| `bun run build:site` | Static build + Worker bundle for Sites | pass |
| `rcSmoke.ts` (Chrome, software GL) | Menu load, version, 6 menu screens, settings persistence, Career, Time Trial, Endless Drive race with real key events, pause/resume, resize, HUD, console errors | 20/21 |
| `rcSmoke.ts` (Edge, software GL) | Same as above | 20/21 |
| `rcSmoke.ts` (Chrome, hardware GL) | Same as above, plus frame rate | 20/21 |
| `rcMobile.ts` (Chromium mobile emulation) | 390×844 menu screens, Career bottom bar, race touch controls, rotate to 844×390 while racing, GAS touch, PAUSE touch in landscape, 360×640 and 320×568 | 18/18 |
| `garage.ts` | Garage with the end-of-run save: list, filters, preview, select, persistence | 9/9 |
| `rcShots.ts` | Screenshots of desktop menu, mobile menu, desktop Career (viewed) | captured |
| `rcCareer.ts` | Career ENTER RACE on desktop and touch: first load, scroll and bottom at 1280×720, 1366×768, 1440×900, 1280×800, 1024×600, 800×600; real mouse click on ENTER; 844×390 landscape touch; 390×844, 360×640, 320×568; screenshots viewed | 18/18 on the local production build and 18/18 again on the live site after the deploy |
| Static asset audit | `dist/index.html` links, GLB model paths, public files in `dist/`, dev-only strings, source maps | pass |
| Live host read-only probes | `/api/health`, `/api/leaderboard`, ETag/304, SPA deep link, cache headers | pass |

Existing reports used, not repeated (same gameplay code, see section 3):
- `docs/CAREER-PLAYTHROUGH-REPORT.md` — full automated Career drive at
  `2c9149d` (strong and average profiles, 31 rounds each), AI difficulty
  benchmark, garage, mobile, open-wheel check.
- `docs/CAREER-VALIDATION-REPORT.md`, `docs/BALANCE-REPORT.md`,
  `docs/RACE-DISTANCE-REPORT.md` — AI consistency, balance, race distances and
  long races.
- `docs/SEASON1-ONLINE-REPORT.md`, `docs/SEASON1-CONTINUATION-REPORT.md` — online API, D1/R2, leaderboard hub.
- `docs/MODEL-INTEGRATION-REPORT.md`, `docs/GT-LIVERY-REPORT.md` — models.

One failed check in each `rcSmoke` run is a test-environment artefact, not a
product bug: `vite preview` serves the static game only, so the menu's
`POST /api/players` gets 404 and the browser logs a console error. The same
route works on the hosted site (section 9). No other check failed.

## 3. Tests passed and failed

Passed in this pass:
- All logic checks: typecheck, selfcheck (786), careerSim, build, build:site.
- Desktop Chrome and Edge: menu, all 6 menu screens, settings saved across
  reload, Career, Time Trial, race start, real-key throttle, speed gain, HUD
  in view, pause/resume, resize 800×600 / 1024×600 / 1280×720.
- Mobile Chromium emulation: 6 menu screens without overflow at 390×844,
  Career bottom bar ENTER RACE in view, 9 touch buttons in view, touch GAS,
  steer, PAUSE, rotation to landscape, pause card fit in 844×390, small
  phones 360×640 and 320×568, zero page errors.
- Garage 9/9.
- Production build and asset audit.
- Version marks `V1.0.0-ALPHA` visible on desktop and mobile.

Failed:
- None in the product.

Not verified (no test possible here):
- Desktop Firefox (not installed).
- Mobile Safari / iOS (no device or simulator).
- Real Android phone (only Chromium device emulation; not a real device).
- Audible audio output (headless has no sound device; AudioContext runs).
- Real-GPU mobile frame rate and real-network load time.
- Human playthrough (all results are automated).

## 4. Bugs discovered

Classified with the requested scale.

| # | Severity | Issue | Status |
| --- | --- | --- | --- |
| 1 | Low | The menu showed version `V1.0`, not the release version | Fixed |
| 2 | Low | `package.json` / `package-lock.json` version was `0.0.0` | Fixed |
| 3 | Low | The development audio bench (`?audioDemo=1`, task: "Temporary audio test bench") was reachable in the production build and added a 14.5 kB chunk | Fixed (dev-only) |
| 4 | Medium | First load downloads ~17.6 MB of models before the menu is usable | Open, documented; not changed (risk to showroom start-up) |
| 5 | Medium | Hosted assets use `max-age=0, must-revalidate` with ETag, no long cache | Open, documented (hosting config) |
| 6 | Medium | At 1280×720 on desktop, Career ENTER RACE was below the fold (y = 1060) in the scrollable right panel; the bottom ENTER bar showed only at ≤640 px width | Fixed: pinned action row above 1180 px width, bottom enter bar at ≤1180 px |
| 7 | Low | Career header at Tier S says "ALL TIERS UNLOCKED · 100%" while 2 win-gated titles remain locked | Open, documented |
| 8 | Low | `/favicon.ico` is not a file (SPA fallback returns HTML; 404 on `vite preview`) | Open, documented |
| 9 | Low | Test handles and deep links remain in the production bundle by design | Open, documented |

Observed but not product bugs:
- `POST /api/players` 404 on `vite preview`: the preview has no Worker. On the
  hosted site the API answers.
- Headless software GL runs at 0.7–1 fps at 1280×720 and 1.5–1.9 fps at
  390×844. Headless hardware GL runs the same build at 59.7 fps.
- The first test scripts had harness faults (opacity read during a transition,
  a nested JSON field not parsed, pause read before the next frame, speed
  threshold too high at 1 fps). Each was fixed in the harness; the product
  checks were then re-run. No product check was skipped or weakened.

Carried-over known issues from earlier reports (not regressions, all Medium or
Low): traffic incidents and slow laps, smaller wet AI gaps, finished AI keep
circulating, stat-sheet top speed ~10% high, `?weather=rain` on the direct
play link, guest-only online identity, names not unique, upgrades/weather not
separated on boards, heuristic validation, seasonal rewards not built.
Details in `docs/release/KNOWN-ISSUES.md`.

## 5. Fixes implemented

Only these changes were made:

| File | Change | Why |
| --- | --- | --- |
| `src/game/menu/MainMenu.ts` | Build chip and footer text `V1.0` → `V1.0.0-ALPHA` | Versioning requirement; Low bug 1 |
| `package.json`, `package-lock.json` | `"version": "1.0.0-alpha"` | Versioning requirement; Low bug 2 |
| `src/main.ts` | `?audioDemo=1` bench enabled only when `import.meta.env.DEV`; one comment line added | Remove a development-only interface from the release; Low bug 3. No gameplay change |
| `src/game/career/CareerScreen.ts` | Wrapped the round-card ENTER RACE and GARAGE row and the selected-car note in `.cr-enter-dock` | Desktop Career ENTER RACE below the fold; Medium bug 6 |
| `src/career.css` | Above 1180 px width `.cr-enter-dock` is pinned to the bottom of the Career scroll area; at 1180 px and less the dock scrolls normally and the existing bottom enter bar (`.cr-mobile-cta`) is shown; 640 px and less styles unchanged | Same |
| `docs/release/*`, `docs/PUBLIC-ALPHA-RC1-REPORT.md` | New release documents | Section 8 requirement |

No gameplay system, balance value, save field, content item or deployment
configuration was changed. No existing document was changed or removed.
The production `freebuff-sites-build/` output was rebuilt from the new tree
(not deployed).

## 6. Performance findings

Measured on the production build in headless Chrome 159 on Windows, local
preview (no network latency):

| Item | Value |
| --- | --- |
| Menu navigation timing | DOMContentLoaded 93 ms, load 93 ms (hardware GL run); 74–128 ms in software/Edge runs |
| Menu usable (wall, incl. navigate) | 1.6–2.5 s |
| Initial resources | 19 resources, 18,010 kB (17.6 MB). Largest: `apex-gp.glb` 7.55 MB, `s-tier-gt.glb` 2.68 MB, `a-tier-gt.glb` 2.55 MB, `vortex-fw.glb` 2.50 MB, `vesper-gt.glb` 0.36 MB, `kestrel-07.glb` 0.36 MB |
| Race start (wall, headless) | 7.5–10.4 s from menu click to canvas (includes model work in headless) |
| Frame rate, 1280×720 | **59.7 fps** hardware GL (headless Chrome 159); 0.7 fps software GL (SwiftShader); 1.0 fps Edge software GL |
| Speed with throttle held | 41.3 mph after 2.6 s (hardware GL run) |
| JS heap after race start | 31.5 MB used / 84.7 MB total (hardware GL); 14.0 MB used (software GL) |
| DOM nodes | 2,679–2,966 |
| Audio context | present, state `running`, muted false |
| Physics + AI step | 0.29–1.14 ms per step for all cars, from the earlier reports (budget 16.7 ms at 60 Hz) |
| Bundle | `dist/` 25 MB: assets 4.7 MB + models 21 MB. Entry 132 kB (36 kB gzip), career chunk 296 kB (92 kB gzip), `Game` 198 kB (64 kB), three 678 kB total (172 kB gzip), rapier 294 kB total (52 kB gzip), CSS 150 kB (27 kB gzip) |
| Caching on the live host | ETag present; second request with `If-None-Match` returns `304 Not Modified`; `Cache-Control: public, max-age=0, must-revalidate` |
| Site build | `freebuff-sites-build/` 26 MB, `worker.js` 38.5 kB |

Findings:
- The 17.6 MB model preload at startup is the largest performance risk for
  mobile and slow networks. An optimisation was considered (deferring the
  preload) and not done in RC1: the menu showroom and scene building rely on
  models being ready, and the change cannot be validated enough for this
  release.
- Rendering at 59.7 fps at 1280×720 means the browser is at its 60 Hz cap.
- Headless software frame rates are not a device measurement and were not used
  to judge mobile performance.

## 7. Desktop compatibility results

All desktop tests: headless on Windows 11 with the production build.

| Browser | Version | Result | Notes |
| --- | --- | --- | --- |
| Chrome | 159.0.8154.113 | 20/21 `rcSmoke` | Only fail: expected preview API 404. All screens, Career, Time Trial, race, keys, pause, resize ok |
| Chrome (hardware GL) | 159.0.8154.113 | 20/21 `rcSmoke` | 59.7 fps; same single expected fail. Also requested `/favicon.ico` (404 in preview) |
| Edge | 159.0.4402.78 | 20/21 `rcSmoke` | Same behaviour and same single expected fail |
| Firefox | — | **Not tested** | Not installed on this machine |

Desktop versions of the RC build's menu and Career screens were viewed
(`rc-desktop-menu.png`, `rc-desktop-career.png`): the `V1.0.0-ALPHA` chip fits
next to the wordmark, the footer shows `APEX RUSH · V1.0.0-ALPHA`, and the
desktop Career layout has no mobile bar. The viewed Career screenshot at
1280×720 also showed that the round card's ENTER RACE button was below the fold
(measured y = 1060, inside the scrollable right panel). That issue was fixed:
on the new build it is pinned at the bottom of the viewport (y = 640 to 686 at
1280×720, fully in view and clickable). The new screenshots
`rc-career-1280x720.png`, `rc-career-1024x600.png` and `rc-career-390x844.png`
were viewed: the pinned row at 1280×720, the bottom bar at 1024×600 and the
unchanged mobile bar at 390×844.

## 8. Mobile compatibility results

Chromium mobile emulation (touch events enabled) on the production build —
**not real devices**:

| Check | Result |
| --- | --- |
| 390×844 menu and all 6 menu screens, no horizontal overflow | pass |
| 390×844 Career bottom bar: ENTER RACE inside the viewport, enabled | pass |
| Touch controls (GAS, BRAKE, ◀, ▶, NITRO, DRIFT, PAUSE, CAM, RESET) inside the viewport, portrait and landscape | pass |
| HUD panels inside the viewport, portrait 390×844 and landscape 844×390 | pass |
| Rotation while racing 390×844 → 844×390: canvas follows (844×390 at dpr 2), HUD and touch layer in view | pass |
| Touch GAS: throttle 1, button pressed, speed builds, release clears | pass |
| Touch PAUSE in landscape: pause card fits 844×390 | pass |
| Small phones 360×640 and 320×568: menu, Play screen and Career with ENTER bar fit | pass |
| Page errors during mobile checks | 0 |
| Mobile screenshot 390×844 menu viewed: footer `APEX RUSH · V1.0.0-ALPHA` centred, fits | pass |

Real devices: **not tested** (no Android phone or iPhone available). Mobile
Chrome on Android and Mobile Safari on iOS remain unverified. Audio on mobile
and real mobile frame rate remain unverified.

## 9. Production build results

- `bun run typecheck`: exit 0.
- `bun run build`: exit 0, 574 ms. `dist/` 25 MB.
- `bun run build:site`: exit 0. `freebuff-sites-build/` has `worker.js`
  (38,503 bytes), `manifest.json` (entrypoint `worker.js`, assets `assets`,
  SPA true), 26 MB total.
- Assets: all 16 public files are in `dist/`; all script and CSS links in
  `dist/index.html` exist; all 13 GLB models (8 cars, 5 formula) and
  `CREDITS.txt` exist; all GLB paths used in the source resolve.
- Dev-only audit: no `.map` files; no `@vitejs/devtools` or `react-refresh`
  strings; `import.meta.env` absent; `DEV_UNLOCK_ALL_VEHICLES` false in
  production; `audio-demo` chunk absent; `V1.0.0-ALPHA` present twice in the
  entry bundle. The Vite `__vite__mapDeps` preload helper is the only
  `__vite_` string. Test handles (`window.__apex`, `__menu`, `__career`,
  `__timetrial`) and the deep links remain on purpose.
- Launch: Chrome, Edge and hardware-GL Chrome boot the production build from
  `vite preview`; the menu, Career, Time Trial and an Endless Drive race start.
- Routing and refresh: `/?career=1` and an unknown deep path return 200 (SPA
  fallback) on preview; on the live site a deep path returns 200 `text/html`.
  In-game save survives reload.
- Deploy of this RC (commit `8752659`): first to preview (deploy succeeded),
  checked, then to production (deploy succeeded, 22:15:34 UTC). `sites inspect`
  shows production `published: true` with the new deploy time.
- Live host after the deploy:
  - `https://apex-rush.freebuff.site/` returns 200 and references the RC
    build: `assets/index-m7N-qUUT.js` and `assets/index-NzCt4TNz.css`.
  - The served CSS contains `cr-enter-dock`; the served entry JS contains
    `V1.0.0-ALPHA` twice.
  - `/api/health` 200 (`db: true`, `storage: true`), `/api/leaderboard?circuit=coastal`
    200, an unknown deep path returns 200 `text/html` (SPA fallback).
  - `assets/index-m7N-qUUT.js` is served as `text/javascript` with ETag
    `"54e055d1db57c09b62bb4e6c98fee354"` and `public, max-age=0, must-revalidate`.
  - Headless Chrome against the live site (`rcCareer.ts`, BASE set to the live
    URL): 18/18. At 1280×720 the pinned ENTER RACE is in view at first load, and
    a real mouse click on it started the Career race from the deployed build.
    The 1024×600 and 800×600 bottom bar, the 844×390 landscape bar and the
    390×844 / 360×640 / 320×568 mobile bar checks also passed on the live site.

## 10. Remaining known issues

Full list in `docs/release/KNOWN-ISSUES.md`.

Medium:
1. First load downloads ~17.6 MB of models before the menu is usable.
2. No long-lived cache headers on hosted assets (ETag revalidation only).
3. Large `records-*.js` chunk (296 kB / 92 kB gzip).
4. Career header at Tier S shows "ALL TIERS UNLOCKED · 100%" while up to 2
   win-gated titles remain locked.
5. AI traffic incidents (rare very slow laps); Hard → Expert gap on Desert is
   0.9%.
6. Wet-race AI gaps are smaller.

Low: long total career drive time; total car collection cost above one-pass
income; finished AI keep driving; stat-sheet top speed ~10% high;
`?weather=rain` on the direct play link overridden; preview-only API 404
console message; `/favicon.ico` 404 on preview; test handles and deep links in
the production bundle.

## 11. Outstanding release blockers

None that stop a public alpha from the automated evidence. Items to resolve
before or shortly after launch:

1. Real-device check on Android Chrome and iOS Safari (and desktop Firefox if
   Firefox is supported). Without it, compatibility there is unverified.
2. Confirm audible audio on a real device.
3. Approve the commit, push and the production deploy (the live site is still
   on `2c9149d`).
4. Decide whether the startup model preload and asset cache headers need work
   before a wider promotion.
5. A human playthrough of Career D → S using `docs/CAREER-MANUAL-TEST-PLAN.md`
   (recommended, not a technical blocker).

## 12. Recommended next actions

1. Review this report and the new docs, then commit and push the RC changes
   when approved (no commit or push has been made).
2. Deploy to preview first, run a quick live smoke, then deploy to production
   (`bun run build:site`, deploy `freebuff-sites-build/manifest.json`); the
   live site needs the Worker build, not a static-only upload.
3. Test on one real Android phone and one real iPhone: load time on mobile
   data, touch controls, rotation, audio.
4. After the deploy, run a short human playthrough of the opening Career
   rounds and one Time Trial to judge handling and feel.
5. Plan follow-up work for the two Medium performance items (deferred model
   loading, long cache headers) and for splitting `records-*.js`.

---

### Evidence files (outside the repository)

`C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/career-out/`:
`rc-smoke-chrome.json`, `rc-smoke-edge.json`, `rc-smoke-chrome-gpu.json`,
`rc-mobile.json`, `garage.json`, `rc-desktop-menu.png`, `rc-mobile-menu.png`,
`rc-desktop-career.png`, plus the earlier `strong.json`, `average.json`,
`aidiff.json`, `mobile.json`, `openwheel.json`.

Test scripts: `rcSmoke.ts`, `rcMobile.ts`, `rcShots.ts`, `rcCareer.ts`, `garage.ts`,
`openwheel.ts`, `mobile.ts`, `careerE2E2.ts`, `aidiff.ts` in
`C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/`.
