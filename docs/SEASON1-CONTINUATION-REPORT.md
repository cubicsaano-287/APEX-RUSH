# APEX RUSH — Season 1 Online: Leaderboard Hub, Favourite Ghosts and Season Schedule

Report date: 26 December 2026
Status: **Live on production and preview** — https://apex-rush.freebuff.site · https://apex-rush-bmq1g2-preview.freebuff.site
Production deployed 26 December 2026, 16:55 UTC with the existing `DB` (D1) and `FILES` (R2) bindings.
Committed and pushed to GitHub (`main`, commit `fb6dca6`).

This report continues `docs/SEASON1-ONLINE-REPORT.md` (features, backend, schema,
security and cost details of the first Season 1 build). It describes only what
this follow-up added or changed.

---

## 1. What was added

### Main menu: live leaderboard hub (replaces the "COMING SOON" card)

`LEADERBOARDS` in the main menu now opens the same online panel that Time Trial
uses, in a standalone mode with its own circuit picker:

- **Circuit picker** for all five circuits (Coast, Neon, Desert, Alpine, Tropics).
- **Circuit rankings** and **Global drivers** tabs (points, verified laps, best lap per circuit).
- **Class filter** (all, GT, open wheel, endurance) and **tier filter** (D, C, B, A, S).
- **World record** card and per-circuit world records; the personal-best list below
  now shows a world-record line (time, driver, car) for each venue.
- **Season 1 banner** with the current or next week, circuit and challenge, and an
  `OPEN FEATURED BOARD` button that applies that week's circuit and filter.
- **Favourite rival ghosts** strip (see below), rival strip, challenge buttons and
  personal rank, exactly as in Time Trial.
- Leaving the screen unmounts the panel (events removed, host emptied).

### Favourite rival ghosts (new)

- Star button (☆/★) on each ranked lap row saves that rival ghost as a favourite.
- Favourites are stored **per circuit**, max 8, newest first, in
  `localStorage` key `apex-rush.tt.favourites.v1`. Bad or corrupt entries are dropped.
- A "SAVED RIVAL GHOSTS" strip lists each favourite with driver, lap time, car,
  `RACE THIS GHOST` and `REMOVE`. `RACE THIS GHOST` makes the favourite the active
  rival for that circuit. Removing a favourite does not clear the active rival.
- A favourite ghost that was downloaded while viewing the board stays in the
  offline ghost cache (now 8 ghosts instead of 3), so it can be raced with no network.
- Favourites, rival selection, ghost cache and local records are kept across reloads.
  Local ghost functionality (personal ghosts, local best laps) is unchanged.

### Season 1 schedule architecture (prepared, not fully built)

New module `src/online/season.ts` and read-only route `GET /api/season`:

- `SEASON_1`: 10 weeks, each 7 days, starting Monday 28 December 2026 00:00 UTC.
  Weeks rotate coastal → neon → desert → mountain → tropical, twice, with no
  circuit two weeks in a row. Each week has a title and a challenge: one class
  (GT / open wheel / endurance), one tier (C, B, A, S) or an open challenge.
- `getSeasonStatus(at)` returns `phase` (`upcoming` / `active` / `finished`),
  current week, next week, start and end times, and `rewardsNote`.
- `challengeFilters(challenge)` maps a challenge to the leaderboard filters that
  already exist, so a weekly challenge or featured circuit needs no new query code.
- The banner uses this data. Seasonal points, rewards and challenge-specific boards
  are **not** built yet (see limitations).

---

## 2. Files changed in this step

Commit `13f8790` (not made by this work) already contains the first part of this
follow-up: `server/worker.ts` (`/api/season`), `src/online/season.ts`,
`src/game/menu/MainMenu.ts` (hub), `src/online.css`, `src/menu.css`.

Working tree changes after that commit (uncommitted):

- `src/game/timetrial/TimeTrialOnline.ts` — hub render wiring (circuit picker, season
  banner, favourites strip, star button in rows), clear host on unmount.
- `src/game/timetrial/online.ts` — favourites API, 8-ghost cache, memory cache
  eviction matches the stored cache.
- `src/dev/selfcheck.ts` — +72 checks (now 786).
- `src/dev/onlineSmoke.ts` — `/api/season` checks (now 93 checks).
- `docs/SEASON1-CONTINUATION-REPORT.md` — this report.

No backend API contract changed. All Season 1 routes, D1 tables, R2 bucket and
bindings are the same as in `docs/SEASON1-ONLINE-REPORT.md`.

---

## 3. Cost

No new service, account, key or plan was added. Backend stays on the Freebuff
Sites Worker with Cloudflare D1 (`DB`) and R2 (`FILES`) on their free tier.
Cost remains **0**. `/api/season` is a pure read of static data; it does not
touch D1 or R2.

---

## 4. Tests in this step

Separate real online results from simulated ones:

| Test | Type | Result |
| --- | --- | --- |
| `tsc --noEmit` | type check | pass |
| `bun run selfcheck` | logic, with mocked `fetch`/timers | **786 checks pass** (72 new: favourites, offline favourite ghost cache, season rotation and phase boundaries) |
| `bun run build:site` | build | pass |
| `onlineSmoke.ts` against local `wrangler dev` (real Worker code, real local D1 + R2) | HTTP, real Worker | **93 checks pass, 0 failed** (includes 7 new `/api/season` checks) |
| Browser test `seasonHub.ts` against local `wrangler dev` (headless Chrome, real API) | real UI + real HTTP | **31 checks pass, 0 failed**: hub load, season banner, circuit picker, class filter, favourite save/race/remove, challenge, favourite survives reload/offline, hub unmount, Time Trial panel unchanged, offline fallback |
| Browser test `seasonHubLive.ts` on the preview URL (read-only, no records written) | **real deployed site** | **13 checks pass, 0 failed**: live `/api/season`, live boards and world records (3 ranked laps on Coastal), circuit switch, class filter, favourite star/remove on a live row, global drivers tab, Time Trial panel, no console exceptions |
| Browser test `seasonHubLive.ts` on the production URL `https://apex-rush.freebuff.site` (read-only) | **real deployed site** | **12 checks pass, 0 failed**: hub, Season 1 banner, five-circuit picker, live `/api/season`, circuit switch, class filter, empty-board message, global drivers tab, Time Trial panel, no console exceptions |

Notes:

- The browser tests use the real same-origin API. The only mocked parts are the
  network-failure cases in `selfcheck.ts` (`fetch` throws) and the blocked-URL
  step in `seasonHub.ts` (Chrome blocks `/api/*`).
- `onlineSmoke.ts` was **not** run against the preview or production site,
  because the smoke test writes records and registers `SMK …` test drivers.
  Earlier smoke runs left 2 test drivers in the **preview** database
  (`SMK 9OJI BRAVO`, `SMK 9OJI ALPHA`, 3 laps on Coastal / Neon).
  Preview and production have separate databases. The production database has
  no test drivers and no records yet (Coastal board: 0 laps).
- A ghost race in the 3D game with a favourite rival ghost was not re-run in this
  step; ghost playback and rival gap logic did not change and remain covered by
  the earlier Season 1 tests.

---

## 5. Security

Unchanged from the earlier report: server-side validation and anti-cheat, signed
anonymous player tokens, no credentials in the client, rate limits, ghost
compression, flagged-lap hiding. New client data (favourites) holds only a copy
of public leaderboard fields; it is validated on read and never trusted by the
server. `/api/season` returns static public data only.

---

## 6. Remaining limitations

- Season 1 weekly rotation, featured board and banner are live, but **seasonal
  points, rewards and per-week locked leaderboards are not built**. The banner
  says so. Laps set now count on the normal boards.
- Favourite rivals are device-local (per browser), like the rival selection and
  the ghost cache. They do not sync between devices.
- No rename or account linking for anonymous drivers yet (same as before).
- Production is published with this build: the production hub, season banner,
  Time Trial panel, `/api/health`, `/api/season` and `/api/leaderboard` were
  checked read-only after the deploy. The production boards are empty until
  drivers submit their first valid laps.
