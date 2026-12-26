# APEX RUSH — Career Mode Manual Test Plan

Status: **prepared, not yet run by a human.** The automated checks and the
career simulation cover the logic. A person still needs to drive the route
below to confirm that it feels fair and that the UI shows the right results.

## 1. Setup

- Build: `bun run build`, then serve `dist/` (for example `bun run preview`).
  Use the production build: the dev server unlocks every car, so it cannot
  test vehicle requirements.
- Fresh save: clear site data for the page, or delete the localStorage key
  `apex-rush.save.v1`, then reload.
- First load must show: Tier D, 12,500 CR, 250 XP, Driver Level 1, Kestrel 07.
- Keep a second tab on the Garage to record purchases and upgrade levels.

## 2. Cars needed to finish every championship once

| Car | Tier | Class | Price | Requirement | Used for |
|---|---|---|---|---|---|
| Kestrel 07 | D | GT | owned | starter | Tier D |
| Vesper GT | C | GT | 16,500 | Level 2 | C, B GT |
| Vortex FW | C | Open Wheel | 21,000 | Level 2 | B Open Wheel |
| Kestrel Enduro | D | Endurance | 8,500 | — | B Endurance |
| Talon GT | B | GT | 34,000 | Level 3 + win 2 National GT Cup rounds | A GT |
| Talon R | B | Endurance | 39,000 | Level 3 + complete 3 Endurance rounds | A/S Endurance |
| Aurelia RS | A | GT | 48,000 | Level 4 | S GT |
| Apex FW | A | Open Wheel | 58,000 | Level 4 + win a B Open Wheel round | A/S Open Wheel |
| Sovereign S | S | GT | 85,000 | Win APEX GT World Championship | end-game |
| Sovereign 24 | S | Endurance | 110,000 | Win 24H Endurance World Final | end-game |
| APEX GP | S | Open Wheel | 125,000 | Win World Open Wheel Grand Prix | end-game |

Required-path total: 225,000 CR. All cars: 545,000 CR.
Full upgrade set: D 53,750 · C 59,100 · B 64,600 · A 72,600 · S 80,650 CR.

## 3. Expected progression — clean, winning first pass

Numbers assume P1 in every round with both optional objectives met (clean race,
lap target, rival or class objective) and no replays. Each round pays
race + position + objectives; the title bonus pays when the last round ends.

| Step | Action | Credits after | Level after |
|---|---|---|---|
| Start | Fresh save | 12,500 | 1 |
| D | Complete COASTAL ROOKIE CUP (2 rounds) and NEON CITY CLUB (2 rounds). Win 6,280 CR per title. | 25,059 | 3 |
| C | Buy VESPER GT (16,500). Complete REGIONAL CIRCUIT SERIES and REGIONAL SUMMER TOUR. Win 13,510 CR per title. | 35,579 | 6 |
| B | Buy VORTEX FW (21,000) and KESTREL ENDURO (8,500). Complete GT CUP, OPEN WHEEL, ENDURANCE 300. Win 21,520 CR per title. | 70,638 | 13 |
| A | Buy TALON GT (34,000), TALON R (39,000), APEX FW (58,000). Complete GT MASTERS, ENDURANCE CLASSIC, OPEN WHEEL CUP. Win 31,610 CR per title. | 34,467 | 23 |
| S | Run S OPEN WHEEL and S ENDURANCE first (cars already owned). Buy AURELIA RS (48,000) when funds allow, then run S GT WORLD. Win 44,600 CR per title. | 120,270 | 37 |

End state: Tier S, 13/13 championships, 37/37 rounds, all three S titles won,
all S cars unlocked. 120,269 CR buys the Sovereign S (85,000) at once and
leaves enough for one full upgrade set.

Round payout (P1, both objectives, 1.0 distance factor): D 1,840 · C 2,970 · B 4,640 · A 6,870 · S 9,700 CR.
Race credits and XP scale with distance: factor = laps / tier average laps
(D 5.75, C 8, B 11.33, A 14.56, S 17.89; see docs/RACE-DISTANCE-REPORT.md). A five-lap
Sprint pays about a third of the tier average; a 25-lap Endurance round pays
about 1.4 times. One pass through each tier still pays the same total.
Title bonus (P1): D 2,600 · C 4,600 · B 7,600 · A 11,000 · S 15,500 CR.
Replay: 50% of the race + position credits only. Objectives pay once. No second title bonus.

## 4. Route and checks

Use this order. Do not buy a car early just to skip a requirement.

1. **Tier D — COASTAL ROOKIE CUP** (Sprint, Coastal day 5 laps; Feature, Coastal sunset 6 laps)
   - Check: Round 2 is locked until Round 1 finishes.
   - Check: results overlay shows position, rewards, objectives, standings.
   - Check: Continue returns to Career with the next round selected.
2. **Tier D — NEON CITY CLUB** (Sprint, Neon night 5 laps; Feature, Neon night 7 laps)
   - Check: after the second title, Tier C unlocks and the tier rail shows it.
3. **Buy VESPER GT**, then **Tier C — REGIONAL CIRCUIT SERIES**
   (Feature: Mountain day 7, Neon night 8, Coastal day 9).
   - Check: garage blocks the purchase below Level 2, with the reason shown.
4. **Tier C — REGIONAL SUMMER TOUR** (Feature: Tropical sunset 7, Desert day 9, Mountain rain 8).
   - Check: wet race shows rain and lap times are slower. Round 3 lap target is still reachable.
5. **Buy VORTEX FW and KESTREL ENDURO.**
6. **Tier B — NATIONAL GT CUP** (Feature: Coastal 9, Neon 10, Mountain sunset 11).
   - Check: Round 3 class objective ("complete the race in a GT car") pays once.
   - Win at least two rounds: this unlocks the Talon GT requirement.
7. **Tier B — OPEN WHEEL** (Sprint: Mountain 5; Feature: Coastal 9, Neon 10).
   - Win at least one round: this unlocks the Apex FW requirement.
8. **Tier B — ENDURANCE 300** (Endurance: Tropical 15, Desert sunset 16, Coastal sunset 17).
   - Check: after it ends, "Complete 3 Endurance rounds" is met and Talon R is buyable.
9. **Buy TALON GT, APEX FW, TALON R.** If the credits are short, replay the best-paying completed round (50%).
10. **Tier A — GT MASTERS** (Feature: Mountain sunset 12, Coastal rain 13, Neon night 15).
11. **Tier A — ENDURANCE CLASSIC** (Endurance: Tropical sunset 18, Desert night 19, Mountain 20).
12. **Tier A — OPEN WHEEL CUP** (Sprint: Coastal 5; Feature: Mountain 12, Tropical sunset 14).
    - Check: after any Tier A title, Tier S unlocks.
13. **Tier S — OPEN WHEEL GRAND PRIX** first (Sprint: Mountain 5; Feature: Coastal sunset 16, Tropical 20). Win it: APEX GP unlocks.
14. **Tier S — 24H ENDURANCE WORLD FINAL** (Endurance: Tropical night 20, Desert sunset 22, Neon night 25). Win it: Sovereign 24 unlocks.
15. **Buy AURELIA RS** when it is affordable, then **Tier S — GT WORLD CHAMPIONSHIP** (Feature: Coastal 15, Neon night rain 18, Mountain sunset 20). Win it: Sovereign S unlocks.
16. **End-game:** buy the S cars with credits from titles and replays.
17. **Persistence checks after steps 4, 9, 12, 15:**
    - Reload the page: Career reopens at the same championship/round (URL `?career=1`).
    - Close the tab, open the game again: credits, level, calendar, standings, objectives, owned cars and upgrades are unchanged.
    - Start a Time Trial: its records and ghost are separate from Career.

## 5. Failure points to watch

| Risk | What to look for | Expected after the fix |
|---|---|---|
| Driver level gate | After a last-place-only Tier D run, level is 1 and the cheapest Tier C car is locked ("Reach Driver Level 2"). | XP is 942 after two last-place D titles. One replay (or a few Endless laps) reaches Level 2 (1,000 XP). Not a dead end, but it is a stop. |
| Win-gated cars | A player who always finishes P2/P3 cannot buy Talon GT or Apex FW. | Those cars stay locked until the player wins 2 National GT Cup rounds or 1 National Open Wheel round. The rest of the career is still completable (11/13 titles). |
| Cash before S GT | After Tier A, a winning player has 34,467 CR and the Aurelia costs 48,000. | Run S Open Wheel and S Endurance first. Do not try S GT first. |
| Replay grind | P4/P5 players who miss optional objectives run short of credits at Tier A. | Model: 1–5 replays for a P3 player, about 19–26 replays for a P4/P5 player over the whole career. Flag if it feels longer. |
| Car requirement text | Entry must say the exact car class and tier, for example "GT car · Tier B or higher". | Entry is blocked with a clear reason; no eligible car is shown in the list. |
| S car titles | S cars unlock only on a title win, not on finishing the tier. | Winning the S title in the right discipline unlocks the matching S car in the Garage. |
| Results edge cases | Lap target, clean race, rival beaten, class objective each pay once. | Replay shows "EARNED" for earned objectives and pays 50% race credits. |
| Save corruption | Bad saved values must not grant progress. | Tier and unlocks are recomputed from stored results; tampered results are dropped. |

## 6. Sign-off sheet

| Check | Result | Notes |
|---|---|---|
| Tier D → C unlock and VESPER GT purchase | | |
| Tier C → B unlock and three B cars | | |
| Tier B → A unlock and level/win gates | | |
| Tier A → S unlock | | |
| S titles unlock S cars | | |
| Full reload + close/reopen persistence | | |
| Final credits within ±15% of the model (120,270 CR) | | |
| No crash, soft-lock, or negative credits | | |
