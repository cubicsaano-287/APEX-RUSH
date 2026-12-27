# APEX RUSH — CrazyGames Basic Launch Compliance Remediation Report

Date: 26 December 2026
Input: `docs/CRAZYGAMES-BASIC-LAUNCH-COMPLIANCE-REPORT.md` (audit of the
deployed public alpha build, commit `7a6ac89`).
Scope: fix the verified CrazyGames Basic Launch blockers in the repository and
prepare the submission materials. No changes were made to vehicle physics, AI,
progression, economy, vehicle models or gameplay balance. No commit, push,
deploy, submission, live change, ads, monetisation or Full Launch SDK features
were made. The working tree changes are uncommitted.

## Verdict

### **READY AFTER MANUAL VERIFICATION**

All code and build blockers that this task can fix are fixed and tested in
this environment: relative paths and a separate CrazyGames build (B1), the
11 px minimum text size (B2), and time to gameplay (B5). Touch detection and
the fullscreen pause key are also fixed.

**The game is not ready to submit today.** Three items still need the
developer before a submission:
1. Covers (3) and preview videos (2) do not exist (B3). A production spec is
   in `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` section 5.
2. The right to use the supplied car models must be confirmed in writing (B4).
3. The build must be checked in the CrazyGames Preview tool and on real
   devices / other browsers (section 8); this environment has no CrazyGames
   account, no real phone, no Firefox, no Safari and no Chromebook.

When these are done, the repository is ready for a deliberate Basic Launch
submission.

---

## 1. Changes made

### 1.1 Separate CrazyGames build and relative paths (B1)

| Change | File |
| --- | --- |
| Vite config is now a function of `mode`. `--mode crazygames` sets `base: './'` and `outDir: 'dist-cg'`; the normal build keeps `base: '/'` and `outDir: 'dist'` (public site unchanged). | `vite.config.ts` |
| New script `build:cg`: `tsc && vite build --mode crazygames`. | `package.json` |
| Favicon link uses `%BASE_URL%favicon.svg`. | `index.html` |
| Car model URLs use `import.meta.env.BASE_URL + 'models/'` (11 URLs). | `src/game/vehicle/ImportedCar.ts` |
| In the CrazyGames build (`import.meta.env.MODE === 'crazygames'`), the online client fails immediately with `OnlineError('OFFLINE', 'Online rankings are not available in this version.')` and makes no `/api` request. The UI shows "ONLINE RANKINGS UNAVAILABLE … Local records and ghosts still work." | `src/game/timetrial/online.ts` |
| The 2 unused source models `f3.glb` and `s-open-wheel.glb` (3.0 MB) moved from `public/models/formula/` to `source-models/formula/` with `git mv`; build script paths, comments and credits updated. | `source-models/formula/{f3,s-open-wheel}.glb`, `scripts/buildOpenWheelModels.ts`, `public/models/formula/CREDITS.txt` |
| `dist-cg` added to the ignore list. | `.gitignore` |

The public site build (`npm run build` → `dist/`) is unchanged in behaviour:
root paths, online API active, 11 used models. Only the CrazyGames build uses
`dist-cg/`.

### 1.2 Fast race start: load only the cars the race uses (B5)

| Change | File |
| --- | --- |
| New helper `requiredVehicleIds(launch, selectedVehicleId)`: the selected car, the AI rival cars (same cycle logic as the race field: `CAREER_AI_PROFILE_IDS.length` rivals in Career, `AI_PROFILES.length` rivals in Endless Drive) and in Time Trial the selected car, the Time Trial vehicle and the rival ghost's car when enabled. | `src/game/vehicle/raceModels.ts` (new) |
| `launchGame` waits only for `raceModels(launch)` in parallel with the `Game` module import instead of waiting for all 11 models. | `src/main.ts` |
| Background loading of the other cars starts 1.5 s after the menu is ready. | `src/main.ts` |
| The background queue is paused when a launch starts (at the click in the loading screen) and resumed if the launch fails or the error screen is closed, so it does not compete with race files. The other cars stay paused during the race; returning to the menu reloads the page. | `src/game/menu/MainMenu.ts`, `src/game/vehicle/ImportedCar.ts`, `src/main.ts` |

No model was re-compressed, re-exported or replaced. Model file sizes are
unchanged.

### 1.3 Minimum 11 px text (B2)

All CSS `font-size` values below 11 px were raised to 11 px:

| File | Declarations changed |
| --- | --- |
| `src/menu.css` | 142 (plus `clamp(10px, …)` → `clamp(11px, …)`) |
| `src/career.css` | 81 |
| `src/timetrial.css` | 50 |
| `src/online.css` | 26 |
| `src/style.css` | 17 |
| **Total** | **316** |

No text content, layout structure or visual style was redesigned. Some
small labels grew by 1–4.5 px.

### 1.4 Touch detection (T11)

`src/game/Input.ts`: the touch overlay now requires
`matchMedia('(pointer: coarse) and (hover: none)')`. Desktop and
mouse-driven touchscreen laptops keep keyboard controls and the keyboard hint;
phones and tablets get the 9 touch buttons.

Other `(pointer: coarse)` checks in `src/game/menu/save.ts`,
`src/game/weather/ClimateSystem.ts` and `src/game/World.ts` are quality
defaults only (they do not show touch controls) and were left unchanged. A
first-touch fallback for hybrid devices was not added (not required by the
rule; documented as a design choice).

### 1.5 Pause key for fullscreen (section 3.5 / P1 item 7)

`P` is now an alternate pause/resume key in the race; `Escape` still works.
Hints and control lists updated: `src/game/Input.ts`, `src/game/Hud.ts`,
`src/game/Game.ts`, `src/game/menu/MainMenu.ts` (`ESC / P`). The pause panel
shows `ESC / P  RESUME`.

No on-screen desktop pause button was added; `P` gives a platform-safe key
when `Escape` closes CrazyGames fullscreen. `Escape` remains the menu Back
key.

---

## 2. Findings: original result → final result

| Finding | Original result | Action taken | Files changed | Test performed | Final result |
| --- | --- | --- | --- | --- | --- |
| **B1** Absolute paths / subfolder load | FAIL: boot loader stuck, 11 × 404 under a subfolder | Dedicated `build:cg` with `base: './'`, model URLs from `BASE_URL`, online API disabled in that mode, unused GLBs removed from `public/` | `vite.config.ts`, `package.json`, `index.html`, `src/game/vehicle/ImportedCar.ts`, `src/game/timetrial/online.ts`, `scripts/buildOpenWheelModels.ts`, `public/models/formula/CREDITS.txt`, `source-models/`, `.gitignore` | `dist-cg/` served under `http://127.0.0.1:4784/crazygames/apex-rush/` with no SPA fallback: menu loads, Career/Endless/Time Trial/Garage open, zero failed requests, zero `/api` requests, only requests to the serving origin. Leaderboards shows the offline message | **PASS (lab).** Not yet tested in the CrazyGames Preview tool / CDN |
| **B2** Text below 11 px | FAIL: 6.5–10 px labels in menu, HUD, garage, Career, Time Trial | 316 font sizes raised to ≥ 11 px (section 1.3) | `src/menu.css`, `src/career.css`, `src/timetrial.css`, `src/online.css`, `src/style.css` | DOM font audit at DPR 1 on `dist-cg` at 800×450 and 1280×720 (see 3.2); all 10 CrazyGames reference sizes for menu and PLAY | **PASS in lab:** 0 visible text elements below 11 px at all measured screens and sizes |
| **B3** Covers and preview videos | FAIL: missing | No assets invented. Ready-to-use portal text and a full asset-production specification written | `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` | Document review; existing 15 real screenshots listed | **STILL OPEN — manual asset production required** |
| **B4** Model licence confirmation | OPEN: owner confirmation needed | No code change; credit wording and location kept (source GLBs now in `source-models/formula/`, not in the package) | `public/models/formula/CREDITS.txt`, `scripts/buildOpenWheelModels.ts` | File review | **STILL OPEN — owner must confirm in writing** |
| **B5** Time to gameplay | FAIL on 4 Mbps / Slow 4G (44.7 s / 107.4 s); borderline on 10 Mbps (18.7 s) | Race waits only for its own cars; background queue delayed and paused during launch; unused source GLBs removed | `src/game/vehicle/raceModels.ts` (new), `src/main.ts`, `src/game/menu/MainMenu.ts`, `src/game/vehicle/ImportedCar.ts` | Throttled uncached runs on `dist-cg` (section 3.3) | **PASS against the ≤ 20 s QA measure and the < 10 s benchmark** in the lab: 16.8 s / 8.7 s / 5.0 s totals. Not measured on the CrazyGames CDN |
| **T11** Touch detection | FAIL: `(pointer: coarse)` / `ontouchstart` | Rule changed to `(pointer: coarse) and (hover: none)` for the touch overlay | `src/game/Input.ts` | Chromium emulation at 800×450: coarse/no-hover touch device shows 9 buttons in view; desktop shows none | **PASS (emulation).** Real phones not tested |
| **Section 3.5** Escape pause in fullscreen | PARTIAL: `Escape` closes fullscreen | `P` added as alternate race pause/resume key; hints updated | `src/game/Input.ts`, `src/game/Hud.ts`, `src/game/Game.ts`, `src/game/menu/MainMenu.ts` | `P` pauses and resumes in the race; `Escape` still pauses and resumes | **PASS (quality guideline).** Optional desktop pause button not added |
| **T4** Mobile homepage size ≤ 20 MB | PARTIAL (optional): 26.0 MB total | Package now 22.97 MB (36 files) without the 2 source GLBs; race start downloads 1.99 MB, menu 0.68 MB | Build/model move; B5 changes | Size measurement, throttled byte counts | **Still over 20 MB total without the SDK** (optional, not a Basic blocker); measured download to gameplay is 1.99 MB |
| **G1** Readable text ≥ 11 px | FAIL | Same as B2 | Same as B2 | Same as B2 | **PASS** |
| **G6** Loads quickly, plays without errors | PARTIAL (loading time) | Same as B5 | Same as B5 | Throttled runs: 0 errors, 60 fps at 4 Mbps/10 Mbps, 35 fps at Slow 4G + CPU ×4 | **PASS (lab)** |
| **G7** Originality / rights | PARTIAL | Nothing beyond keeping the CC BY 4.0 credit and updating the credits for the moved source files | `public/models/formula/CREDITS.txt` | — | **PARTIAL — B4 still open** |
| **Section 7** Submission metadata | 3 items missing, several "needs improvement" | Ready-to-use title, short/full description, instructions, keyboard/mobile controls, category/tag suggestions, public alpha wording, claims to avoid written | `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` | Accuracy check against `docs/release/FEATURES.md` and the current UI | **DONE (text).** Category, tags and developer profile are selected by the owner in the portal |
| `/favicon.ico` 404 | Known low issue | No new file. `index.html` uses `%BASE_URL%favicon.svg`, which loads in both builds. Chrome still auto-requests `/favicon.ico`; on the CrazyGames static build it is absent. The 404s seen during testing came from a test pre-navigation to `favicon.svg` at the server root, not from the game | `index.html` | Request log review | **Harmless / not a blocker** (no page icon missing) |

---

## 3. Test evidence

All tests were run on 26 December 2026 on Windows 11 with Node/npm, Bun 1.4.2
and headless Chrome 159.0.8154.113 (hardware GL where noted). Test scripts
and raw results are in
`C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/` and are not in the
repository (`cgRemediate.ts`, `career-out/cg-remediate.json`,
`career-out/cg2-*.png`).

### 3.1 Builds and logic checks

| Check | Result | Detail |
| --- | --- | --- |
| `npm run typecheck` | PASS | exit 0 |
| `npm run selfcheck` | PASS | 786 checks passed |
| `npm run careerSim` | PASS | exit 0; 5 profiles, 13/13 titles, 37/37 rounds |
| `npm run build` (public site) | PASS | exit 0; `dist/` 22,973,669 B (22.97 MB), 36 files; entry `assets/index-dIgqQLcr.js`, CSS `assets/index-BGJEAx2a.css`; root paths unchanged (`/assets/...`, `/favicon.svg`); online API and all 11 models kept |
| `npm run build:cg` (CrazyGames) | PASS | exit 0; `dist-cg/` 22,973,527 B (22.97 MB), 36 files; entry `assets/index-XOGb1iFU.js`; HTML uses `./assets/...` and `./favicon.svg`; 11 GLBs under `models/` (no source GLBs) |

Package comparison with the audit:

| Measure | Audit build | After remediation |
| --- | --- | --- |
| Total package | 25,995,580 B (26.0 MB), 38 files | **22,973,527 B (22.97 MB), 36 files** (`dist-cg`) |
| Models in package | 13 GLB (21.1 MB) | **11 GLB (18.1 MB)** |
| Initial download to menu | 701,026 B | **678,123 B** (gzip-like CDN simulation, `dist-cg`) |
| Download by first race start | 19,722,352 B | **1,994,622 B (1.99 MB)** |
| Paths | root-absolute | **relative in `dist-cg`** |
| Online API calls in CrazyGames build | `/api` called, 404 | **0 calls** |

### 3.2 CrazyGames build check (`cgRemediate.ts`) — 17/17 PASS

`dist-cg/` served under `/crazygames/apex-rush/` with no API and no SPA
fallback; HTML/JS/CSS/WASM/SVG compressed with gzip like the CDN, GLB raw.

| Check | Result |
| --- | --- |
| Menu loads from subfolder; no failed, external or HTTP-error requests (`favicon.ico` auto-request excluded) | PASS |
| 800×450 menu: all 6 items visible, no overflow, 0 text below 11 px (27 text elements, min 11 px) | PASS |
| 800×450 PLAY: 3 modes in view, cards not clipped, no overflow, 0 text below 11 px (23 text elements) | PASS |
| Leaderboards: offline message shown, zero `/api` requests | PASS |
| 800×450 Career: opens, ENTER RACE in view, no overflow, 0 text below 11 px (46 text elements) | PASS |
| Career round starts from the subfolder build; only needed car models requested; race reaches `racing` | PASS |
| `P` pauses and resumes; `Escape` still pauses (tested separately) | PASS |
| 800×450 race HUD and pause panel: no overflow, 0 text below 11 px (25 and 10 text elements) | PASS |
| 800×450 Garage: 11 cars, no overflow, 0 text below 11 px (82 text elements) | PASS |
| 800×450 Time Trial setup: opens, no overflow, 0 text below 11 px (19 text elements) | PASS |
| 800×450 flow: no console errors, HTTP errors or failed requests | PASS |
| 1280×720 Career and Garage: no overflow, 0 text below 11 px (105 and 94 text elements) | PASS |
| C-tier Endless Drive (Vesper GT): race starts with only the player car used; no other or background models requested during the race start | PASS |
| Touch emulation at 800×450: touch overlay shown, 9 buttons all in view, race starts | PASS |
| Desktop at 800×450: no touch controls shown | PASS |
| All 10 CrazyGames reference sizes (1920×1080, 1536×864, 1366×768, 1280×720, 1216×684, 1077×606, 907×510, 821×462, 1080×607, 800×450): menu and PLAY fit, 6 nav items, 3 modes, 0 text below 11 px | PASS |

The 800×450, 1280×720 and race/pause screenshots were also reviewed by eye:
no clipping or overlap in menu, PLAY, Career, garage, Time Trial setup, race
HUD or pause panel.

### 3.3 Time to gameplay after remediation

`dist-cg/` under `/crazygames/apex-rush/`, network cache disabled, fresh
profile, 1280×720, Chrome 159 headless. The static test server compresses
HTML/JS/CSS/WASM with gzip and serves GLB raw, like the CDN. A race waits
only for its own car (Kestrel 07 on a new save; rivals use the same car), the
`Game` code, Rapier WASM and local records.

| Condition | Menu ready | Race start after click | Open link → racing | Bytes at menu | Bytes at race start | FPS in race | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 Mbps, 40 ms RTT, CPU ×1 | 1.49 s | 3.54 s | **5.03 s** | 678,123 B | 1,994,622 B | 60 | 0 |
| 4 Mbps, 100 ms RTT, CPU ×2 | 2.99 s | 5.70 s | **8.69 s** | 678,123 B | 1,994,622 B | 60 | 0 |
| 1.6 Mbps / 750 kbps, 150 ms RTT (Slow 4G), CPU ×4 | 6.31 s | 10.51 s | **16.82 s** | 678,123 B | 1,994,622 B | 35 | 0 |

Before (audit, live site, fresh uncached): 18.69 s at 10 Mbps, 44.72 s at
4 Mbps + CPU ×2, 107.36 s on Slow 4G + CPU ×4; 19.72 MB at race start.
After: 5.03 s, 8.69 s, 16.82 s; 1.99 MB at race start. All three runs are
inside the ≤ 20 s QA measure and the < 10 s benchmark on 4 Mbps and 10 Mbps.
The race-start time includes the fixed ~1 s loading animation.

### 3.4 Existing regression suites on the public-site build (`dist/`, preview on 127.0.0.1:4173)

| Suite | Result | Notes |
| --- | --- | --- |
| `rcSmoke.ts` (desktop Chrome) | 20/21 PASS | The 1 failure is the preview-environment-only console error check: `/api/players` 404 (no Worker on `vite preview`) and `/favicon.ico` 404 (preview server has no SPA fallback). Both are known preview limits documented in `docs/release/RELEASE-CHECKLIST.md`, not product regressions. `P`/`Escape` pause, menu, Career, Time Trial, Endless Drive, controls and resize checks pass |
| `rcCareer.ts` | 18/18 PASS | Career CTA in view/clickable at all sizes; real click starts a Career race; 0 errors |
| `rcMobile.ts` | 18/18 PASS | 390×844, 844×390, 360×640, 320×568: menus, Career CTA, touch controls, rotation, touch GAS, touch PAUSE; 0 errors |
| `garage.ts` | 9/9 PASS | Catalogue, preview, selection, persistence, credits, locked-state messaging |

### 3.5 Not re-run / not verified

- Not run after these changes: `rcSmoke`/`rcCareer` on the live site, Edge
  re-test, `postWorkerCache.ts`, `postPerf.ts`, iframe key test, full career
  drive, real-device tests. The changed code does not touch physics, AI,
  progression or save format; self-check, career simulation and the desktop,
  Career and mobile browser suites passed.
- No measurement on the real CrazyGames CDN or Preview tool.
- No measurement of audible audio, real phones, Firefox, Safari, Chromebook,
  144/165 Hz displays.

---

## 4. Remaining blockers and open items

### 4.1 Before submission (mandatory)

| # | Item | Owner | Status |
| --- | --- | --- | --- |
| 1 | **Covers and preview videos (B3):** 3 covers (1920×1080, 800×1200, 800×800) and 2 preview videos (landscape 1080p and portrait 2:3, 15–20 s, no sound, no logo intro, no cursor, open on the cover frame) | Owner / designer | **Missing.** Spec: `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` section 5 |
| 2 | **Model rights (B4):** written confirmation that the supplied car models may be used on CrazyGames; keep the CC BY 4.0 credit for `vortex-fw` / `f3` (vinish.dev) | Owner | **Open** |
| 3 | **CrazyGames Preview tool:** upload `dist-cg/` (or its zip), check iframe, fullscreen, touch and the reported load size/time | Owner | **Not done** (no account here) |

### 4.2 Manual verification before or after upload

| Item | Why it is open | How to verify |
| --- | --- | --- |
| Real Android phone and iPhone (Chrome / Safari) | Only Chromium emulation was used | Open the Preview link on each device; check touch, rotation, sound, load on Wi-Fi and mobile data, heat/battery |
| Firefox desktop, Safari desktop | Not installed here | Repeat menu → PLAY → Endless Drive → pause, check touch overlay is off and text is readable |
| 4 GB Chromebook / low-RAM laptop | No device here. Lab Slow 4G + CPU ×4 gave 35 fps in race | Run a race, watch frame rate and memory |
| Audible audio | Headless browser has no sound device | Listen to engine, effects, UI and mute/volume on real speakers/headphones |
| Fullscreen `Escape` behaviour on CrazyGames | Cannot test outside CrazyGames | In the Preview tool press Escape in fullscreen, then use `P` to pause; confirm |
| 144/165 Hz display | Not available | Optional; physics use a fixed 60 Hz step |
| Human playtest / fun and quality | Automated checks only | Play the first race and a Career round; QA makes the final quality decision |

### 4.3 Non-blocking limits and optional work not done

- **Online features in the CrazyGames build are disabled:** leaderboards,
  global records and online rival ghosts show an offline notice; local
  records, personal ghosts and saved rival ghosts work. Hosting a CORS API
  or hiding the Leaderboards screen completely was not done (decision left to
  the owner).
- **No CrazyGames SDK:** not required for Basic Launch. No `gameplayStart`,
  no Data module, no ads, no account integration. Full Launch remains future
  work (audit section 6.2).
- **Mobile homepage eligibility (≤ 20 MB total) is not met** without the
  SDK: package 22.97 MB; measured download to gameplay is 1.99 MB. Optional.
- **Models are not compressed:** `apex-gp.glb` (7.73 MB), `s-tier-gt.glb`
  (2.74 MB), `a-tier-gt.glb` (2.61 MB) and `vortex-fw.glb` (2.56 MB) are
  unchanged. They now load after the race starts, so they no longer delay
  gameplay, but the package is still 22.97 MB.
- **No on-screen desktop Pause button:** `P` is the alternate pause key.
- **No first-touch fallback** for hybrid touch+mouse devices: they get the
  keyboard UI.
- **CrazyGames App safe areas** (`--safe-area-inset-*`) not added.
- **`favicon.ico`** still does not exist; the SVG favicon is used.
- **Uncommitted work:** all source, CSS, config, model-move and documentation
  changes of this remediation are uncommitted in the working tree. Nothing
  was committed, pushed, deployed or submitted. The live site still runs
  commit `7a6ac89`.

---

## 5. Submission materials prepared

| Material | Where | Status |
| --- | --- | --- |
| Title | `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` §1 | Ready |
| Short description | same, §1 | Ready |
| Full description | same, §1 | Ready |
| Game instructions | same, §1 | Ready |
| Keyboard controls (with `P`/`Escape` pause) | same, §1; `docs/release/CONTROLS.md` updated | Ready |
| Mobile controls and touch rule | same, §1; `docs/release/CONTROLS.md` updated | Ready |
| Category and tag suggestions | same, §1 | Suggestions; owner selects |
| Public alpha wording | same, §1 | Ready |
| Accurate feature list and claims to avoid | same, §3–4 | Ready |
| Hosting choice notes (upload `dist-cg/` vs external iframe) | same, §2 | Ready |
| Cover + preview video specification and checklist | same, §5 | Spec ready; files missing |
| Real screenshots (15) | `docs/screenshots/`, `screenshots/` | Existing, usable as source |
| Model credit wording | same, §6 | Ready; licence confirmation open |

Related docs updated for this remediation: `docs/release/VERSION.md`
(`build:cg`, sizes, models location), `docs/release/CONTROLS.md` (`P` pause,
touch rule), `docs/release/KNOWN-ISSUES.md` (favicon / CrazyGames build notes),
`README.md` (CrazyGames build command), and
`docs/CRAZYGAMES-BASIC-LAUNCH-COMPLIANCE-REPORT.md` (remediation log added as
section 13).

## 6. Final statement

- **Changes made:** CrazyGames build with relative paths and no API calls;
  race waits only for its own cars; background model loading delayed and
  paused during launch; unused source GLBs moved out of `public/`; 316 small
  font sizes raised to 11 px; touch detection rule fixed; `P` added as pause
  key; submission content and asset specification written; docs updated.
- **Tests passed:** typecheck, selfcheck (786), careerSim, `npm run build`,
  `npm run build:cg`, CrazyGames harness 17/17, rcCareer 18/18, rcMobile
  18/18, garage 9/9, rcSmoke 20/21 (only preview-environment console errors).
- **Tests failed:** none caused by these changes. Lab items not tested:
  CrazyGames Preview/CDN, real phones, Firefox, Safari, Chromebook, audible
  audio, 144/165 Hz, full live re-run.
- **Remaining blockers:** covers and preview videos (B3); written model
  licence confirmation (B4); CrazyGames Preview tool check; manual device and
  browser checks.
- **Verdict:** **READY AFTER MANUAL VERIFICATION** — do not submit until the
  covers/videos and licence confirmation exist and the Preview/device checks
  pass.
