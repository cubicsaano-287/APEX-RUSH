# APEX RUSH — CrazyGames preview videos (editable source)

Final files (outside the game package):

- `../../apex-rush-preview-landscape.mp4` — 1920 × 1080, 30 fps, H.264 High,
  yuv420p (bt709), 18.0 s, no audio track, ~39 MB.
- `../../apex-rush-preview-portrait.mp4` — 1080 × 1620, 30 fps, H.264 High,
  yuv420p (bt709), 18.1 s, no audio track, ~22.5 MB.

Both start and end on the cover art (landscape cover for the landscape cut;
the portrait cover scaled to 1080 × 1620 for the portrait cut). No black
frames, no cursor, no browser UI, no debug overlay.

## What is in the videos

Recorded from the current CrazyGames build (`dist-cg/`, rebuilt with
`npm run build:cg` before capture) served under `/crazygames/apex-rush/`
with gzip and no `/api`.

| Time | Content |
| --- | --- |
| 0.0–0.7 s | Cover frame |
| 0.7–9.2 s | Endless Drive: start countdown 3-2-1, GO, pack of AI rivals, APEX RUSH gantry, nitro boost |
| 9.2–14.6 s | Time Trial, Neon City, night + rain: GO, wet neon street, nitro |
| 14.6–17.4 s | Garage screen: Kestrel 07 rotated on the showroom turntable |
| 17.4–end | Cover frame |

The portrait cut is rendered by the game itself at 1080 × 1620 (the game
switches to its portrait layout), not rotated or letterboxed.

## Scripts and how they work

- `server.mjs` — static gzip server for `dist-cg/` on 127.0.0.1:4784.
- `lib.mjs` — small CDP client and headless Chrome launcher (needs `ws` or
  Bun/Node with global WebSocket; hard-coded repo and temp paths must be
  changed first).
- `record.mjs` — opens the game in headless Chrome (real GPU via ANGLE
  D3D11), records the three scenes with `Page.startScreencast` (JPEG frames
  with timestamps in `manifest.json`), and drives the car with real keyboard
  events. An in-page autopilot reads `window.__apex.vehicle` and
  `window.__apex.raceLine` to steer, brake for corners and hold nitro. The
  garage clip rotates the showroom car with a slow pointer drag.
  Use `Q=78` for 1920 × 1080 (about 40 fps capture; `Q=92` gave only ~20 fps).
- `build.mjs` — picks the clip windows from the manifests and writes the
  ffmpeg concat lists. The cover frames are JPEG copies of the cover PNGs
  (the concat demuxer applies one image decoder to all files).
- Encode command (run in the temp work folder with ffmpeg):
  `ffmpeg -f concat -safe 0 -i landscape-list.txt -vf "fps=30,format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -an -c:v libx264 -preset slow -crf 17 -profile:v high -level 4.2 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart -r 30 apex-rush-preview-landscape.mp4`

## Checks done on the final files

- Container/stream: H.264 High, yuv420p (tv, bt709), 1920 × 1080 and
  1080 × 1620, 30 fps, 18.03 s and 18.13 s, one video stream, no audio.
- `blackdetect` found no black segments.
- First and last frames are the cover art; contact sheets of each scene and
  each cut point were reviewed.
- Not checked: playback inside the CrazyGames portal (upload is manual).
- Landscape scenes were captured at about 40 fps; the portrait scenes at
  about 33–50 fps. Both are resampled to a 30 fps constant frame rate.
