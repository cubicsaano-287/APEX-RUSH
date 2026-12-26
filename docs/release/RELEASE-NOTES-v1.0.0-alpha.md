# APEX RUSH v1.0.0-alpha — Public Alpha Release Notes

Release: **APEX RUSH v1.0.0-alpha** (Public Alpha Release Candidate 1)
Date: 26 December 2026
Base commit: `2c9149d` on `main`, plus the RC changes listed in
`docs/PUBLIC-ALPHA-RC1-REPORT.md`.
Status: **READY WITH KNOWN LIMITATIONS**. Committed, pushed and deployed to
`https://apex-rush.freebuff.site` on 26 December 2026.

## What this release is

The first public alpha of APEX RUSH, a 3D browser racing game. It is the
current game, marked as alpha: the content and progression of the existing
build, with the release package, version marks and documentation added.

## What is in this alpha

- **Career Mode** from Tier D to Tier S: 5 tiers, 13 championships, 37 rounds,
  with unlocks, objectives, credits, XP and levels.
- **Endless Drive**: pick a vehicle and circuit, choose AI difficulty and
  weather, and race.
- **Time Trial**: lap timing, saved personal bests and ghosts, and the Season 1
  online leaderboards and ghosts.
- **Garage**: 11 vehicles in classes from Tier D to Tier S, paint and finish
  options, and upgrades.
- **5 circuits**: Coastal Highway, Neon City, Desert Run, Mountain Pass and
  Tropical Circuit, with time-of-day and weather options.
- **Touch controls** on phones and tablets, plus a keyboard layout on desktop.
- **Online features** (global leaderboards, online ghosts, favourite rival
  ghosts, Season 1 hub) on the hosted site with the online API.

## Changes since the last build (`9680f91` / `2c9149d`)

Career fixes (in commit `2c9149d`):
- The APEX FW open-wheel car no longer needs a race win. It needs the completed
  National Open Wheel Series (all 3 Tier B rounds, any position). APEX GP stays
  gated by winning the World Open Wheel Grand Prix.
- A-tier car prices are lower and A-tier race and championship credits are
  higher. The A-tier cars are affordable on the first pass of the tier.
- On screens 640 px wide or less, the Career screen has a bottom bar with
  ENTER RACE, so the player can start a round without scrolling.

Release Candidate 1 changes:
- Career screen on desktop: ENTER RACE stays on screen. At more than 1180 px
  width the round-card action row (ENTER RACE, GARAGE, selected car) is pinned
  to the bottom of the Career scroll area. At 1180 px width or less the bottom
  enter bar is shown (it was before only at 640 px or less). The layout at
  640 px or less is unchanged.
- Version marks: the main menu build chip and footer now show
  `V1.0.0-ALPHA`; `package.json` and `package-lock.json` are `1.0.0-alpha`.
- The development audio bench (`?audioDemo=1`) is now development-only and no
  longer part of the production bundle. No gameplay change.
- New release documents in `docs/release/` and the RC1 report
  `docs/PUBLIC-ALPHA-RC1-REPORT.md`.

## Save data

No save field was added, removed or renamed. Saves from earlier builds load in
this build (`apex-rush.save.v1`; Time Trial records use their own keys).

## How to run

Published build: `https://apex-rush.freebuff.site` (the next approved deploy
publishes this alpha).

Local development:

```bash
npm install
npm run dev
```

Production build and local preview:

```bash
npm run build
npm run preview
```

The online API (`/api/*`) needs the Worker build (`bun run build:site`) on the
hosted site or `wrangler dev` locally. `npm run preview` serves the static game
only.

## Known limitations

See `docs/release/KNOWN-ISSUES.md`. Main points: the game needs WebGL 2; this
alpha is tested on desktop Chromium (Chrome, Edge) and emulated mobile
Chromium only; Firefox, Safari and real phones are not tested; there was no
human full-career playthrough; the online identity is a guest ID kept in the
browser.
