# APEX RUSH — Public Alpha External Testing Preparation Report

Date: 26 December 2026
Base: commit `19a475f` on `main` (live deployed build: `7a6ac89`).
Scope: **documentation and verification only.** No game code, dependency,
asset, physics, AI, progression or economy was changed.

**Status: READY FOR EXTERNAL TESTERS — changes not committed, pushed or
deployed (documentation only; approval requested).**

---

## 1. What was inspected

- `docs/PUBLIC-ALPHA.md`, `docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md`,
  `docs/release/KNOWN-ISSUES.md` and `README.md`.
- Release documents: `docs/release/RELEASE-NOTES-v1.0.0-alpha.md`,
  `FEATURES.md`, `CONTROLS.md`, `REQUIREMENTS.md`, `VERSION.md`,
  `RELEASE-CHECKLIST.md`.
- Testing documents: `docs/CAREER-MANUAL-TEST-PLAN.md` and the earlier
  reports listed in the post-deployment report.
- Source and build facts used for the guide: keyboard and touch controls,
  menu items, Career structure, garage prices and requirements, circuit list,
  version marks, loading behaviour and known issues (read from the source and
  the existing reports; no gameplay code changed).
- Live deployed site: `https://apex-rush.freebuff.site` and a real headless
  Chrome session against it.

Findings from the review:

- The live site is the deployed build from commit `7a6ac89`
  (`assets/index-BmFkzvqx.js`, `assets/index-ocC_lWuO.css`), version
  `V1.0.0-ALPHA`.
- `docs/PUBLIC-ALPHA.md` had no "where to play" link, said "you can play the
  full game now" (too strong for an alpha) and had no link to a tester guide
  or feedback form.
- `README.md` did not put the play link, the available content or the tester
  route in one clear place, and mixed the local development instructions into
  "How To Play".
- Several release documents were stale after the post-deployment pass:
  `CONTROLS.md` still said the Career bottom bar appears at 640 px or less;
  `VERSION.md` still showed the RC1 deploy time and the old bundle table
  (`records` 296 kB); `RELEASE-NOTES` said the alpha was not yet published;
  `REQUIREMENTS.md` and `RELEASE-CHECKLIST.md` did not reflect the live
  deploy and the new caching and loading behaviour.
- `KNOWN-ISSUES.md` was accurate and consistent with the deployed build. It
  was not changed in this pass.

## 2. What was created or updated

| File | Status | Change |
| --- | --- | --- |
| `docs/EXTERNAL-TESTING-GUIDE.md` | new | Practical tester guide: what the alpha is, where to play, setup, a core set of activities (about 30–45 minutes) covering first impressions and menu, Endless Drive and controls, Time Trial, garage and upgrades, Career first steps, and an optional mobile check; a checklist of what to observe for each area; known issues that do not need reporting; how to send feedback; privacy note for leaderboard names |
| `docs/EXTERNAL-TESTING-FEEDBACK.md` | new | Fill-in feedback form: tester setup (device, OS, browser, connection), areas and modes tested, vehicle, track, weather and AI difficulty, overall rating, what was enjoyed, what was frustrating or confusing, bug blocks with steps to reproduce and expected/actual result, performance problems, control issues, audio, suggestions, final questions and a privacy reminder |
| `README.md` | updated | Public alpha notice with the play link; "Play the public alpha" section; accurate "What is in this alpha" list; links to the alpha notes, tester guide, feedback form and controls; "External testing" section; screenshots note; developer setup moved to a clearly marked "Run locally (for developers)" section with notes on the dev car unlock and preview API limit; no claims of completed external testing |
| `docs/PUBLIC-ALPHA.md` | updated | Added the play link and a "Where to play" section; replaced "play the full game now" with accurate wording; added the tester guide and feedback form; added driver-name privacy note, sound and compatibility wording, and the known-issues reminder; content list matches `FEATURES.md` |
| `docs/release/CONTROLS.md` | updated | Career ENTER RACE wording now matches the deployed layout: pinned dock above 1180 px, bottom bar at 1180 px or less |
| `docs/release/VERSION.md` | updated | Current deployed build (`7a6ac89`), deploy times, live assets, current bundle table and caching summary |
| `docs/release/REQUIREMENTS.md` | updated | Test table now states local and live automated tests, mobile emulation only, and the real-device/Firefox/Safari gaps; frame-rate source noted |
| `docs/release/RELEASE-NOTES-v1.0.0-alpha.md` | updated | Status and deployed build; added the post-deployment alpha pass section; published-build wording fixed |
| `docs/release/RELEASE-CHECKLIST.md` | updated | Header, loading/caching/bundle rows, live deploy row, external testing documents, open items; resolved preload and caching items noted |
| `docs/EXTERNAL-TESTING-PREPARATION-REPORT.md` | new | This report |

No source file, build output or configuration was changed. No existing
document was deleted. No new dependency was added.

## 3. What was tested

### 3.1 Live HTTP probes (26 December 2026)

| Probe | Result |
| --- | --- |
| `https://apex-rush.freebuff.site/` | 200 `text/html`; serves `assets/index-BmFkzvqx.js` and `assets/index-ocC_lWuO.css` (current deployed build) |
| Entry JS | 200 `text/javascript`, `Cache-Control: public, max-age=31536000, immutable`, ETag `"09a0f5731369497bfc7ba03ee5f7a934"` |
| `/api/health` | 200; API replies `Cache-Control: no-store` |

### 3.2 Live accessibility check in a real browser (`externalCheck.ts`, live URL)

Headless Chrome 159 on Windows 11, hardware GL, fresh storage, real mouse
clicks, keyboard events and touch events. **Result: 23/23 pass, 0 console
errors, 0 exceptions, 0 failed requests, 0 HTTP errors.** All 113 network
requests went to `https://apex-rush.freebuff.site`.

Desktop 1280×720:

| Check | Result |
| --- | --- |
| Public URL loads the game and reaches the main menu (`APEX RUSH`, boot loader removed) | pass; menu ready in 2.09 s wall in this run |
| Menu shows the public alpha version (`V1.0.0-ALPHA` chip and footer `APEX RUSH · V1.0.0-ALPHA`) | pass |
| Six menu items present with descriptions (PLAY, GARAGE, PROFILE, STATISTICS, LEADERBOARDS, SETTINGS) | pass |
| Keyboard navigation works (ArrowDown moves focus between menu items) | pass |
| PLAY screen lists Career, Endless Drive and Time Trial with descriptions and start labels | pass |
| Career opens on a fresh save at Tier D with 12,500 CR, Kestrel 07, 2 rounds in the first championship, and `ENTER RACE →` enabled and in view | pass |
| Time Trial setup opens from the menu | pass |
| Garage opens with all 11 cars and the starter car (Kestrel 07) selected | pass |
| No development-only words or localhost references on the main menu, PLAY, Career, Time Trial, Garage or race HUD (page text and HTML scanned) | pass |
| Endless Drive starts from the menu: loading overlay shown, game canvas created, race reaches the racing state | pass (about 9.5 s from click to race canvas in headless hardware GL) |
| Keyboard throttle: `ArrowUp` sets throttle 1, speed rises from 0 to about 35 mph, release clears throttle | pass |
| Steering key: `ArrowLeft` is read by the game | pass |
| Camera key: `C` changes Chase to Far Chase | pass |
| Pause: `Esc` pauses with the pause panel; `Esc` again resumes | pass |

Mobile Chromium emulation 390×844 with touch events:

| Check | Result |
| --- | --- |
| Live menu loads, PLAY is visible, footer shows `APEX RUSH · V1.0.0-ALPHA`, no horizontal overflow | pass |
| Tapping PLAY then ENDLESS DRIVE starts a race | pass |
| Touch GAS: throttle 1 and pressed state, speed rises from 0 to about 30 mph, release clears throttle and pressed state | pass |
| No console errors, exceptions, failed requests or HTTP errors | pass |

### 3.3 Build and content audit

- `dist/` and `freebuff-sites-build/` match the deployed build
  (`assets/index-BmFkzvqx.js`, `assets/index-ocC_lWuO.css`, `worker.js`
  39,091 B).
- Scan of the production bundle (`dist/assets/*.js`, `*.css`, `index.html`)
  for `localhost`, `127.0.0.1`, `audioDemo`, `npm run`, `vite preview`: no
  matches.
- No gameplay or logic tests were re-run in this pass because no game code
  changed. The latest results remain those in
  `docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md` section 5 (typecheck, 786
  self-checks, 5-profile careerSim, builds, browser regression and live smoke
  tests).

## 4. Did the deployed game pass accessibility checks?

**Yes, for the automated checks that were possible: 23/23 on the live site**
(desktop Chrome with a keyboard and mobile Chromium emulation with touch).
The public URL loads, the main menu is accessible with mouse and keyboard,
all three game modes can be opened, a race starts from the menu, the core
desktop and touch controls work, no development-only instructions or
localhost references are shown to players, and the documented known
limitations match the deployed build.

Not verified (cannot be claimed from this check):

- **Real phones** (Android and iPhone). Mobile checks used Chromium device
  emulation with touch events, not real hardware or mobile Chrome/Safari.
- **Desktop Firefox and Safari, and iOS Safari** (not installed or available
  here).
- **Audible audio** (headless Chrome has no sound output device; the audio
  context starts without error).
- **Real network speed and real-device frame rate** (the live checks ran on a
  fast connection with headless hardware GL).
- **Real external testers and a human playthrough.** No external tester has
  tested APEX RUSH yet. All results here are automated or HTTP probes.

## 5. Remaining problems

- No new product bug was found in the live accessibility check.
- Open known issues are unchanged (see `docs/release/KNOWN-ISSUES.md`):
  AI traffic incidents and rare slow laps, small Hard to Expert gap on Desert
  Run, smaller wet-race AI gaps, finished AI keep driving, long total career
  and full collection cost, first open of Career/Time Trial loads a small
  extra script, race start waits for models still loading, unhashed
  `/models/` files revalidate, `/favicon.ico` SPA fallback, guest-only online
  identity and heuristic validation, no seasonal rewards.
- The feedback template and tester guide are written but untested with real
  testers. Expect to adjust wording after the first few sessions.
- External testers will see only the deployed game and the repository
  documents. This documentation pass is not deployed to the site (docs are
  not part of the site build); it becomes public when it is committed and
  pushed to the repository.

## 6. Manual verification still required

1. Run a session on one real Android phone and one real iPhone: load time on
   Wi-Fi and mobile data, touch controls, rotation, sound, heat/battery.
2. Listen to the audio on a real device: engine, effects, ambience and menu
   sounds, volume controls and mute.
3. Check desktop Firefox and Safari if they are to be supported.
4. Run the external testing sessions with real testers, using the guide and
   feedback form, and review the answers.
5. A human playthrough of the opening Career rounds and one Time Trial
   (handling feel and fun), as recommended in the earlier reports.

## 7. Approval request

All changes in this pass are documentation only (`README.md`, `docs/`).
Nothing was committed, pushed or deployed. Please review and approve commit
and push of these documents (no site deploy is needed because the site build
does not include these documents). Evidence: `external-live.json` and
`externalCheck.ts` in
`C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/` (not in the
repository).
