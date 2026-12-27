# APEX RUSH v1.0.0-alpha — Known Issues and Limitations

Severity: Critical (game does not load or play), High (major system broken),
Medium (noticeable problem, game still playable), Low (minor visual, audio or
usability issue).

No Critical or High issue is open for this release. The items below are
Medium and Low, and limits of the tested scope. This list was updated after
the post-deployment validation pass (see
`docs/PUBLIC-ALPHA-POST-DEPLOYMENT-REPORT.md`).

## Open issues

### Medium

1. **Traffic incidents and rare slow AI laps.** Rivals sometimes get a very
   slow lap (for example one rival in Neon Normal: best 33.8 s, slow lap
   45.9 s) and traffic mode changes often on Neon and Tropical. The difficulty
   order Beginner > Normal > Hard > Expert holds on all 5 circuits, but the
   gap Hard → Expert is small on Desert (0.9%). Not changed in this pass: it
   needs AI and traffic tuning, and changing it can move established race
   balance and results.
2. **Wet-race AI spacing is smaller.** In rain the Normal/Hard/Expert gaps
   shrink on Coastal and Mountain. The order still holds. Not changed in this
   pass, for the same reason as item 1.

### Low

3. **A long total career.** 31 rounds need about 4.5–5.3 hours of driving
   (15 to 25 lap endurance rounds). This is by design.
4. **Collection cost.** All 11 cars cost 545,000 CR in total; one pass of the
   career pays less. Buying every car needs extra races. The 7 cars on the
   main path cost 192,000 CR and are affordable with 0 to 1 replay for the
   strong and average test profiles.
5. **Finished AI keep driving** until the player finishes. Results are
   correct; a finished rival can still be seen on track. Not changed in this
   pass: the current result logic is stable and this is a visual issue only.
6. **First open of Career Mode or Time Trial loads a small extra script.**
   The menus now load these two screens on first use (about 55 kB of scripts
   in total, mostly Career and Time Trial screens). On a slow connection the
   screen appears a moment after the click, not at once.
7. **Race start waits for all car models.** The menu opens after the selected
   car model is ready and loads the other 10 models in the background. A race
   waits for any model that is still loading; the existing LOADING CIRCUIT
   screen stays on screen until the grid is ready. On a very slow connection
   the wait can be long.
8. **Only hashed `/assets/` files get a long cache.** Vite files in
   `/assets/` (JS, CSS, WASM) are served with
   `Cache-Control: public, max-age=31536000, immutable` plus ETag. HTML, the
   SPA fallback and unhashed files (`/models/*.glb`, icons) keep
   `public, max-age=0, must-revalidate` with ETag, so a changed model is never
   held by a stale cache. Car models under `/models/` do not have hashed names
   and are revalidated on each visit.
9. **Preview server console error.** On `vite preview` the menu calls
   `POST /api/players` and gets 404, because the preview server has no Worker.
   The browser logs this as a console error. On the hosted site the API
   answers (`/api/health` 200, `/api/leaderboard` 200).
10. **`/favicon.ico`** is not a file. On the hosted site the SPA fallback
    answers 200 `text/html`; on `vite preview` and in a static CrazyGames
    upload it is a 404, which some browsers log as a console message. The
    page icon itself (`favicon.svg`, linked with `%BASE_URL%`) loads in both
    builds.
11. **Test and tool handles stay in the production bundle.**
    `window.__apex`, `__menu`, `__career`, `__timetrial` and the deep links
    `?play=1`, `?tt=1`, `?career=1`, `?timetrial=1` are kept on purpose for
    tools and automated tests. They need the URL flag or the browser console;
    they do not change normal play. The audio bench (`?audioDemo=1`) is
    development-only. `__career` and `__timetrial` return the screen object
    after that screen is first opened.

## Fixed since RC1

- **Career ENTER RACE below the fold on desktop windows (Medium).** At more
  than 1180 px width the round-card action row (ENTER RACE, GARAGE, selected
  car) is pinned to the bottom of the Career scroll area. At 1180 px width or
  less the bottom enter bar is shown. Fixed in RC1.
- **Initial load downloaded about 17.6 MB of car models before the menu
  (Medium).** The menu now waits only for the selected showroom car
  (`kestrel-07.glb` 0.36 MB on a new save). The other 10 models load in the
  background after the menu is usable, each downloaded once, and all are
  ready before a race starts. The showroom keeps the current car and shows
  `LOADING VEHICLE MODEL…` while a newly selected car model loads, so no
  preview is broken or missing.
- **Asset caching used revalidation only (Medium).** The Worker now sends a
  one-year immutable cache for content-hashed `/assets/` files and keeps
  revalidation with ETag for HTML, the SPA fallback and unhashed files. API
  replies stay `no-store` (ghosts keep their 5-minute public cache). A new
  release gets new hashed file names, so it cannot be trapped behind an old
  cached file.
- **Large `records-*.js` chunk (296 kB, 92 kB gzip) (Medium).** The chunk is
  split. The Career screen, Time Trial screen and their data load on first
  open. Initial app JavaScript fell from about 428 kB to 363 kB (about
  128 kB to 107 kB gzip). The largest app chunk is now `garage-*.js`
  (182 kB, 54 kB gzip).
- **Career summary at Tier S showed "ALL TIERS UNLOCKED · 100%" while two
  world-title cars were still locked (Low).** The Tier S header now counts
  won World titles (0 / 3 to 3 / 3) and names the remaining titles. It shows
  100% only when all three World titles are won.
- **Stat-sheet top speed about 10% high (Low).** The garage and detail
  stat sheet now shows the real straight-line terminal speed from the
  physics, not the design limit. The self-check compares every car with
  measured in-game speeds (117.5 to 159.3 mph stock).
- **`?weather=rain` on the `?play=1` direct link was overridden by the saved
  "Start weather" setting (Low).** A valid `?weather=clear` or
  `?weather=rain` on the direct link now wins. Without the parameter the
  saved setting is used.

## CrazyGames build (uncommitted remediation)

- The CrazyGames build is `dist-cg/` (`npm run build:cg`): relative paths, no
  `/api` calls and no online leaderboards or global ghosts. The Leaderboards
  screen shows an offline notice; local records, personal ghosts and saved
  rival ghosts still work. The public site build (`dist/`) keeps online
  features.
- The two unused source GLB models are kept in `source-models/formula/` and
  are not part of either build.
- Model latencies on the real CrazyGames CDN, the CrazyGames Preview tool and
  real phones were not tested in the repository environment. See
  `docs/CRAZYGAMES-COMPLIANCE-REMEDIATION-REPORT.md`.

## Online service limits

- **Guest identity only.** Records belong to a browser profile. Clearing site
  data or using another device loses the online identity. No sign-in, account
  recovery or cross-device profile.
- **Display names are not unique.** Identity is a hidden player id.
- **Upgrades and weather are not separated on online boards.** A tuned car
  shares a board with a stock car, and a wet lap is ranked with dry laps.
- **Validation is heuristic.** The server checks data shape, physical limits
  and path fit; it cannot replay the physics.
- **Seasonal points, rewards and per-week locked boards are not built.** The
  Season 1 banner says so.
- **Favourite rival ghosts are device-local.**

## Test scope limits

- **No human playthrough.** All career, race and UI results come from
  automated drivers and scripts. Car handling and fun were not judged by a
  person.
- **The full 31-round driving run was not repeated on this build.** It was
  done on the same gameplay code at commit `2c9149d` (strong and average
  profiles). The post-deployment changes do not touch physics, AI, rewards,
  lap timing or save data. Progression was re-checked with `bun run
  careerSim` (5 profiles, 13/13 titles, 37/37 rounds) and `bun run
  selfcheck` (786 checks).
- **Firefox, Safari, real Android and real iOS devices were not tested.**
  Mobile checks used desktop Chromium device emulation with touch events.
- **Audible sound was not verified.** The Web Audio context starts and runs
  with no error in headless Chrome, but the headless browser has no audio
  output device.
- **Real-GPU mobile frame rate was not measured.** Mobile checks used desktop
  Chromium emulation; the headless software renderer is far below real speed.
- **Slow-network load times were measured with browser throttling**
  (600 kbps, 60 ms latency, CDP emulation), not on a real mobile network.
- **Worker cache headers were verified two ways:** a local Worker test
  (15/15 checks) against a mock asset binding, and HTTP probes of the live
  site after the 26 December 2026 deploy (hashed `/assets/` files return
  `public, max-age=31536000, immutable` with ETag and 304; HTML, SPA fallback
  and models revalidate; API replies are `no-store`).
- **Wet career rounds were not raced** in the distance test pass; only night
  dry rounds were driven.
