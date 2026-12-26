# APEX RUSH — Race-Distance Progression Report

Date: 2026-12-26. Scope: Career Mode race lengths, race types, AI behaviour in
long races, distance-scaled rewards. No vehicle physics, handling, track
geometry, game modes or save format were changed.

## 1. What changed

| Area | File | Change |
|---|---|---|
| Race types | `src/game/career/types.ts`, `catalog.ts` | New `CareerRaceType = 'sprint' \| 'feature' \| 'endurance'`. `CAREER_RACE_TYPES` holds the lap windows and labels; `CAREER_TIER_LAPS` holds the tier windows; `raceTypeLabel()` returns the UI label. `CareerRound`, `CareerRaceConfig` and `CareerRoundSummary` carry `raceType`. |
| Calendar | `src/game/career/catalog.ts` | New lap counts, race types, round names and descriptions for all 13 championships (37 rounds). |
| Rewards | `src/game/career/catalog.ts`, `store.ts` | `CAREER_REWARD_REFERENCE_LAPS` (mean lap count per tier). `raceDistanceFactor(tier, laps) = laps / reference`. `getPositionReward(tier, position, laps?)` and `recordCareerRound` scale race credits and XP by the factor. Tables and championship bonus unchanged. |
| Career UI | `CareerScreen.ts`, `ResultsOverlay.ts`, `MainMenu.ts`, `Hud.ts`, `style.css` | Round rows show the race type and laps; championship cards show total laps; event panel has a RACE TYPE item; reward tiles show the distance-scaled payout for the selected event; results overlay, loading subtitle and HUD lap panel show the race type. Unlock requirement text updated in `requirements.ts` / `definitions.ts` for the renamed National GT Cup (championship id and unlock logic unchanged). |
| Model | `src/dev/careerModel.ts` | `bestReplay` now checks every round of a completed championship and applies the distance factor (it used to look only at round 1). Adds a note when a credit replay is needed. |
| Checks | `src/dev/selfcheck.ts` | Replay expectation uses the distance factor; new section `race distance progression` (58 checks). |
| Docs | `docs/CAREER-MANUAL-TEST-PLAN.md` | Route laps, names, tier A order and reward note updated. |

## 2. Final lap distances

Race types: **Sprint** 3–5 laps, **Feature** 8–12 laps (standard race; lower
tiers keep their tier window: D 6–7 and C 7-lap rounds are Feature rounds),
**Endurance** 15–25 laps.

Tier windows: D Local 5–7, C Regional 7–9, B National 9–12, A European 12–15,
S World 15–20.

### Tier D — Local Racing

| Championship | Discipline | R1 | R2 | R3 | Total laps | Reward factor range |
|---|---|---|---|---|---|---|
| COASTAL ROOKIE CUP | Any | 5 (sprint) | 6 (feature) | — | 11 | 0.87–1.04× |
| NEON CITY CLUB SERIES | Any | 5 (sprint) | 7 (feature) | — | 12 | 0.87–1.22× |

### Tier C — Regional Racing

| Championship | Discipline | R1 | R2 | R3 | Total laps | Reward factor range |
|---|---|---|---|---|---|---|
| REGIONAL CIRCUIT SERIES | Any | 7 (feature) | 8 (feature) | 9 (feature) | 24 | 0.88–1.13× |
| REGIONAL SUMMER TOUR | Any | 7 (feature) | 9 (feature) | 8 (feature) | 24 | 0.88–1.13× |

### Tier B — National Racing

| Championship | Discipline | R1 | R2 | R3 | Total laps | Reward factor range |
|---|---|---|---|---|---|---|
| NATIONAL GT CUP | GT | 9 (feature) | 10 (feature) | 11 (feature) | 30 | 0.79–0.97× |
| NATIONAL OPEN WHEEL SERIES | Open Wheel | 5 (sprint) | 9 (feature) | 10 (feature) | 24 | 0.44–0.88× |
| NATIONAL ENDURANCE 300 | Endurance | 15 (endurance) | 16 (endurance) | 17 (endurance) | 48 | 1.32–1.50× |

### Tier A — European Racing

| Championship | Discipline | R1 | R2 | R3 | Total laps | Reward factor range |
|---|---|---|---|---|---|---|
| EUROPEAN GT MASTERS | GT | 12 (feature) | 13 (feature) | 15 (feature) | 40 | 0.84–1.05× |
| EUROPEAN ENDURANCE CLASSIC | Endurance | 18 (endurance) | 19 (endurance) | 20 (endurance) | 57 | 1.27–1.41× |
| EUROPEAN OPEN WHEEL CUP | Open Wheel | 5 (sprint) | 12 (feature) | 14 (feature) | 31 | 0.35–0.98× |

Tier A lists the Endurance Classic before the Open Wheel Cup (see section 5).

### Tier S — World Championship

| Championship | Discipline | R1 | R2 | R3 | Total laps | Reward factor range |
|---|---|---|---|---|---|---|
| APEX GT WORLD CHAMPIONSHIP | GT | 15 (feature) | 18 (feature) | 20 (feature) | 53 | 0.84–1.12× |
| WORLD OPEN WHEEL GRAND PRIX | Open Wheel | 5 (sprint) | 16 (feature) | 20 (feature) | 41 | 0.28–1.12× |
| 24-HOUR ENDURANCE WORLD FINAL | Endurance | 20 (endurance) | 22 (endurance) | 25 (endurance) | 67 | 1.12–1.40× |

Career totals: 37 rounds, 462 laps (was 37 rounds, about 100 laps).
Prestigious finals: World GT Finale 20 laps, World Open Wheel final round
20 laps, World 24 Final 25 laps.

### Discipline structure

- **GT** — three Feature rounds per championship (medium length, 9–20 laps).
- **Open Wheel** — Round 1 is a 5-lap Sprint, Rounds 2–3 are Feature races
  (short, intense opener; longer precision rounds).
- **Endurance** — every round is an Endurance race (15–25 laps).
- **Any-class** D and C championships — D opens with a 5-lap Sprint and ends
  with a 6–7 lap Feature; C runs three Feature rounds. No two championships
  in a tier share the same lap list.

## 3. AI and race systems

The AI code (`AIDriver.ts`, `RaceField.ts`, `career/ai.ts`) was not changed.
It was tested in the long races instead (section 4):

- AI complete the race distance. Each AI finish time is recorded at the exact
  moment it crosses the line on its last lap, and classification laps are
  clamped to the race distance.
- AI keep a stable pace to the end (last-lap times within about 2 s of their
  best lap in every test).
- AI keep overtaking and defending (`overtake` mode and position swaps were
  observed in every race with close cars).
- AI recovery (reverse out of a barrier, then rejoin) was seen a few times per
  10–12 minute race; no AI stayed stopped. No full car reset (`recover`) was
  triggered and no AI lost a lap to a stall.
- Lap counting and finishing positions were correct in all runs (results
  overlay and saved classification).
- Player lap timer: lap 1 starts at the first line crossing (grid start), each
  following lap starts at the previous crossing, and the race ends when the
  player starts lap `totalLaps + 1`. Lap times were logged for every lap of
  every test. AI lap timers follow the same rule.

Observation (pre-existing, not changed): an AI that finishes before the player
does not stop; it keeps circulating until the player finishes. Standings and
classification use its recorded finish time and clamp its laps to the race
distance, so results are correct.

## 4. Tests performed

Run on 2026-12-26 (Bun 1.4.2, Windows, Vite dev server, headless Chrome
159 with SwiftShader).

### Static checks

- `bun run typecheck` — pass.
- `bun run selfcheck` — pass, 714 checks (was 656). New checks cover: race type
  and lap windows, tier windows, variation between championships, discipline
  structure, 25-lap World 24 Final, mean reward factor 1.0 per tier, longer
  race pays more credits and XP, one-pass credits per tier unchanged, config
  and summary carry the race type, recorded payout equals the formula.
- `bun run careerSim` — dominant: 13/13 titles, 37/37 rounds, 0 replays,
  120,269 CR at the end (was about 139k income / 120k end before); other
  profiles within the existing replay bounds.
- `bun run build` — pass.

### Runtime races (headless Chrome, real `Game`, `RaceField`, store and save)

Method: each race was opened through the real career launch path with a save
that puts the player in Tier S with all cars and re-opens the target
championship (so the race is a first-time entry). The player car was driven by
the game's own `AIDriver` through a fake input; physics ran at 60 Hz with no
rendering in the loop (accelerated), then the results overlay, the saved data
and the HUD were read.

| Event | Tier / type | Laps | Vehicle | Sim time | Wall time | ms/step | Player pos | Result |
|---|---|---|---|---|---|---|---|---|
| d-coastal-r1 | D Sprint | 5 | Kestrel 07 | 3.5 min | 3.8 s | 0.30 | P5 | finished, overlay + save OK |
| c-circuit-r3 | C Feature | 9 | Vesper GT | 5.7 min | 4.7 s | 0.23 | P5 | finished, title bonus paid |
| b-gt-r2 | B Feature | 10 | Talon GT | 5.5 min | 5.0 s | 0.25 | P5 | finished, overlay + save OK |
| a-gt-r3 | A Feature | 15 | Talon GT | 8.7 min | 6.4 s | 0.21 | P5 | finished, title bonus paid |
| s-gt-r3 | S Feature | 20 | Aurelia RS | 9.8 min | 8.0 s | 0.23 | P5 | finished, title bonus paid |
| s-end-r3 | S Endurance | 25 | Sovereign 24 | 12.3 min | 8.4 s | 0.19 | P5 | finished, title bonus paid |

Checked in every race: lap count equals the event laps (HUD `5/5`, `9/9`,
`10/10`, `15/15`, `20/20`, `25/25`), race type shown in HUD (`SPRINT`,
`FEATURE`, `ENDURANCE`), every lap timed (first lap includes the standing
start, later laps 27–40 s), race ends on the final lap, results overlay opens
with the event id and position, overlay shows race type and laps, points
match the finishing position, credits and XP equal the formula, save contains
the result and new credits/XP, and after a page reload the result and credits
are still there. No console errors.

AI health in the 25-lap Endurance final: four AI drivers, 0 recoveries,
4–14 reverse-recovery samples each (about 2–7 s total over a 12-minute race),
longest stationary period 2 s, last-lap times 26.3–26.6 s, 3 overtakes made
and 0–5 positions lost each. No AI stalled or stopped.

### Real UI checks (headless Chrome, real clicks)

- Opened Career from the menu with a completed save, visited tiers D–S and
  every championship: cards show `3 ROUNDS · 53 LAPS · COMPLETE` etc., round
  rows show `COASTAL HIGHWAY · SPRINT · 5 LAPS · DAY · CLEAR`, event panel
  shows `RACE TYPE ENDURANCE · LAPS 25`.
- Reward tiles on the S events showed the distance-scaled payout: Open Wheel Round 1 (Sprint, 5 laps) `RACE WIN · P1 · 5 LAPS 2,152 CR +190 XP`, Open Wheel Round 2 (16 laps) `6,887 CR +608 XP`, GT World Finale (20 laps) `8,609 CR +760 XP`, World 24 Final (25 laps) `10,761 CR +950 XP`; championship win bonus stayed `15,500 CR +1250 XP`.
- Entered the World 24 Final with the Enter button (replay): loading subtitle
  showed `24H WORLD FINAL · ENDURANCE · 25 LAPS · ROUND 3 · WORLD 24 FINAL`,
  race ran 25 laps, overlay showed `REPLAY COMPLETE`, `ENDURANCE · 25 LAPS`,
  `5 CARS · ENDURANCE · 25 LAPS`, points not improved, replay rewards paid at
  50% of the distance-scaled amount, save updated.

### Real-frame-loop attempt (not completed)

A real-time run of d-neon-r1 (D sprint, 5 laps) with the normal
requestAnimationFrame loop was started in headless Chrome. Headless
SwiftShader renders about one frame every 4 s and the page's rAF is throttled,
so the simulation advanced at about 0.1× real time (36 s of race time after
5 minutes). The run was stopped. The same race passed in the accelerated run
(3.8 s wall, 3.5 min simulated), and the real rAF loop, fixedStep, countdown,
HUD present and results overlay are the same code paths used there.

## 5. Problems found and resolved

1. **Reward table flat by tier.** A 5-lap Sprint paid the same as a 25-lap
   final. Fixed with the distance factor. The tier reference is the mean lap
   count of the tier calendar (D 5.75, C 8, B 11.33, A 14.22, S 17.89), so a
   tier still pays the same total for one full pass; only the split between
   rounds changed.
2. **Feature window vs tier window.** The brief gives Feature 8–12 laps, but
   D is 5–7 and C is 7–9. D 6–7 lap rounds and C 7-lap rounds cannot be Sprint
   (3–5) or Endurance (15–25). Decision: Feature is the standard race and
   follows the tier window when it is lower than 8; Sprint and Endurance keep
   their exact windows. The selfcheck encodes this rule.
3. **Replay model picked the wrong round.** `careerModel.bestReplay` always
   replayed round 1 of a championship. With 5-lap Sprint openers that
   under-pays; it now scans every round of a completed championship and
   applies the distance factor.
4. **Tier A cash timing.** With shorter early rounds, a dominant player was
   2,534 CR short before buying the Talon R in Tier A (one replay needed).
   Tier A now lists GT Masters, Endurance Classic, Open Wheel Cup. Dominant
   again needs 0 replays.
5. **Identical lap lists.** Both Tier C championships had 7/8/9. Summer Tour
   is now 7/9/8.
6. **"GT Sprint" name.** A championship named Sprint that runs Feature races
   would confuse. Renamed to NATIONAL GT CUP (id `b-gt-sprint` unchanged);
   the Talon GT unlock text now reads "Win 2 National GT Cup events".
7. **Old test expectation.** The replay selfcheck computed 50% of the flat
   table; it now includes the distance factor.

## 6. Remaining limitations

- The runtime races above were driven by the game's AI through a fake input,
  not by a person. The stand-in driver finished P5 in every accelerated test
  (it does not use nitro and starts last on the grid), so rewards were checked
  at P5/P4 rather than P1–P3; P1–P3 payouts follow the same formula and are
  covered by the selfcheck and career model. Handling and feel were not
  assessed by hand (physics untouched).
- Finished AI continue to circulate until the player finishes (pre-existing).
  Results are correct, but a finished AI can still be lapped by a much faster
  player and can be seen on track.
- AI reverse recovery still happens occasionally at the start and in traffic
  (a few seconds over a long race). No permanent stall was observed in any
  run, but the tests covered six events, not every event and weather.
- Rain and night races were covered only by night races (b-gt-r2, a-gt-r3,
  s-end-r3); the wet rounds (c-tour-r3, a-gt-r2, s-gt-r2) were not raced in
  this test pass.
- No real-time (unaccelerated) race was completed in the headless test
  environment because SwiftShader rendering and rAF throttling make it about
  10× slower than real time. Long races were simulated through the game's own
  fixed 60 Hz step and then checked in the results overlay and saved data.
  Real-GPU frame rate during a 25-lap race was not measured; the only new
  per-frame work is one text node update for the race-type label in the HUD.
- The Tier A championship order changed on screen (Endurance Classic is now
  second). Save data is unaffected: no save field was added or changed.
