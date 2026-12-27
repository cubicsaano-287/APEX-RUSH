#!/usr/bin/env bash
# Encodes the selected new captures (Dec 2026) into raw-clips/new-captures/{landscape,portrait}.
# Same ffmpeg settings as encode.sh. Existing raw clips are not touched.
cd "$(dirname "$0")"
FF="/c/Users/cubicsaano7832/.config/freebuff-desktop/runtimes/ffmpeg/launchers/ffmpeg"
OUT="/c/Users/cubicsaano7832/Desktop/APEX-RUSH/marketing/crazygames/raw-clips/new-captures"
mkdir -p "$OUT/landscape" "$OUT/portrait"
enc() {
  local take="$1" dest="$2"
  local n; n=$(ls "takes/$take" | grep -c '^f_.*jpg$')
  echo "=== $take -> $dest ($n frames)"
  "$FF" -y -hide_banner -loglevel error -framerate 60 -i "takes/$take/f_%05d.jpg" \
    -vf "format=rgb24,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
    -an -c:v libx264 -preset slow -crf 13 -profile:v high -level 4.2 \
    -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
    -movflags +faststart -r 60 "$OUT/$dest" || echo "ENCODE FAIL $take"
}
enc ow_chase4          landscape/openwheel_coastal_chase_landscape.mp4
enc ow_coastal_heli    landscape/openwheel_coastal_heli_landscape.mp4
enc ow_side3           landscape/openwheel_coastal_side_landscape.mp4
enc ow_tele3           landscape/openwheel_coastal_trackside_tele_landscape.mp4
enc end_coastal_chase  landscape/endurance_coastal_chase_landscape.mp4
enc end_coastal_heli   landscape/endurance_coastal_heli_landscape.mp4
enc mountain_chase2    landscape/mountain_pass_chase_landscape.mp4
enc mountain_heli2     landscape/mountain_pass_heli_landscape.mp4
enc mtn_pass2          landscape/mountain_pass_passby_landscape.mp4
enc portrait_ow_chase3 portrait/openwheel_coastal_chase_portrait.mp4
enc portrait_ow_heli   portrait/openwheel_coastal_heli_portrait.mp4
enc portrait_mtn_chase portrait/mountain_pass_chase_portrait.mp4
enc portrait_mtn_heli  portrait/mountain_pass_heli_portrait.mp4
echo "ALL ENCODED"
