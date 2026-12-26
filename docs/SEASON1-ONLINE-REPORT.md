# APEX RUSH — Season 1: Online Ghosts and Global Leaderboards

Report date: 25 December 2026
Status: **Live on production and preview** — https://apex-rush.freebuff.site · https://apex-rush-bmq1g2-preview.freebuff.site
Production deployed 26 December 2026, 16:36 UTC. Later changes are described in `docs/SEASON1-CONTINUATION-REPORT.md`.
Not pushed to GitHub.

---

## 1. Features implemented

### Online leaderboards
- **Circuit rankings** for all five circuits (Coastal Highway, Neon City, Desert Run,
  Mountain Pass, Tropical Circuit).
- **Vehicle-class filter**: GT, Open Wheel, Endurance.
- **Vehicle-tier filter**: D, C, B, A, S. Class and tier filters combine.
- **Global driver standings**: one score per driver, summed over their best
  verified lap on each circuit. A circuit's world-record pace is worth 1,000
  points; slower verified laps score less (proportional, minimum 1).
- **World record card** per circuit and per filter (fastest verified lap).
- **Personal position, personal best and personal standing** for the current
  guest driver, plus a highlighted "YOU" row.
- Each row shows **rank, driver name, lap time, vehicle, tier, class, tune
  level, date** and a ghost availability button.
- **World record lines** now also show on the five circuit cards and in the
  start bar of the Time Trial screen.
- Drivers can **compare** with the board through the per-row time, the world
  record gap on the results screen, and the live rival gap during a lap.

### Online ghosts
- **Upload**: a new personal-best lap is uploaded automatically with its
  recorded ghost, sector times and tune level after a Time Trial session.
- **Download**: "CHALLENGE" on any verified leaderboard row downloads that
  ghost. Ghosts are cached locally (three most recent, kept for 7 days) so a
  challenge works offline later.
- **Race against downloaded ghosts**: the ghost car is rebuilt with the
  recorded vehicle's body, paint, wheels and race number. It has no physics
  body and cannot collide with the player.
- **Selectable rival**: one rival per circuit, shown as a strip on the leaderboard
  and in the start bar; "CLEAR RIVAL" returns to the personal-best ghost.
- **Racing line comparison**: the rival ghost drives its recorded line, and the
  live HUD gap ("GAP TO <DRIVER>") and sector deltas are measured against
  the rival ghost and its sector splits.
- **Personal-best ghost and local records are unchanged** when no rival is
  selected. PB logic, sector records and local ghosts still work exactly as
  before, with or without the online service.

### Competitive Time Trial interface
- New "04 · ONLINE RANKINGS" section inside the Time Trial screen with tabs
  (Circuit Rankings / Global Drivers), class and tier filters, refresh,
  world-record banner, rival strip, table, personal row and an offline banner.
- The panel loads and updates independently of the circuit, vehicle and
  session controls, so a network reply never resets the player's selections.
- Results screen gained a "SEASON 1 ONLINE" card: VERIFIED + world rank + gap
  to world record, FLAGGED FOR REVIEW with reasons, OFFLINE, ALREADY
  SUBMITTED, or a clear refusal message.
- Same APEX RUSH visual identity: orange focus, gold world records, cyan
  rival ghost accents, Bahnschrift headings, existing panel and table styles.
- Mobile layout verified at 390 × 844 with no page overflow; the board scrolls
  inside its own wrapper.

---

## 2. Backend architecture

The existing Freebuff Sites project for APEX RUSH (site id
`6e30106f-cb64-46b5-89c5-c9010e427ab2`, preview environment) now runs a
single Cloudflare Worker instead of a static-only Worker:

- **Static assets** (`env.ASSETS`): the existing Vite build, served exactly as
  before. Unknown paths fall back to `index.html` (SPA mode).
- **Online API**: the same Worker handles `/api/*` and serves JSON. Everything
  else goes to the static assets.
- **Database** (`env.DB`, Cloudflare D1 / SQLite): players, records,
  submissions and rate-limit events.
- **Ghost storage** (`env.FILES`, Cloudflare R2): one gzip-compressed JSON
  file per stored personal best.

No game rendering, physics, Career Mode, Endless Drive, garage or upgrade code
was changed for the backend. The client talks to the API on the same origin
(`/api`), so no CORS or API keys are needed.

### API routes
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Service, database and ghost storage status |
| POST | `/api/players` | Register a guest driver; returns `playerId` and a secret token |
| POST | `/api/players/rename` | Change the driver name (authenticated) |
| GET | `/api/leaderboard?circuit=&class=&tier=&vehicle=&playerId=` | Circuit board, filters, world record, world records for all circuits, personal rank and personal best |
| GET | `/api/leaderboard?scope=global&playerId=` | Global driver standings |
| POST | `/api/records` | Submit a personal best with its ghost (authenticated) |
| GET | `/api/ghost/:recordId` | Download a verified ghost as plain JSON |

### Player identification
- Anonymous **guest identity**: the server creates a random UUID player id and
  a 32-byte random token. The browser stores both in local storage.
- The server stores only the SHA-256 hash of the token and compares it in
  constant time.
- No email, password, account creation or third-party sign-in. The driver name
  comes from the existing save profile name ("DRIVER 07" by default, up to 16
  characters, cleaned on both client and server).
- Renaming in the game save is sent to the server automatically before the
  next submission.

### Local development
- `wrangler.toml` runs the same Worker with local D1, R2 and assets:
  `npx wrangler dev --port 8787 --ip 127.0.0.1`.
- Its database id and bucket name are local placeholders. No credentials are
  stored in the repository; the deployed bindings come from the hosting
  environment.
- `bun run build:site` runs `tsc`, `vite build`, copies `dist` to
  `freebuff-sites-build/assets`, bundles `server/worker.ts` into
  `freebuff-sites-build/worker.js` and writes the deploy manifest.

---

## 3. Database structure (D1 / SQLite)

The Worker creates these tables on first use (`CREATE TABLE IF NOT EXISTS`):

```sql
players (
  id TEXT PRIMARY KEY,            -- UUID guest identity
  name TEXT NOT NULL,             -- 2..16 char display name
  token_hash TEXT NOT NULL,       -- SHA-256 of the secret token
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
)

records (                         -- one row per player + circuit + vehicle (personal best)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  circuit_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  vehicle_class TEXT NOT NULL,    -- derived on the server from the vehicle catalogue
  vehicle_tier TEXT NOT NULL,     -- derived on the server from the vehicle catalogue
  lap_ms INTEGER NOT NULL,
  sectors TEXT NOT NULL,          -- JSON [s1, s2, s3]
  tune INTEGER NOT NULL DEFAULT 0,-- installed upgrade levels 0..30 (shown as info)
  status TEXT NOT NULL DEFAULT 'verified',  -- 'verified' or 'flagged'
  flags TEXT NOT NULL DEFAULT '',           -- comma separated suspicion flags
  ghost_key TEXT NOT NULL,        -- R2 object key
  ghost_sha256 TEXT NOT NULL,
  ghost_bytes INTEGER NOT NULL,   -- uncompressed JSON size
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(player_id, circuit_id, vehicle_id)
)
INDEX idx_records_board  ON records(circuit_id, status, lap_ms)
INDEX idx_records_player ON records(player_id)

submissions (                     -- duplicate protection
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  submission_hash TEXT NOT NULL UNIQUE,  -- sha256(player|circuit|vehicle|lap|ghost hash)
  created_at INTEGER NOT NULL
)

events (                          -- rate limiting, 24 h retention
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,             -- 'register', 'submit', 'submit-ip'
  subject TEXT NOT NULL,          -- player id or hashed client IP
  created_at INTEGER NOT NULL
)
INDEX idx_events_subject ON events(kind, subject, created_at)
```

Storage layout in R2: `ghost/<uuid>.json.gz`. A faster personal best replaces
the row and its ghost; the old ghost object is deleted. Flagged ghosts are
kept but never served publicly.

---

## 4. Security and validation measures

All validation is done in the Worker on data the client sends. No client
value is trusted.

### Rejected submissions (HTTP 422, nothing stored)
- Body missing, not an object, not JSON, or larger than 600 kB (HTTP 413).
- Unknown circuit id (`INVALID_CIRCUIT`); only the five real circuits pass.
- Unknown vehicle id (`INVALID_VEHICLE`); class and tier come from the server
  catalogue, never from the client.
- Lap time missing, not an integer, below 2 s or above 10 min
  (`INVALID_LAP_TIME`).
- Lap time faster than any car could average on that circuit — track length /
  95 m/s, using the real circuit length (`IMPOSSIBLE_TIME`).
- Sector times not three positive integers, or not summing to the lap time
  within 2 ms (`INVALID_SECTORS`).
- Malformed ghost (`MALFORMED_GHOST`): wrong version, bad duration or sample
  interval, fewer than 2 or more than 6,200 frames, frame count not a multiple
  of 6, non-integer values, timestamps not increasing, time gap too large,
  frames extending beyond the lap, ghost ending far from the finish time, or
  duration not matching the lap time (±350 ms).
- Ghost position outside the circuit bounds plus a 45 m margin, or height out
  of range (`GHOST_OUT_OF_BOUNDS`).
- Ghost frame speed above 130 m/s (`IMPOSSIBLE_SPEED`).
- Ghost path shorter than 55 % of the circuit length
  (`GHOST_PATH_TOO_SHORT`).

### Flagged submissions (stored for the owner, hidden from public boards)
- Ghost path shorter than 96 % of the circuit length (`SHORT_PATH`).
- A ghost sample faster than 100 m/s (`HIGH_SAMPLE_SPEED`).
- Ghost track order not one forward lap, wrong start/finish coverage, or less
  than 90 % forward progress (`TRACK_SEQUENCE`).
- Average lap pace faster than 80 m/s (e.g. a 1.5 km circuit under ~18.9 s)
  (`IMPLAUSIBLE_PACE`).
- Flagged records have no public rank, are excluded from the global standings,
  and their ghost is not downloadable. The owner still sees their flagged
  state on the leaderboard panel and on the results screen.

### Identity, duplicates and rate limits
- Player id and token are required for uploads; wrong or missing identity gets
  HTTP 401.
- Exact duplicate uploads are refused with HTTP 409 (`DUPLICATE`), detected by
  a SHA-256 of player, circuit, vehicle, lap time and the full ghost.
- A slower or equal lap for the same player, circuit and vehicle returns
  `SLOWER_THAN_PB` and does not replace the stored best.
- Rate limits counted in D1 before validation so invalid spam is limited too:
  - 8 submissions per minute per player,
  - 40 submissions per hour per player,
  - 200 submissions per hour per client IP (stored as a SHA-256 hash),
  - 10 new guest registrations per hour per IP.

### Other
- All API replies are `Cache-Control: no-store`, `X-Content-Type-Options:
  nosniff`, `Referrer-Policy: same-origin`; same-origin only, no CORS headers.
- Names are cleaned to 2–16 letters, digits, space, dot, dash or underscore;
  all names are HTML-escaped before display in the leaderboard.
- Ghost JSON is parsed and re-validated on the client before playback.
- Credentials: none in the repository. D1/R2 bindings and any future secrets
  stay in the hosting environment. `wrangler.toml` contains local placeholder
  values only.

---

## 5. Online ghost functionality (details)

- **Recording** is unchanged: `GhostRecorder` samples the car pose every 50 ms
  in the existing compact 6-number frame format. Ghosts must reproduce the
  recorded car's movement through position and yaw sampled at up to 20 Hz with
  interpolation between frames (same code path as local ghosts).
- **Upload** happens when a Time Trial session ends (`Game.submitOnlineResult`):
  the local personal best for that circuit and car is sent with its ghost if
  a ghost is saved and the sector splits are consistent. Sessions that did not
  improve the PB still resubmit the PB only if it was not uploaded before
  (cached reply prevents repeat uploads). Uploads never block the results
  screen.
- **Download / cache**: pressing CHALLENGE downloads one ghost file (about
  29 kB of JSON for a ~49 s lap, 977 frames), validates it, stores it in a
  three-entry local cache, and sets it as the rival for that circuit.
- **Playback**: the race reads the cached ghost synchronously at setup, so a
  challenged ghost is ready before the lights. An uncached ghost loads in the
  background and falls back to the personal-best ghost if it fails. The ghost
  car rebuilds its model with the recorded vehicle's catalogue look.
- **Timing**: `TimeTrialTiming` now accepts an optional "pace ghost" (rival
  ghost + rival sector splits + rival name). Live gap and sector deltas use
  the rival when present; personal-best detection, session best, sector
  records and local ghost saving still use the local PB values.
- **Offline**: the personal-best ghost, rival ghost cache, rival selection and
  all local records keep working when the network is down. The leaderboard
  shows cached rankings with an "OFFLINE · SHOWING CACHED RANKINGS" banner.

---

## 6. Performance

Bundle sizes (production build):

| File | Size after Season 1 | Gzip after |
|---|---|---|
| `index-*.js` (menu, Time Trial screen, online panel) | 121.72 kB | 33.26 kB |
| `records-*.js` (records, save, online client) | 258.15 kB | 80.68 kB |
| `Game-*.js` (race code) | 197.79 kB | — |
| CSS (`index-*.css`) | 145.30 kB | — |
| Worker `worker.js` (API + static fallback) | 35.24 kB raw | 9.72 kB |

A clean build of the previous version was not kept, so this report gives only
the new sizes and not a measured difference.
- Leaderboard requests run only when the Time Trial screen is open, and the
  panel updates its own host element, so a reply never re-renders the setup
  form.
- Leaderboard answers are cached in local storage for 60 seconds; entering
  the screen shows the cached board immediately, then refreshes in the
  background. Manual refresh forces a new request.
- Ghosts are stored gzip-compressed in R2. A download is decompressed by the
  Worker and returned as plain JSON for maximum compatibility.
- Limits: 20 rows per board by default (max 50), global top 50 (max 100),
  ghost file cap 6,200 frames, request body cap 600 kB, API request timeout
  8 s (15 s for uploads).
- No extra work was added to the physics loop. Per-frame HUD work is one
  additional text compare for the gap label.

---

## 7. Tests completed

All commands were run on 25 December 2026. Nothing below is fabricated; each
line states where it ran.

### Logic self-check (`bun src/dev/selfcheck.ts`) — 656 checks passed
Includes all 471 earlier checks plus new sections:
- Online catalogue matches the game catalogue: circuit ids, names, layouts,
  lengths, sample counts, half widths, bounds; vehicles ids, names, tiers,
  classes; maximum tune points.
- Submission validation: valid centreline ghost verified; implausibly fast
  lap flagged; rejections for bad body, unknown circuit, unknown vehicle,
  impossible time, lap out of range, non-integer time, sectors mismatch,
  malformed ghost (bad frame count, text in frames, wrong version, missing
  ghost, duration mismatch), out-of-bounds ghost, impossible sample speed,
  ghost that stops early; name cleaner cases.
- Rival timing: pace ghost attaches without changing PB values; sector delta
  measured to the rival split; live gap follows the rival ghost progress;
  PB still detected against the local PB; delta label names the rival; stock
  car has zero tune points.
- Rival selection per circuit, validation of stored rivals, launch config and
  retry storage keep the rival; clearing works.
- Client caching and offline fallback: fresh cache avoids a second request,
  stale cache is returned when offline, uncached board gives `OFFLINE`,
  offline upload gives `OFFLINE` and never throws, ghost payload validation,
  date formatting.

### Local Worker with real D1 and R2 (`wrangler dev`, local state)
`BASE=http://127.0.0.1:8787 bun src/dev/onlineSmoke.ts` — **86 of 86 checks passed.**
Covers health, static page, SPA fallback, registration, name refusal, valid
upload, duplicate 409, slower lap refusal, faster PB replacement, ghost
download equality, second driver, leaderboard order and fields, world record,
personal rank and PB, class / tier / vehicle filters, empty filters, unknown
circuit, boards for all five circuits, flagged upload hidden from board and
ghost route, own flagged state, six kinds of rejected payloads, auth refusals
and rename, rate limit (8th accepted, 9th 429), global standings, personal
global standing and sort order.

### Live preview site (`https://apex-rush-bmq1g2-preview.freebuff.site`)
`BASE=https://apex-rush-bmq1g2-preview.freebuff.site bun src/dev/onlineSmoke.ts`
- **85 of 86 checks passed** against the real deployed Worker, D1 and R2.
- The one failure was a test time-limit check: the smoke test required six
  rejected uploads to finish in under 5 s; over normal internet round-trip
  latency it took longer. All six rejections returned 422 with the expected
  codes, and every functional check passed. The threshold was changed to 15 s
  in the script for future runs.
- This run created real test drivers `SMK <tag> ALPHA/BRAVO/FLAG/AUTH` and
  their laps in the **preview** database only.
- The preview environment is published (checked through the hosting tool) and
  the live page serves the new build `index-CE4RNtYQ.js`.

### Browser flow on the live preview (headless Chrome, real API)
Temp harness (outside the repository): 39 of 39 checks passed, no console
errors. It covered:
- fresh save opens Time Trial; leaderboard table and world record cards load
  from the live API and match it; circuit card and start bar show the WR;
  "not on the board yet" row for a new driver;
- tier filter (empty state is honest) and class filter;
- global standings tab matches the API leader and score, shows circuit
  records and best laps, and an unranked prompt;
- CHALLENGE on a verified Kestrel lap downloads the ghost, stores the rival,
  marks the row, updates the rival strip, start bar and ghost note, and caches
  the ghost;
- with `/api/*` blocked, the panel shows cached rankings plus the offline
  banner and keeps the rival usable; after reconnect, refresh works again;
- with a seeded local PB + ghost, the race uses the selected rival ghost,
  loads it from cache before the lights, shows the ghost car, shows
  "GAP TO <DRIVER>" and keeps the local PB value;
- the results submission path uploads the PB with its ghost, the server
  verifies it, the results card shows `VERIFIED — WORLD RANK #n · gap TO WORLD
  RECORD`, the guest identity is stored, the lap appears on the public board,
  and a repeated submit returns the cached reply;
- mobile 390 × 844: no page overflow and the leaderboard scrolls in its
  wrapper.

Same browser harness also passed 39/39 on the local Worker before deployment.

### What was not tested
- The live browser run did not drive a complete 40-second lap by hand or by
  script; the online results path was tested by seeding a real downloaded
  ghost as the local PB and calling the same submission function the results
  screen uses. The in-race ghost view was checked with the real gate and
  countdown skipped for test speed.
- No human has played the deployed site yet. Subjective feel of chasing a
  rival ghost (HUD timing, ghost visibility at speed) still needs a manual
  play test.
- Flagged-lap behaviour was tested through the API and unit checks; a browser
  screenshot of the flagged results card was not taken.
- Load/stress testing with many drivers was not done.
- Production site was not tested for Season 1 because it was not deployed.

---

## 8. External services or credentials required

- **None new.** The online service uses the existing Freebuff Sites project
  with Cloudflare D1 and R2. Both are on the free tier already included with
  Sites; no paid plan, card or API key is required.
- Preview storage was created and attached by the deploy. Bindings: `DB`
  (D1) and `FILES` (R2).
- For **production**, storage is not created yet. To publish Season 1 on the
  main site when you approve:
  1. add a D1 binding named `DB` and an R2 binding named `FILES` to the
     production environment,
  2. run `bun run build:site`,
  3. deploy `freebuff-sites-build/manifest.json` to the production environment.
- Production will start with empty tables; the Worker creates the schema on
  the first request.
- Note for future "Publish" clicks: this project now needs the Worker build
  (`bun run build:site`), not only the static Vite build. If the desktop
  Publish button rebuilds `freebuff-sites-build` as a static-only site, the
  `/api` backend and bindings would be replaced; deploy with the manifest path
  above instead.

---

## 9. Remaining limitations

- **Guest identity only**: records belong to a browser profile. Clearing site
  data or using another device loses the identity (the local records and
  ghosts stay, but cannot be reclaimed online). There is no sign-in, account
  recovery or cross-device profile.
- **Display names are not unique**: two drivers can use the same name. Identity
  is the hidden player id, not the name.
- **Upgrades are shown but not separated**: records list the tune level
  (0–30), so a tuned car can share a board with a stock car. There are no
  separate stock / tuned classes yet.
- **Weather and time of day are not recorded** on the online record. A lap set
  in the rain is ranked with dry laps. Local records behave the same way today.
- **Validation is heuristic**: the server proves the data is well formed,
  physically possible and complete around the circuit. It cannot replay the
  physics, so a carefully generated but undriveable ghost that stays within
  the speed and path limits would pass. Such cases can be flagged by future
  rules or manual review; flagged records already exist as a separate state.
- **Global score favours participation**: it rewards drivers who set verified
  laps on more circuits; a single dominant lap cannot beat five good laps.
  This is intentional but worth tuning after real data exists.
- **No pagination UI**: the panel shows the top 20; further rows need a
  larger `limit` on the API (max 50). Personal position is always shown even
  outside the top 20.
- **Auto-submit only on session end**: a PB set in a session that crashes
  before the results screen stays local until the next session ends or the
  same PB is submitted again.
- **No moderation tools** (rename/delete/ban). The API has no admin route.
- **Production is not live for Season 1** yet (see section 8).
- Uncommitted: all Season 1 changes are in the working tree only.

---

## 10. Files changed

### New files
- `server/worker.ts` — online API Worker (routes, validation calls, auth, rate
  limits, leaderboards, ghost storage, static fallback).
- `server/types.ts` — minimal Cloudflare binding types for the Worker.
- `scripts/buildSite.ts` — builds `freebuff-sites-build` (assets + worker
  bundle + manifest) for Sites deploy.
- `wrangler.toml` — local dev/test configuration with local placeholder bindings.
- `src/online/catalog.ts` — server-safe circuit and vehicle catalogue.
- `src/online/trackMeta.ts` — circuit lengths, sample counts and bounds used by
  validation (kept in sync by self-check).
- `src/online/validate.ts` — submission validation, suspicion flags, name
  cleaner and reason texts.
- `src/online/crypto.ts` — SHA-256 and random helpers (Web Crypto).
- `src/online/types.ts` — shared API data shapes.
- `src/game/timetrial/online.ts` — browser client: guest identity, leaderboard
  fetch/cache, ghost download/cache, rival storage, submission, status text.
- `src/game/timetrial/TimeTrialOnline.ts` — leaderboard panel UI.
- `src/online.css` — online panel, rival strip, results status styles.
- `src/dev/onlineSmoke.ts` — real-HTTP smoke test for the online API.
- `docs/SEASON1-ONLINE-REPORT.md` — this report.

### Modified files
- `src/game/Game.ts` — rival ghost loading and look, pace reference updates,
  HUD rival label, online submission at results.
- `src/game/timetrial/timing.ts` — optional rival pace ghost, sector deltas,
  delta label, PB logic unchanged.
- `src/game/timetrial/ghost.ts` — `GhostCar.setLook()` for recorded vehicle
  bodies; split `GhostLook` type.
- `src/game/timetrial/records.ts` — rival validation, rival in race config and
  pending launch, `applyRivalPace()`.
- `src/game/timetrial/types.ts` — optional `rival` on `TimeTrialConfig`.
- `src/game/timetrial/TimeTrialHud.ts` — dynamic gap label and ghost chip text.
- `src/game/timetrial/TimeTrialResults.ts` — "Season 1 Online" status card.
- `src/game/timetrial/TimeTrialScreen.ts` — online panel mount, world record
  lines on circuit cards and start bar, rival info in ghost note.
- `src/main.ts` — import `online.css`.
- `src/dev/selfcheck.ts` — new online test sections; window timer mocks.
- `tsconfig.json` — include `server`.
- `package.json` — `build:site` and `onlineSmoke` scripts.
- `.gitignore` — ignore `.wrangler`.
