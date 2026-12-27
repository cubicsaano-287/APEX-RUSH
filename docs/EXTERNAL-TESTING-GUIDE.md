# APEX RUSH — External Tester Guide

**Game:** APEX RUSH v1.0.0-alpha (Public Alpha)
**Where to play:** https://apex-rush.freebuff.site
**Time needed:** about 30 to 45 minutes for the core activities. More is welcome.

Thank you for helping test APEX RUSH. This guide gives you a small, manageable
set of activities. **You do not need to finish the game or complete the whole
Career.** Short, honest feedback from your first hour is the most useful thing
you can give us.

APEX RUSH is in **public alpha**. You may see bugs, rough edges, balance
problems and unfinished areas. This is expected at this stage. Please tell us
what you find using the
[Feedback Template](EXTERNAL-TESTING-FEEDBACK.md) or the
[GitHub Issues page](https://github.com/cubicsaano-287/APEX-RUSH/issues).

---

## 1. Before you start

- **Link:** open https://apex-rush.freebuff.site in a modern browser.
- **Recommended:** desktop Chrome or Edge with a keyboard, or a touch phone
  (portrait or landscape).
- **Needed:** a browser with WebGL 2, a mouse or touch screen, and a keyboard
  for desktop play. Sound is optional.
- **No account is needed.** APEX RUSH creates a guest identity in this browser.
  Your save, records and guest identity are stored in this browser only.
  Clearing site data, using a private window or switching devices loses them.
- **Online boards show your driver name.** The default name is `DRIVER 07`.
  Do not use your real name or personal details in the driver name.
- **Your first load may take a few seconds.** A loading screen shows
  `LOADING SHOWROOM…`. On a slow connection the other car models finish
  loading in the background. A race waits for them, with the
  `LOADING CIRCUIT` screen.
- **Use a normal window if you want to test first-visit loading.** A reload
  tests repeat visits; a private window tests a fresh first visit.

If you have a real phone, please use it for one short session. Real phones,
iPhone/Safari and Firefox are not yet verified, so phone results are extra
valuable.

---

## 2. Core test set (about 30 to 45 minutes)

Do these in order if you can. You can stop at any time and still send
feedback.

### A. First impressions and menu (about 5 minutes)

1. Open https://apex-rush.freebuff.site. Note how long it takes to show the
   menu.
2. Look at the main menu: wordmark, `V1.0.0-ALPHA` label, driver chip, sound
   button, subtitle, and the six menu items.
3. Move with the arrow keys or mouse. Open **PLAY**, **GARAGE**, **PROFILE**,
   **STATISTICS**, **LEADERBOARDS** and **SETTINGS**. Go back to the main
   menu.
4. In **SETTINGS**, check the sections (Graphics, Audio, Controls, Camera,
   Driving). Change one setting (for example the sound on/off or a start
   weather option), reload the page and check that it is kept.

**Note:** Does the menu make sense on first sight? Is anything hard to find
or hard to read?

### B. Controls and Endless Drive (about 10 minutes)

1. Read the on-screen hints. The default keyboard layout is:
   - `W` or `↑` throttle; `S` or `↓` brake / reverse
   - `A` / `←` and `D` / `→` steer
   - `Space` handbrake / drift; `Shift` nitro
   - `C` camera; `R` reset car to track; `Esc` pause
2. Go to **PLAY → ENDLESS DRIVE**. Keep the default options for your first
   try. Start the race and wait for the countdown.
3. Drive for a few laps. Try throttle, braking, steering, handbrake, nitro,
   camera change, reset and pause/resume.
4. If you are on a phone, use the touch buttons: `GAS`, `BRAKE`, `◀`, `▶`,
   `NITRO`, `DRIFT`, `PAUSE`, `CAM`, `RESET`. Try portrait and landscape.

**Note:** Does the car go where you expect? Is steering, braking or the
camera difficult? Do any controls feel missing or hard to press? (Do not
worry about post-race menus here; the pause panel has RESUME and EXIT TO
MENU.)

### C. Time Trial (about 5 minutes)

1. Go to **PLAY → TIME TRIAL**.
2. Pick a circuit and a car (the starter `KESTREL 07` is fine). Start a
   session and drive at least one valid lap.
3. Check the lap time, best time, last time and sector times on screen.
4. Finish or pause, then check your personal best is saved. Reload the page
   and open Time Trial again to see if it is still there.
5. Open **LEADERBOARDS** from the main menu and look at the boards.

**Note:** Are the times and results easy to understand? Are the leaderboards
clear? (Online boards may be empty or have few entries.)

### D. Vehicle selection, garage and upgrades (about 5 minutes)

1. Open **GARAGE**. Look through the car list and filters
   (ALL, OWNED, AVAILABLE, LOCKED).
2. Click another car to preview it. Wait briefly if
   `LOADING VEHICLE MODEL…` appears.
3. Open **DETAILS**, **UPGRADES** and **CUSTOMISE** for your owned car
   (`KESTREL 07`). Change the paint or wheels if the car is owned. Buy one
   affordable upgrade if you have credits.
4. Check the stat sheet (top speed, acceleration, handling, braking, nitro).

**Note:** Is it clear how to select, buy or upgrade a car? Are the prices and
requirements understandable? Do you need to buy every car? No.

### E. Career first steps (about 10 to 15 minutes)

1. Go to **PLAY → CAREER**. On a fresh save you start at **Tier D** with
   **12,500 CR** and the `KESTREL 07`.
2. Read the Tier D championship cards and rounds. Note the lock on later
   tiers and later rounds.
3. Enter the first round (`ENTER RACE` in the round card, or the bottom bar
   on narrow screens). Finish the race. Short D-tier rounds are 5 to 7 laps.
4. Read the results screen: position, points, credits, XP, objectives and
   standings. Choose **CONTINUE** to go back to Career.
5. Check that the next round is now open and that your credits and level
   changed.
6. Reload the page: Career should reopen at the same place with your progress
   kept.

**Note:** Is it clear what to do next? Are results, rewards and unlocks
explained well? Stop here if you like. **Finishing the full Career is not
part of this test** (a full Career takes several hours by design).

### F. Mobile check (optional, about 5 to 10 minutes)

Use a real phone if you have one (Android or iPhone), or the browser's device
mode on a desktop.

1. Open the site and check the menu fits the screen.
2. Open **PLAY → CAREER** and check `ENTER RACE` is visible without
   scrolling.
3. Start **ENDLESS DRIVE**, drive with touch controls, pause and resume, and
   rotate the phone while racing if you can.
4. Note the load time on mobile data or Wi-Fi.

---

## 3. Where to look while you play

Use these prompts as a checklist. You do not need to answer every line; write
what stood out.

### First impressions and loading
- Time from opening the link to the visible menu, and from starting a race
  to the countdown.
- Any blank screen, long wait, or missing car in the showroom.

### Menu navigation
- Are the six main items clear? Is the version label visible?
- Keyboard and mouse navigation, back buttons, settings saved after reload.

### Career progression and championships
- Are the tier, championship and round cards clear?
- Are lock reasons (tier, earlier round, driver level, cost, required win or
  series) easy to understand?
- Do results, rewards, objectives and standings make sense?
- Does the game tell you what to do after a race or a championship?

### Driving and handling
- Steering, braking, acceleration, drift, nitro and reset feel.
- Camera modes (Chase, Far Chase, Hood) and the field of view setting.
- Wet weather (`Rain`) and night races: is the road readable?

### AI opponents and difficulty
- Do rivals behave like racers? Any very slow cars, odd traffic, or cars
  driving the wrong way?
- In **Endless Drive**, try one lower and one higher AI difficulty
  (Beginner vs Hard, for example). Is the difference clear?
- Career sets its own rival strength per championship.

### Vehicle selection, garage and upgrades
- Is the showroom preview correct for each car? Any model that looks broken,
  missing or slow to appear?
- Paint, wheels and upgrade screens: clear descriptions and costs?
- Does the upgrade change the car's stats and feel?

### Time Trial
- Lap timing, sector times, best/last, ghost, personal best saved after
  reload, online leaderboards.

### Endless Drive
- Choosing circuit, time of day, weather and AI difficulty.
- Long drives: pause, resume, exit to menu, reset, nitro.

### Tracks and environments
- Try at least **two different circuits** if you can
  (Coastal Highway, Neon City, Desert Run, Mountain Pass, Tropical Circuit).
- Check track edges, barriers, corners and if you get stuck or lost.

### Desktop and mobile controls
- Keyboard layout in **Settings → Controls** (`BOTH`, `WASD`, `ARROWS`).
- Touch buttons reachable and working, portrait and landscape.
- Pause panel fits the screen on a phone.

### Performance and audio
- Smoothness on your device (stutter, low frame rate, freezing).
- Phone heat, battery use or browser tab reloads, if you use a phone.
- Can you hear engine, road/ambience and menu sounds? Are volumes balanced?
  Do sound settings work? (Audible sound has not yet been verified on real
  devices.)

---

## 4. Known issues: you do not need to report these again

These are already known. Report them only if they are much worse than
described, or happen on your device in a different way.

- Career is long in total (about 4.5 to 5.3 hours to finish all 37 rounds).
- Buying all 11 cars costs more than one Career pass pays.
- AI rivals sometimes have one very slow lap, and traffic changes often on
  Neon City and Tropical Circuit. The Hard to Expert gap is small on Desert
  Run.
- In rain, the AI difficulty gaps are smaller.
- Finished AI rivals keep driving until you finish.
- The first open of Career or Time Trial loads a small extra script. On a
  slow connection the screen appears a moment after the click.
- A race waits for car models that are still loading. On a very slow
  connection the `LOADING CIRCUIT` screen stays longer.
- The online identity is a guest ID kept in your browser. There is no sign-in,
  name uniqueness, or separation of upgraded cars and wet laps on boards.
- Seasonal points and rewards are not built yet.
- `/favicon.ico` returns the page instead of an icon file. The tab icon
  itself works.
- Firefox, Safari/iOS and real phones are not yet verified.

The full list is in [Known Issues and Limitations](release/KNOWN-ISSUES.md).

---

## 5. How to send feedback

- Use the [External Testing Feedback Template](EXTERNAL-TESTING-FEEDBACK.md),
  or open a GitHub Issue at
  https://github.com/cubicsaano-287/APEX-RUSH/issues.
- One bug or issue per report is ideal, but a short overall summary is also
  welcome.
- Include your device, browser, what you did, what you expected and what
  happened. Screenshots or a short video help a lot.
- Do not include personal information. Check screenshots for your driver name
  before you share them.

Thank you for testing APEX RUSH.
