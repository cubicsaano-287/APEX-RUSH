# APEX RUSH — raw cinematic clips (sample set)

Editable raw footage for the user's own edit. Not part of the game package.

Final clips: `../../raw-clips/*.mp4` — 1920 × 1080, 60 fps CFR, H.264 High,
yuv420p (tv, bt709), CRF 13, no audio track, no HUD, no cursor, no countdown
text, no browser UI. One fresh run of the current CrazyGames build (`dist-cg/`)
per clip.

## Clip list

`rt` = in-race time in seconds (same autopilot in every Coastal clip, so clips
overlap and can be cut against each other).

| File | Venue | Camera | Length | Race time (rt) | Content |
| --- | --- | --- | --- | --- | --- |
| `01_grid_orbit.mp4` | Coastal, day | orbit around the grid car | 5.50 s | countdown → 3.62 | 1.8 s on the grid, lights, launch, pack pulls away, camera swings around the car |
| `02_launch_chase_low.mp4` | Coastal, day | low close chase | 6.00 s | countdown → 4.37 | 1.6 s on the grid, launch, nitro, 108 km/h at the start gantry |
| `03_straight_heli.mp4` | Coastal, day | drone / heli | 6.50 s | 4.38 → 10.88 | pack at 108 → 169 km/h, nitro, braking into the right-hand sweeper |
| `04_side_dolly_nitro.mp4` | Coastal, day | side camera car, sweeps front to rear | 4.00 s | 2.58 → 6.57 | nitro burst, 65 → 157 km/h, rivals around |
| `05_trackside_tele_apex.mp4` | Coastal, day | trackside telephoto (22°), pan | 3.33 s | 7.22 → 10.55 | pack approaches at ~169 km/h, green 07 and purple rival fill frame at the apex |
| `06_trackside_low_pass.mp4` | Coastal, day | trackside ground-level pass-by | 2.00 s | 8.07 → 10.05 | 07 and a purple rival pass the lens at ~169 km/h |
| `07_front_trackback.mp4` | Coastal, day | camera car ahead, backing up | 5.50 s | 7.07 → 12.55 | 07 charging at the lens through the sweeper, rivals behind |
| `08_rear_wheel_low.mp4` | Coastal, day | low rear 3/4 rolling shot | 4.00 s | 2.55 → 6.55 | 07 rear, nitros, gantry, rivals |
| `09_neon_chase_rain.mp4` | Neon City, night, rain | low close chase | 4.17 s | 3.72 → 7.87 | wet neon street, nitro, pack battle at the corner |
| `10_neon_heli.mp4` | Neon City, night, rain | drone / heli, top-down | 4.17 s | 3.72 → 7.87 | rain, neon, pack, 07 through the kerbs |

Total: 45.2 s.

## How the clips are made

- `server.mjs` — static gzip server for `dist-cg/` on 127.0.0.1:4784 plus
  `POST /upload?name=<clip>/<frame>.jpg` that writes frames to `takes/`.
- `lib.mjs` — CDP client and headless Chrome launcher (paths are hard-coded
  to this machine and must be changed first).
- `inpage.js` — autopilot. Drives with real `KeyboardEvent`s (W/A/S/D, Shift
  nitro, Space handbrake) using `window.__apex.vehicle` and `raceLine`.
- `rigs.js` — cinematic camera rigs (`orbit`, `chase`, `heli`, `trackside`,
  `side`). Wraps `__apex.chase.update` at runtime: the game runs normally and
  the camera is moved right after. No game code or build is changed.
- `record.mjs` — opens `?play=1&env=<env>` (Neon adds
  `&time=night&weather=rain&fx=high`), hides `#hud` and `#countdown`, stops
  the rAF loop, then steps the game at a fixed 1/60 s per frame
  (`a.running = true; a.frame(last + 1000/60); a.running = false`). Every
  frame is read back with WebGL `readPixels` directly after render, flipped,
  encoded to JPEG q=0.97 and uploaded. Frame-exact and deterministic, no
  dropped or duplicated frames (canvas `toBlob` returns black on the WebGL
  canvas because the buffer is cleared before the async encode).
  `pre` frames are stepped before capture so each clip starts at the wanted
  race time.
- `shoot.sh`, `shoot2.sh`, `shoot3.sh` — the exact rig JSON and frame windows
  used for each clip (shoot2/shoot3 replace 04, 05, 06, 08 and 10 after the
  first review pass).
- `encode.sh` — JPEG sequence to H.264:
  `ffmpeg -framerate 60 -i takes/<clip>/f_%05d.jpg -vf "format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -an -c:v libx264 -preset slow -crf 13 -profile:v high -level 4.2 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart -r 60 out/<clip>.mp4`

## Changing a clip

Edit the rig JSON or the `pre` / `frames` numbers in the `run` lines. For a
trackside camera, `at` is the track sample index (760 samples per lap) and
`lat` is metres left of the centreline (negative = right); `latFromLine` is
relative to the racing line instead. `pre` = frames stepped before capture.

## New captures (Dec 2026) — open-wheel, endurance, Mountain Pass, portrait

Second capture pass for the Basic Launch promo. Output goes to
`../../raw-clips/new-captures/landscape/` and `../../raw-clips/new-captures/portrait/`.
The ten clips above and the finished previews are not touched.

- `record-new.mjs` — `record.mjs` plus optional last arg `car` (11th arg, after
  `width` and `height`). Before the page loads it writes a minimal save
  (`apex-rush.save.v1`: `selectedVehicleId` + `ownedVehicles: ['kestrel-07', car]`) into the
  fresh browser profile with `Page.addScriptToEvaluateOnNewDocument`. This is the same
  choice the Garage screen makes; no game file or build changes. Rival cars follow
  the selected class (open-wheel rivals when an open-wheel car is selected).
  `car` = `apex-gp` (open wheel, orange #11), `sovereign-24` (endurance, blue #24),
  `kestrel-07` (GT, default).
- `recon.mjs` — frame-stepped autopilot run (`node recon.mjs <env> <seconds> [car]`)
  that prints race time, track index, speed, curvature and nitro every 15 frames.
  Used to map the action timeline before choosing `pre` and `frames`.
- `shoot-new.sh` — exact rig JSON and frame windows for the 13 new clips.
- `encode-new.sh` — JPEG sequence to H.264 with the same settings as `encode.sh`.

Timeline notes (frame-stepped autopilot, `a.raceTime` 0 = green light, sim frame ≈ 205):

- Coastal + Apex GP: 210 km/h at rt 3.5, 240 km/h at rt 4.6 (nitro), right-hand sweeper
  rt 5.3–8.3 (240 → 147 km/h), second straight to 229 km/h rt 9–10, second corner rt 10.5–11.5.
- Coastal + Sovereign 24: 208 km/h at rt 5.6, sweeper rt 6.6–8.5 (212 → 148 km/h).
- Mountain Pass (`technical-gp` layout, half width 6.2, barrier 8.9) + Kestrel 07:
  127 km/h at rt 5.6, right-hander rt 6.8–9.0 (138 → 107 km/h), left-hander rt 11.5+.

| Output file (`new-captures/…`) | Car | Env | Camera | Frames / length |
| --- | --- | --- | --- | --- |
| `landscape/openwheel_coastal_chase_landscape.mp4` | Apex GP | Coastal | low chase, from the green light | 300 / 5.00 s |
| `landscape/openwheel_coastal_heli_landscape.mp4` | Apex GP | Coastal | drone / heli, sweeper + second straight | 330 / 5.50 s |
| `landscape/openwheel_coastal_side_landscape.mp4` | Apex GP | Coastal | low side camera at speed | 210 / 3.50 s |
| `landscape/openwheel_coastal_trackside_tele_landscape.mp4` | Apex GP | Coastal | trackside telephoto (24°) at corner 1 | 144 / 2.40 s |
| `landscape/endurance_coastal_chase_landscape.mp4` | Sovereign 24 | Coastal | low chase, launch → 212 km/h | 270 / 4.50 s |
| `landscape/endurance_coastal_heli_landscape.mp4` | Sovereign 24 | Coastal | drone / heli, sweeper | 300 / 5.00 s |
| `landscape/mountain_pass_chase_landscape.mp4` | Kestrel 07 | Mountain Pass | low chase, nitro + right-hander | 270 / 4.50 s |
| `landscape/mountain_pass_heli_landscape.mp4` | Kestrel 07 | Mountain Pass | drone / heli, right-hander | 228 / 3.80 s |
| `landscape/mountain_pass_passby_landscape.mp4` | Kestrel 07 + pack | Mountain Pass | ground-level pass-by at the gantry | 150 / 2.50 s |
| `portrait/openwheel_coastal_chase_portrait.mp4` | Apex GP | Coastal | low chase, from the green light | 300 / 5.00 s |
| `portrait/openwheel_coastal_heli_portrait.mp4` | Apex GP | Coastal | drone / heli, sweeper | 300 / 5.00 s |
| `portrait/mountain_pass_chase_portrait.mp4` | Kestrel 07 | Mountain Pass | low chase, nitro + right-hander | 240 / 4.00 s |
| `portrait/mountain_pass_heli_portrait.mp4` | Kestrel 07 | Mountain Pass | drone / heli, right-hander | 240 / 4.00 s |

Notes from the second pass:

- Start chase clips at `pre` ≥ 205–208 (green light). Earlier start = static countdown
  frames at the head of the clip (`sameAsPrev` > 0 in the recorder log).
- Portrait needs a wider `fov` and longer `dist` than landscape for the same framing
  (e.g. chase `dist` 6.0–6.5, `height` 1.5–1.6, `fov` 50; heli `height` 12, `fov` 42).
  `heli` portrait framing worked with the landscape rig values otherwise.
- Mountain Pass barriers are at 8.9 m, so the trackside/tele `lat` must stay below that
  (7.6–8.2) or the camera ends up behind the fence.
- Rejected takes: side dolly on the second Coastal straight placed the camera behind the
  fence; `lag` 5–6 on the open-wheel chase let the car pull away from the camera;
  telephoto at `at` 118 packed most of the pass into 0.6 s with empty road before and after.

## Checks done on this sample

- Every clip: exact frame count, 1920 × 1080, 60 fps, H.264 High, yuv420p,
  no audio stream, `blackdetect` clean.
- Review sheets (5 frames per clip) were looked at; 04, 05, 06, 08 and 10
  were re-shot after the first pass (blocked by a fence in 04, car cropped
  too close in 06/08/10, empty lead-in in 05, scenery blocking 10).
- Not checked: playback in an editor (Premiere, Resolve, CapCut); no LUT,
  grade, speed ramp, sound or titles are added — clips are ungraded gameplay.
