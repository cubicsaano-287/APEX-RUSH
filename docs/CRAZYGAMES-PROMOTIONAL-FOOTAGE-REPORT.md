# APEX RUSH — CrazyGames Promotional Footage Report

Date: 27 December 2026
Build used: `dist-cg/` (current production build, not changed)
Pipeline: `marketing/crazygames/source/video-raw/` (same rigs, autopilot, frame stepping and encoder)
Output folder: `marketing/crazygames/raw-clips/new-captures/`

This pass adds new cinematic gameplay footage for the CrazyGames Basic Launch
promo. Existing covers, finished preview videos and the 10 original raw clips
are not changed. No game code, physics, AI, vehicle model, track or build file
was changed.

## 1. Footage successfully captured

13 clips, 56.7 s in total.

| # | File | Frames | Length | Size |
| --- | --- | --- | --- | --- |
| L1 | `landscape/openwheel_coastal_chase_landscape.mp4` | 300 | 5.00 s | 49.3 MB |
| L2 | `landscape/openwheel_coastal_heli_landscape.mp4` | 330 | 5.50 s | 68.3 MB |
| L3 | `landscape/openwheel_coastal_side_landscape.mp4` | 210 | 3.50 s | 35.4 MB |
| L4 | `landscape/openwheel_coastal_trackside_tele_landscape.mp4` | 144 | 2.40 s | 18.1 MB |
| L5 | `landscape/endurance_coastal_chase_landscape.mp4` | 270 | 4.50 s | 48.0 MB |
| L6 | `landscape/endurance_coastal_heli_landscape.mp4` | 300 | 5.00 s | 60.1 MB |
| L7 | `landscape/mountain_pass_chase_landscape.mp4` | 270 | 4.50 s | 48.5 MB |
| L8 | `landscape/mountain_pass_heli_landscape.mp4` | 228 | 3.80 s | 42.2 MB |
| L9 | `landscape/mountain_pass_passby_landscape.mp4` | 150 | 2.50 s | 15.6 MB |
| P1 | `portrait/openwheel_coastal_chase_portrait.mp4` | 300 | 5.00 s | 26.9 MB |
| P2 | `portrait/openwheel_coastal_heli_portrait.mp4` | 300 | 5.00 s | 50.8 MB |
| P3 | `portrait/mountain_pass_chase_portrait.mp4` | 240 | 4.00 s | 25.5 MB |
| P4 | `portrait/mountain_pass_heli_portrait.mp4` | 240 | 4.00 s | 37.7 MB |

- Landscape sub-total: 9 clips, 38.7 s, 385.5 MB.
- Portrait sub-total: 4 clips, 18.0 s, 140.9 MB.
- Review sheets (4–5 frames per clip): `new-captures/contact-sheet-1-landscape.jpg`,
  `contact-sheet-2-landscape.jpg`, `contact-sheet-portrait.jpg`.

How it was captured: one fresh run of the build per clip in headless Chrome,
frame-stepped at 1/60 s with the existing autopilot and camera rigs
(`rigs.js`), HUD and countdown hidden, WebGL readback to JPEG q=0.97, then the
existing ffmpeg command (H.264 High, CRF 13, 60 fps CFR, bt709, no audio).
The autopilot drives with real key events. No frame is invented or repeated.

New pipeline files in `source/video-raw/`:
`record-new.mjs` (copy of `record.mjs` plus optional last argument `car`),
`recon.mjs` (timeline check), `shoot-new.sh` (exact rig JSON and frame
windows), `encode-new.sh` (encode map). `README.md` has a new section for
this pass. `record.mjs` and the old shoot/encode scripts are not changed.

Car selection: `record-new.mjs` writes a minimal save into the fresh browser
profile before the page loads (`apex-rush.save.v1`: selected car = `apex-gp` or
`sovereign-24`; both also added to `ownedVehicles`). This is the same choice
the Garage screen makes. The build and save code are not changed. Rival cars
follow the selected class, so the open-wheel clips have open-wheel rivals and
the endurance clip has GT rivals.

## 2. Vehicle and environment shown in each clip

| # | Vehicle (hero) | Rivals | Environment, layout | What happens |
| --- | --- | --- | --- | --- |
| L1 | Apex GP (open wheel, orange #11) | 5 open-wheel cars | Coastal Highway, day, `high-speed-gp` | start grid, green light, launch with nitro, 0 → ~230 km/h, start gantry, rival alongside at the end |
| L2 | Apex GP | 5 open-wheel cars | Coastal Highway, day | drone view: pack at 220–240 km/h, braking into the right-hand sweeper, side-by-side with a white rival, dust, exit to the second straight |
| L3 | Apex GP | open-wheel pack | Coastal Highway, day | low side camera at speed: orange car in profile, nitro, white and purple rivals, close pass |
| L4 | Apex GP | open-wheel pack | Coastal Highway, day | trackside telephoto (24°) at corner 1: pack approaches, orange car and teal rival at the apex, purple and teal rivals close to the lens |
| L5 | Sovereign 24 (endurance, blue #24) | 5 GT cars | Coastal Highway, day | low chase: launch, nitro, 94 → 212 km/h, purple rival alongside, gantry |
| L6 | Sovereign 24 | 5 GT cars | Coastal Highway, day | drone view: pack at ~200–220 km/h, sweeper, side-by-side with a teal GT, dust |
| L7 | Kestrel 07 (GT, green #07) | 5 GT cars | Mountain Pass, day, `technical-gp` | low chase: nitro, ~120–140 km/h, green hills and pines, right-hander, "MOUNTAIN PASS" gantry |
| L8 | Kestrel 07 | 5 GT cars | Mountain Pass, day | drone view: pack through the right-hander, red/white kerb, hills, trees |
| L9 | Kestrel 07 + pack | 5 GT cars | Mountain Pass, day | ground-level pass-by: red car approaches, white car passes the lens, purple car and green 07 follow, pack through the gantry |
| P1 | Apex GP | 5 open-wheel cars | Coastal Highway, day | native portrait chase: grid, lap 1 board, launch, pack at speed |
| P2 | Apex GP | 5 open-wheel cars | Coastal Highway, day | native portrait drone: orange car with rivals through the sweeper, pass on a white car |
| P3 | Kestrel 07 | 5 GT cars | Mountain Pass, day | native portrait chase: nitro, pack, hills, braking to the right-hander |
| P4 | Kestrel 07 | 5 GT cars | Mountain Pass, day | native portrait drone: pack through the right-hander, kerbs, hills |

## 3. Resolution, FPS, duration and file size

All clips: 1920 × 1080 (landscape) or 1080 × 1620 (portrait), 60/1 fps
(`r_frame_rate` = `avg_frame_rate` = 60/1), exact frame count as listed in
section 1 (frames / 60 = duration), H.264 High, yuv420p, tv range, bt709,
one video stream, zero audio streams. Sizes are in the section 1 table.

## 4. Technical quality checks

Checked on the 13 encoded MP4 files (ffprobe, `blackdetect`, `freezedetect`):

- Resolution: L1–L9 = 1920 × 1080; P1–P4 = 1080 × 1620. Pass.
- Frame rate: 60/1 for every file (constant). Pass.
- Duration / frame count: exact (5.00 s = 300 frames, etc.). Pass.
- Audio: no audio stream in any file. Pass.
- Black frames (`blackdetect d=0.05`): 0 in every file. Pass.
- Frozen frames (`freezedetect n=-60dB d=0.08`): 0 in every file. Pass.
- Recorder log: no duplicate or black source frame in any selected take
  (`sameAsPrev 0`, `black 0`).

Checked by eye on contact sheets (4–5 frames per clip) and on review sheets
(5 frames per take):

- HUD, countdown digits, cursor, browser UI: none visible. The only text is
  in-game scenery (start gantry "APEX RUSH", "MOUNTAIN PASS" gantry, track-side
  boards). In the chase clips the start gantry passes out of the top of the
  frame about 1–1.5 s after the green light; it is a track-side object, not a
  HUD element.
- Vehicle orientation: correct in every frame (cars on their wheels, correct
  way round, on the track).
- Clipping: no car seen through the track or through another car in the
  sampled frames. The low side camera (L3) and the pass-by (L9) are close to
  the barrier but outside it. No fence or barrier blocks the lens in any
  selected clip.
- Genuine gameplay: every clip is one continuous run of the build driven by
  the in-game autopilot; no edits, no re-timing, no overlays.

Not checked: real-time playback of the 13 MP4s in a video player or editor
(Premiere, Resolve, CapCut); frame-by-frame review of all 3,402 frames
(review was on 4–5 frames per clip plus the recorder's duplicate/black
counters); colour match against the existing 10 raw clips beyond using the
same encode settings.

Defective takes found and rejected (not kept):

- First pass recorded the Kestrel 07 for all clips because the car argument
  sat in the wrong position (`car` read as `1080`); 8 of those takes were
  discarded. The Mountain Pass chase take was also 1920 × 1920 because of
  the same mistake; it was re-recorded at 1920 × 1080 (L7).
- Side camera on the second Coastal straight placed the camera behind the
  fence (rejected).
- Open-wheel chase with `lag` 5–6: the car pulled away from the camera.
- Open-wheel chase and portrait chase starting before the green light: 0.4 s
  or more of static countdown frames at the head of the clip (rejected).
- Telephoto camera at track sample 118: pass took 0.6 s with empty road before
  and after (replaced by sample 132, L4).
- Low trackside pass-by on Coastal (`at` 104): the open-wheel car crossed the
  frame in ~0.2 s (rejected; the Mountain Pass pass-by L9 is kept instead).

## 5. Failed or unavailable captures

- Garage / showroom rotation: not captured. The pipeline opens the race
  (`?play=1&env=…`) and hides the HUD; it has no path to the Garage screen, and
  the Garage was not added to the recorder. Still outstanding (optional shot).
- Dedicated drift / handbrake corner: not captured. The autopilot has drift
  windows, but they were not tested for the open-wheel car, the endurance car
  or Mountain Pass. Cornering shots were taken without drift. Outstanding
  (optional shot).
- Dedicated wheel-to-wheel overtake: partially covered by L2, L3, L6, P2
  (rivals side by side, a pass on a white car); no separate overtake shot was
  made, because the autopilot cannot be told to set up a specific pass.
- Desert Run and Tropical Circuit: not captured. Mountain Pass was picked as
  the additional environment: it looked strongest in the build (green hills,
  pines, rock cuts, "MOUNTAIN PASS" gantry) and it is first on the brief's
  priority list. Both tracks remain available for a later pass.
- L4 is 2.40 s, shorter than the 4–6 s open-wheel target. It is an insert cut;
  L1 (5.00 s), L2 (5.50 s) and L3 (3.50 s) cover the open-wheel duration.
- In the second half of L1 and P1 the open-wheel car sits smaller in frame as
  the camera lags at 230 km/h. It stays centred and readable.
- Model licence rights for the vehicles (audit item B4) are unchanged and not
  part of this task.

## 6. Best clips for the landscape preview

1. **L2 `openwheel_coastal_heli_landscape.mp4`** — best single clip: orange
   Apex GP, open-wheel pack, sweeper, side-by-side pass, dust. Clear "premium
   motorsport" look.
2. **L7 `mountain_pass_chase_landscape.mp4`** — best environment clip: hills,
   pines, gantry, close pack, nitro.
3. **L1 `openwheel_coastal_chase_landscape.mp4`** — best launch: grid, green
   light, nitro, 0 → 230 km/h, gantry.
4. **L8 `mountain_pass_heli_landscape.mp4`** — best scenery + corner action,
   3.80 s.
5. **L5 `endurance_coastal_chase_landscape.mp4`** and
   **L6 `endurance_coastal_heli_landscape.mp4`** — best endurance shots
   (blue Sovereign 24), good for a "three classes" beat.

Inserts: **L3** (close open-wheel profile, 3.5 s), **L4** (telephoto apex,
2.4 s), **L9** (ground-level pass-by, 2.5 s).

## 7. Best clips for the portrait preview

1. **P2 `openwheel_coastal_heli_portrait.mp4`** — best portrait clip: hero and
   rivals stay centred, cornering + pass, 5.00 s.
2. **P4 `mountain_pass_heli_portrait.mp4`** — best portrait environment clip.
3. **P1 `openwheel_coastal_chase_portrait.mp4`** — grid, launch, pack at speed.
4. **P3 `mountain_pass_chase_portrait.mp4`** — nitro chase, hills, pack.

All four portrait clips are native 1080 × 1620 renders, not crops.

## 8. Recommended clip selections for the next editing stage

Landscape, about 18 s (replaces the 10 old raw-clip slots, same total length):

| Time | Clip | In-point | Use |
| --- | --- | --- | --- |
| 0.00 – 5.50 | L2 open-wheel heli | 0.0 s | opening: open-wheel pack at speed in the sweeper, pass on the white car |
| 5.50 – 7.90 | L4 open-wheel tele | 0.0 s | high-speed insert: apex sweep |
| 7.90 – 11.40 | L3 open-wheel side | 0.0 s | close profile of the Apex GP, rivals |
| 11.40 – 14.30 | L8 Mountain Pass heli | 0.0 s | scenery change: Mountain Pass, pack in the right-hander |
| 14.30 – 16.80 | L7 Mountain Pass chase | 1.0 s → end | nitro, gantry, hills |
| 16.80 – 18.00 | L1 open-wheel chase (or L9 pass-by) | last 1.20 s | end on the orange car at speed (or close pass-by) |

Alternates: swap L8 with L9 for a fast cut; swap L3 with L6 if the endurance
class should get a slot in the landscape cut.

Portrait, about 18 s:

| Time | Clip | In-point | Use |
| --- | --- | --- | --- |
| 0.00 – 5.00 | P1 open-wheel chase | 0.0 s | grid, launch, pack |
| 5.00 – 10.00 | P2 open-wheel heli | 0.0 s | open-wheel corner battle |
| 10.00 – 14.00 | P3 Mountain Pass chase | 0.0 s | scenery change, nitro, right-hander |
| 14.00 – 18.00 | P4 Mountain Pass heli | 0.0 s | pack through the corner, end frame |

Notes for the editor: all clips start and end on moving cars (no freeze
frames to trim), all landscape clips use the same look as the old raw clips,
and the open-wheel/endurance clips share the Coastal sweeper timing with the
old clips (race time 4.5–10 s), so they can be cut against the old raw clips
(L2 ≈ old 03, L6, L7-style coverage).

## Summary

Captured: 9 landscape and 4 native portrait cinematic clips (open-wheel Apex
GP on Coastal Highway, endurance Sovereign 24 on Coastal Highway, Kestrel 07 on
Mountain Pass, plus a ground-level pass-by), 56.7 s, all QC checks passed on the
encoded files. Not captured: garage/showroom rotation, dedicated drift corner,
dedicated overtake shot, Desert Run and Tropical Circuit. Not checked:
real-time playback in an editor. No final video was edited; no covers or
existing footage were changed; nothing was committed or pushed.
