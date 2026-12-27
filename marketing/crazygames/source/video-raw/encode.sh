#!/usr/bin/env bash
# Encodes the raw JPEG frame sequences to high-bitrate H.264 MP4 (1080p60, bt709).
cd "$(dirname "$0")"
FF="/c/Users/cubicsaano7832/.config/freebuff-desktop/runtimes/ffmpeg/launchers/ffmpeg"
OUT="/c/Users/cubicsaano7832/Desktop/APEX-RUSH/marketing/crazygames/raw-clips"
mkdir -p "$OUT"
for d in takes/[0-9]*/; do
  c=$(basename "$d")
  n=$(ls "$d" | grep -c '^f_.*jpg$')
  echo "=== $c ($n frames)"
  "$FF" -y -hide_banner -loglevel error -framerate 60 -i "$d/f_%05d.jpg" \
    -vf "format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
    -an -c:v libx264 -preset slow -crf 13 -profile:v high -level 4.2 \
    -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
    -movflags +faststart -r 60 "$OUT/$c.mp4" || echo "ENCODE FAIL $c"
done
ls -la "$OUT"
