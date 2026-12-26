# APEX RUSH — Balancing and Integration Report

Date: 2026-12-25
Scope: gameplay balance, economy, AI difficulty, presentation, and integration checks across the 11-point brief.

## 1. Systems tested

- Vehicle tiers D–S: lap times on Coastal, Mountain, and Tropical with stock and fully upgraded cars.
- AI difficulties: Beginner, Normal, Hard, Expert on all five tracks, plus wet weather on Coastal, Mountain, and Neon.
- Career mode: full automated playthrough of the D championship and start of C, using real UI clicks.
- Time Trial: 3-lap run through the real UI, ghost save, and personal best.
- Garage and upgrades: full-set cost per tier, and lap gain from a full upgrade set.
- Real-time Endless race at 1280×720: frame rate, memory, load time, console errors.
- Mobile layout at 390×844 with touch input.
- Automated checks: `bun run typecheck`, `bun run selfcheck`, `bun run build`.

## 2. Problems found

1. Vehicle stats were uneven. Some cars were much faster than cars in the same or higher tier.
2. A full upgrade set gave 14–18% lap gain. This was too strong.
3. Upgrade costs were high. A full set cost 96,600–173,850 CR by tier.
4. Career rewards were low compared with car and upgrade prices.
5. Hard AI was too close to Normal and Expert AI was too close to Hard.
6. The speedometer range did not match the top speeds in the game.
7. AI lap 1 clock started before the car crossed the line.
8. Menu text still said "Prototype" and "0.9".
9. The retry reward text said 30% while the balance was tuned for a higher replay value.
10. `selfcheck.ts` had hardcoded values that no longer matched the upgrade config.

## 3. Changes implemented

### Vehicles (`src/game/vehicles/definitions.ts`)

Adjusted engine, top speed, brake, grip, steering, and nitro for:
Vesper, Talon GT, Talon R, Aurelia, Sovereign S, Sovereign 24.
Kestrel 07, Kestrel Enduro, Vortex FW, Apex FW, and Apex GP are unchanged.

### Upgrades (`src/game/vehicles/upgrades.ts`)

- Lowered per-level stat gains, so a full set gives about 9.5–14.8% lap gain (was 14–18%).
- Lowered upgrade prices per tier multiplier: D 1.0, C 1.1, B 1.2, A 1.35, S 1.5.
- Full set cost is now 53,750 / 59,125 / 64,500 / 72,563 / 80,625 CR for D / C / B / A / S (was 96,600 / 111,100 / 125,550 / 144,900 / 173,850).

### Career economy (`catalog.ts`, `store.ts`, `CareerScreen.ts`)

- Raised credit rewards by about 25% across all tiers. XP values are unchanged.
- Set the replay reward multiplier to 0.4. The store now uses one constant `REPLAY_REWARD_MULTIPLIER`.
- Career complete note now says "40% race rewards".

### AI (`src/game/aiConfig.ts`)

- Raised the Hard preset: corner 0.892, brake 0.898, top 0.991, exit 0.955, look 0.85, mistakes 0.16, launch 0.97, consistency 0.97.

### Race and HUD

- `Hud.ts`: speedometer range is now 0–200 mph, red zone starts at 160 mph.
- `RaceField.ts`: AI lap 1 clock now starts when the car first crosses the line.

### Menu and checks

- `MainMenu.ts`: version text is "V1.0", footer "APEX RUSH · V1.0", copy no longer says "prototype".
- `selfcheck.ts`: engine test reads config values, not hardcoded numbers. New "balance and economy" section checks cost bounds, tier ordering, gain caps, and a D championship P2 flow. Check count: 218 → 284.

## 4. Results

### Vehicle best laps, stock (seconds)

| Car | Coastal | Mountain | Tropical |
|---|---|---|---|
| Kestrel 07 | 36.85 | 30.87 | 45.15 |
| Kestrel Enduro | 36.62 | 30.65 | 44.92 |
| Vesper | 34.57 | 29.47 | 42.45 |
| Vortex FW | 32.47 | 28.47 | 40.23 |
| Talon GT | 32.05 | 27.93 | 39.15 |
| Talon R | 32.32 | 28.03 | 39.88 |
| Aurelia | 31.13 | 27.77 | 38.23 |
| Apex FW | 29.85 | 27.27 | 37.23 |
| Sovereign S | 28.92 | 26.87 | 36.75 |
| Sovereign 24 | 28.87 | 27.05 | 37.27 |
| Apex GP | 28.17 | 26.63 | 35.42 |

### Full upgrade gain (Coastal, pace 0.93)

| Car | Stock | Maxed | Gain |
|---|---|---|---|
| Kestrel 07 | 37.20 | 33.47 | 10.0% |
| Vesper | 34.72 | 31.43 | 9.5% |
| Talon GT | 32.25 | 27.48 | 14.8% |

Apex GP could not be measured: the test driver lost control or spun.

### AI best laps (seconds)

| Track | Beginner | Normal | Hard | Expert |
|---|---|---|---|---|
| Coastal | 39.10 | 38.28 | 37.00 | 36.33 |
| Neon | 34.27 | 34.15 | 32.58 | 31.33 |
| Desert | 34.45 | 33.25 | 32.37 | 31.90 |
| Mountain | 33.48 | 32.08 | 31.42 | 30.52 |
| Tropical | 51.57 | 49.45 | 47.83 | 45.73 |

Wet weather, Normal / Expert: Coastal 40.38 / 39.42, Mountain 37.32 / 36.65, Neon 35.77 / 33.73. Hard was not measured in wet weather.

### Career

- Fresh save: D tier, 12,500 CR, 250 XP, Kestrel 07.
- Race 1: P1, best lap 37.433 s, AI 40.200–41.750 s. Reward: +1,690 CR (1,250 finish + 440 objectives), +290 XP. Save: 14,190 CR, 540 XP. Results screen and Continue worked. Round 2 unlocked.
- Race 2: P1. Championship complete. Bonus +2,400 CR. Save: 18,060 CR. Tier C unlocked, 4 championships open. Save held after full reload.

### Time Trial

- 3 laps: 40.633 s (standing start), 36.867 s, 36.833 s.
- Results overlay worked. Personal best 36.833 s. Ghost saved. 1 record.

### Performance (Endless, real-time, 1280×720, headless)

- 56 fps average (17.9 ms), p95 and max 18.1 ms. 282 frames.
- Heap 142 MB. DOM content loaded 88 ms. Load 199 ms.
- 0 console errors.

### Mobile (390×844, touch emulation)

- 9 `[data-act]` buttons visible, none fixed off screen.
- Tap GAS: throttle 1, speed 4.1 m/s.
- Escape: pause menu shows RESUME, AUDIO, SETTINGS, EXIT TO MENU and world conditions.
- No horizontal overflow. Career tier rail scrolls. 0 console errors.

### Build and checks

- `bun run typecheck`: pass (exit 0).
- `bun run selfcheck`: pass, 284 checks.
- `bun run build`: pass. Warning: `records-*.js` chunk is 923 kB (248 kB gzip).

## 5. Not tested / limits

- Automated test driver was used for most benchmarks. These are not human playtests.
- Full career playthrough across tiers B–S was not done. XP and level gates are not checked end to end.
- Hard AI in wet weather was not measured.
- Garage screens were captured but not viewed.
- AI results vary about 1 s between runs because real frames settle the grid cars first.
- A white "Unauthorized" pill appears in headless screenshots. The text is not in the source. It comes from the host browser and was ignored.
- `docs/screenshots/` (15 PNG files) was re-captured on 26 Dec 2026 from the current build (see MODEL-INTEGRATION-REPORT.md Addendum 4).

## 6. Remaining problems

- Career one-pass income is about 139k CR. Total car price is 545,000 CR.
- Stat-sheet top speeds are about 10% higher than real top speeds.
- Neon Normal vs Beginner traffic results vary. Tropical AI mode flaps.
- Large `records-*.js` chunk should be split.

## 7. Recommended next milestone

1. Lock balance with a full-career human playtest from D to S.
2. Then build Season 1: online ghosts and leaderboards.

## 8. Files changed (uncommitted)

- `src/game/vehicles/definitions.ts`
- `src/game/vehicles/upgrades.ts`
- `src/game/career/catalog.ts`
- `src/game/career/store.ts`
- `src/game/career/CareerScreen.ts`
- `src/game/aiConfig.ts`
- `src/game/Hud.ts`
- `src/game/RaceField.ts`
- `src/game/menu/MainMenu.ts`
- `src/dev/selfcheck.ts`

Also uncommitted from earlier tasks (not part of this pass): `src/game/AIDriver.ts`, `src/game/RaceLine.ts`, `src/game/trackData.ts`, deleted `public/__lab.html` and `src/dev/aiLab.ts`, untracked `docs/`.

No commit or push was made.
