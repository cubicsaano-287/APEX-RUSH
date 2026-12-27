# APEX RUSH — CrazyGames Basic Launch Compliance Audit

Date: 26 December 2026
Audited build: deployed public alpha `v1.0.0-alpha`, live site build from commit `7a6ac89`
(`https://apex-rush.freebuff.site`), repository HEAD `19a475f`.
Audit type: **audit only.** No game code, physics, AI, models, economy, UI, build
configuration or dependencies were changed. No submission was made to
CrazyGames. The only repository change is this report.

**Overall verdict at audit time: NOT READY – SIGNIFICANT WORK REQUIRED.**
See section 12 for the audit verdict and the shortest path to submission.

> **Remediation status (26 December 2026, added after the audit):** the
> findings in sections 1–12 are the original audit and are kept as written.
> Code and build fixes for B1, B2, B5, touch detection and the pause key are
> done and tested in the working tree (uncommitted); the CrazyGames package is
> now `dist-cg/` (22.97 MB, 36 files, 1.99 MB to race start). Section 13
> records, for each finding, the original result, the action taken, the files
> changed, the test performed and the final result. Covers and preview videos
> (B3), model licence confirmation (B4) and the CrazyGames Preview and real
> device checks are still open. **Current verdict: READY AFTER MANUAL
> VERIFICATION** — not yet ready to submit. Full detail:
> `docs/CRAZYGAMES-COMPLIANCE-REMEDIATION-REPORT.md`.

---

## 1. Executive summary

APEX RUSH is a complete, stable and playable HTML5 racing game. Its package is
small enough for CrazyGames, it runs in Chrome and Edge without errors, it
works inside a cross-origin iframe with keyboard and touch input, and its
layouts fit all of CrazyGames' reference iframe sizes without overflowing.
However, the build is not ready to submit to CrazyGames Basic Launch.

**Result summary (counts of the numbered results in sections 3–4):**

| Area | PASS | FAIL | PARTIAL | NOT VERIFIED | N/A |
| --- | --- | --- | --- | --- | --- |
| Technical (T1–T17, section 3) | 10 | 2 | 2 | 1 | 2 |
| Gameplay (G1–G14, section 4) | 10 | 1 | 2 | 1 | 0 |

Section 5 (browsers and devices): 4 tested (Chrome, Edge, reference sizes,
real iframe), 2 partially tested (mobile emulation, synthetic throttling),
5 not tested (real Android, real iPhone, Firefox, Safari, 4 GB Chromebook),
audible audio not tested.

Section 7 (submission materials): 5 ready (title, control descriptions,
public URL, age rating, language), 1 ready to adapt (instructions), 3 need
improvement (long description, short description, promotional images),
5 missing (3 covers and 2 preview videos; the optional longer trailer is
also missing), 3 require user input (category, tags, developer information).

**Mandatory blockers found:**

1. **Absolute asset paths (FAIL, mandatory).** The production build uses
   root-absolute paths (`/assets/...`, `/favicon.svg`), the game loads car
   models from absolute `/models/...` URLs, and the online client calls
   `/api`. Hosted under a subfolder (like a CrazyGames upload), the game stays
   on `LOADING SHOWROOM…` and 11 files return 404. CrazyGames requires
   **relative paths only**. Tested and reproduced (section 3.4).
2. **Text below the 11 px minimum (FAIL, mandatory gameplay requirement).**
   Many labels, keycap hints and HUD captions are 6.5–10 px, e.g. the race
   HUD "CHASE" (8 px), "LAP", "TIME", "POSITION", "NITRO READY" (9 px), the
   menu key hints (8 px), the menu build chip (8.5 px) and garage badges
   (6.5 px). Main labels and buttons are readable, but the explicit minimum
   of 11 px is not met (section 4.3).
3. **Submission cover images and preview videos are missing.** CrazyGames
   requires 3 covers (1920×1080, 800×1200, 800×800) and 2 preview videos
   (landscape 1080p and portrait 2:3, 15–20 s) at submission. The repository
   has 15 in-game 1920×1080 screenshots, but no cover artwork and no videos.
4. **Licence confirmation for car models is outstanding.** The in-package
   `CREDITS.txt` states that several supplied model archives had no licence
   metadata and says "confirm the licence with the project owner before
   commercial distribution". CrazyGames requires original content or rights
   to use it. The owner must confirm the rights in writing before submission
   (section 4.4).
5. **Time to gameplay is too long for slower connections.** A race waits for
   all 11 car models (17.4 MB of models, 19.7 MB total by race start). On a
   fresh, uncached run the live site reached racing in **14.2 s** on a fast
   connection, **18.7 s** at 10 Mbps, **44.7 s** at 4 Mbps (2× CPU throttle)
   and **107.4 s** at 1.6 Mbps Slow 4G (4× CPU throttle). CrazyGames' QA
   measure for externally hosted games is **≤ 20 s to reach gameplay**, and
   top converting games load in **< 10 s**. The 1.6 MB menu start is good;
   the "wait for every model before any race" rule removes that advantage
   (section 3.2).

**Good news (PASS):** package 26.0 MB (38 files) is inside the 250 MB /
1,500-file limits; a race can be started with the **keyboard and touch**
controls; no custom fullscreen button, no external links, no ads, no
external logins, no purchases; no console errors, exceptions or failed
requests on desktop Chrome and Edge; fixed-timestep physics (60 Hz) for
refresh-rate independence; English only; in-game fullscreen is left to
CrazyGames; and the live site already works inside an iframe today (no
`X-Frame-Options` or CSP), so **external iframe hosting is a viable
alternative** to uploading a zip. In that case blocker 1 does not apply, but
blockers 2–5 still do.

---

## 2. Official requirements reviewed

All pages were read on **26 December 2026** from the current official
documentation. CrazyGames updates these pages; re-check before submission.

### 2.1 Sources

| Page | Used for |
| --- | --- |
| https://docs.crazygames.com/ | Basic Launch and Full Launch process, KPI-based selection, SDK overview, preview tool |
| https://docs.crazygames.com/requirements/intro/ | Classification table: Basic Implementation vs Full Implementation per category |
| https://docs.crazygames.com/requirements/technical/ | File limits, path rule, browser/device, touch detection, mobile requirements, audio resume, SDK, sitelock, user consent |
| https://docs.crazygames.com/requirements/gameplay/ | Readable content (11 px), reference iframe sizes, physics, language, controls, performance, originality, fullscreen, cross-promotion, PEGI 12 |
| https://docs.crazygames.com/requirements/quality/ | Non-mandatory quality guidelines, restricted keys, onboarding |
| https://docs.crazygames.com/requirements/game-covers/ | Mandatory cover sizes and preview video rules |
| https://docs.crazygames.com/requirements/ads/ | Full Launch advertising rules (not required for Basic) |
| https://docs.crazygames.com/requirements/account-integration/ | Progress save and account integration (Full Launch) |
| https://docs.crazygames.com/sdk/intro/ | HTML5 SDK v3, script tag, `init()`, local/preview testing, environment values |
| https://docs.crazygames.com/sdk/game/ | `gameplayStart/Stop`, `loadingStart/Stop`, `muteAudio` and settings listener |
| https://docs.crazygames.com/sdk/user/ | `systemInfo` (device type, locale), `getUser`, auth prompt/listener |
| https://docs.crazygames.com/sdk/data/ | Data module, 1 MB limit, guest sync |
| https://docs.crazygames.com/resources/basic-launch-metrics/ | Basic Launch duration, KPI definitions, published benchmarks |
| https://docs.crazygames.com/resources/data-dictionary/ | Exact metric definitions (playtime, load, conversion, CTR, crashes) |
| https://docs.crazygames.com/resources/getting-to-the-first-frame/ | Loading tips, measurement up to `gameplayStart` |
| https://docs.crazygames.com/resources/crazygames-app/ | CrazyGames App safe areas, offline mode, app origins |
| https://docs.crazygames.com/resources/html5/sitelock/ | Sitelock and iframe CSP origins (optional) |
| https://docs.crazygames.com/resources/html5/common-fixes/ | Common browser UX fixes (suggested snippet) |
| https://docs.crazygames.com/faq/ | Submission flow, hosting on CrazyGames vs external, download sizes |
| https://developer.crazygames.com/ | Developer Portal (submission, preview) |

### 2.2 Classification of requirements

| Class | Requirement |
| --- | --- |
| **Mandatory Basic Launch (technical)** | Total size ≤ 250 MB; file count ≤ 1,500; initial download ≤ 50 MB; **relative paths only**; Chrome and Edge work; smooth on a 4 GB Chromebook; mouse, keyboard and touch where mobile is supported; landscape play on desktop; do not rely on touch detection to show mobile controls; body `user-select: none` for mobile; user consent notice if personal data is collected beyond SDK events; sitelock only if implemented (then whitelist all CrazyGames domains); **if** the SDK is integrated in Basic Launch, call `gameplayStart` when gameplay is reached (ads remain disabled) |
| **Mandatory Basic Launch (gameplay)** | Readable text ≥ 11 px at `devicePixelRatio: 1` in the reference iframe sizes (smallest 800×450); consistent physics across refresh rates; English localization; intuitive controls; smooth load and play without errors or crashes; originality; no custom fullscreen button (CrazyGames provides fullscreen); no cross-promotion or external links (with listed exceptions); PEGI 12 suitable |
| **Mandatory Basic Launch (submission)** | Game build; qualitative metadata (description, instructions/controls); 3 cover images; 2 preview videos; developer portal account and game set-up |
| **Recommended (not mandatory)** | Quality guidelines (onboarding, clear buttons, audio comfort, etc.); get to gameplay fast (< 10 s, build < 20 MB for conversion); loading feedback; common browser fixes; avoid restricted keys (`Escape` closes fullscreen); sitelock; CrazyGames App safe-area padding via SDK CSS variables; mobile homepage eligibility (initial download ≤ 20 MB) |
| **Full Launch only** | Full SDK: `gameplayStart` and `gameplayStop`; respect `muteAudio` setting and settings-change listener; Data module for progress save (or APS or account integration with the existing back-end); User module (CrazyGames username/avatar, auth listener, account linking; guests play as default); no external login options; ads only through the SDK (midgame, rewarded, banners) with pause, mute, `adError`/cooldown handling, no ad during gameplay, adblock rules; optional `loadingStart/Stop`, game context and completion percentage; land directly in gameplay (max 1 click, else onboarding); full visual QA review; sitelock CSP for iframe games (with `capacitor://*.crazygames.com`); offline mode support |
| **Decided by CrazyGames QA** | Visual quality, fun, originality and "quality" as a whole; whether the initial QA check and Basic Launch are granted; the Basic Launch KPIs against the platform's benchmarks; whether a game is selected for Full Launch; adjustments to ad frequency |

### 2.3 How to read the results

- **PASS** — checked and meets the requirement.
- **FAIL** — checked and does not meet the requirement.
- **PARTIAL** — partly met, or met for some cases only.
- **NOT VERIFIED** — could not be checked in this environment; not a guess.
- **N/A** — requirement does not apply (for example sitelock when none is used).

---

## 3. Technical compliance results

### 3.1 Package measurements (static build `dist/`, identical to the deployed build)

| Measurement | Value | Limit | Result |
| --- | --- | --- | --- |
| Total packaged size | **25,995,580 B (26.0 MB / 24.8 MiB)** | ≤ 250 MB | PASS |
| File count | **38** | ≤ 1,500 | PASS |
| JavaScript + CSS | 21 files*, 1,753,743 B raw / **449,031 B gzip (449 kB)** | — | — |
| WebAssembly (Rapier) | 1 file, **3,082,103 B** (1.13 MB compressed on the live site) | — | — |
| 3D models (GLB) | **13 files, 21,134,284 B**; 11 used by the game (18,112,036 B); **2 unused source files (3,022,248 B)** | — | — |
| Other (HTML, SVG icons, credits) | 3 files + `CREDITS.txt`, about 25 kB | — | — |
| Package without unused source models | about **22.97 MB (21.9 MiB)** | — | — |
| Initial download to main menu (live, fresh profile) | **701,026 B (0.70 MB), 15 requests** | — | — |
| Download by first race start (live, fresh profile) | **19,722,352 B (19.7 MB), 34 requests** | ≤ 50 MB (SDK: measured to `gameplayStart`) | PASS (≤ 50 MB) |
| Total size used if no SDK is integrated | 26.0 MB (CrazyGames uses total size when the SDK is absent) | ≤ 50 MB basic; ≤ 20 MB for mobile homepage | PASS for basic; **not eligible** for mobile homepage without SDK |
| Mobile homepage eligibility with SDK measuring to race start | 19.7 MB measured — only 0.28 MB under the 20 MB line | ≤ 20 MB | PARTIAL / borderline |

\* `dist/assets/` holds 21 files: 19 JS, 1 CSS, 1 WASM. Models hold 13 GLB +
`CREDITS.txt`. Root holds `index.html`, `favicon.svg`, `icons.svg`.

**Largest files in the package:**

| File | Raw size | Note |
| --- | --- | --- |
| `models/formula/apex-gp.glb` | 7,730,448 B (7.73 MB) | Used (APEX GP); 7.73 MB transferred (not compressed by the live server) |
| `assets/rapier_wasm3d_bg-C6GCbKVJ.wasm` | 3,082,103 B | Used; 1.13 MB compressed on the live site |
| `models/cars/s-tier-gt.glb` | 2,742,540 B | Used (SOVEREIGN S) |
| `models/cars/a-tier-gt.glb` | 2,610,032 B | Used (AURELIA RS) |
| `models/formula/vortex-fw.glb` | 2,557,808 B | Used (VORTEX FW) |
| `models/formula/s-open-wheel.glb` | 2,132,060 B | **Not used** (source file of apex-gp.glb) |
| `models/formula/f3.glb` | 890,188 B | **Not used** (source file of vortex-fw.glb) |
| `models/cars/vesper-gt.glb` | 366,764 B | Used |
| `models/cars/kestrel-07.glb` | 363,016 B | Used (starter car) |
| `assets/three-CTCzfSuo.js` | 359,695 B (86 kB gzip) | Used |
| `models/cars/talon-gt.glb`, `talon-r.glb`, `kestrel-enduro.glb`, `s-tier-endurance.glb`, `formula/f2.glb` | 330–363 kB each | Used |
| `assets/three-DSCzet4A.js` | 264,941 B (71 kB gzip) | Used |
| `assets/Game-B_rXem6n.js` | 198,125 B (64 kB gzip) | Race code, loaded on race start |
| `assets/rapier-D2rmmlHa.js` | 191,660 B (30 kB gzip) | Loaded on race start |
| `assets/garage-CPGRiX3C.js` | 181,620 B (54 kB gzip) | Menu chunks (preloaded) |
| `assets/index-ocC_lWuO.css` | 151,216 B (27 kB gzip) | Used |

**JavaScript bundle table (`dist/assets/`):**

| Chunk | Raw | Gzip |
| --- | --- | --- |
| `three` × 3 chunks | 677,392 B | 171,948 B |
| `Game` (race) | 198,125 B | 63,950 B |
| `rapier` × 3 chunks | 293,482 B | 51,705 B |
| `garage` | 181,620 B | 54,427 B |
| `save` | 71,120 B | 24,231 B |
| `index` (entry, menu shell) | 70,926 B | 20,245 B |
| `TimeTrialOnline` | 25,041 B | 7,269 B |
| `CareerScreen` | 22,712 B | 6,179 B |
| `ResultsOverlay` | 18,351 B | 5,980 B |
| `TimeTrialScreen` | 16,970 B | 5,577 B |
| `records` × 2 chunks | 12,258 B | 4,402 B |
| `online` | 9,769 B | 3,775 B |
| `requirements` | 4,541 B | 1,693 B |
| `rolldown-runtime` | 220 B | 196 B |

Asset paths: `dist/index.html` references `/favicon.svg`, `/assets/index-BmFkzvqx.js`,
`/assets/index-ocC_lWuO.css` and 8 modulepreload links, all root-absolute.
Models are requested from `/models/...` by
`src/game/vehicle/ImportedCar.ts` (lines 75–305). The online client uses
`API_BASE = '/api'` (`src/game/timetrial/online.ts` line 23). No external
requests were made: all 60 live requests went to
`https://apex-rush.freebuff.site`.

### 3.2 Progressive loading and time to gameplay (live site, measured)

The progressive-loading design works as documented: the boot loader shows
while the selected showroom car (Kestrel 07, 363 kB) loads; the menu opens
after **0.70 MB**; the other 10 models then load in the background. However,
**every race calls `await allImportedModels()` before starting**
(`src/main.ts`, `launchGame`), so the player cannot enter any race until all
11 models are downloaded and parsed. That makes the effective "download to
gameplay" about **19.7 MB**, not 0.70 MB.

Fresh-profile runs in headless Chrome on the live site at 1280×720
(network cache disabled for the throttled runs; 60 Hz hardware GL; headless
software fallback not used):

| Condition | Menu ready | Race start (after clicking Endless Drive) | Open link → racing | Bytes at race start | Frame rate in race |
| --- | --- | --- | --- | --- | --- |
| Fast connection, fresh profile (Chrome) | 2.52 s | 11.72 s | **14.24 s** | 19,722,352 B | 60 fps (earlier runs 59.7 fps) |
| Fast connection, fresh profile (Edge check) | 2.24 s | 8.97 s | about 11.2 s | about 19.7 MB | not measured |
| 10 Mbps, 40 ms RTT, no CPU limit | 1.52 s | 17.17 s | **18.69 s** | 19,724,036 B | 60 fps |
| 4 Mbps, 100 ms RTT, CPU ×2 | 3.42 s | 41.30 s | **44.72 s** | 19,724,611 B | 60 fps |
| 1.6 Mbps / 750 kbps, 150 ms RTT (Slow 4G), CPU ×4 | 7.25 s | 100.11 s | **107.36 s** | 19,723,819 B | 26 fps |

All runs reached the `racing` state, with 0 console errors, 0 exceptions and
0 HTTP errors. The game shows the `LOADING CIRCUIT` overlay while it waits.

Interpretation:

- Against the **50 MB initial download limit**: PASS (19.7 MB to gameplay,
  26.0 MB total without SDK).
- Against **CrazyGames QA "time to reach gameplay ≤ 20 seconds"** (external
  hosting; the closest published rule): **borderline on fast broadband,
  FAIL on typical 4 Mbps and Slow 4G**. Even at 10 Mbps the result is 18.7 s.
- Against the **< 10 s loading benchmark** used in the Basic Launch
  conversion guidance: FAIL in every measured run.
- The 7.7 MB `apex-gp.glb` alone is about 3.6 MB/s worth of download; the
  3.1 MB WASM and 2.5–2.7 MB S/A-tier models add more. Models are served
  without compression by the live server (no `Content-Encoding`).

### 3.3 Technical requirement results

| # | Requirement | Result | Evidence | Explanation / action |
| --- | --- | --- | --- | --- |
| T1 | Total file size ≤ 250 MB | **PASS** | `dist/` 38 files, 25,995,580 B (section 3.1) | Well within limit |
| T2 | File count ≤ 1,500 | **PASS** | 38 files | — |
| T3 | Initial download ≤ 50 MB | **PASS** | 0.70 MB to menu; 19.72 MB to race start; 26.0 MB total without SDK (section 3.2) | Within limit. If the SDK is integrated with `gameplayStart` at race start, the measured size is 19.7 MB |
| T4 | Mobile homepage eligibility: initial download ≤ 20 MB | **PARTIAL** | 26.0 MB total without SDK (over 20 MB). With SDK-style measurement to race start: 19.72 MB (only 0.28 MB under). After removing the 2 unused GLBs the total is about 23.0 MB | Optional eligibility, not a Basic Launch blocker. To qualify: remove unused GLBs, shrink models (meshopt/Draco, fewer cars in the first race) and/or integrate the SDK so size is measured to gameplay |
| T5 | **Use only relative paths; never absolute** | **FAIL** | `dist/index.html`: `/assets/index-BmFkzvqx.js`, `/assets/index-ocC_lWuO.css`, `/favicon.svg`, 8 `/assets/...` preloads; `src/game/vehicle/ImportedCar.ts` lines 75–305: `url: '/models/...'`; `src/game/timetrial/online.ts` line 23: `API_BASE = '/api'`. Subfolder test (section 3.4): stuck on `LOADING SHOWROOM…`, 11 × 404 | **Mandatory blocker for a zip upload.** Action: build with relative base (`base: './'` in `vite.config.ts`), resolve model URLs from `import.meta.env.BASE_URL`/`document.baseURI`, and make the API base configurable (or omit online features in the CrazyGames build). Test the build in a subfolder and in the CrazyGames Preview tool |
| T6 | Works in Google Chrome | **PASS** | Chrome 159.0.8154.113 (headless, Windows 11): live accessibility check 23/23; audit runs 0 errors/exceptions/HTTP errors | See section 5 |
| T7 | Works in Microsoft Edge | **PASS** | Edge 159.0.4402.78 (headless): same live check 23/23, 0 errors | See section 5 |
| T8 | Smooth on a 4 GB RAM Chromebook | **NOT VERIFIED** | No Chromebook or Chromium OS available | CPU ×4 throttling produced 26 fps at race start with 100 s loading on Slow 4G, and 60 fps at 4 Mbps with CPU ×2. Real Chromebook performance and memory use are untested |
| T9 | Supports mouse, keyboard and touch where mobile is supported | **PASS** | Keyboard: `ArrowUp` throttle, `ArrowLeft` steer, `C` camera, `Esc` pause on live (Chrome/Edge/iframe). Touch: `GAS`, `BRAKE`, `◀ ▶`, `NITRO`, `DRIFT`, `PAUSE`, `CAM`, `RESET` all present and in view at 800×450 and 1080×607 in Chromium emulation; touch GAS raised throttle 1 and speed | Mouse drives the menus and garage. Touch is tested in emulation only |
| T10 | Playable in landscape on desktop; layouts fit reference iframe sizes | **PASS** | 10 sizes tested at DPR 1 (1920×1080, 1536×864, 1366×768, 1280×720, 1216×684, 1077×606, 907×510, 821×462, 1080×607, 800×450): no page overflow, all 6 menu items and 3 PLAY modes in view. Race HUD, pause menu and Career CTA also fit at 800×450 and 907×510 | See section 4.3 for the text-size issue |
| T11 | Do not rely on touch detection (`ontouchstart`, `navigator.maxTouchPoints`) to show mobile controls | **FAIL** | `src/game/Input.ts` lines 122–123: `matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window`; also `src/game/menu/save.ts` 115–116, `src/game/weather/ClimateSystem.ts` 272–273, `src/game/World.ts` 115 | CrazyGames explicitly warns that many laptops have touchscreens and would show mobile controls. Action: use `(pointer: coarse) and (hover: none)` plus a first-touch fallback to show the touch overlay, or use the SDK `systemInfo.device.type` at Full Launch. Also update text/hints accordingly |
| T12 | Mobile body `user-select: none` | **PASS** | `src/style.css` lines 27–28 and 1124–1125; `src/menu.css` lines 24–25 (`user-select: none`, `-webkit-user-select: none`) | — |
| T13 | CrazyGames App safe areas (`--safe-area-inset-*` from SDK) | **PARTIAL** | Only `src/career.css` lines 2266 and 2453 use `env(safe-area-inset-bottom, 0px)`; no `--safe-area-inset-*` variables anywhere; race HUD and touch buttons have no safe-area padding | Only matters for the CrazyGames App (iOS/Android). The SDK sets `--safe-area-inset-*`; use these for HUD, pause and touch controls when the SDK is added (Full Launch / app) |
| T14 | Sitelock (optional) | **N/A** | No sitelock, no CSP `frame-ancestors`, no `X-Frame-Options` in live headers | Optional. If a sitelock/CSP is added for an iframe submission, whitelist `*.crazygames.com` and `capacitor://*.crazygames.com` |
| T15 | User consent notice if personal data is collected beyond SDK events | **PASS / N/A** | Production bundle has no analytics, ads, cookies or external requests (all 60 requests same origin; only `w3.org` strings in Three.js). A guest driver name typed by the player is stored locally and, on the current host, sent to the game's own leaderboard API | No tracking is present. If the online leaderboard stays in a CrazyGames build, consider a short privacy notice and name moderation (section 4.4) |
| T16 | SDK integration if used in Basic Launch: `gameplayStart` on reaching gameplay | **N/A (not integrated)** | No CrazyGames SDK script, no `CrazyGames` usage in `index.html` or `src/` | SDK is optional in Basic Launch. If added, the minimum is the script tag, `await init()` and `gameplayStart` when a race becomes playable (plus `gameplayStop` when leaving it), and no ads |
| T17 | External resources | **PASS** | No external fonts, scripts, images or API calls in `dist/`; all requests same-origin | Fonts are system fonts |

### 3.4 Hosting path test (reproducing the relative-path failure)

A local static server exposed `dist/` under the subfolder
`/crazygames/apex-rush/` (the layout a CrazyGames upload gets), with no
server-side rewrite. Result after 5 s:

- `window.__menu` absent; page stayed at `APEX RUSH / LOADING SHOWROOM…`.
- 11 HTTP 404 responses, starting with
  `/assets/index-BmFkzvqx.js`, `/assets/three-DSCzet4A.js`,
  `/assets/save-BZalL25P.js`, `/assets/requirements-CT6dpQP-.js`,
  `/assets/three-DuaxVChV.js`.
- Cause: absolute `/assets/...` references in `dist/index.html`, plus
  absolute `/models/...` in the garage chunk and `/api` in the online chunk.

The same static build served at the root (`http://127.0.0.1:4782/`) loads the
menu normally, which shows the build itself is intact; only the path style
breaks.

### 3.5 Iframe, fullscreen and subfolder summary

| Check | Result | Evidence |
| --- | --- | --- |
| Can run inside an iframe | **PASS** | Live site embedded in a cross-origin host page (`http://127.0.0.1:4781`): iframe at 907×510 loaded the menu, opened PLAY, started Endless Drive and reached `racing`; `localStorage` worked; keyboard throttle, steering, `C` camera and `Esc` pause all worked inside a 1216×684 iframe; `document.fullscreenEnabled` was `true` |
| Response headers block framing | **PASS (no block)** | No `X-Frame-Options`, no `Content-Security-Policy` on `https://apex-rush.freebuff.site/` |
| Custom fullscreen button (prohibited) | **PASS (none)** | No fullscreen code in `src/` |
| `Escape` key pause in CrazyGames fullscreen | **PARTIAL (quality guideline)** | `src/game/Input.ts` binds `Escape` to pause. CrazyGames lists `Escape` as a restricted key because it closes fullscreen. Desktop has no on-screen pause button (`#hud-pause` is the pause overlay; the on-screen `PAUSE` button exists only in the touch UI). In CrazyGames fullscreen, Escape will normally exit fullscreen instead of pausing |
| Absolute paths | **FAIL** | Section 3.4 |
| Reliance on local development paths or servers | **PASS for static files / PARTIAL for online features** | No `localhost`, `127.0.0.1`, `npm run`, `vite preview`, `audioDemo` or source maps in `dist/`. Online leaderboard/ghost client requires `/api` on the same origin; on a static CrazyGames upload the API returns 404 and the leaderboard shows "ONLINE RANKINGS UNAVAILABLE — The online service refused the request. Local records and ghosts still work." (2 HTTP 404 logs, no uncaught errors) |
| Caching configuration | **N/A on CrazyGames / PASS for external hosting** | CrazyGames hosts uploaded files on its CDN and manages caching. On the current host, hashed `/assets/*` are `public, max-age=31536000, immutable` (Brotli), HTML/models revalidate, API `no-store` — verified live |

---

## 4. Gameplay compliance results

### 4.1 Screens and flows audited

| Area | Result | Evidence | Notes |
| --- | --- | --- | --- |
| Main menu | **PASS** | Live load in Chrome and Edge; 6 items (PLAY, GARAGE, PROFILE, STATISTICS, LEADERBOARDS, SETTINGS) visible at all 10 sizes; keyboard focus movement works; version `V1.0.0-ALPHA` shown on desktop widths; footer brand shown; sound toggle present | Screenshot review at 800×450: clean hierarchy, no overlap. Text sizes below 11 px (section 4.3) |
| PLAY mode select | **PASS** | 3 modes with names, descriptions and action labels, all in view at all 10 sizes | Screenshot at 800×450 reviewed |
| Career | **PASS** | Opens on a fresh save at Tier D, 12,500 CR, Kestrel 07, 2 rounds in round list; `ENTER RACE →` present, enabled and in view at 800×450 and 907×510 in the pinned bottom bar, and at 1216×684 in the pinned dock; also in view in touch emulation at 800×450 and 1080×607; no horizontal page overflow; screenshot at 800×450 reviewed | Tier cards scroll horizontally as designed; a scrollbar is visible at 800×450 |
| Time Trial | **PASS** | Setup opens from the menu on the live site (Chrome and Edge checks) | Lateral/ghost/leaderboard panels verified in earlier reports on the same build (`docs/SEASON1-CONTINUATION-REPORT.md`) |
| Endless Drive | **PASS** | Starts from the menu; loading overlay, canvas, countdown to `racing`; keyboard and touch throttle, steering, camera, pause verified live | — |
| Garage and vehicle selection | **PASS** | Garage opens with all 11 cars and Kestrel 07 selected (live, Chrome and Edge); no page overflow at 800×450 / 907×510; model preview loading notice exists | Some badge text is 6.5 px (section 4.3) |
| Race loading | **PARTIAL** | Boot loader `LOADING SHOWROOM…`; `LOADING CIRCUIT` overlay; background model loading works (0.70 MB to menu) | Race start waits for all 11 models (19.7 MB); 11.7 s on fast live, 17–100 s under throttling (section 3.2) |
| Race HUD | **PASS (layout) / FAIL (text size)** | No overflow at 800×450, 907×510 and inside a 907×510 iframe; hint line with controls is shown (`W/S throttle & brake · A/D steer · SHIFT nitro · SPACE drift · C camera · ESC pause · R reset`); screenshot at 800×450 reviewed | HUD captions 8–9 px (section 4.3) |
| Pause menu | **PASS** | `Esc` pauses and resumes (live Chrome, Edge, iframe); pause panel buttons (RESUME, AUDIO SETTINGS, EXIT TO MENU, weather/time/quality/circuit options) all in view at 800×450; no overflow; audio pauses/resumes via AudioManager | Desktop pause relies on `Esc` (section 3.5); text sizes below 11 px |
| Race completion | **PASS (earlier evidence on same build)** | Not repeated in this audit. Earlier results on deployed build `7a6ac89`: `rcCareer.ts` live 18/18 (including finishing a Career round, results overlay and returning to Career); `careerSim.ts` 5 profiles 13/13 titles 37/37 rounds; `docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md` | Completion, results overlay and rewards are covered by the earlier reports |
| Progression and saving | **PASS (earlier evidence on same build)** | Save format `apex-rush.save.v1` in `localStorage`; earlier live `rcCareer.ts` 18/18 confirmed round progress, credits and returning to Career; fresh-save defaults confirmed again in this audit (Tier D, 12,500 CR, Kestrel 07) | Save survives reload within the same browser profile (tested earlier). Cross-device/cloud save is a Full Launch item |
| Instructions / onboarding | **PASS (Basic)** | Menu descriptions, mode descriptions, race HUD key hint, Settings → Controls, `docs/release/CONTROLS.md`, `docs/EXTERNAL-TESTING-GUIDE.md`; touch buttons are labelled | Full Launch requires landing directly in gameplay with ≤ 1 click; currently menu → PLAY → mode → start (section 6.2) |
| Stability / no blocking errors | **PASS** | Chrome and Edge live runs: 0 console errors, 0 exceptions, 0 failed requests, 0 HTTP errors across menu, PLAY, Career, Time Trial, Garage, Endless Drive, pause and mobile emulation. Earlier deploy checks: `postPerf.ts` live 14/14, `rcCareer.ts` live 18/18 | With `/api` blocked, only two browser network-404 log lines appear; UI shows an offline notice and local records keep working |

### 4.2 Gameplay requirement results

| # | Requirement | Result | Evidence | Explanation / action |
| --- | --- | --- | --- | --- |
| G1 | Readable text ≥ 11 px at DPR 1 in reference iframe sizes (16:9, smallest 800×450) | **FAIL** | See section 4.3. Examples: HUD "CHASE" 8 px, "LAP"/"TIME"/"POSITION"/"NITRO READY" 9 px, menu key hints 8 px, build chip 8.5 px, garage badges 6.5 px | Main titles, buttons and descriptions are readable in the screenshots, but the explicit 11 px minimum is not met in many places. Action: raise all functional labels (menu indexes/keycaps/footer, HUD captions, garage badges, mode badges, Career/TT labels) to at least 11 px before submission and re-check at 800×450 |
| G2 | Legible on responsive iframe sizes (16:9) and mobile, DPR 1 | **PASS** | 10 sizes from 800×450 to 1920×1080: no overflow; menu, PLAY, Career CTA, race HUD and pause fit; visual check of 800×450 screenshots | Readability caveat in G1 |
| G3 | Consistent physics across refresh rates (e.g. 144/165 Hz) | **PASS (by design)** | `src/game/Game.ts` lines 435–466: fixed timestep accumulator (`FIXED_DT`, up to 5 steps per frame, `dt` capped at 0.05 s); physics and AI run in `fixedStep` | No 144/165 Hz display was available; the architecture is frame-rate independent |
| G4 | English localization | **PASS** | All UI text is English; `<html lang="en">`; no other languages included | If translations are added later, pick language from SDK `systemInfo.locale` |
| G5 | Intuitive controls | **PASS with notes** | WASD + arrows, Space, Shift, C, R, Esc; on-screen hint at race start; Settings → Controls layouts (`BOTH`, `WASD`, `ARROWS`); touch buttons with labels | `Esc` in fullscreen and touch detection are covered in T11 and section 3.5. Binding uses physical key codes, so WASD on AZERTY follows physical positions; a layout-aware or remap option is a quality improvement |
| G6 | Smooth performance: loads quickly and plays without errors or crashes | **PARTIAL** | 0 errors/crashes in all runs; 60 fps at 1280×720 headless hardware GL (Chrome/Edge); 26 fps at CPU ×4; loading 14.2 s fast, 44.7 s at 4 Mbps, 107.4 s on Slow 4G (section 3.2) | No crash or blocking error. Loading time is the weak point; see blockers and section 10 |
| G7 | Originality (names, assets, content) | **PARTIAL** | Game design, code, liveries, UI and branding are original. `public/models/formula/CREDITS.txt`: supplied model archives had "no licence metadata"; `s-open-wheel.glb`/`apex-gp.glb` note says "confirm the licence with the project owner before commercial distribution"; `f3.glb`/`vortex-fw.glb` are CC BY 4.0 (vinish.dev) and the credit is included in the package | Owner must confirm licences/rights before submission. Keep the CC BY 4.0 attribution visible in the submission materials. CrazyGames QA makes the final originality decision |
| G8 | Fullscreen functionality (CrazyGames provides it; no custom button) | **PASS** | No custom fullscreen button or API call in the game; iframe `fullscreenEnabled` true | Fullscreen is provided by the host page. Escape conflict noted in section 3.5 |
| G9 | No cross-promotion, external links, ads or conflicting platform integrations | **PASS** | Production bundle has no URLs other than `w3.org` namespaces; no ads, store links, GitHub links, social links, pop-ups or analytics in game UI; no external ad code | The repository README links do not appear in the game |
| G10 | Suited for minors (PEGI 12) | **PASS (QA final)** | Motor racing on closed circuits; no violence, blood, sex, drugs, gambling, chat or real-money purchases; all brands are fictional | If the custom online leaderboard is kept, player-entered driver names are shown publicly. Add name filtering/moderation or disable it in the CrazyGames build |
| G11 | No external login options (Basic) | **PASS** | No login or sign-up in the game; guest identity in `localStorage`; no Facebook/Google/email login | Full Launch account integration is a separate item (section 6.2) |
| G12 | No external ads (Basic) | **PASS** | No ad code, ad SDK or ad placeholders; no CrazyGames Ads SDK | Ads are disabled in Basic Launch anyway |
| G13 | In-game purchases absent | **PASS** | No purchases, no currency other than in-game credits earned by racing | In-game purchases are invite-only on CrazyGames and not applicable |
| G14 | Basic visual QA / quality (CrazyGames decision) | **NOT VERIFIED (by nature)** | Cannot be decided by this audit | QA checks visual quality, fun, bugs and originality. Known open issues (AI traffic, wet-race gaps) may be raised in QA; see `docs/release/KNOWN-ISSUES.md` |

### 4.3 Text size measurements

Measured with a DOM audit on the live site at DPR 1 (font sizes are computed
CSS pixels; only text elements inside the viewport are counted). Counts
include small non-essential labels and keycap badges, so the examples are the
important part.

| Screen and size | Visible text elements | Below 11 px | Smallest | Examples |
| --- | --- | --- | --- | --- |
| Main menu, 1920×1080 | 42 | 31 | 8 px | Key hints `↑ ↓ ENTER ESC` 8 px; item indexes `01`–`06` 8 px; build chip `V1.0.0-ALPHA` 8.5 px; footer 9 px |
| Main menu, 907×510 | 27 | 17 | 8 px | Same labels; some secondary text hidden at this size |
| PLAY screen, 907×510 | 50 | 32 | 8 px | Item indexes 8 px; mode number labels; descriptions are 11–13 px |
| Race HUD, 907×510 (iframe) | 23 | 13 | 8 px | `CHASE` 8 px; `LAP`, `TIME`, `POSITION`, `NITRO READY`, `READY` 9 px; speed digits are large |
| Garage, 800×450 | 90 (incl. covered menu) | 83 | 6.5 px | `GT · TIER D`, `ENDURANCE · TIER D`, `ACTIVE` badges 6.5 px; filter chips below 11 px |
| Pause panel, 800×450 | 49 (incl. covered HUD) | 35 | — | Pause rows and chips are mostly small captions; all buttons in view |

Source CSS examples: `src/menu.css` lines 310, 380, 714, 977, 1909, 2491
(8–10 px), `src/style.css` HUD captions (8–9 px). Screenshots at 800×450
were reviewed: the layout is clean, main text is legible, and there is no
clipping, so this is a size-compliance fix rather than a redesign.

### 4.4 Other gameplay and content risks

- **Model licences** (`public/models/formula/CREDITS.txt`): supplied archives
  `formula 2 car.zip` and `car models.zip` had no author or licence metadata
  for several models; the file itself asks the owner to confirm the licence
  before commercial distribution. `f3.glb` ("Formula Racer" by vinish.dev) is
  CC BY 4.0 and needs attribution (present in `CREDITS.txt`, which is copied
  into `dist/models/formula/`). Confirm rights before submitting.
- **Public driver names**: the current online leaderboard shows an
  enterable driver name (`DRIVER 07` default). On CrazyGames (static upload)
  the API is unavailable, so this does not apply there. If online features
  are kept, add moderation.
- **Online features on CrazyGames hosting**: leaderboards, global records and
  rival ghosts depend on `/api` on the game's own Worker. In a CrazyGames
  upload they will not work; the UI degrades to offline with cached data.
  Decide whether to hide the online panels in the CrazyGames build or host
  the API separately with CORS and allowed origins.
- **Known issues** (from `docs/release/KNOWN-ISSUES.md`, unchanged): AI
  traffic incidents and rare slow laps, small Hard→Expert gap on Desert Run,
  smaller wet-race AI gaps, finished AI keep driving, long total career,
  guest-only identity, `/favicon.ico` returning HTML. None blocks Basic
  compliance, but QA may judge them.

---

## 5. Browser and device compatibility

### 5.1 Test matrix

| Platform / condition | Status | Result and evidence |
| --- | --- | --- |
| Chrome desktop, headless, hardware GL, Windows 11 (159.0.8154.113) | **Tested** | Live site: 23/23 checks in `externalCheck.ts`; menu 2.52 s; Endless Drive race reached; 0 errors. Audit: 10 viewport sizes, 2 touch-emulated sizes, iframe, throttling |
| Edge desktop, headless, Windows 11 (159.0.4402.78) | **Tested** | Live site: same 23/23 checks, menu 2.24 s, race start 8.97 s, 0 errors |
| Chrome desktop at CrazyGames reference sizes (DPR 1) | **Tested** | 1920×1080, 1536×864, 1366×768, 1280×720, 1216×684, 1077×606, 907×510, 821×462, 1080×607, 800×450: no overflow, all primary controls in view |
| Real cross-origin iframe (907×510 and 1216×684) | **Tested** | Menu, PLAY, Endless Drive race, keyboard throttle/steer/camera/pause, `localStorage` all work |
| Mobile viewport + touch (Chromium emulation, 800×450 and 1080×607 landscape, 390×844 portrait in the earlier check) | **Partially tested (emulation only)** | Touch UI attached, all 9 buttons in view, no overflow, touch GAS races; Career CTA in view. **No physical phone or tablet was used** |
| Android phone (real device, Chrome) | **Not tested** | No physical device attached. Real-frame-rate, heat, memory and iOS/Android audio behaviour are unknown |
| iPhone / iPad (real device, Safari) | **Not tested** | No device or simulator |
| Desktop Firefox | **Not tested** | Firefox is not installed (`Program Files` check) |
| Desktop Safari (macOS) | **Not tested** | Not available on Windows |
| Chromebook / 4 GB RAM device | **Not tested** | No Chromium OS device. Only synthetic throttling: CPU ×4 gave 26 fps at 1280×720; memory use not measured |
| Low-end / throttled performance | **Partially tested (synthetic)** | Network Slow 4G (1.6 Mbps, 150 ms RTT) + CPU ×4: 7.25 s to menu, +100.1 s to race, 26 fps. 4 Mbps + CPU ×2: 3.42 s + 41.3 s, 60 fps. 10 Mbps: 1.52 s + 17.2 s, 60 fps (all uncached, 1280×720 headless hardware GL) |
| Audio output (audible sound) | **Not tested** | Headless browser has no sound output. `AudioContext` exists, is `running` at 48 kHz and unlocked by the first key/touch/pointer gesture; mute and volume controls exist; audio is suspended/resumed with tab visibility |

### 5.2 Notes

- All browser tests above were automated, headless browsers on Windows 11.
  No human playtest was done in this audit.
- Mobile results use Chromium device emulation with synthetic touch events.
  They do not prove behaviour on real phones (safe areas, address-bar
  resizing, iOS audio interruptions, memory limits, real GPU performance).
- No 144/165 Hz display was available; physics refresh-rate independence is
  based on code (fixed timestep).

---

## 6. SDK and launch-stage requirements

### 6.1 Basic Launch — what APEX RUSH genuinely needs before submission

Basic Launch = limited-audience test, 7–21 days, 500+ plays, no monetisation,
SDK optional, Basic QA review, KPIs tracked automatically by CrazyGames.

| Item | Required? | Current state | Action |
| --- | --- | --- | --- |
| Web build, static files only, relative paths | Yes | FAIL (absolute paths) | Fix build base/model/API paths, then test in a subfolder and in the CrazyGames Preview tool |
| Total ≤ 250 MB, ≤ 1,500 files, initial download ≤ 50 MB | Yes | PASS (26.0 MB, 38 files; 19.7 MB to race start) | Keep; trim unused source GLBs |
| Chrome + Edge | Yes | PASS | Keep |
| 4 GB Chromebook | Yes | NOT VERIFIED | Test on a low-RAM machine or Chromebook before submission |
| Mouse, keyboard, touch; landscape desktop | Yes | PASS | Keep; fix touch detection (T11) |
| Readable text ≥ 11 px | Yes | FAIL | Raise small labels to at least 11 px |
| English only | Yes | PASS | — |
| Intuitive controls, no restricted-key conflicts | Yes | PASS / PARTIAL | Add an on-screen Pause button or alternate key for fullscreen |
| No custom fullscreen button | Yes | PASS | — |
| No cross-promotion/external links, no ads, no external login, no purchases | Yes | PASS | Keep |
| PEGI 12 | Yes | PASS (QA final) | — |
| Covers (3 images) + preview videos (2) + metadata (description, instructions, controls) | Yes (submission) | Covers/videos missing; metadata can be drafted from existing docs | Produce covers/videos; write the portal fields |
| Rights to all assets | Yes | Licence confirmation pending | Owner to confirm; keep CC BY attribution |
| CrazyGames SDK | **Optional** | Not integrated | Not required for Basic. If added during Basic: script tag + `init()` + `gameplayStart` when playable (and `gameplayStop` on pause/menu/end). Ads stay disabled |
| Ads SDK / rewarded ads / banners | No (disabled in Basic) | None | Do not add for Basic |
| Account integration / cloud saves (Data module) | No (Basic) | Guest save in `localStorage` | Not needed for Basic; external login is not present (allowed) |
| Sitelock | Optional | None | None needed for a static upload. For an iframe submission, sitelock/CSP is optional; whitelist all CrazyGames origins if used |
| Privacy notice | Only if extra personal data is collected | No tracking; guest name only | Optional short notice if online leaderboard is kept |

### 6.2 Full Launch — what will be required later (do not implement in this audit)

| Item | Requirement | APEX RUSH gap / plan |
| --- | --- | --- |
| SDK script and init | `https://sdk.crazygames.com/crazygames-sdk-v3.js` in `index.html`; `await window.CrazyGames.SDK.init()` before use | Not present |
| Gameplay events | `gameplayStart()` when the player enters a playable state and on every resume; `gameplayStop()` on pause, results, menu, exit; first `gameplayStart` defines initial download size | Wire to race `racing` state, pause/resume, finish/exit, countdown |
| Audio settings | Respect `game.settings.muteAudio` (takes priority over in-game mute) and `addSettingsChangeListener` | Map to `AudioManager` master mute |
| Progress save | Data module (recommended), or APS, or own back-end linked to CrazyGames `userId`; handle guests and login sync | Currently `localStorage` only; Data module has a `localStorage`-like API (`getItem`/`setItem`), 1 MB limit; or adapt existing save to the Data module/APS |
| User / account integration | No standalone username/avatar for CrazyGames users; own back-end must accept `userId` (from `getUserToken` JWT, `IN_GAME_AUTH` key, verify JWKS) and run the guest/login flows; auth listener; no external login | Current guest driver name and custom leaderboard would need rework or be hidden. Full Launch requirements allow a custom back-end with the described account logic |
| Landing in gameplay | Full Launch requires landing new users in gameplay immediately, or at most 1 click | Current: menu → PLAY → mode → start (3 clicks). Add a quick-start path ("PLAY NOW" → Endless Drive or Career round 1) |
| Ads | Only via CrazyGames SDK; midgame between races/results (not during driving, not on navigation buttons), game paused and muted during ads, handle `adError` and `adCooldown`, no ad before reasonable gameplay; rewarded ads optional and strictly rule-bound (optional skip, equal prominence, no rewarded button during a race); banners only on content screens; adblock users must still play | No ad integration now. Natural break points: after race results / before next race |
| Loading events | Optional `loadingStart()` / `loadingStop()` | Helpful to measure the 19.7 MB race load; recommended with the SDK |
| Fullscreen / Escape | Platform fullscreen; add non-Escape pause or on-screen pause | See section 3.5 |
| CrazyGames App | Safe-area padding via `--safe-area-inset-*`; hide online features when `isOfflineMode` is true; app origins in any CSP | Only `env(safe-area-inset-bottom)` used in Career bar |
| Sitelock/CSP (iframe only) | `frame-ancestors 'self' *.crazygames.com capacitor://*.crazygames.com` | Not present (none used) |
| Quality review | Full visual QA; onboarding; polish | Plan a manual playtest round first |
| Keeping Basic version live | Basic build stays available during Full Launch integration | Plan separate builds (public alpha site vs CrazyGames build) |

---

## 7. Submission materials audit

| Item | Status | Evidence / notes | Action |
| --- | --- | --- | --- |
| Game title | **Ready** | "APEX RUSH" (menu, `README.md`, `<title>`); no known clash | Confirm on CrazyGames search before submitting |
| Long description | **Needs improvement** | Solid source text in `README.md`, `docs/PUBLIC-ALPHA.md`, `docs/release/FEATURES.md`; not yet written as a portal field | Write a 2–3 paragraph CrazyGames description (highlight Career, Endless Drive, Time Trial, garage, five circuits, PC keys + touch) |
| Short description | **Needs improvement** | One-line tagline "The race is yours." and summary sentences exist, no dedicated 1–2 sentence store blurb | Draft short blurb (for example: "Build your racing career in the browser: win Career rounds, unlock and upgrade 11 cars, set Time Trial records and race 5 circuits in day, night and rain.") |
| Instructions | **Ready to adapt** | `docs/EXTERNAL-TESTING-GUIDE.md`, `docs/release/CONTROLS.md`, menu descriptions, in-race hint | Condense to 5–8 lines for the submission form |
| Control descriptions | **Ready** | `docs/release/CONTROLS.md`: W/↑, S/↓, A/←, D/→, Space drift, Shift nitro, C camera, R reset, Esc pause; touch GAS/BRAKE/◀▶/NITRO/DRIFT/PAUSE/CAM/RESET | Paste the desktop and mobile lines into the portal |
| Main thumbnail / cover — landscape 1920×1080 | **Missing** | No cover artwork in the repository (`review/gallery-*` and `screenshots/` are in-game captures) | Create key art with the title only, 16:9, consistent with the other two covers |
| Cover — portrait 800×1200 | **Missing** | Same | Create 2:3 version |
| Cover — square 800×800 | **Missing** | Same | Create 1:1 version |
| Additional promotional images | **Needs improvement** | 15 in-game PNG screenshots at 1920×1080 exist in `docs/screenshots/` and `screenshots/` (menu, gameplay, AI racing, Time Trial, garage, vehicle selection, customisation, upgrades, Career, five environments, weather/lighting) | Usable as source material and for the game page. CrazyGames requires three covers (above); avoid using plain screenshots as covers |
| Gameplay preview video (landscape 1080p) | **Missing** | No `.mp4`/`.webm` in the repository | Record 15–20 s, no sound, no black logo intro, no cursor, opens on the cover frame; show cars, tracks, weather, cameras |
| Preview video (portrait 1080p, 2:3) | **Missing** | Same | Record a vertical cut following the same rules |
| Gameplay trailer (longer) | **Missing** | Not required for Basic; optional marketing asset later | Only if wanted |
| Game category | **Requires user input** | No category selection in the repository | Owner to choose in the portal (suggested: Racing / Driving) |
| Tags | **Requires user input** | No tag list in the repository | Owner to select (suggested themes: racing, cars, driving, 3D, career, upgrades, time trial; only use tags CrazyGames offers) |
| Developer information | **Requires user input** | No developer profile/contact/legal details in the repository | Owner to complete the Developer Portal account and public developer profile |
| Public game URL | **Ready** | `https://apex-rush.freebuff.site` is live (HTTP 200, current build). Alternative: upload the zip to CrazyGames | — |
| Age rating / content notes | **Ready** | PEGI 12; no mature content | Select the portal's content questionnaire answers accordingly |
| Language | **Ready** | English only | Mark English |

Nothing was invented for this audit: no covers, screenshots or videos were
created.

---

## 8. Basic Launch analytics explanation

APEX RUSH has **no CrazyGames analytics** and no CrazyGames developer
account data: it has not been submitted. The text below explains what
CrazyGames provides and how it applies.

### 8.1 How Basic Launch works (from the official guide)

- Basic Launch is a limited-audience test. It ends when the game has been
  live for at least **7 days** and has reached at least **500 plays**; if it
  has fewer than 500 plays, it ends automatically after **21 days**.
- KPI tracking is automatic and **no SDK is needed**. The Developer Portal
  dashboard updates daily; Day 1 retention appears one day later.
- Updates during Basic Launch are approved automatically.
- You can **restart Basic Launch once per game** during the first 7 days,
  for example after a major fix or improvement; only stats collected after
  the restart count.
- Ads and monetisation are disabled. The SDK is optional; if integrated
  during Basic Launch, ads remain disabled.
- At the end: if all KPIs meet or beat benchmarks, the game is invited to
  Full Launch; if some do, it may be invited for another Basic period; if
  most fall below, it cannot proceed to Full Launch, and a new submission
  would need significant improvements.
- For games without SDK loading events, CrazyGames sees only when the iframe
  loads, not when the game is ready to play; this makes load times and load
  rates less accurate. Playtime stops counting when the player switches tabs
  and a play ends on leaving or after 30 minutes of inactivity; refreshing
  the page starts a new play.

### 8.2 Metrics and published benchmarks

| Metric | Definition | Published benchmark / "what success looks like" |
| --- | --- | --- |
| **Average playtime** | Mean time a player spends in the game in one play (tab hidden time excluded; play ends on leaving or 30 minutes idle) | Successful titles often see **10+ minutes** |
| **Day 1 retention** | Share of new players who come back and play **exactly one day** after their first play | Strong games often achieve **10–15%** |
| **Gameplay conversion** | Share of game page visits that lead to a play of **at least 1 minute** (step 4 ÷ step 1 of the gameplay funnel) | Top performers typically convert **80%+**, load in **under 10 seconds**, and have a build size **below 20 MB** |
| **Click-through rate (CTR)** | Clicks divided by impressions: the share of times players clicked the game's thumbnail after seeing it | Strong games are among the **top 20% of Basic Launch games in their category** (no fixed percentage is published) |

Related published figures: Day 7 retention appears in the portal; crash rate
and load success rate are also reported (the data dictionary defines load
crash rate and gameplay crash rate; for web games a manual reload counts as
a crash signal). The key-takeaways framing: these KPIs are "a compass, not a
final grade", and the stronger the numbers, the better the path to Full
Launch.

### 8.3 How these metrics would evaluate APEX RUSH

| Game area | Metrics that would show it | Reading guide for APEX RUSH | Current risk from this audit |
| --- | --- | --- | --- |
| Driving enjoyment | Average playtime, gameplay conversion | Long first plays (10+ min) and high 1-minute conversion mean the driving feel, sense of speed, camera and nitro keep players in the race rather than quitting on the first lap | 14–107 s to the first race will hurt conversion (CrazyGames notes low conversion can come from slow loads or confusing onboarding). Race-start delay is the first thing to fix |
| Career progression | Average playtime, Day 1 retention | Career gives credit/XP/unlock goals; returning players on day 1 indicate the unlock loop and "one more round" pull are working | Career needs several clicks from the menu; first Career open loads an extra script. Long total Career is a known issue |
| Vehicle variety | Average playtime, Day 1 retention | More garage browsing, test drives and upgrades should raise session length and give players a reason to return for the next car | Only Kestrel 07 is owned on a fresh save; garage previews load extra 2.5–7.7 MB models on demand, with a loading notice. All 11 cars are already downloaded at race start (no extra wait in garage) |
| AI difficulty | Average playtime, gameplay conversion, retention | If Beginner races are too hard, players stop early (low conversion/playtime); if Expert is too easy, playtime drops. Endless Drive has four levels; Career sets its own | Known issues: occasional slow AI laps, traffic incidents, smaller wet-race gaps, small Hard→Expert gap on Desert Run. Watch playtime by mode if the portal exposes it; otherwise rely on tester feedback |
| First-race onboarding | Gameplay conversion (visits → ≥1 min), load success rate | Clean conversion requires reaching a race quickly and understanding controls. The HUD key hint, clear PLAY screen and labelled touch buttons help; the long race-start download and small text work against it | Loading/waiting is the main onboarding risk. Full Launch also needs a ≤ 1-click path into gameplay |
| Returning-player interest | Day 1 retention, Day 7 retention | Day 1 tests whether the first session left a goal ("next Career round", "new car", "beat my Time Trial"); Day 7 tests whether the loop has depth. Cloud saves (Full Launch) protect returning players who switch devices | Save is local to the browser in Basic (clearing data loses progress). If Basic Launch runs on CrazyGames, players return in the same browser profile, so local save works; cross-device return requires the Data module (Full Launch) |
| Thumbnail / storefront interest | CTR | Covers and the 15–20 s preview video decide whether players click at all. A racing cover with one strong focal car and the APEX RUSH title fits the guidance | Covers and videos do not exist yet. CTR cannot be judged before they are made |

No APEX RUSH results are claimed here; these are the metrics to watch after
Basic Launch, available in the Developer Portal.

---

## 9. Critical blockers

| # | Blocker | Type | Evidence | Fix | Owner |
| --- | --- | --- | --- | --- | --- |
| B1 | Production build uses absolute paths (`/assets/...`, `/favicon.svg`, `/models/...`, `/api`) | Mandatory technical (for zip upload). Does not apply if CrazyGames embeds the live site as an iframe | Section 3.4 subfolder test: stuck on boot loader, 11 × 404; `dist/index.html`, `ImportedCar.ts`, `online.ts` | Build with relative paths: Vite `base: './'`, model URLs from `import.meta.env.BASE_URL`, configurable API base (or a CrazyGames build without online panels). Verify in a subfolder and in the Preview tool | Developer |
| B2 | Text below 11 px in menus, HUD, garage and other screens | Mandatory gameplay requirement (readable content) | Section 4.3; `src/menu.css`, `src/style.css` | Raise all functional labels to at least 11 px at DPR 1 and re-check at 800×450, 907×510, 1080×607 and desktop | Developer |
| B3 | 3 cover images and 2 preview videos are missing | Mandatory submission materials | Section 7; no cover art or videos in the repository; 15 in-game 1920×1080 screenshots exist | Produce landscape 1920×1080, portrait 800×1200 and square 800×800 covers (title only, no borders), plus landscape and portrait 1080p preview videos, 15–20 s, no sound | Owner / designer |
| B4 | Rights to the car model files are not confirmed | Mandatory content rights / originality; QA decision | `public/models/formula/CREDITS.txt`: "no licence metadata", "confirm the licence with the project owner before commercial distribution"; CC BY 4.0 attribution for `f3.glb`/`vortex-fw.glb` | Owner confirms in writing the right to use every supplied model on CrazyGames; keep the CC BY attribution in the credits included in the submission | Owner |
| B5 | Time from opening the game to gameplay exceeds CrazyGames' loading thresholds | Technical (QA-measured for external hosting) and a published conversion benchmark | Section 3.2: 14.2 s fast, 18.7 s at 10 Mbps, 44.7 s at 4 Mbps + CPU ×2, 107.4 s on Slow 4G + CPU ×4; benchmark: < 10 s, QA: ≤ 20 s | Do not wait for all 11 models before a race. Load only the player car and the models used in that race (or a small starter set), load the rest during countdown/after the race starts, remove the 2 unused source GLBs (3.0 MB), and compress models. Re-measure on 4 Mbps and Slow 4G | Developer |

Additional non-blocking compliance gaps (fix with or after the blockers):
touch detection rule (T11), `Escape` pause in fullscreen (section 3.5),
Chromebook/real-device testing (section 5), online API absence in a CrazyGames
build (section 3.5).

---

## 10. Recommended improvements

### P0 — before any submission

1. **Make the CrazyGames build path-safe** (B1). Add a dedicated build script
   that sets Vite `base: './'`, loads models from `document.baseURI` /
   `import.meta.env.BASE_URL`, and either removes the `/api` dependency or
   hides online panels in that build. Exclude the unused source GLBs
   (`s-open-wheel.glb`, `f3.glb`) and the Worker from the uploaded package.
   Keep the public site build separate from the CrazyGames build.
2. **Fix time to gameplay** (B5). Today `launchGame` awaits all models. Change
   this so a race waits only for the cars actually in it (player, rivals,
   ghosts), while other cars keep loading in the background. Remove the
   unused source GLBs (3.0 MB) and apply mesh/model compression if the models
   allow it without changing their look. Test the result at 4 Mbps and Slow
   4G. Target: race visible and playable in well under 10 s on a 10 Mbps
   link.
3. **Raise small text to 11 px** (B2), especially HUD captions, menu
   key hints/index/build chip/footer, garage badges and Career/Time
   Trial/Garage labels. Re-measure at DPR 1 in 800×450 and 907×510 and in the
   CrazyGames Preview tool.
4. **Create covers and preview videos** (B3) and write the portal metadata
   (description, short description, instructions, controls, category, tags,
   developer profile). Use the existing 15 screenshots as source material.
5. **Confirm model licences** (B4) and include the CC BY 4.0 credit in the
   game or submission description.

### P1 — strongly recommended before submission

6. **Touch controls rule**: replace `(pointer: coarse) || 'ontouchstart'` with
   a rule that does not give touch controls to a mouse-driven touchscreen
   laptop (for example show touch UI on first touch, or use
   `(pointer: coarse) and (hover: none)`), and do not hide the keyboard hint
   on such devices. Use SDK `systemInfo` once the SDK is integrated.
7. **Pause in fullscreen**: add a visible on-screen Pause control (or `P` key
   as an alternative) so `Esc` closing CrazyGames fullscreen is not a
   problem.
8. **Test in the real environments** (see section 11): the CrazyGames Preview
   tool, at least one Android phone, one iPhone, Firefox, Safari and a
   low-RAM/Chromebook-class device. Do a human playtest of the first race
   and the loading experience.
9. **Decide the hosting model**: upload the fixed static build (recommended
   by CrazyGames; needs B1) or submit the live URL as an externally hosted
   iframe game (works today, avoids B1, but keeps the 20 s to-gameplay QA
   check and leaves the online API working on your own domain). Whichever is
   chosen, do not mix the two (no absolute paths, no reliance on the Worker
   inside the uploaded package).
10. **Online features decider**: in the CrazyGames build either hide
    LEADERBOARDS and online ghost panels, or host the API separately with
    CORS configured and confirm driver-name moderation. Confirm a short
    privacy notice if the online leaderboard is kept.

### P2 — after Basic Launch / towards Full Launch

11. Integrate the CrazyGames SDK v3: script tag, `await init()`; add
    `gameplayStart/Stop` and `loadingStart/Stop`; respect `muteAudio` and its
    settings listener; use Data module or existing back-end + `userId` for
    cloud saves; add a ≤ 1 click quick-play entry; mobile safe-area variables
    for HUD/touch controls; hide online features in offline mode; sitelock
    CSP origins if iframe-hosted.
12. Plan Full Launch ad placements only at natural breaks (after race
    results), with pause and mute during ads and proper `adError`/cooldown
    handling. Do not add ads for Basic Launch.
13. Optional polish: compress the delivered 7.7 MB `apex-gp.glb`; lazy-load
    the garage models list previews; favicon handling; context-menu
    prevention snippet from CrazyGames common fixes; AZERTY-aware key
    binding.

---

## 11. Items requiring manual verification

| Item | Why it cannot be verified here | How to verify |
| --- | --- | --- |
| CrazyGames Preview tool / QA tool | No CrazyGames developer account or uploaded game in this audit | Register at developer.crazygames.com, create the game, upload the build and run the Preview tool; check the iframe, fullscreen, load size/time reports |
| Physical Android phone and iPhone (Chrome / Safari) | Only Chromium emulation with synthetic touch events was used | Play the Preview link on each device: load on Wi-Fi and mobile data, touch controls, rotation, sound, heat/battery, safe areas |
| Firefox desktop | Not installed | Install Firefox, repeat the live/menu/race check |
| Safari desktop / iOS | Not available on Windows | Test on a Mac or via the iPhone/iPad |
| Audible audio quality | Headless browser has no sound device; only `AudioContext running` was verified | Listen on real speakers and headphones: engine, effects, ambience, menu sounds, mute/volume, audio after tab switch or phone call |
| 144/165 Hz display | No high-refresh display | On a high-refresh monitor, check that physics handling is unchanged (code is fixed-timestep) |
| Chromebook / 4 GB RAM smoothness | No such device | Test on a Chromebook or a low-RAM laptop; watch memory and frame rate |
| Real external testers / fun and quality | Automated audit | Run the external testing session (`docs/EXTERNAL-TESTING-GUIDE.md`) and the CrazyGames Basic Launch |
| Rights to all vehicle models | Legal/business confirmation | Project owner to confirm in writing; keep CC BY 4.0 attribution |
| CrazyGames category selection, tags, developer profile | Business choice | Complete in the Developer Portal |

---

## 12. Final submission readiness verdict

### **NOT READY – SIGNIFICANT WORK REQUIRED**

**Why not "ready after minor fixes":** three mandatory requirements fail
today (relative paths for a packaged upload, 11 px minimum text, submission
covers and preview videos), one legal/content confirmation is outstanding
(model licences), and the race-start loading behaviour misses CrazyGames'
published loading targets on normal connections (14.2 s on a fast connection,
44.7 s at 4 Mbps, 107 s on Slow 4G). These are concrete, fixable items, not
a rewrite: the game itself is stable, complete and runs cleanly in Chrome,
Edge and iframe embeds.

**Shortest compliant path:**

1. Build a CrazyGames package with relative paths, no API dependency, and
   the unused source models removed (B1).
2. Make a race start without waiting for all 11 models; re-measure on
   throttled connections (B5).
3. Raise all labels to at least 11 px (B2).
4. Produce the 3 covers and 2 preview videos; write the portal metadata (B3).
5. Confirm the model licences (B4).
6. Test in the CrazyGames Preview tool, on real phones, Firefox/Safari and a
   low-RAM device; fix touch detection, add a fullscreen-safe pause control.
7. Submit for the initial QA check, then Basic Launch; watch average
   playtime, Day 1 retention, gameplay conversion and CTR in the Developer
   Portal.

**Evidence and reproducibility.** Measurements come from headless Chrome
159.0.8154.113 and Edge 159.0.4402.78 on Windows 11 against the live site
`https://apex-rush.freebuff.site/` on 26 December 2026. Test scripts and raw
results are in
`C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/` (`cgAudit.ts`,
`cgProbe.ts`, `cgIframeKeys.ts`, `externalCheck.ts`; results
`career-out/cg-audit.json`, `cg-probe.json`, `external-live.json`,
`external-live-edge.json`; screenshots `career-out/cg-*.png`). They are not
part of the repository. The live deployment may change after this date;
re-run the checks before submitting. No game files, configuration or
dependencies were changed.

---

## 13. Remediation log (26 December 2026)

Added after the remediation pass. Sections 1–12 above are the original audit.
Details, measurements and manual steps are in
`docs/CRAZYGAMES-COMPLIANCE-REMEDIATION-REPORT.md`; portal text and the
promotional asset specification are in `docs/CRAZYGAMES-SUBMISSION-CONTENT.md`.
All changes are uncommitted in the working tree. The live site was not changed.

| Finding | Original finding | Action taken | Files changed | Test performed | Final result |
| --- | --- | --- | --- | --- | --- |
| **B1** Absolute paths (T5) | FAIL: root-absolute `/assets`, `/favicon.svg`, `/models/...`, `/api`; stuck at boot under a subfolder with 11 × 404 | Added a dedicated CrazyGames build: Vite `--mode crazygames` with `base: './'` and `outDir: 'dist-cg'`; model URLs from `import.meta.env.BASE_URL`; favicon from `%BASE_URL%`; online client returns an offline error in that mode without any `/api` request; normal `dist/` build unchanged | `vite.config.ts`, `package.json` (`build:cg`), `index.html`, `src/game/vehicle/ImportedCar.ts`, `src/game/timetrial/online.ts`, `.gitignore` | `dist-cg/` served under `/crazygames/apex-rush/` with no API and no SPA fallback: menu, PLAY, Career, Time Trial, Garage, Career race, touch and desktop flows; 0 failed requests, 0 external requests, 0 `/api` requests, 0 console errors; Leaderboards shows the offline notice | **PASS in lab.** Not yet tested in the CrazyGames Preview tool or on the CrazyGames CDN |
| **B2** Text below 11 px (G1) | FAIL: 6.5–10 px labels in menu, PLAY, HUD, pause, Career, Time Trial, garage, leaderboards | 316 CSS `font-size` values raised to at least 11 px (no content or layout redesign) | `src/menu.css` (142), `src/career.css` (81), `src/timetrial.css` (50), `src/online.css` (26), `src/style.css` (17) | DOM font audit at DPR 1 on `dist-cg` at 800×450 and 1280×720: 0 visible text elements below 11 px in menu (27), PLAY (23), Career (46), race HUD (25), pause (10), Garage (82), Time Trial (19), 1280×720 Career (105) and Garage (94). All 10 reference sizes (800×450 to 1920×1080): menu and PLAY fit with 0 text below 11 px. Screenshots reviewed by eye | **PASS** |
| **B3** Covers and preview videos | FAIL: 3 covers and 2 preview videos missing | No asset invented or faked. Full asset-production specification and checklist written (sizes, formats, no sound, no logo intro, no cursor, cover start frame, real gameplay only) | `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` §5 | Existing 15 real 1920×1080 screenshots reviewed as source material | **STILL OPEN — owner/designer must produce and upload the 3 covers and 2 videos** |
| **B4** Model licences (G7) | OPEN: supplied model archives have no licence metadata; CC BY 4.0 for `f3`/`vortex-fw` | Nothing to fix in code. Credits kept in the package; credit wording added to the submission content; the two unused source GLBs moved out of the package to `source-models/formula/` | `public/models/formula/CREDITS.txt`, `scripts/buildOpenWheelModels.ts`, `source-models/formula/` | File review | **STILL OPEN — owner must confirm the rights in writing before submission** |
| **B5** Time to gameplay | FAIL on 4 Mbps and Slow 4G (44.7 s / 107.4 s), borderline at 10 Mbps (18.7 s); race waited for all 11 models (19.72 MB) | New `requiredVehicleIds()` gives the selected car, the AI rivals' cars (Career/Endless cycle) and Time Trial/ghost cars; `launchGame` waits only for those in parallel with the `Game` import; background loading of other cars starts 1.5 s after the menu is ready and pauses from the launch click (resumes on launch error); unused source GLBs removed | `src/game/vehicle/raceModels.ts` (new), `src/main.ts`, `src/game/menu/MainMenu.ts`, `src/game/vehicle/ImportedCar.ts`, `source-models/formula/`, `scripts/buildOpenWheelModels.ts` | Uncached throttled runs on `dist-cg` under the subfolder, gzip for HTML/JS/CSS/WASM like the CDN, 1280×720 (section below) | **PASS in lab:** totals 5.03 s (10 Mbps), 8.69 s (4 Mbps + CPU ×2), 16.82 s (Slow 4G + CPU ×4); 1.99 MB at race start; 0 errors; 60/60/35 fps. Not measured on the CrazyGames CDN |
| **T4** Mobile homepage ≤ 20 MB | PARTIAL (optional) | Unused source GLBs removed: package 22.97 MB, 36 files; byte counts down to 0.68 MB (menu) and 1.99 MB (race start) | Build, model move, B5 changes | Size and throttled byte measurements | **Still over 20 MB total without the SDK (optional, not a Basic blocker)** |
| **T11** Touch detection | FAIL: `(pointer: coarse)` / `ontouchstart` showed touch controls to mouse-driven touchscreen laptops | Touch overlay requires `(pointer: coarse) and (hover: none)`; quality-default `(pointer: coarse)` checks in save/weather/World left unchanged | `src/game/Input.ts` | Chromium emulation at 800×450: touch device shows 9 buttons, all in view, race starts; desktop at 800×450 shows no touch controls | **PASS (emulation).** Real phones not tested |
| **§3.5** Escape pause in fullscreen | PARTIAL: `Escape` closes CrazyGames fullscreen; no on-screen desktop pause button | `P` added as alternate pause/resume key in the race; hints and control lists show `ESC / P`; pause panel shows `ESC / P  RESUME` | `src/game/Input.ts`, `src/game/Hud.ts`, `src/game/Game.ts`, `src/game/menu/MainMenu.ts` | `P` pauses and resumes; `Escape` still pauses and resumes | **PASS (quality guideline).** No desktop button added |
| **§7** Metadata | Short/full description, instructions, category/tags, alpha wording needed | Ready-to-use title, short description, full description, instructions, keyboard controls, mobile controls, category/tag suggestions, public alpha wording, claims to avoid and hosting notes written | `docs/CRAZYGAMES-SUBMISSION-CONTENT.md`; `docs/release/CONTROLS.md` | Cross-checked against `docs/release/FEATURES.md` and the current UI | **DONE (text).** Owner selects category, tags and developer profile in the portal |
| **§3.1** Package | 25,995,580 B (26.0 MB), 38 files, 13 GLB | Rebuilt both targets; 11 GLB only in package | Build outputs `dist/` and `dist-cg/` | `npm run build` and `npm run build:cg` exit 0; size and file count measured | **`dist/`: 22,973,669 B; `dist-cg/`: 22,973,527 B; 36 files each** |
| **Regression suites** | 18/18, 18/18, 9/9, 20/21 earlier | No gameplay code changed; CSS text sizes, input map, model loading order and menu launch flow changed | — | On the new `dist/` preview (127.0.0.1:4173): `rcSmoke.ts` 20/21, `rcCareer.ts` 18/18, `rcMobile.ts` 18/18, `garage.ts` 9/9; `npm run selfcheck` 786 checks; `npm run careerSim` exit 0 | **No regression caused by the remediation.** The single `rcSmoke` failure is the known preview-only console error from `/api/players` and `/favicon.ico` 404 (no Worker / no SPA fallback on `vite preview`) |

### 13.1 End-to-end checks run on the remediation

- `npm run typecheck` — exit 0.
- `npm run selfcheck` — 786 checks passed.
- `npm run careerSim` — exit 0 (5 profiles, 13/13 titles, 37/37 rounds).
- `npm run build` — exit 0; entry `assets/index-dIgqQLcr.js`, CSS `assets/index-BGJEAx2a.css`; root paths unchanged.
- `npm run build:cg` — exit 0; entry `assets/index-XOGb1iFU.js`; HTML uses `./assets/...` and `./favicon.svg`; 11 GLB models, no source GLBs.
- CrazyGames harness `cgRemediate.ts` — 17/17 checks passed (subfolder load, 800×450 menu/PLAY/Career/race/pause/Garage/Time Trial, offline Leaderboards, `P` and `Escape` pause, Career race model loading, C-tier Endless with no other models, touch and desktop detection, 10 reference sizes, 1280×720 Career/Garage, zero errors).
- Existing suites on the preview build: `rcSmoke.ts` 20/21, `rcCareer.ts` 18/18, `rcMobile.ts` 18/18, `garage.ts` 9/9.
- Raw results and screenshots: `C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/` (`cgRemediate.ts`, `career-out/cg-remediate.json`, `career-out/cg2-*.png`); not in the repository.

static server gzip for HTML/JS/CSS/WASM and raw GLB, like the CDN.

| Condition | Menu ready | Race start after click | Open link → racing | Bytes at menu | Bytes at race start | FPS | Audit total before |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 Mbps, 40 ms RTT, CPU ×1 | 1.49 s | 3.54 s | **5.03 s** | 678,123 B | 1,994,622 B | 60 | 18.69 s |
| 4 Mbps, 100 ms RTT, CPU ×2 | 2.99 s | 5.70 s | **8.69 s** | 678,123 B | 1,994,622 B | 60 | 44.72 s |
| 1.6 Mbps / 750 kbps, 150 ms RTT (Slow 4G), CPU ×4 | 6.31 s | 10.51 s | **16.82 s** | 678,123 B | 1,994,622 B | 35 | 107.36 s |

All three runs reached `racing` with 0 console errors, 0 exceptions and 0
HTTP errors. The race start includes the fixed ~1 s `LOADING CIRCUIT`
animation. The other car models load after the race starts (or when the
garage/player needs them). The race-start download dropped from 19.72 MB to
1.99 MB.

### 13.3 Items that remain open

1. **B3** Covers (1920×1080, 800×1200, 800×800) and preview videos (landscape
   1080p and portrait 2:3, 15–20 s, no sound, no logo intro, no cursor, open
   on the cover frame) — missing; specification in
   `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` §5.
2. **B4** Written model licence confirmation from the owner — open; keep the
   CC BY 4.0 credit for `vortex-fw`/`f3` (vinish.dev).
3. **CrazyGames Preview tool** upload and checks (iframe, fullscreen, touch,
   reported load size/time) — not done (no account in this environment).
4. **Manual device/browser checks:** real Android and iPhone, Firefox, Safari,
   a 4 GB Chromebook/low-RAM laptop, audible audio, 144/165 Hz display, human
   playtest.
5. **Uncommitted changes:** nothing was committed, pushed, deployed or
   submitted; the live site remains at commit `7a6ac89`.
6. **Non-blocking, not done:** SDK integration (optional for Basic), model
   compression (package still 22.97 MB), on-screen desktop Pause button,
   first-touch fallback for hybrid devices, CrazyGames App safe-area padding,
   hiding the Leaderboards screen completely in the CrazyGames build (it shows
   an offline notice instead), hosting a CORS API for CrazyGames.

**Current submission verdict: READY AFTER MANUAL VERIFICATION.** The code and
build blockers that can be fixed in the repository are fixed and tested in
this environment. Submission must wait for the covers and videos (B3), the
licence confirmation (B4), and the Preview-tool and real-device checks. See
`docs/CRAZYGAMES-COMPLIANCE-REMEDIATION-REPORT.md`.
