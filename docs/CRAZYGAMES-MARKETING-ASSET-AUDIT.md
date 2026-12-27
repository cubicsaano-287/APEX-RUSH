# APEX RUSH — CrazyGames Marketing Asset Audit

Date: 27 December 2026
Scope: inventory and quality assessment of all existing marketing material for the
CrazyGames Basic Launch submission, plus a practical editing plan.
This is an **audit only**. No asset, game file or build was changed, moved or deleted.
No commit, push or deployment was made.

Sources used:

- Repository files measured with `ffprobe` / `stat` on 27 December 2026.
- CrazyGames official requirements, checked on 27 December 2026:
  <https://docs.crazygames.com/requirements/game-covers/>
- Submission text and status: `docs/CRAZYGAMES-SUBMISSION-CONTENT.md`.
- Capture pipeline notes: `marketing/crazygames/source/video/README.md`,
  `marketing/crazygames/source/video-raw/README.md`.
- Model integration history: `docs/MODEL-INTEGRATION-REPORT.md`, `docs/GT-LIVERY-REPORT.md`.

Definitions used in this audit:

- **Real gameplay capture**: a frame produced by the game engine from the current build.
  No element was painted or added afterwards.
- **Rendered artwork**: real in-game capture with design work added (crop, title, shading).
- **Generated imagery / mock-up**: image or footage made outside the game, or edited to show
  something the game does not render. **None were found in the marketing folders.**

---

## 1. Asset inventory

### 1.1 Summary

| Group | Files | Total size | Real gameplay? |
| --- | --- | --- | --- |
| Promotional artwork (covers) | 3 PNG | 3.81 MB | Rendered artwork from a real capture |
| Gameplay video footage — finished previews | 2 MP4 | 61.5 MB | Real gameplay capture, edited |
| Gameplay video footage — raw clips | 10 MP4 + 2 JPG sheets | 366.5 MB + 0.8 MB | Real gameplay capture, ungraded |
| Gameplay screenshots (current set) | 15 PNG | 22.89 MB | Real gameplay capture with in-game HUD/UI |
| Gameplay screenshots (older set) | 15 PNG | 23.73 MB | Real gameplay capture, older build |
| Vehicle renders / car review galleries | 231 JPG | 25.15 MB | Real in-game captures (garage and race) |
| Logos and branding | 4 SVG (2 game files, 2 dev leftovers) + CSS wordmark | < 40 KB | Branding assets (not captures) |
| Other marketing material | 19 source/script files, 1 doc | < 90 KB | N/A |

All marketing files are outside the game package (`public/`, `dist-cg/`). `dist-cg/` was
not changed by any marketing work.

### 1.2 Promotional artwork — CrazyGames covers

Location: `marketing/crazygames/`

| File | Format | Size (px) | File size | Purpose | Real gameplay? | Text / logo / overlay |
| --- | --- | --- | --- | --- | --- | --- |
| `apex-rush-cover-1920x1080.png` | PNG, 8-bit RGB, no alpha | 1920 × 1080 | 2.07 MB | Main landscape cover / thumbnail | Rendered artwork: crop of real capture `docs/screenshots/ai-racing.png` + title | Added: "APEX RUSH" wordmark only. In-scene: game track banners (APEX RUSH, KESTREL TYRES, VANTA, NORTHLINE, HELIX OIL, VOLT, MOTEO, BRUME) |
| `apex-rush-cover-800x1200.png` | PNG, 8-bit RGB, no alpha | 800 × 1200 | 0.97 MB | Portrait cover | Same capture, separate 600 × 900 crop + title | Same as above |
| `apex-rush-cover-800x800.png` | PNG, 8-bit RGB, no alpha | 800 × 800 | 0.77 MB | Square cover | Same capture, 740 × 740 crop + title | Same as above |

Content: Kestrel 07 (green, hero car, seen from the chase view) with a pack of GT rivals
on the Coastal Highway sweeper; kerbs, grandstand and pit building. HUD and hint bar are
cropped out. The three files form one consistent set: same car, scene, lighting and title
treatment (italic condensed white APEX, orange gradient RUSH, three skewed accent bars).

### 1.3 Gameplay video footage

#### Finished preview videos

Location: `marketing/crazygames/`

| File | Format | Size (px) | FPS | Duration | File size | Bitrate | Purpose | Real gameplay? | Overlays |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `apex-rush-preview-landscape.mp4` | MP4, H.264 High, yuv420p (tv/bt709), faststart, 1 video stream | 1920 × 1080 (16:9) | 30 | 18.03 s | 39.00 MB | 17.3 Mbps | Landscape CrazyGames preview | Real capture from `dist-cg/`, edited | In-game HUD, countdown 3-2-1-GO, "APEX RUSH" world banner, garage UI. Cover title frame at start and end (title is part of the cover). No cursor, no browser UI, no watermark |
| `apex-rush-preview-portrait.mp4` | MP4, H.264 High, yuv420p (tv/bt709), faststart, 1 video stream | 1080 × 1620 (2:3) | 30 | 18.13 s | 22.54 MB | 9.9 Mbps | Portrait CrazyGames preview | Real capture; rendered natively by the game in its portrait layout | Same as above |

No audio track in either file (verified: 0 audio streams).

Scene breakdown of both cuts (from the capture manifests and frame checks):

| Time | Content |
| --- | --- |
| 0.0–0.7 s | Cover frame |
| 0.7–9.2 s | Endless Drive, Coastal Highway, day, chase camera: countdown, GO, AI pack, start gantry, nitro |
| 9.2–14.6 s | Time Trial, Neon City, night + rain, chase camera: GO, wet neon street, nitro |
| 14.6–17.4 s | Garage screen: Kestrel 07 on the showroom turntable |
| 17.4–end | Cover frame |

The last frame of the landscape cut is identical to the landscape cover. Landscape scenes
were captured at about 40 fps and resampled to 30 fps, so some frames repeat.

#### Raw cinematic clips (sample set for the new edit)

Location: `marketing/crazygames/raw-clips/`

All: MP4, H.264 High, yuv420p (tv/bt709), faststart, 1920 × 1080, **60 fps CFR**, one video
stream, **no audio**, no HUD, no countdown text, no cursor. CRF 13, 34.5–94.8 Mbps.
Each clip is a separate fresh run of `dist-cg/`; the hero car is the Kestrel 07 and the
rivals are GT-class cars. `rt` = in-race time in seconds.

| File | Duration | Frames | File size | Venue | Camera | Content (rt, speed) |
| --- | --- | --- | --- | --- | --- | --- |
| `01_grid_orbit.mp4` | 5.50 s | 330 | 53.29 MB | Coastal, day | Orbit around the grid car | countdown → rt 3.62, 0 → 96 km/h: grid, launch, pack pulls away |
| `02_launch_chase_low.mp4` | 6.00 s | 360 | 36.84 MB | Coastal, day | Low close chase | countdown → rt 4.37, 0 → 108 km/h: launch, nitro, gantry |
| `03_straight_heli.mp4` | 6.50 s | 390 | 77.02 MB | Coastal, day | Drone / heli | rt 4.38 → 10.88, 108 → 169 → 145 km/h: pack, nitro, braking into the sweeper |
| `04_side_dolly_nitro.mp4` | 4.00 s | 240 | 40.83 MB | Coastal, day | Side camera car, front to rear | rt 2.58 → 6.57, 65 → 157 km/h: nitro burst |
| `05_trackside_tele_apex.mp4` | 3.33 s | 200 | 24.07 MB | Coastal, day | Trackside telephoto (22°), pan | rt 7.22 → 10.55, 162 → 169 → 146 km/h: pack arrives, 07 + purple rival fill frame at apex |
| `06_trackside_low_pass.mp4` | 2.00 s | 120 | 11.97 MB | Coastal, day | Ground-level trackside | rt 8.07 → 10.05, 166 → 169 → 147 km/h: 07 and purple rival pass the lens |
| `07_front_trackback.mp4` | 5.50 s | 330 | 52.23 MB | Coastal, day | Camera car ahead, backing up | rt 7.07 → 12.55, 161 → 149 → 152 km/h: 07 charging at the lens through the sweeper |
| `08_rear_wheel_low.mp4` | 4.00 s | 240 | 33.45 MB | Coastal, day | Low rear 3/4 rolling shot | rt 2.55 → 6.55, 64 → 156 km/h: rear, nitro flames, gantry |
| `09_neon_chase_rain.mp4` | 4.17 s | 250 | 18.83 MB | Neon City, night, rain | Low close chase | rt 3.72 → 7.87, 86 → 129 km/h: wet neon street, nitro, pack; last ~0.3 s is a close pack contact |
| `10_neon_heli.mp4` | 4.17 s | 250 | 18.00 MB | Neon City, night, rain | Drone / heli, top-down | rt 3.72 → 7.87: rain, neon, pack, 07 through the kerbs |

Total: 45.2 s, 366.51 MB. Review sheets (not footage):
`contact-sheet-1.jpg`, `contact-sheet-2.jpg` — JPEG, 1920 × 1080, 0.40 MB + 0.39 MB.

### 1.4 Gameplay screenshots

#### Current set — `docs/screenshots/` (used by README)

All: PNG, 1920 × 1080, 8-bit RGB. Real captures from the current build, full in-game HUD
and menu UI visible (lap/time panels, minimap, speedo, nitro bar, hint bar; menu panels on
screens). No added text, watermark or logo overlay (only the game's own UI).

| File | Size | Content |
| --- | --- | --- |
| `main-menu.png` | 1.02 MB | Main menu (APEX RUSH title, PLAY / GARAGE / …) with Kestrel 07 |
| `gameplay.png` | 1.44 MB | Race, neon/dusk track, chase camera, pack |
| `ai-racing.png` | 2.41 MB | Coastal day race, Kestrel 07 + AI pack, grandstand (cover source) |
| `time-trial.png` | 1.64 MB | Time Trial gameplay |
| `garage.png` | 1.11 MB | Garage screen, Kestrel 07, stats panel |
| `vehicle-selection.png` | 1.16 MB | Garage: vehicle list |
| `vehicle-customisation.png` | 1.10 MB | Garage: paint and wheels |
| `vehicle-upgrades.png` | 1.15 MB | Garage: upgrades |
| `career.png` | 0.39 MB | Career screen (Local Racing / championship tree) |
| `coastal-highway.png` | 1.84 MB | Coastal Highway race |
| `neon-city.png` | 1.64 MB | Neon City, night |
| `desert-run.png` | 2.12 MB | Desert Run |
| `mountain-pass.png` | 2.31 MB | Mountain Pass |
| `tropical-circuit.png` | 2.13 MB | Tropical Circuit |
| `weather-lighting.png` | 1.45 MB | Atmosphere / lighting example, rain-wet track |

Total: 22.89 MB. Last committed 26 Dec 2026 (`efbbdf2`).

#### Older set — `screenshots/` (repository root)

All: PNG, 1920 × 1080, 8-bit RGB, same 15 names. Total 23.73 MB. Last committed
25 Dec 2026 (`c11c9a9`). These are **different captures** from the `docs/screenshots/` set
(checked by hash and by eye: different race moments, different garage pose and camera), made
from an older build. File sizes: `ai-racing` 2.20, `career` 0.38, `coastal-highway` 1.88,
`desert-run` 2.07, `gameplay` 1.60, `garage` 1.17, `main-menu` 1.12, `mountain-pass` 2.48,
`neon-city` 1.74, `time-trial` 2.00, `tropical-circuit` 1.94, `vehicle-customisation` 1.17,
`vehicle-selection` 1.22, `vehicle-upgrades` 1.20, `weather-lighting` 1.56 MB.

### 1.5 Vehicle renders — `review/` galleries

Location: `review/`. 231 JPEG files, 25.15 MB in total. These are **real in-game captures**
made for model review (garage showroom turntable and race shots with HUD), not external
renders and not marketing artwork. 146 "after" shots, 79 "before" shots in `before/`
subfolders, 6 comparison shots in `gt-compare/`. All show in-game UI text (stats panel,
"DRAG THE CAR TO ROTATE", HUD); several are cropped at 810 × 840 and cut off the side panel.

| Folder | After shots | Before shots | Size | Dimensions (after) |
| --- | --- | --- | --- | --- |
| `gallery-apex-fw` (Apex FW, open wheel) | 6 | 0 | 0.44 MB | 1440 × 900 |
| `gallery-apex-gp` (Apex GP, open wheel) | 14 | 17 | 3.63 MB | 810 × 840 |
| `gallery-aurelia-rs` (Aurelia RS, GT) | 14 | 15 | 3.17 MB | 810 × 840 |
| `gallery-kestrel-07` (Kestrel 07, GT) | 14 | 8 | 2.56 MB | 810 × 840 |
| `gallery-kestrel-enduro` (Kestrel Enduro) | 14 | 6 | 2.11 MB | 810 × 840 |
| `gallery-sovereign-24` (Sovereign 24, endurance) | 8 | 0 | 0.99 MB | 1440 × 900 |
| `gallery-sovereign-s` (Sovereign S, GT) | 14 | 15 | 3.23 MB | 810 × 840 |
| `gallery-talon-gt` (Talon GT) | 14 | 6 | 2.15 MB | 810 × 840 |
| `gallery-talon-r` (Talon R, endurance) | 14 | 6 | 2.17 MB | 810 × 840 |
| `gallery-vesper-gt` (Vesper GT) | 14 | 6 | 2.14 MB | 810 × 840 |
| `gallery-vortex-fw` (Vortex FW, open wheel) | 14 | 6 | 2.12 MB | 810 × 840 |
| `gt-compare` (Aurelia RS / Sovereign S comparison) | 6 | 0 | 0.42 MB | 810 × 840 |

Typical folder: `NN-front34`, `-02-front`, `-03-front34-right`, `-04-rear`, `-05-rear34`,
`-06-custom`, `-07-race-chase`, `-08-race-speed`, `-09-race-steer`, `-10-race-far(-chase)`,
`-11-race-hood`, `-12-(race-)night-chase`, `-13-(race-)rain-chase`, `-14-tt-select`.

### 1.6 Logos and branding

| File | Format | Size | Purpose | Notes |
| --- | --- | --- | --- | --- |
| `public/favicon.svg` (also in `dist/`, `dist-cg/`) | SVG | tiny | Browser tab icon | A generic purple gradient icon (starter-template graphic). **Not** an APEX RUSH mark |
| `public/icons.svg` | SVG | tiny | Social icon sprite | Starter-template icons (Bluesky etc.). Not used for APEX RUSH branding |
| `src/assets/vite.svg`, `src/assets/typescript.svg` | SVG | tiny | Dev leftovers | Not marketing, not shipped in `dist-cg/` |
| Wordmark (no file) | CSS | – | APEX RUSH title treatment | Defined in `src/menu.css` (italic bold Bahnschrift, white APEX, orange gradient RUSH `#ff8a2a` → `#ffd08a`, three skewed accent bars) and copied into `marketing/crazygames/source/cover.css` |

Finding: there is **no standalone logo file** (vector or raster) for APEX RUSH. The wordmark
exists only as CSS and as baked pixels in the 3 covers and in screenshots of menus.

### 1.7 Other marketing material

| File(s) | Format | Size | Purpose |
| --- | --- | --- | --- |
| `marketing/crazygames/source/cover.css`, `cover-1920x1080.html`, `cover-800x1200.html`, `cover-800x800.html` | CSS / HTML | ~4 KB | Editable cover sources (title, shading) |
| `marketing/crazygames/source/landscape-src.png` (1280 × 760, 1.28 MB), `portrait-src.png` (600 × 900, 0.61 MB), `square-src.png` (740 × 740, 0.76 MB) | PNG | 2.65 MB | Cropped source captures for the covers |
| `marketing/crazygames/source/video/README.md`, `record.mjs`, `lib.mjs`, `build.mjs`, `server.mjs` | Markdown / JS | ~20 KB | Pipeline for the 2 finished preview videos |
| `marketing/crazygames/source/video-raw/README.md`, `record.mjs`, `lib.mjs`, `rigs.js`, `inpage.js`, `server.mjs`, `shoot.sh`, `shoot2.sh`, `shoot3.sh`, `encode.sh` | Markdown / JS / shell | ~33 KB | Pipeline for the 10 raw clips (camera rigs, autopilot, frame stepping, encode) |
| `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` | Markdown | ~20 KB | Portal text, asset spec, checklist |
| `README.md` "Screenshots" section | Markdown | – | Displays all 15 `docs/screenshots/` images |
| `.cloud-attachments/*.webp` (4 files) | WebP | 17.5 MB folder | Source archives for car models (reference material, not marketing) |

Housekeeping note: `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` is out of date for video status.
The intro still says "the 2 preview videos are not made yet", the two video items in the
checklist (§5.4) are unticked, and §7 item 1 still asks to create the videos. The files exist
in `marketing/crazygames/` (not committed). The audit did not edit that document.

---

## 2. Quality assessment

### 2.1 Best existing assets (worth keeping)

| Asset | Why it is strong |
| --- | --- |
| `apex-rush-cover-1920x1080.png` | Correct size, sharp, clean title, strong car + pack composition, readable at small size; follows the menu wordmark style |
| `apex-rush-cover-800x1200.png`, `apex-rush-cover-800x800.png` | Same scene, car and title as the landscape cover; one recognisable set |
| Raw clips `03_straight_heli`, `05_trackside_tele_apex`, `06_trackside_low_pass`, `07_front_trackback`, `10_neon_heli`, `01_grid_orbit` | 1080p60, frame-exact, no HUD, cinematic angles and real speed; the strongest material in the repository for a premium edit |
| Raw clips `02_launch_chase_low`, `04_side_dolly_nitro`, `08_rear_wheel_low`, `09_neon_chase_rain` | Good motion and nitro action; usable, with small trims (see 2.2) |
| Finished preview videos (both) | Complete, compliant fallback that can be uploaded today: correct sizes, 18 s, no audio, cover at start and end, no black frames |
| `docs/screenshots/` (15 current PNGs) | Real 1920 × 1080 captures of every mode and venue; good for the game page, store description and reference |
| `marketing/crazygames/source/` (covers + both video pipelines) | Editable sources exist, so covers, previews and raw clips can be re-made without new tooling |

### 2.2 Assets requiring improvement (usable after editing)

| Asset | Issue | Recommended fix |
| --- | --- | --- |
| `02_launch_chase_low.mp4` | First 1.5 s is a static grid (the only clip with repeated frames) | Cut from ~1.0 s into the clip, or keep 0.5 s for the grid beat |
| `09_neon_chase_rain.mp4` | Last ~0.3 s: close pack contact, speed drops to reverse | Cut before ~3.8 s, or keep the contact as an action beat |
| `13_end` of both finished previews | Only 30 fps; scenes were resampled from ~40 fps capture | Superseded by a new 60 fps edit built from raw clips |
| Finished previews — content | Only the Kestrel 07 on two circuits (Coastal day, Neon night rain) plus the garage; one chase camera; no other car class, no Desert / Mountain / Tropical, no drift | New edit from raw clips + new captures (sections 4 and 8) |
| `apex-rush-preview-landscape.mp4` | 39.0 MB of the 50 MB limit (78 %) | Keep as is, or re-export the new edit at 12–16 Mbps |
| Covers — composition | The hero car is seen from the rear (chase view); covers are cropped gameplay + title. CrazyGames asks not to simply use a screenshot | Acceptable as is. Optional A/B alternative: front 3/4 hero car on the dark garage stage with the same title (skip if time is short) |
| `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` | Stale video status and checklist | Update the text and tick the video items before upload (document edit only) |
| `screenshots/` (root set) | Older build captures, duplicates a newer set | Do not use for submission; keep `docs/screenshots/` only |

### 2.3 Assets unsuitable for submission

| Asset | Reason |
| --- | --- |
| `screenshots/` (root, older set) | Older build; superseded by `docs/screenshots/` |
| `review/gallery-*`, `review/gt-compare/` | Review material: 810 × 840 or 1440 × 900 crops, heavy in-game UI and the "DRAG THE CAR TO ROTATE" prompt, several "before" shots of replaced models. Not for the portal, not for video |
| `public/favicon.svg`, `public/icons.svg`, `src/assets/*.svg` | Not APEX RUSH branding |
| `marketing/crazygames/raw-clips/contact-sheet-*.jpg` | Review sheets, not footage |
| Source files (`cover-*.html`, `*.mjs`, `*.sh`, `*-src.png`) | Editing sources only |
| Finished previews as the "final" video for the new plan | Compliant as fallback, but they do not meet the new creative brief (single class, two venues, 30 fps) |

No misleading mock-ups or generated imagery were found. Every image and video frame that
shows the game is a real capture, except the title and shading added to the covers.

### 2.4 Missing material (needs capture from the actual game)

1. **Another vehicle class in motion.** All video footage shows the Kestrel 07 (GT) only.
   No moving footage exists for Open Wheel (Vortex FW, Apex FW, Apex GP) or Endurance
   (Kestrel Enduro, Talon R, Sovereign 24) or the GT upgrades (Vesper GT, Talon GT,
   Aurelia RS, Sovereign S). The only open-wheel / endurance pictures are review stills
   (810 × 840, HUD, garage).
2. **Other environments in video.** Desert Run, Mountain Pass and Tropical Circuit exist
   only as stills. Video exists for Coastal Highway and Neon City only.
3. **Portrait raw footage.** All 10 raw clips are 1920 × 1080 landscape. The existing
   portrait preview was built from its own 1080 × 1620 capture; a new portrait edit needs
   native portrait recordings of the chosen shots.
4. **Clean 60 fps garage / showroom clip** (the existing garage footage is inside the 30 fps
   preview only).
5. **Drift / handbrake and close wheel-to-wheel overtake** as dedicated beats — implied by
   the physics and visible in parts of the raw clips, but not captured as clean hero shots.
6. **Slow-motion material** (120 fps) — optional; not required by CrazyGames.
7. **Standalone APEX RUSH logo file** (vector or transparent PNG) — optional; would help
   consistent title placement.

---

## 3. CrazyGames requirements assessment

Official requirements checked on 27 December 2026 at
<https://docs.crazygames.com/requirements/game-covers/>. The user's target list matches
the official page and is extended with the items below (marked +).

### 3.1 Covers

| Requirement (official) | Landscape 1920×1080 | Portrait 800×1200 | Square 800×800 |
| --- | --- | --- | --- |
| Exact size 16:9 / 2:3 / 1:1 | PASS | PASS | PASS |
| All three feature consistent visuals | PASS | PASS | PASS |
| Only game title as added text (no "New", "Play now", slogans) | PASS — added text is "APEX RUSH" only | PASS | PASS |
| No borders around the cover | PASS | PASS | PASS |
| No icons or store logos | PASS | PASS | PASS |
| Not blurry or pixelated | PASS | PASS | PASS |
| Copyright: only visuals you have the right to use | **OPEN** — the rights to the supplied car models must be confirmed (compliance finding B4); the CC BY 4.0 credit applies to the Formula Racer models | **OPEN** | **OPEN** |
| Guideline (not a rule): more than a plain screenshot; clear title; reads on small screens | Meets the guideline: crop + title; title readable at 200–240 px width | OK | OK, title is smallest of the three — check at 120–150 px |

Notes: in-scene track banners ("KESTREL TYRES", "VANTA", "APEX RUSH" gantry, etc.) are part
of the rendered game world, not added overlays. They are not store logos or third-party
brands. The square cover shows an orange accent bar touching the right edge — cosmetic only.

### 3.2 Preview videos (both existing files)

| Requirement (official) | `apex-rush-preview-landscape.mp4` | `apex-rush-preview-portrait.mp4` |
| --- | --- | --- |
| Full-screen landscape 1080p, 16:9 | PASS — 1920 × 1080 | — |
| Full-screen portrait 1080p, 2:3 | — | PASS — 1080 × 1620, native portrait layout (not rotated, not letterboxed) |
| Length 15–20 s (max 20) | PASS — 18.03 s | PASS — 18.13 s |
| File size ≤ 50 MB | PASS — 39.00 MB (78 % of limit) | PASS — 22.54 MB |
| No sound | PASS — no audio stream | PASS — no audio stream |
| No black screen / logo transition | PASS — no black segments (`blackdetect`) | PASS |
| No black bars | PASS | PASS |
| No default mouse cursor | PASS | PASS |
| No "Play Now" or promotional text | PASS — only in-game HUD, countdown and menu text | PASS |
| No app or social icons | PASS | PASS |
| No fast-forwarding | PASS — real time (resampled 30 fps) | PASS |
| Static cover used as the opening frame | PASS — 0.7 s cover | PASS — 0.7 s cover |
| (Good practice) ends clean, matches cover | PASS — last frame equals the landscape cover | PASS — cover at end |
| (Guideline) shows gameplay variety: cars, maps, weather, camera angles | PARTIAL — one car class, two venues (Coastal day, Neon night rain), one camera, plus garage | PARTIAL — same |

Additional check: CrazyGames asks for both a landscape and a portrait video; both exist and
are compliant. Nothing in the existing set blocks submission. The new edit is about a
stronger first impression, not about fixing a violation.

### 3.3 Other portal fields (not assets, for context)

The submission text in `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` is verified against the game.
Open non-asset items: model licence confirmation (B4), category/tags, developer profile,
Preview tool and device checks, and the stale document status noted in 1.7.

---

## 4. Proposed promotional video storyboard (18.0 s)

Target: one 18.0 s cut, 1920 × 1080, 60 fps CFR, H.264 High, yuv420p (bt709), no audio,
≤ 50 MB. The first frame is the static landscape cover (CrazyGames rule). After that,
hard cuts only, real-time speed (no fast-forward), no added text, no icons.

Notation: `clip in → out` is the time window inside the raw clip file.

| Time | Beat (user structure) | Footage | Clip window | Editing notes |
| --- | --- | --- | --- | --- |
| 0.0–0.5 s | Opening frame = cover | `apex-rush-cover-1920x1080.png` | still | Hold 0.5 s. Required by CrazyGames for a seamless hover-to-play transition. No zoom, no text animation |
| 0.5–3.2 s | 0–3 s: strong opening gameplay shot | `02_launch_chase_low.mp4` (low chase) | 1.15 → 3.85 s | Skips most of the parked grid. Cut lands inside the launch: gantry, nitro lights, first rival ahead |
| 3.2–4.9 s | 3–6 s: cornering / overtaking | `05_trackside_tele_apex.mp4` (tele 22°) | 1.30 → 3.00 s | Telephoto compression: pack arrives, green 07 and purple rival fill the frame at the apex. Cut right after they exit frame |
| 4.9–6.6 s | 3–6 s: racing action | `06_trackside_low_pass.mp4` (ground-level) | 0.10 → 1.80 s | Cars pass the lens at ~169 km/h. Keep the full pass + ~0.3 s of the rivals leaving |
| 6.6–9.4 s | 6–9 s: another vehicle class | **MISSING — to capture** (e.g. Apex GP or Vortex FW open-wheel, or Sovereign 24 endurance) | – | Slot is 2.8 s. Suggested: new open-wheel clip on Coastal (heli or low chase, nitro on a straight), cut on the nitro ignition. Fallback if not captured: move `03_straight_heli` 0.6 → 3.4 s here and drop the duplicate below |
| 9.4–12.4 s | 9–12 s: different environment | `10_neon_heli.mp4` (Neon City, night, rain, top-down) | 0.20 → 3.20 s | Instant look change after the day Coastal shots: rain, neon, top-down pack, 07 through the kerbs. Cut on the corner exit |
| 12.4–14.6 s | 12–16 s: close racing / exciting moment | `07_front_trackback.mp4` (camera ahead, backing up) | 1.00 → 3.20 s | 07 charges at the lens through the sweeper, rivals behind — the closest, most aggressive framing of the set |
| 14.6–16.2 s | 12–16 s: speed | `03_straight_heli.mp4` (drone, pack, nitro) | 1.00 → 2.60 s | Pack at ~169 km/h with nitro flames; shows the field and the track layout at speed |
| 16.2–18.0 s | 16–20 s: strong final gameplay shot | `08_rear_wheel_low.mp4` (low rear 3/4, nitro) | 1.80 → 3.60 s | Low rear shot with nitro flames and the start gantry growing ahead. Ends on speed, no fade, no end card |

Cut rhythm: 9 cuts after the cover, average 1.9 s. Every source is real 1080p60 footage from
`dist-cg/`; no shot is invented. The timeline sums to exactly 18.0 s.

Alternates and reserves (already recorded, not in the main cut):
`01_grid_orbit` (grid + launch, good as a second-opener), `04_side_dolly_nitro` (nitro
side sweep — use instead of `03_straight_heli` for the 14.6–16.2 s slot if the heli feels
too distant), `09_neon_chase_rain` (chase version of the Neon beat; cut before 3.8 s or use
the pack contact as a 0.4 s impact beat), `07_front_trackback` first 1.0 s (closer grid).

If the missing vehicle-class shot is not captured: use the fallback in the table (10 cuts,
still 18.0 s, 100 % existing footage) — the 6–9 s beat then shows the Coastal heli instead
of a new car class, and the video stays compliant but less varied.

**Portrait version (1080 × 1620):** same beat order and roughly the same durations. The
landscape clips cannot simply be cropped to 2:3 (the car and the action would leave the
frame), so capture the chosen shots natively at 1080 × 1620 with the game's portrait layout
(the pipeline in `marketing/crazygames/source/video/record.mjs` does this). Trackside
telephoto shots can work in portrait; the chase, heli and rear shots are the safest first
choices. Opening frame = portrait cover (800 × 1200 scaled to 1080 × 1620).

---

## 5. Branding and presentation direction

Recommended direction: **premium motorsport, dark, cinematic, car-first**. It matches the
game's own design language (dark showroom, near-black UI, orange accent) and the covers
that already exist.

Identity tokens (from `src/menu.css` and the current covers):

- Near-black base: `#070b10` / `#0e1418`; dark panels with low-contrast borders.
- Single accent: orange `#ff8a2a`, warm highlight `#ffd08a`; white display text.
- Wordmark: italic bold condensed (Bahnschrift), white "APEX", orange gradient "RUSH",
  three short skewed bars. Use it unchanged on covers and on the video opening frame only.
- Hero colour in footage: racing green Kestrel 07 against cool grey track (day) or magenta /
  cyan neon (night). Rivals in purple, white, red, blue give contrast without looking busy.

Editing rules for the video:

- Let the game's own graphics carry the look. Keep UI out of most shots (the raw clips have
  no HUD) and use the real 60 fps motion instead of speed ramps, zoom punches or shaking.
- Hard cuts on action only (ignition, apex, pass-by). No wipes, no spin/flip transitions, no
  flashes to white or black, no film-burn effects, no overlays, no captions, no emoji, no
  arrows, no "PLAY NOW", no fake UI or rewards.
- Light, honest grade: small contrast lift, slightly lifted shadows toward cool teal, keep
  the orange/neon accents clean, keep the car paint and kerb colours true to the game. Avoid
  heavy LUTs that change the game's look.
- Group day (Coastal) shots together and night-rain (Neon) shots together: one location
  change reads as "a different world", many small changes read as chaos.
- Finish on speed, not on a logo or a black frame.

Covers: keep the current consistent set. If a second set is made later for A/B testing
(available after Full Launch), keep the same wordmark, dark backdrop, orange accent and a
single hero car with a front 3/4 angle (garage showroom) — dark and premium, not bright
"casual" colours.

Avoid: hypercasual advertising style (thick outlined cartoon fonts, starbursts, price tags,
prize wheels, exclamation stickers, bright flat backgrounds), portrait covers with small
miniature cars, and any visual the game does not render.

---

## 6. Final report

### 6.1 Complete asset inventory

See section 1. Summary: 3 covers (1920 × 1080, 800 × 1200, 800 × 800; PNG RGB; 3.81 MB);
2 finished preview videos (18.03 s / 18.13 s; 30 fps; 39.0 MB / 22.5 MB; no audio);
10 raw clips (60 fps, 1080p, 45.2 s total, 366.5 MB) + 2 contact sheets; 15 current
screenshots in `docs/screenshots/` (1920 × 1080 PNG, 22.89 MB); 15 older screenshots in
`screenshots/` (23.73 MB); 231 review JPGs in `review/` (25.15 MB); branding files
(`public/favicon.svg`, `public/icons.svg`, CSS wordmark); editable sources and scripts
(`marketing/crazygames/source/`); documentation (`docs/CRAZYGAMES-SUBMISSION-CONTENT.md`,
`README.md`). `marketing/crazygames/` is about 416 MiB, of which the raw clips are 350 MiB
(366.5 MB). With the two screenshot sets and the review renders the total is about 485 MiB.

### 6.2 Best existing assets

- All 3 covers — compliant, consistent and sharp. Keep as the submission set.
- `raw-clips/03_straight_heli`, `05_trackside_tele_apex`, `06_trackside_low_pass`,
  `07_front_trackback`, `10_neon_heli`, `01_grid_orbit` — the core of the new edit.
- `raw-clips/02_launch_chase_low`, `04_side_dolly_nitro`, `08_rear_wheel_low`,
  `09_neon_chase_rain` — good after small trims.
- The 2 finished previews — a compliant fallback that can ship as is.
- `docs/screenshots/` — 15 current, real 1080p captures for the game page and reference.

### 6.3 Assets requiring improvement

- Raw clips `02` (long static grid start) and `09` (pack contact in the last 0.3 s): trim in
  the edit, no re-record needed.
- Finished previews: 30 fps, one car class, two venues, chase camera only. Replace with the
  new 60 fps edit when it is ready.
- `docs/CRAZYGAMES-SUBMISSION-CONTENT.md`: update the stale video status and checklist.
- Covers: optional front-3/4 hero alternative for a later A/B test; no change needed now.

### 6.4 Assets unsuitable for submission

- `screenshots/` (older set), `review/gallery-*` and `review/gt-compare/` (review crops with
  UI and "before" images), `contact-sheet-*.jpg` (review sheets), the template SVG icons,
  and all source/script files. None show invented content; they are simply not submission
  material.

### 6.5 CrazyGames compliance assessment

Verified against the official page on 27 December 2026.

- Covers: all format, size and content rules pass for all three files. One open item:
  written confirmation of the rights to the supplied car models (B4) — a legal check, not a
  visual defect.
- Preview videos (existing pair): all rules pass — sizes 1920 × 1080 and 1080 × 1620,
  18.03 s / 18.13 s (limit 15–20 s), 39.0 MB / 22.5 MB (limit 50 MB), no audio, no black
  frames or bars, no cursor, no promotional text or icons, cover as the opening frame, real
  gameplay, no fast-forward.
- The existing pair can be uploaded now. The new edit improves the impression; it does not
  fix a violation.
- Landscape size headroom is small (39 MB of 50 MB): export the new cut at 12–16 Mbps.

### 6.6 Recommended promotional video storyboard

18.0 s, 9 cuts after a 0.5 s cover frame: cover → `02_launch_chase_low` → `05_trackside_tele_apex`
→ `06_trackside_low_pass` → **[missing other vehicle class, 2.8 s]** → `10_neon_heli` →
`07_front_trackback` → `03_straight_heli` → `08_rear_wheel_low`. Exact windows are in
section 4. Fallback without new footage: put `03_straight_heli` in the 6.6–9.4 s slot and
drop it from 14.6–16.2 s (or use `04_side_dolly_nitro` there). Portrait cut: same beats,
native 1080 × 1620 capture.

### 6.7 Landscape and portrait cover recommendations

- Keep the current landscape (1920 × 1080) and portrait (800 × 1200) covers unchanged; they
  pass every rule and read well small.
- Square (800 × 800): passes; check the title at 120–150 px in the portal preview. Only if
  it looks weak there, enlarge the title slightly in `source/cover-800x800.html` and
  re-render — do not change the artwork.
- Before upload: confirm the car model rights (B4) and keep the Formula Racer CC BY 4.0
  credit in the submission material.
- Optional later (Full Launch A/B test only): a dark showroom front-3/4 hero cover with the
  same wordmark — premium and car-first, no gameplay still.

### 6.8 Missing gameplay footage

Priority order for new captures from `dist-cg/` (pipeline exists in
`marketing/crazygames/source/video-raw/`):

1. **Other vehicle class on track, 1080p60, no HUD** — e.g. Apex GP or Vortex FW (open
   wheel) on Coastal, heli or low chase, nitro; 3–4 s. Fills the 6–9 s storyboard beat.
2. **Second environment** — one strong clip on Desert Run or Mountain Pass (day, sunset or
   night) and optionally Tropical Circuit; 3 s each.
3. **Portrait raw clips (1080 × 1620)** of the chosen storyboard shots for the portrait cut.
4. **Garage / showroom, 1080p60 clean clip** (optional for the video; useful if the edit
   wants a short "the cars" beat).
5. **Drift (handbrake) and a close wheel-to-wheel overtake** as dedicated hero beats
   (optional, adds "racing skill" to the storyboard).
6. Optional: 120 fps versions of two or three shots for slow motion; standalone vector
   wordmark file.

### 6.9 Recommended editing workflow

1. Tools: DaVinci Resolve (free) or CapCut / Premiere. Project: 1920 × 1080, 60 fps, Rec.709.
   Optional: transcode raw clips to ProRes or DNxHD for smoother scrubbing; keep the originals.
2. Build the timeline from section 4 at 60 fps. Trim each raw clip on the exact action frame
   (wheel on the ground, apex, front bumper at the lens edge). No speed changes.
3. Place the landscape cover PNG as the first 0.5 s (no animation). Do not add titles,
   captions, icons, watermarks or transitions. Hard cuts only, one optional 3-frame
   cross-dissolve at the day → night change.
4. Grade: one shared, light correction (contrast +4–8, shadows slightly cool, orange/neon
   saturation checked on a calibrated or neutral screen). Keep the HUD-free footage clean.
5. Export: H.264 High, yuv420p, bt709 (tv), 60 fps CFR, **no audio track**, faststart.
   Bitrate target 12–16 Mbps (about 27–36 MB for 18 s; hard cap 50 MB) — use 2-pass if the
   size passes 45 MB. Confirm with `ffprobe`: 1920 × 1080, 60/1, 18.0 s, one video stream,
   no audio stream, and `blackdetect` finds no black segment.
6. Portrait: re-record the storyboard shots at 1080 × 1620, repeat steps 2–5 with the
   portrait cover (800 × 1200 → 1080 × 1620) as first frame; export 1080 × 1620, ≤ 50 MB.
7. Final check: play both files on a neutral monitor and a phone; confirm the first frame is
   the cover, the last second is a clean gameplay shot, no cursor, no UI from the desktop.
8. Upload manually in the CrazyGames Developer Portal; keep `marketing/` outside the game
   package. Update `docs/CRAZYGAMES-SUBMISSION-CONTENT.md` status at the same time.

### 6.10 Estimated work required

| Task | Time | Note |
| --- | --- | --- |
| Review covers + thumbnail check | 0.5 h | No rework expected |
| Landscape 18 s edit with existing raw clips (fallback cut) | 2–3 h | Ready to start; all footage exists |
| Capture missing footage: other car class (1–2 clips), 1–2 more environments, garage clip, drift/overtake beats | 2–4 h | Existing capture pipeline; about 2–4 min of capture time per clip plus review |
| Portrait raw capture + portrait edit | 1.5–2.5 h | Depends on how many shots are re-used |
| Exports, ffprobe/blackdetect checks, phone check | 0.5–1 h | Both formats |
| Text/checklist sync in the submission document | 0.25 h | Document only |

Total: **about 1 working day (6–10 h)** for the full plan with new captures; **about 3–4 h**
for a strong 60 fps landscape edit plus portrait capture from the existing clips only.
The existing compliant pair remains available as an immediate fallback.

### Verdict

**READY AFTER MINOR IMPROVEMENTS**

The three covers and the two preview videos already meet the current CrazyGames
requirements and can be submitted. The raw clip set is strong enough for a premium 60 fps
edit. The remaining improvements are: capture footage of another vehicle class (and ideally
one more environment), record the portrait raw clips, cut the new landscape and portrait
edits, and update the stale status in the submission document. Model rights (B4) remain a
legal confirmation item before upload.
