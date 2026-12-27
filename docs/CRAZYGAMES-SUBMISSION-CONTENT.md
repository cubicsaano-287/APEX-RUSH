# APEX RUSH — CrazyGames Submission Content

Ready-to-use portal text for **CrazyGames Basic Launch**, build `v1.0.0-alpha`
(CrazyGames build: `npm run build:cg` → `dist-cg/`).

Date: 26 December 2026. All text below describes only features that exist in
the current game. Do not add claims that are not verified. Items that the
developer must still supply (covers, videos, category, tags, developer
profile) are listed at the end.

---

## 1. Portal fields

### Game title

```
APEX RUSH
```

### Short description (one or two sentences)

```
Build a racing career in your browser: win Career rounds, unlock and upgrade 11 cars, set Time Trial records and race 5 circuits in day, sunset, night and rain.
```

Shorter alternative (if the portal limit is tight):

```
Arcade racing career in your browser: 11 cars, 5 circuits, Career, Endless Drive and Time Trial.
```

### Full description

```
APEX RUSH is a 3D browser racing game about building a driver from local club events to the world championship.

Start with the Kestrel 07 and earn credits and XP in Career Mode. Work through five tiers (Local, Regional, National, European and World), 13 championships and 37 rounds. Win championships to unlock new tiers, buy faster cars and upgrade them. Every class has its own rules, from GT and endurance racing to open-wheel series.

Choose how you want to race:
- Career: win rounds and championships, earn credits and XP, and unlock new cars and events.
- Endless Drive: free laps on any circuit against AI rivals, with four difficulty levels, day/sunset/night starts and clear or wet weather.
- Time Trial: race the clock, save your best laps and challenge your own ghost or a saved rival ghost.

The garage holds 11 cars across GT, endurance and open-wheel classes, with paint colours, wheel finishes and performance upgrades. Five circuits (Coastal Highway, Neon City, Desert Run, Mountain Pass and Tropical Circuit) each have their own layout, scenery and atmosphere. Weather and time of day change both the look of the track and how the car grips.

Drive with the keyboard on desktop or with on-screen touch buttons on phones and tablets. This is an alpha version: the game is playable from start to finish, and feedback is welcome.
```

### Game instructions (how to play)

```
1. Choose PLAY on the main menu, then pick a mode: Career, Endless Drive or Time Trial.
2. Wait for the GO signal, then accelerate and follow the racing line. The HUD shows your lap, time, position, speed and nitrous.
3. Use the handbrake to drift through tight corners and the nitro boost on straights. Press C to change the camera and R to reset your car to the track.
4. Pause at any time with P or Escape (or the on-screen PAUSE button on touch devices).
5. In Career Mode, finish rounds to earn credits and XP. Use them in the Garage to buy new cars and upgrade your current one.
6. In Time Trial, set your best lap to save a personal record and a ghost that you can race against later. Online rankings are not available in this version; local records and ghosts still work.
```

### Keyboard controls (desktop)

```
Throttle: W or Up Arrow
Brake / reverse: S or Down Arrow
Steer left: A or Left Arrow
Steer right: D or Right Arrow
Handbrake / drift: Space
Nitro: Shift
Change camera: C
Reset car to track: R
Pause / resume: P or Escape
Menus: arrow keys, Enter to select, Escape to go back, or use the mouse
```

Keyboard layout can be set to BOTH, WASD or ARROWS in Settings → Controls.

### Mobile controls (touch)

```
GAS: accelerate
BRAKE: brake or reverse
Left / Right arrows: steer
NITRO: nitro boost
DRIFT: handbrake
PAUSE: pause or resume
CAM: change camera
RESET: reset the car to the track
```

Touch controls are for touch-first devices (coarse pointer, no hover). On a
desktop or laptop with a mouse, the keyboard controls are shown instead. Play
in landscape for the best view.

### Category and suggested tags

These are suggestions only; the developer selects from the options that
CrazyGames offers in the portal.

- **Category:** Racing / Driving (3D racing).
- **Suggested tags/themes:** racing, cars, driving, 3D, career, upgrades,
  time trial, motorsport. Use only tags that exist in the portal list.
- **Input:** keyboard and touch; mouse for menus.
- **Multiplayer:** none (single player against AI and ghosts).
- **Language:** English.
- **Age guidance:** suitable for ages 12+ (closed-circuit motor racing, no
  violence, no gambling, no purchases, no chat).

### Public alpha wording

Use this wording in the description or a note field so the alpha status is
clear and accurate:

```
APEX RUSH is in public alpha (v1.0.0-alpha). All three modes are playable: Career, Endless Drive and Time Trial. The game is still in development, so handling, balance, content and interface details may change. Please report bugs and share feedback.
```

Do not describe the game as a finished release. Do not promise online
leaderboards, cloud saves, accounts, multiplayer or additional content in
this version: online rankings are not available in the CrazyGames build.

### Developer and contact information

The developer completes the Developer Portal profile and support contact
directly. No support email or legal entity is written here because none is
confirmed in the repository.

---

## 2. Hosting choice for the submission

Two valid routes exist. Pick one and do not mix them:

| Route | Package / URL | Notes |
| --- | --- | --- |
| **Upload the CrazyGames build (recommended)** | `dist-cg/` (built with `npm run build:cg`) | Relative paths only (`./assets/...`, `./models/...`), no `/api` calls, no online panels traffic, no unused source models. 36 files, 22.97 MB. Serve from a subfolder; verified under `/crazygames/apex-rush/`. |
| External iframe (live site) | `https://apex-rush.freebuff.site` | The live site is the public alpha build with its own online API and absolute paths. It works in an iframe, but CrazyGames QA measures its time to gameplay, and it still sends the game's 11 models before a race. Use the uploaded `dist-cg/` build for the Basic Launch submission. |

Do not upload `dist/` (the public site build) to CrazyGames: it uses
root-absolute paths and calls `/api`.

---

## 3. Features that are accurate to state

- 3D racing in the browser (Three.js rendering, Rapier physics).
- Three modes: Career, Endless Drive, Time Trial.
- Career: 5 tiers, 13 championships, 37 rounds, credits and XP, tier and car
  unlocks, podium/lap/clean-race/rival/class bonus objectives.
- Endless Drive: 4 AI difficulty levels, 5 circuits, start time
  (auto/day/sunset/night), weather (clear/rain), 3 camera modes.
- Time Trial: lap timing, best and last lap, personal best records, saved
  ghost replay, rival ghost on the circuit, local records. Online rankings
  and global ghosts are **not** available in the CrazyGames build (the screen
  shows an offline notice; cached local data still works).
- Garage: 11 cars (GT, endurance, open-wheel), 6 paint colours, 5 wheel
  finishes, performance upgrades.
- 5 circuits with their own layout and scenery; weather and time of day
  change lighting, grip and visuals.
- Nitro boost, handbrake drift, reset to track, camera change.
- Keyboard controls, configurable key layout (both/WASD/arrows), touch
  controls, sound and volume options, effects quality setting.
- Progress saved in the browser (`localStorage`); no account, no purchases,
  no ads, no external links, no external logins.

## 4. Claims to avoid

- Do not claim online leaderboards, global ghosts, seasonal rewards or
  cross-device saves in the CrazyGames build.
- Do not claim a CrazyGames SDK integration, CrazyGames login, cloud saves or
  ads. None are present.
- Do not claim 144 Hz testing, Firefox/Safari testing or real-phone testing.
  These are not verified.
- Do not use a different game title, version number or publisher name.

---

## 5. Required promotional assets

CrazyGames requires these at submission. **The 3 covers are ready and stored
in `marketing/crazygames/` (see section 5.1). The 2 preview videos are not
made yet.** Do not submit screenshots as covers and do not use placeholder or
unrelated artwork. The 15 in-game screenshots in `docs/screenshots/` (and
`screenshots/`) are real 1920×1080 captures and can be used as source
material.

### 5.1 Covers (3 images)

Source reference: https://docs.crazygames.com/requirements/game-covers/
(re-check the page before making the final files; CrazyGames can update the
format rules).

| File (suggested name) | Size | Format | Notes |
| --- | --- | --- | --- |
| `apex-rush-cover-1920x1080.png` (or `.jpg`) | **1920 × 1080** (16:9) | PNG or JPG, sRGB | Main landscape cover / thumbnail |
| `apex-rush-cover-800x1200.png` (or `.jpg`) | **800 × 1200** (2:3) | PNG or JPG, sRGB | Portrait cover |
| `apex-rush-cover-800x800.png` (or `.jpg`) | **800 × 800** (1:1) | PNG or JPG, sRGB | Square cover |

Content rules:

- Show the game itself: in-game car, circuit and APEX RUSH look (dark
  showroom/UI palette, orange accent `#ff8a2a`, white display text).
- Use the title **APEX RUSH** as the only text; large, readable in a small
  thumbnail. No other text, badges, age labels, borders or frames.
- One strong focal car and a clear focal point per cover. Keep the title and
  the car inside the central safe area because covers are cropped to
  different aspect ratios on the portal.
- All three covers must look like one set (same car, lighting style and
  title treatment). Use the in-game assets or real gameplay captures, not
  stock images or art that does not match the game.
- Do not show content that is not in the game (no real brands, no traffic
  that does not exist, no fake features).

Suggested source material in the repository: `docs/screenshots/main-menu.png`,
`garage.png`, `gameplay.png`, `weather-lighting.png`, `career.png`; the
showroom car is the Kestrel 07 (or a higher-tier car from the garage).

**Status: all 3 covers are ready (uncommitted, for review).**

- Final files: `marketing/crazygames/apex-rush-cover-1920x1080.png` (2.07 MB),
  `marketing/crazygames/apex-rush-cover-800x1200.png` (0.97 MB),
  `marketing/crazygames/apex-rush-cover-800x800.png` (0.77 MB). All are
  8-bit RGB PNG (sRGB, no alpha).
- Editable source: `marketing/crazygames/source/` — `cover.css`, one HTML
  file per size, and the 3 cropped source images.
- The 3 covers use one real capture, `docs/screenshots/ai-racing.png`
  (green Kestrel 07 hero car, AI pack, kerbs, grandstand). Crops: landscape
  1280×760, portrait 600×900, square 740×740. The HUD and hint bar are
  cropped out. The title uses the menu wordmark style (italic bold Bahnschrift,
  white `APEX`, orange gradient `RUSH`, 3 skewed accent bars). `APEX RUSH` is
  the only added text.
- Both folders are outside `public/` and `dist-cg/`, so they are not in the
  game package. `dist-cg/` was not changed.
- Made with FFmpeg (crops) and headless Chrome (title and shading). Checked:
  files are 1920×1080, 800×1200 and 800×800, and the title is readable at
  200–240 px thumbnail width. Not checked: the CrazyGames portal page (re-check
  before upload) and the portal upload itself.

### 5.2 Preview videos (2 videos)

Source reference: https://docs.crazygames.com/requirements/game-covers/
(re-check before export).

| File (suggested name) | Size | Length | Notes |
| --- | --- | --- | --- |
| `apex-rush-preview-landscape.mp4` | 1920 × 1080 (16:9 landscape), 30 or 60 fps, H.264 MP4, no audio track | **15–20 s** | Main gameplay preview |
| `apex-rush-preview-portrait.mp4` | 1080 × 1620 (2:3 portrait), 30 or 60 fps, H.264 MP4, no audio track | **15–20 s** | Portrait preview for mobile placements |

Rules:

- **No sound** (no music, no engine audio, no voice). Export without an
  audio track.
- **No black or logo intro.** The first frame must be the cover frame
  (the same key art as the main cover) and the video must start playing
  in-game action immediately after it.
- **No mouse cursor**, no browser UI, no recording watermarks, no debug or
  developer overlays, no console text.
- Record real gameplay from the current build, not mock-ups or invented
  footage. Use the CrazyGames build (`dist-cg/`), because that is the build
  that will be live.
- Show the game's range quickly: a car on track at speed (gameplay.png
  style), a drift or nitro moment, a weather/night scene, the garage or
  Career screen, and the APEX RUSH title. Keep one clip per 2–4 seconds.
- Both videos follow the same rules; the portrait cut must be re-framed, not
  a rotated or letterboxed copy.
- Suggested order (15–20 s): cover frame (0.5 s) → race start / GO →
  gameplay with steering and nitro → drift or wet/night racing → Time Trial
  or Career screen → garage car → end on the cover frame or a clean race
  shot. Avoid showing the Leaderboards screen, because online rankings are
  not available in this build.

An optional longer trailer is not required for Basic Launch.

### 5.3 Existing real screenshots (15, 1920×1080, in `docs/screenshots/`)

`ai-racing.png`, `career.png`, `coastal-highway.png`, `desert-run.png`,
`gameplay.png`, `garage.png`, `main-menu.png`, `mountain-pass.png`,
`neon-city.png`, `time-trial.png`, `tropical-circuit.png`,
`vehicle-customisation.png`, `vehicle-selection.png`,
`vehicle-upgrades.png`, `weather-lighting.png`.

These can support the game page and provide source frames for covers and
videos. They are not a substitute for the three covers or two videos.

### 5.4 Asset production checklist

- [x] Main cover 1920×1080 (title + car, safe area, no extra text) —
      `marketing/crazygames/apex-rush-cover-1920x1080.png`
- [x] Portrait cover 800×1200 (same set) —
      `marketing/crazygames/apex-rush-cover-800x1200.png`
- [x] Square cover 800×800 (same set) —
      `marketing/crazygames/apex-rush-cover-800x800.png`
      (editable covers source: `marketing/crazygames/source/`)
- [ ] Landscape preview 1920×1080, 15–20 s, H.264 MP4, no audio, no cursor,
      no logo intro, starts on cover frame
- [ ] Portrait preview 1080×1620 (2:3), 15–20 s, same rules
- [ ] Check each file at its final pixel size and as a small thumbnail
- [ ] Confirm every frame shows only real in-game content
- [ ] Upload to the CrazyGames portal; keep the editable source files outside
      the game package

---

## 6. Model credit wording (for credits / description)

The game uses 11 GLB car models. `f3.glb` / `vortex-fw.glb` come from
"Formula Racer" by vinish.dev under **CC BY 4.0**; the attribution is in
`public/models/formula/CREDITS.txt`, which is included in the package at
`models/formula/CREDITS.txt`. Keep this credit in the submission materials if
the portal has a credits field. The rights to the other supplied models must
be confirmed by the project owner before submission (see the compliance
report, finding B4).

---

## 7. Still required from the developer before submission

1. Review and upload the 3 covers (ready in `marketing/crazygames/`), and
   create and upload the 2 preview videos (section 5).
2. Confirm in writing the right to use the supplied car models on CrazyGames
   (B4) and keep the CC BY 4.0 credit.
3. Select the category and tags and complete the Developer Portal profile.
4. Upload `dist-cg/` (or its zip) and run the CrazyGames Preview tool; check
   load size/time, iframe, fullscreen and touch there.
5. Do the manual device checks in
   `docs/CRAZYGAMES-COMPLIANCE-REMEDIATION-REPORT.md` section 7.
