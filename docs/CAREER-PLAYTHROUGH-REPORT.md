# Career Playthrough Report

Date: 2026-12-26. Build tested: production build (`vite preview`, http://127.0.0.1:4173), commit `9680f91`.
No product code changed in this task. No commit or push was made.

## 1. What this test is

This is an **automated** playthrough of Career mode from tier D to tier S on a fresh save. It is **not** a human playthrough.

- Round 1 of tier D was started with a real mouse click on ENTER RACE in the Career screen.
- Later rounds used the real built game: `startGame({ race })` from the menu, the real `AIDriver` class as a stand-in player, a fixed "human skill" overlay (strong and average profiles), nitro use, 60 Hz physics, and the real `fixedStep`.
- The real career, garage and save modules ran in a Bun helper process for each save snapshot.
- The browser save was written before each race, the page reloaded, the race run, the results overlay read, the page reloaded again, and the stored result checked.
- Each tier needs the car that the championship requires. The player bought cars through the real garage function and UI.

Profiles:

| Profile | Player pace | Nitro | Runs |
| --- | --- | --- | --- |
| Strong | Near the limit of the car | Yes | `career-out/strong.json` |
| Average | Mid-pack pace, small mistakes | Yes | `career-out/average.json` |

Two earlier reports (`docs/CAREER-VALIDATION-REPORT.md`, `docs/RACE-DISTANCE-REPORT.md`) use a synthetic finish. This report uses real driving for the full career.

## 2. Result

Both profiles reached tier S, finished 31 of 37 rounds, and won 11 of 13 championships.

| Item | Strong | Average |
| --- | --- | --- |
| Tier reached | S | S |
| Rounds finished (of 37) | 31 | 31 |
| Championships completed | 11 of 13 | 11 of 13 |
| Races driven (replays included) | 38 | 42 |
| Replays | 7 | 11 |
| Laps driven (rounds / replays) | 390 / 105 | 390 / 165 |
| Total drive time (rounds / replays) | 3.65 h / 0.90 h | 3.67 h / 1.58 h |
| Final credits | 100,779 | 99,268 |
| Final XP / level | 21,293 / 22 | 20,763 / 21 |
| Credits from races and bonuses | 221,279 | 219,768 |
| Credits spent on cars | 133,000 | 133,000 |
| Wins / podiums | 5 / 16 | 5 / 15 |
| Console errors | 0 | 0 |
| Unstuck recoveries (AI rivals) | 0 | 0 |

Drive time is the sum of race time. A real player needs about 4.5 to 5.3 hours of pure driving to clear all open championships, plus menus and loading (about 10 to 20 minutes more).

### Rounds and championships

| Championship | Tier | Laps | Strong results (final) | Average results (final) |
| --- | --- | --- | --- | --- |
| d-coastal-rookie | D | 5, 6 | 4, 5 (P4) | 1, 4 (P2) |
| d-neon-club | D | 5, 7 | 3, 4 (P3) | 1, 1 (P1) |
| c-regional-circuit | C | 7, 8, 9 | 5, 1, 2 (P2) | 5, 1, 5 (P3) |
| c-summer-tour | C | 7, 9, 8 | 1, 2, 5 (P2) | 4, 3, 4 (P4) |
| b-gt-sprint | B | 9, 10, 11 | 3, 1, 3 (P2) | 3, 3, 5 (P5) |
| b-open-wheel | B | 5, 9, 10 | 5, 5, 2 (P4) | 5, 5, 2 (P4) |
| b-endurance | B | 15, 16, 17 | 1, 4, 5 (P2) | 1, 4, 4 (P2) |
| a-gt-europe | A | 12, 13, 15 | 5, 4, 1 (P3) | 5, 5, 3 (P5) |
| a-endurance | A | 18, 19, 20 | 2, 4, 5 (P4) | 3, 3, 3 (P3) |
| s-gt-world | S | 15, 18, 20 | 3, 3, 4 (P3) | 4, 4, 2 (P3) |
| s-endurance | S | 20, 22, 25 | 3, 4, 3 (P3) | 5, 3, 5 (P5) |
| a-open-wheel | A | — | Locked | Locked |
| s-open-wheel | S | — | Locked | Locked |

Lap counts run from 5 to 25. A championship completes when its last round is finished; the title goes to the points leader.

### Unlocks, levels and saves

- Tier unlocks came after the tier-closing round: C after `d-coastal-r2` (level 1), B after `c-circuit-r3` (level 3), A after `b-gt-r3` (level 6), S after `a-gt-r3` (level 11). No level gate stopped progress.
- Every purchase used the real garage: VESPER GT (16,500, level 2), VORTEX FW (21,000, level 6), KESTREL ENDURO (8,500, level 7), AURELIA RS (48,000, level 9), TALON R (39,000, level 13).
- After each race the harness reloaded the page and compared credits, XP, level, round result, position, lap count, results overlay text, HUD lap counter, standings and stored save. All matched except the replay issue in section 6.
- Standings, points (25/18/15/12/10) and tie order were the same on screen and in the save in every race.

## 3. Bottlenecks

1. **TALON R at 39,000 CR (A endurance).** Both profiles had to replay `a-gt-r3` to earn the last credits. Strong: 6 replays (short about 16,600 CR, about 2,800 CR per replay). Average: 8 replays (short about18,600 CR, about 2,520 CR per replay). A replay pays 50% of race credits only, with no objective rewards. This is the largest grind: about 0.9 to 1.1 hours of extra driving.
2. **AURELIA RS at 48,000 CR (A GT).** The B tier leaves the player short of the 48,000 CR price. Strong: 1 replay (`b-end-r1`, 15 laps, 2,382 CR, short about 1,700 CR). Average: 3 replays of `b-end-r1` (short about 6,200 CR).
3. **Open-wheel titles cannot be finished without a win.** APEX FW (58,000 CR) needs "WIN A NATIONAL OPEN WHEEL SERIES ROUND", and APEX GP needs "WIN THE WORLD OPEN WHEEL GRAND PRIX". Both profiles finished B open-wheel in P4, so A and S open-wheel stay locked, even with 100,000 CR in the bank. The Career screen says ENTRY LOCKED, explains the lock, and offers OPEN GARAGE. A player who wins one B open-wheel round can buy APEX FW and continue. A non-winning player hits a hard stop at 11 of 13 titles.
4. **D tier is forgiving.** No purchases are needed in D. A level-1 Kestrel 07 wins D rounds at average pace. D pays 8,499 CR (strong) and 11,117 CR (average) for 23 laps, including one title bonus. The 16,500 CR VESPER GT was affordable in D for both runs (balance 20,999 and 23,617 before the purchase).
5. **Economy is not tight at the end.** Both runs ended with about 100,000 CR and nothing left to buy on the required path (the remaining two cars need a win).

## 4. Long races and performance

- 20 (strong) and 24 (average) races had 15 laps or more, up to 25 laps (about 12 to 14 minutes of driving each at 1x).
- No degradation: Endurance and 15 to 25 lap races finished with correct lap counts, correct AI lap counts, valid positions, and the expected results overlay in every run.
- AI rivals never got permanently stuck: `recover` = 0 and the longest time under 1.5 m/s was 7 physics ticks (about 0.12 s). Short reverse recovery happened about 5 s (strong) and 7.5 s (average) in total for all rivals over all 38/42 races (about 0.03 s per rival per race).
- Physics step cost: 0.54 ms per step on average, 1.09 ms worst case (15-lap race at average pace) for a full `driver.step` + `fixedStep` pair, including AI for all cars. Those numbers were measured while two runs and other browsers shared the machine, so they are an upper bound. Normal mix is at 60 Hz = 16.7 ms.
- Overtakes were recorded in every race (193 and 245 position changes by rivals). AI recovered from barriers without leaving the track area.

## 5. AI difficulty (Endless Drive settings)

Real 3-lap Endless races on the production build, 20 runs (5 circuits x 4 settings), player car and 4 rivals all at the selected setting. Values are the median best lap in seconds over the 5 cars.

| Circuit | Beginner | Normal | Hard | Expert | Beginner to expert |
| --- | --- | --- | --- | --- | --- |
| Coastal | 39.15 | 38.13 | 37.37 | 36.65 | 6.4% faster |
| Neon | 34.37 | 34.07 | 32.55 | 31.63 | 8.0% |
| Desert | 34.88 | 33.63 | 32.57 | 32.28 | 7.5% |
| Mountain | 33.63 | 32.48 | 31.65 | 30.63 | 8.9% |
| Tropical | 52.98 | 49.68 | 48.28 | 46.42 | 12.4% |

- The order Beginner > Normal > Hard > Expert holds on all 5 circuits for median best lap and last lap.
- The gap between Normal and Expert is 3.5 to 6.6% per lap. The gap between Hard and Expert is small on Desert (0.9%).
- Incidents: Neon Normal had one rival with a 45.92 s last lap (best 33.82 s) and 17 reverse-recovery ticks; Neon Beginner 18 ticks; Mountain Expert 9 ticks; Tropical Expert 12 ticks. No `recover` events. These are short traffic or barrier incidents at the start, not a setting fault.
- Step cost 0.29 to 0.56 ms; Neon Normal showed 1.143 ms, an outlier measured while the mobile test used the same machine.

## 6. Other checks

### Fresh-save Career UI (earlier in this task, 7/7 pass)

Fresh save: 12,500 CR, tier D, 4 tiers locked, ENTER RACE enabled, rounds shown as SPRINT · 5 LAPS and FEATURE · 6 LAPS, a locked round can be viewed with ENTER disabled, a real ENTER race R01 finishes with the results overlay, CONTINUE returns to Career Round 2, reload keeps the result.

### Garage (9/9 pass)

With the end-of-run save (6 cars owned, TALON R active): the garage lists the full catalogue, the OWNED filter shows exactly the 6 owned cars, clicking a card only previews it, SELECT VEHICLE switches the car (toast "SELECTED — AURELIA RS"), credits and owned list do not change, the selection survives reload, and the Career screen opens with the car change.

### Mobile, 390x844 with touch emulation (8/9 pass)

- The Career screen has no horizontal overflow.
- Touch controls exist and are on screen: GAS, BRAKE, LEFT, RIGHT, NITRO, PAUSE, plus CAM, RESET, HANDBRAKE.
- Real touch on GAS sets throttle to 1 and marks the button; release clears both. Touch on RIGHT steers and release recentres. Touch on PAUSE pauses the race. Touching ENTER RACE starts the race.
- The failed check ("car gains speed above 5 mph in 1.5 s") is a test-frame-rate limit, not an input fault. The headless software renderer ran at 1.5 to 1.9 frames per second at 390x844, so the car only got 5 physics frames in 1.5 s. Speed still rose 0 to 1.69 to 4.60 mph with GAS held, and the next check passed.
- Observation: on first load the ENTER RACE button is at y = 2360 in the scrollable Career panel, about 2.8 screens down. It is reachable by scrolling, and the panel fits the viewport.

### Harness-only false failures (not product bugs)

- `savedOk` on replays (2 rows strong, 3 rows average, all on `a-gt-r3`): a replay keeps the best stored result (position, points, best lap) and only raises `attempts`. The summary overlay shows the new finish. The harness compared the stored position to the new finish position. Credits, XP, laps, position, overlay, HUD, standings and persistence checks passed on those races.
- `stuckAi` on all rows: the harness stored a count (0) in a field it then read as true/false. The count was 0 in all 80 rows.
- Step cost and mobile speed were measured while other runs shared the machine.

## 7. Remaining bugs and risks

No product bug was found in progression, results, lap counting, AI positions, rewards, unlocks, saves, garage, or mobile controls in the first pass. The three design problems listed below (items 1, 2 and 6) were fixed after this report; see section 9.

Risks and open points for the design:

1. Open-wheel titles are win-gated by a car that costs 58,000 CR. A player who cannot win B open-wheel rounds is stopped at 11 of 13 titles, with no other route to the remaining content.
2. The A-tier TALON R purchase (39,000 CR) at 50% replay pay needs 6 to 8 replays (about 0.6 to 1.0 h). The AURELIA RS (48,000 CR) needs 1 to 3 replays. This is the main grind.
3. The Career screen shows "ALL TIERS UNLOCKED 100%" at tier S while two championships are still locked. It explains the lock on the round, but the summary line can read as "everything done".
4. Total content needs about 4.5 to 5.3 hours of driving for 31 rounds. That is by design for 15 to 25 lap endurance rounds, but it is long.
5. Neon Normal had one slow last lap by a rival (reverse recovery in traffic). This does not change the difficulty ordering.
6. On mobile the Career screen puts ENTER RACE below the fold (y = 2360 on 390x844). A user must scroll the Career panel to start a race.

## 8. Evidence

All test scripts and JSON output are outside the repo, in `C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/career-out/`:

- `strong.json`, `average.json` (full per-race reports), `summary.out`
- `aidiff.json`, `mobile.json`, `garage.json`
- `career-out/dbg/`, `career-out/dbg-average/` (save snapshots per race)

Reproduce: start `bun run preview` (port 4173), launch Chrome with remote debugging, then run `bun careerE2E2.ts <port> strong`, `bun careerE2E2.ts <port> average`, `bun aidiff.ts <port>`, `bun mobile.ts <port>`, `bun garage.ts <port>` from the temp folder.

## 9. Follow-up fixes (same day)

Three changes were made after the report:

### 9.1 Open-wheel titles no longer need a win

- APEX FW requirement: `Win a National Open Wheel round` to `Complete the National Open Wheel Series` (all 3 B open-wheel rounds, any finishing position). The check is in `src/game/career/requirements.ts` and the unlock text is in `src/game/vehicles/definitions.ts`.
- APEX GP stays win-gated by `Win the APEX Open Wheel Championship` as the S-tier flagship.
- APEX FW price: 58,000 CR to 44,000 CR.
- Result: a player who finishes B open-wheel (for example P4) can buy APEX FW and enter the A and S open-wheel championships. All 5 model profiles in `bun run careerSim` now finish 13 of 13 titles and 37 of 37 rounds.

### 9.2 A-tier grind removed

- AURELIA RS price: 48,000 CR to 38,000 CR. TALON R price: 39,000 CR to 30,000 CR. APEX FW price: 58,000 CR to 44,000 CR.
- A-tier race credits: base 3,600 to 4,900; position credits [1,750 / 1,450 / 1,180 / 950 / 750] to [2,500 / 2,080 / 1,700 / 1,370 / 1,080].
- A-tier championship credits: [11,000 / 9,000 / 7,500 / 6,200 / 5,100] to [15,000 / 12,400 / 10,400 / 8,600 / 7,100]. XP is unchanged. The replay rule is unchanged (50% race credits and XP, no second championship bonus, objectives pay once).
- Required-path cars: 225,000 CR to 192,000 CR. `bun run careerSim` replays: dominant 0, strong 0, midfield 0, privateer 6 (was 15), tail-ender 12 (was 21). All 5 profiles finish 37 of 37 rounds.
- Replay of the two real runs with the new numbers (`econcalc.ts`, uses the recorded finishing positions and credits of `strong.json` and `average.json`): strong profile needs 0 replays for all purchases (was 7), average profile needs 1 replay for TALON R (was 11), and both can then buy APEX FW from the balance after the A tier.

### 9.3 Mobile Career screen shows ENTER RACE at once

- A bottom action bar (`.cr-mobile-cta`, shown only at 640px width or less) holds a second enter button (`.cr-mobile-enter`) with the round and event name. It uses the same `data-action="enter"` path and shows ENTER RACE, REPLAY RACE, ENTRY LOCKED or LOADING GRID, and it disables when the entry is locked. The in-card button stays.
- The desktop layout is unchanged (the bar is hidden).

### 9.4 Checks after the fixes

- `bun run typecheck` pass, `bun run selfcheck` pass (786 checks), `bun run careerSim` pass, `bun run build` pass.
- Browser on the production build (`openwheel.ts`, 6/6): with the end-of-run save (B open-wheel completed in P4), APEX FW shows no lock, buys for 44,000 CR, APEX GP still shows LOCKED for the World Open Wheel Grand Prix, A open-wheel Round 1 and S open-wheel Round 1 show ENTER RACE enabled with APEX FW as the eligible car.
- Mobile 390x844 (`mobile.ts`, 9/10): the bottom bar shows ENTER RACE at first load (138x44 px at x=238, y=790, inside the viewport), a real touch on it starts the race, and the touch controls and pause still work. The one failed check is the same headless frame-rate limit (1.5 to 1.9 fps), not an input fault. Screenshots `career-out/mobile-career.png` and `career-out/mobile-career-desktop.png` were viewed: the bar sits at the bottom on mobile, and the desktop screen has no bar.
- The full 31-round driving run was not repeated after these changes. The replay counts for the real profiles come from the recorded race data and the career store rules, not from a new drive.
