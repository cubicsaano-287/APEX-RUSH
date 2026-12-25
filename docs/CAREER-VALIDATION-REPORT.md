# APEX RUSH — Career Validation Report

Date: 2026-12-25 · Scope: full Career progression D → S, economy, AI
consistency, vehicle statistics, bundle split, regression checks.

**What this is and what it is not.** All results below come from automated
checks: a career simulator that drives the real career store (the same code the
game uses), 471 logic self-checks, headless-Chrome runs of the production build
and a deterministic AI lap benchmark. **No human has played the full career
yet.** A race in the browser test was ended by calling the real finish handler
with a synthetic two-lap finishing state, not by driving two laps. The manual
route is in `docs/CAREER-MANUAL-TEST-PLAN.md`.

---

## 1. Full career progression (fresh save → Tier S)

Method: `src/dev/careerModel.ts` + `src/dev/careerSim.ts`. The simulator boots
the real save and career store with DOM mocks and plays every round through the
real entry rules (`prepareCareerRace` / `getEventEntryStatus`), buys cars only
when a round cannot be entered otherwise, and uses replays only when credits
are short. No rule is skipped. Five driver profiles cover the range from P1 to
P5.

Rules confirmed by the model and by self-check (sections "career mode",
"balance and economy", "career progression (full model)"):

- A tier unlocks when **any** championship of the previous tier is completed
  (all its rounds finished). First completion pays the title bonus once.
- Round 2 of a championship unlocks when Round 1 has a result.
- Car entry checks: class, tier, ownership, driver level (C cars Level 2,
  B cars Level 3, A cars Level 4) and win/completion gates:
  Talon GT = win 2 B GT Sprint rounds; Apex FW = win 1 B Open Wheel round;
  Talon R = complete 3 Endurance rounds; S cars unlock only on a title win in
  the matching discipline.
- A completed round can be replayed: 50% of race + position credits, no new
  objective credit, no second title bonus.
- Saves are recomputed from stored results on every load; implausible records
  are dropped (see section 7 for one consequence seen in the browser test).

### Results per driver profile (`bun run careerSim`)

| Profile | Driving | Titles | Rounds | Replays | End credits | End level | Cars bought |
|---|---|---|---|---|---|---|---|
| Dominant | P1, clean, lap targets | 13/13 | 37/37 | 0 | 120,270 | 37 (36,310 XP) | all 7 path cars |
| Strong | P2, clean, lap targets | 11/13 | 31/37 | 0 | 111,560 | 26 | Vesper, Vortex, Enduro, Aurelia, Talon R |
| Midfield | P3, clean, lap targets | 11/13 | 31/37 | 5 | 101,500 | 24 | same five |
| Privateer | P4, no lap target, dirty | 11/13 | 31/37 | 19 | 81,730 | 18 | same five |
| Tail-ender | P5, no lap target, dirty | 11/13 | 31/37 | 26 | 76,695 | 17 | same five |

Every profile reaches Tier S. P1 finishes everything; P2–P5 finish 11/13
titles because the two win-gated cars (Talon GT, Apex FW) stay locked, which
also blocks the open-wheel titles. That is the intended gate, not a credit
wall: the remaining 11 titles can be finished with 5 cars (Vesper, Vortex,
Enduro, Aurelia, Talon R).

### P1 first pass, tier by tier

| Tier | Credits start → end | Level start → end | Titles (rounds) | Bought at or before entry |
|---|---|---|---|---|
| D | 12,500 → 25,060 | 1 → 3 | 2 (4) | — (Kestrel 07 starter) |
| C | 25,060 → 35,580 | 3 → 6 | 2 (6) | Vesper GT 16,500 |
| B | 35,580 → 70,640 | 6 → 13 | 3 (9) | Vortex FW 21,000 + Kestrel Enduro 8,500 |
| A | 70,640 → 34,470 | 13 → 23 | 3 (9) | Talon GT 34,000, Apex FW 58,000, Talon R 39,000 |
| S | 34,470 → 120,270 | 23 → 37 | 3 (9) | Aurelia RS 48,000 (after the first two S titles) |

P1 total income over the pass: **332,770 CR** (168,950 race + position,
47,120 objectives, 116,700 title bonuses). Car spend: 225,000 CR. Start
credit 12,500 CR → end 120,270 CR.

XP check: the only driver-level gate that can stop a player is Level 2 for the
first Tier C car. A P1 player reaches Level 3 at the end of Tier D; a pure
last-place (P5, no objectives) Tier D pass ends at 942 XP, Level 1, so the
cheapest C car is level-locked until one replay (or Endurance laps) adds 58 XP.
That is the only forced replay in the model.

Browser confirmation (production preview, fresh save): main menu → Career
opens with 12,500 CR, LV 1, Tier D current and C–S locked, Coastal Rookie Cup
Round 1 "NEXT" and Round 2 "LOCKED", ENTER RACE enabled. After a recorded
round: results overlay (position, points, credits, XP, objectives, standings,
"next round unlocked"), Continue returns to `?career=1` on Round 2 as "NEXT"
and enterable, Round 1 shown "COMPLETE". Reload and a closed/reopened tab both
keep credits, level, round result and the current round.

---

## 2. Career economy

### What changed (`src/game/career/catalog.ts`, `CareerScreen.ts`)

Credits only; XP, objective bonuses, vehicle prices and upgrade costs are
unchanged. Tables are indexed 1st → 5th.

| Tier | Field | Before | After |
|---|---|---|---|
| D | race / position | 800 / 450,320,230,150,100 | 900 / 500,390,300,230,170 |
| D | title bonus | 2,400 / 1,750 / 1,250 / 900 / 650 | 2,600 / 2,100 / 1,700 / 1,400 / 1,150 |
| C | race / position | 1,300 / 700,500,360,240,160 | 1,500 / 750,600,470,360,270 |
| C | title bonus | 4,200 / 3,000 / 2,250 / 1,650 / 1,200 | 4,600 / 3,700 / 3,050 / 2,500 / 2,050 |
| B | race / position | 2,000 / 1,100,750,550,380,250 | 2,400 / 1,200,980,790,620,480 |
| B | title bonus | 6,800 / 5,000 / 3,600 / 2,600 / 1,800 | 7,600 / 6,200 / 5,100 / 4,200 / 3,450 |
| A | race / position | 3,000 / 1,600,1,150,820,560,380 | 3,600 / 1,750,1,450,1,180,950,750 |
| A | title bonus | 9,800 / 7,200 / 5,400 / 3,800 / 2,700 | 11,000 / 9,000 / 7,500 / 6,200 / 5,100 |
| S | race / position | 4,300 / 2,300,1,650,1,200,820,540 | 5,200 / 2,500,2,100,1,750,1,450,1,200 |
| S | title bonus | 14,000 / 10,400 / 7,800 / 5,700 / 4,000 | 15,500 / 12,800 / 10,600 / 8,800 / 7,300 |

Replay multiplier: 0.4 → 0.5 (`REPLAY_REWARD_MULTIPLIER`); the result text and
the payout now read the same constant.

Why these numbers (from the full-career model, not a flat raise):

- **Old tables:** a P1/P2 player stalled in Tier A because the A cars
  (131,000 CR) came before most of the A payouts, and P3–P5 could not afford
  the required cars at all. Position spread was wide (P5 in D paid 100 CR).
- **New tables:** position spread is about half as wide (D P1:P5 = 1 : 0.34,
  S = 1 : 0.48), and the higher tiers pay more, because the A and S cars hold
  most of the garage value. P1 total pass income rises 11.7% (297,820 →
  332,770 CR) while P5 income rises more (from a blocked state to a finished
  31-round pass with 26 replays).
- The brief quoted about 139,000 CR for a first career run; that figure does
  not match the old tables when recomputed (old race + position alone paid
  145,700 CR for a P1 pass, 297,820 CR with objectives and title bonuses).

### Purchasing progression and affordability

| Item | Cost | Notes |
|---|---|---|
| Required-path cars (7) | 225,000 CR | 16,500 · 21,000 · 8,500 · 34,000 · 39,000 · 58,000 · 48,000 |
| All 11 cars | 545,000 CR | unchanged |
| Full upgrade set | D 53,750 · C 59,100 · B 64,600 · A 72,600 · S 80,650 | unchanged |
| Rivals/cars | | grade A cars cost 48–58k, S cars 85k / 110k / 125k |

- P1 buys a new car roughly every tier (Vesper in C, two in B, three in A,
  Aurelia in S). Cars never feel free: at the start of Tier A the P1 player
  has 70,640 CR against 131,000 CR of A cars, so the 3 A titles and the first
  S titles have to pay for them in order.
- **Expensive-car reward:** a P1 pass ends with 120,270 CR, enough to buy one
  S flagship (Sovereign S 85,000, APEX GP 125,000 needs a few replays) and
  keep playing, but not enough to buy the whole S garage at once. P2/P3 can
  also afford the Sovereign S; P4/P5 end at 77–82k and need 1–4 S replays.
- **Upgrades:** a full upgrade set (53,750–80,650 CR) costs about as much as a
  tier's car budget, so it is **not** part of a first pass. A P1 pass could
  afford one full S set at the end (120,270 ≥ 80,650) or the Sovereign S, not
  both. Single upgrades are affordable early (Kestrel engine level 1 = 700 CR;
  browser test: 13,790 → 13,090 CR, top speed 117 → 119 MPH). If upgrades
  should be bought during the first pass, either payouts or upgrade costs need
  another pass — prices were deliberately left unchanged here.

---

## 3. AI consistency

### What was wrong (measured, 5-car race, 3 laps, Kestrel 07, dry, headless)

Difficulty ordering was always correct, but the gap between levels depended
heavily on the circuit. Best lap per level, gap in % of the slower lap:

| Circuit | Beginner | Normal | Hard | Expert | Gaps B→N / N→H / H→E |
|---|---|---|---|---|---|
| Coastal | 39.02 | 37.93 | 36.95 | 36.40 | 2.8 / 2.7 / 1.5 % |
| Neon | 33.88 | 33.33 | 32.78 | 31.38 | 1.7 / 1.7 / 4.5 % |
| Desert | 34.55 | 33.33 | 32.47 | 31.83 | 3.7 / 2.7 / 2.0 % |
| Mountain | 33.53 | 32.10 | 31.45 | 30.52 | 4.5 / 2.1 / 3.1 % |
| Tropical | 51.95 | 49.78 | 48.47 | 45.97 | 4.4 / 2.7 / 5.4 % |

Root cause: each level used independently chosen corner, brake, top, exit and
look values. Expert gained 9% cornering over Hard but almost nothing on top
speed, so Expert was nearly tied with Hard on fast circuits (Coastal,
Mountain) and far ahead on twisty ones (Neon, Tropical). On Neon, Normal and
Beginner were only 0.55 s apart.

### Fix (`src/game/aiConfig.ts`)

- One pace factor per level (`AI_PACE`: Beginner 0.905, Normal 0.942,
  Hard 0.962, Expert 1.0). Corner and brake limits = 0.975 × pace², top speed
  = pace, exit = pace^2.6, look-ahead = 0.55 + 0.45 × normalized pace. Expert
  keeps its old limit values; race craft (attack, defence, mistakes, launch,
  consistency) stays per level. Career rivals are unaffected: they already use
  their own championship overlay instead of the difficulty baseline.
- `wetAdapt` is now 1.0 for every level. With per-level values (0.9–1.05),
  rain compressed the gaps (Normal nearly matched Hard).

### After the fix

Clean solo pace (one balanced car, no traffic, best flying lap, dry):

| Circuit | Beginner | Normal | Hard | Expert | Gaps B→N / N→H / H→E |
|---|---|---|---|---|---|
| Coastal | 38.93 | 38.15 | 37.08 | 36.40 | 2.0 / 2.9 / 1.9 % |
| Neon | 35.28 | 33.97 | 32.57 | 31.48 | 3.9 / 4.3 / 3.5 % |
| Desert | 35.10 | 33.78 | 32.42 | 31.87 | 3.9 / 4.2 / 1.7 % |
| Mountain | 33.08 | 31.97 | 31.40 | 30.63 | 3.5 / 1.8 / 2.5 % |
| Tropical | 52.32 | 49.88 | 48.63 | 46.62 | 4.9 / 2.6 / 4.3 % |

Race pace (5 cars, traffic included, best lap anywhere in the race, dry):

| Circuit | Beginner | Normal | Hard | Expert | Gaps B→N / N→H / H→E |
|---|---|---|---|---|---|
| Coastal | 38.78 | 37.90 | 37.08 | 36.40 | 2.3 / 2.2 / 1.9 % |
| Neon | 33.68 | 33.08 | 32.53 | 31.38 | 1.8 / 1.7 / 3.7 % |
| Desert | 34.35 | 33.07 | 32.42 | 31.83 | 3.9 / 2.0 / 1.8 % |
| Mountain | 33.10 | 31.97 | 31.33 | 30.52 | 3.5 / 2.0 / 2.7 % |
| Tropical | 52.63 | 49.05 | 47.77 | 45.97 | 7.3 / 2.7 / 3.9 % |

- Level order is Beginner < Normal < Hard < Expert in every run.
- Worst level-step spread in clean pace went from 0.9–5.5 % to 1.7–4.9 %
  (ratio 6.1× → 2.5×). In races it is 1.7–7.3 %; the one outlier is
  Beginner→Normal on Tropical, where the Beginner pack loses most time in
  traffic (clean pace there is 4.9 %).
- Neon Normal vs Beginner is now 3.9 % clean (1.8 % in the race with traffic)
  instead of 1.7 %.
- Results are deterministic: a repeated run gives the same lap times to
  0.01 s (fixed-step harness). Real runs vary with the player, not the AI.

### Wet weather (`Start weather = RAIN`, 5-car race, 3 laps)

| Circuit (wetness) | Beginner | Normal | Hard | Expert | Gaps B→N / N→H / H→E |
|---|---|---|---|---|---|
| Coastal (0.90) | 41.08 | 40.23 | 39.87 | 38.93 | 2.1 / 0.9 / 2.4 % |
| Neon (0.85) | 37.05 | 35.82 | 34.72 | 33.65 | 3.4 / 3.2 / 3.2 % |
| Mountain (1.00) | 38.33 | 37.07 | 36.92 | 36.72 | 3.4 / 0.4 / 0.5 % |

Wet laps are 5.6–7.0 % slower than dry on Coastal, 6.3–9.1 % on Neon and
13.7–16.9 % on Mountain (the heaviest rain). The order holds, but on wet Coastal and
wet Mountain the upper levels bunch up (Hard–Expert 0.36 s and 0.20 s; wet
Mountain Hard/Expert medians are even reversed by traffic incidents). Wet
gaps are therefore **less even than dry gaps** — see section 7.

### Lap-time consistency

- Solo: laps after the start are within about 0.1–0.5 s of each other (the
  first lap of a race is 1–2 s slower because of the standing start).
- 5-car races: in dry, 0–6 of 15 laps per race are more than 12 % slower than
  the best lap. Most are on Neon, where 5 cars fight on a 10 m road. Outlier
  laps of 10–20 s loss appear in 0–2 laps of a 15-lap race on Tropical,
  Mountain and Neon.
- Traffic state changes ("overtake"/"avoid"/"defend"/"race") stay high:
  250–600 per race on Neon/Tropical, 100–180 on the other circuits. Traffic
  handling was **not** redesigned in this pass; see section 7.

---

## 4. Vehicle statistics

Displayed top speed came from the design cap (`maxSpeed × topSpeedMul`), but
the physics let high-power cars drive past it (power fade stopped at 12 %), so
the Apex GP reached about 243 mph on a straight with a 165 mph design cap and
"159 mph" on the sheet, and tier order broke.

Fix:

- `Vehicle.ts`: power fades to zero at the top-speed limit
  (`Math.max(0, 1 − (v/limit)² × powerFadeMul)`).
- `config.ts`: `CAR.linearDamping = 0.015` named and shared with the stat sheet.
- `vehicles/stats.ts`: `terminalTopSpeedMs()` solves the straight-line force
  balance (two driven wheels, fade limit stretched by the transmission, linear
  damping); the sheet shows that terminal speed and the rating range is now
  105–185 (was 100–170).

Formula vs measured straight-line top speed (headless physics, full throttle):

| Car (stock) | Garage | Measured | Car (full upgrades) | Garage | Measured |
|---|---|---|---|---|---|
| Kestrel 07 | 117 | 117.5 | Kestrel 07 | 136 | 136.1 |
| Kestrel Enduro | 119 | 118.9 | Talon GT | 165 | 164.7 |
| Vesper GT | 129 | 128.7 | Sovereign S | 181 | 180.9 |
| Vortex FW | 132 | 131.7 | Apex GP | 184 | 184.1 |
| Talon GT | 142 | 142.3 | | | |
| Talon R | 143 | 142.6 | | | |
| Aurelia RS | 146 | 146.2 | | | |
| Apex FW | 149 | 149.0 | | | |
| Sovereign S | 156 | 156.4 | | | |
| Sovereign 24 | 154 | 153.5 | | | |
| Apex GP | 159 | 159.3 | | | |

- Every car is within 0.5 mph of its measured speed (tolerance in self-check
  1.5 mph); every car's sheet value is below its design cap and below the HUD
  limit.
- Tier order holds within each discipline on the sheet (stock ratings 45–78,
  full upgrades 60–98). Because Sovereign 24 is an Endurance car its top
  speed (154) sits below the Sovereign S (156) — that is its class, not an
  inversion.
- Upgrades: the engine highlight and the garage stat panel both use the sheet
  value; browser test 117 → 119 MPH after engine level 1.
- Full-set top-speed gain is 15.2–16.2 % on the sheet for every car
  (Kestrel 07 117 → 136, Apex GP 159 → 184); self-check bounds it at ≤ 20 %
  (the old 6 % bound came from the design cap, not from the real physics).

---

## 5. Performance: bundle split

`records-*.js` was 923.34 kB because `ghost.ts` (3D ghost car, imports
three.js) was pulled into it by `records.ts` and `timing.ts`.

- New `src/game/timetrial/ghostTrack.ts`: THREE-free ghost decode, encode and
  interpolation. `ghost.ts` re-exports it and keeps `GhostRecorder`/`GhostCar`.
  `records.ts` and `timing.ts` import `ghostTrack` only.
- `vite.config.ts`: `build.rolldownOptions.output.codeSplitting.groups` for
  `three` and `@dimforge` with `maxSize: 420_000`.

Production build (`bun run build`, exit 0, no >500 kB warning):

| Chunk | Before | After |
|---|---|---|
| `records-*.js` | 923.34 kB | **248.18 kB** (gzip 78.12) |
| `three-*.js` | (inside records) | 359.69 / 264.94 / 52.75 kB |
| `rapier-*.js` | was already split | 191.66 / 100.99 / 0.82 kB |
| `Game-*.js` | 193.85 kB | 193.85 kB |
| `index-*.js` | 103.93 kB | 103.93 kB |
| `EngineAudio-*.js` | 32.98 kB | 32.98 kB |
| `index-*.css` | 136.13 kB | 136.13 kB |

Regression coverage for the split: self-check Time Trial timing/records/ghost
tests pass, the records/save logic lives in the 248 kB chunk, Time Trial
screen, launch, green-light timing session and ghost HUD element were checked
in the browser with no console errors, and the production build loads.
**Load/parse timings were not measured** in this pass; only chunk sizes.

---

## 6. Regression checks

| Check | Command / method | Result |
|---|---|---|
| TypeScript | `bun run typecheck` (also part of build) | exit 0 |
| Self-checks | `bun run selfcheck` | **471 checks passed**, exit 0 |
| Production build | `bun run build` | exit 0, no large-chunk warning |
| Career simulation | `bun run careerSim` | all five profiles reach Tier S |
| Browser flow (prod preview, headless Chrome) | `ui.ts` harness, 1280×720 + 390×844 | **46/46 pass, 0 console errors** |
| AI benchmark | `aiBench.ts` (dry 20 runs, wet 12 runs) | tables in section 3 |

New self-check sections (in `src/dev/selfcheck.ts`): "vehicle top speed
accuracy", "career progression (full model)", "AI difficulty presets", plus a
replay-multiplier check. They cover: measured top-speed references and gain
bound, display text agreement, tier order, engine-highlight text, all five
career profiles, reward-table monotonicity, replay = 50 %, 13 titles / 37
rounds / 0 replays for P1, S flagship affordable at the end, preset ordering
and derivation, equal wet adaptation.

Browser flow (46 checks) covered:

- fresh save → menu → Career: credits, level, tier rail, round status, ENTER
  enabled, no horizontal overflow;
- launch a career race on the right circuit, countdown running, results
  overlay (position, +1,290 CR, +183 XP, objectives, standings, next unlock),
  Continue → `?career=1` on Round 2, result saved in the profile;
- reload keeps credits, level, result and current round; closing and reopening
  the tab with `?career=1` does the same;
- Garage: Kestrel sheet top speed 117 MPH, engine level 0 → 1, −700 CR,
  117 → 119 MPH, all persist after reload; Vesper GT shows "LOCKED", its
  requirements (level 2, 16,500 CR) and "PURCHASE VEHICLE FIRST" upgrade
  cards, and cannot be bought; sheet 129 MPH;
- Time Trial: 5 circuits, owned Kestrel selectable, ghost setting present,
  launch enters TT mode (no career flag), green light creates the timing
  session and lap total, ghost HUD present, `?timetrial=1` reopens the screen;
- mobile 390×844 (touch emulation): Career and main menu fit with no
  horizontal overflow, tier rail shows all five tiers, ENTER RACE is
  332×46 px inside the screen width, reachable with one scroll and enabled;
- desktop screenshots were reviewed for menu, Career, results overlay, Garage
  and Time Trial; mobile screenshots for menu and Career.

Not covered by the browser flow (see section 7): real lap driving, completing
a Time Trial lap in the browser, all 37 career rounds through the UI, S-tier
unlock banners, touch driving controls in a race.

---

## 7. Remaining problems and risks

1. **No human playthrough yet.** The full D→S route has been verified by
   model, self-check and store rules, not by a person driving 37 rounds. Use
   `docs/CAREER-MANUAL-TEST-PLAN.md`.
2. **Forced finish in the browser test.** The recorded round used a synthetic
   finishing state (raceTime 95 s, best lap 39.5 s). The game's own save
   sanitising rejected a first attempt with a sub-second race time: credits
   and XP had already been paid in that case, and the record was dropped on
   reload. This only affects fabricated/cheated results, but a save that
   fails validation can keep paid credits without the round record — worth a
   guard if cheating matters.
3. **Win-gated cars** (Talon GT, Apex FW): P2–P5 never unlock them and stay
   at 11/13 titles. That is by design; if a P2-only player should see all 13
   titles, the gates need loosening.
4. **Wet AI spacing:** in rain the Normal/Hard/Expert gaps shrink on Coastal
   and Mountain (Hard–Expert 0.2–0.4 s, Mountain medians reversed by traffic).
   Order still holds. Dry spacing is even.
5. **Traffic:** 5-car races produce occasional very slow laps (10–20 s loss,
   0–2 per 15 laps on Neon/Tropical/Mountain) and frequent traffic-mode
   switching (250–600 switches per race on Neon/Tropical). Not addressed in
   this pass.
6. **Tropical race outlier:** Beginner→Normal is 7.3 % in the race (4.9 %
   clean) because the Beginner pack loses more time in traffic.
7. **Upgrade sets** are still a post-first-pass purchase (see section 2).
8. **Driver level gate:** a pure last-place Tier D pass ends at Level 1 and
   needs one replay for the Level 2 C cars (942 → 1,000 XP).
9. **`?weather=rain` on the direct play link** is overridden by the save's
   "Start weather" setting (pre-existing): the wet benchmark had to set that
   setting. The climate panel itself works.
10. **Bundle load time** was not measured; `records` is still 248 kB and the
    three.js/rapier chunks are larger than 100 kB each.

---

## 8. Files changed

Modified (uncommitted):

- `package.json` — added `careerSim` script.
- `src/game/career/catalog.ts` — new `CAREER_REWARDS` credit tables, replay
  multiplier 0.5, tuning comment.
- `src/game/career/CareerScreen.ts` — replay % printed from the constant.
- `src/game/aiConfig.ts` — pace-derived difficulty presets, `AI_PACE`, equal
  `wetAdapt`.
- `src/game/Vehicle.ts` — power fade reaches zero at the top-speed limit.
- `src/game/config.ts` — `CAR.linearDamping`.
- `src/game/vehicles/stats.ts` — `terminalTopSpeedMs`, real top speed, rating
  range 105–185.
- `src/game/timetrial/ghost.ts` — re-exports the THREE-free ghost track code.
- `src/game/timetrial/records.ts`, `src/game/timetrial/timing.ts` — import
  `ghostTrack` instead of `ghost`.
- `vite.config.ts` — vendor chunk splitting for three and rapier.
- `src/dev/selfcheck.ts` — new checks: top-speed accuracy, full career model,
  AI presets, replay multiplier.

New:

- `src/game/timetrial/ghostTrack.ts` — ghost encode/decode/interpolate without
  three.js.
- `src/dev/careerModel.ts` — career progression simulator (profiles, purchase
  and replay logic) for tests and the CLI.
- `src/dev/careerSim.ts` — `bun run careerSim` report.
- `docs/CAREER-MANUAL-TEST-PLAN.md` — human test route.
- `docs/CAREER-VALIDATION-REPORT.md` — this report.

Temporary test harnesses (not in the repository, under the system temp
folder): headless CDP client, AI benchmark, top-speed probe, UI flow runner.
Nothing was committed or pushed.
