#!/usr/bin/env bash
# New captures (Dec 2026): open-wheel (Apex GP) on Coastal, endurance (Sovereign 24)
# on Coastal, Mountain Pass (Kestrel 07) and native portrait versions.
# Uses record-new.mjs (record.mjs plus an optional 10th arg <car> that selects the
# vehicle in the browser save before the page boots; no game or build file changes).
# args: clip env rig rigJson pre frames extra width height car
cd "$(dirname "$0")"
run() { echo "=== $1"; node record-new.mjs "$@" 2>&1 | grep -E "loaded|frames on disk|RECORD|EVAL" | cut -c1-240; }

# --- Landscape 1920x1080: open-wheel (Apex GP), Coastal ---
run ow_chase4         coastal chase      '{"dist":5.0,"height":1.38,"lookAhead":4.5,"lookUp":0.7,"fov":44,"fovSpeed":20,"lag":9,"shake":0.012}' 208 300 '' 1920 1080 apex-gp
run ow_coastal_heli   coastal heli       '{"back":11,"side":9,"height":11,"fov":34,"rate":2.6,"ff":0.94,"lookUp":0.6,"lookAhead":9,"sideSwing":2.5}' 480 330 '' 1920 1080 apex-gp
run ow_side3          coastal side       '{"lat":4.8,"side":1,"fwdFrom":2.4,"fwdTo":-1.4,"height":0.8,"fov":34,"rate":5,"ff":1,"lookUp":0.52,"lookFwd":0.3,"f0":0,"f1":300}' 250 210 '' 1920 1080 apex-gp
run ow_tele3          coastal trackside  '{"at":132,"lat":8.2,"height":2.3,"fov":24,"pan":14}' 548 144 '' 1920 1080 apex-gp

# --- Landscape 1920x1080: endurance (Sovereign 24), Coastal ---
run end_coastal_chase coastal chase      '{"dist":4.5,"height":1.12,"lookAhead":4.5,"lookUp":0.78,"fov":44,"fovSpeed":20,"lag":9,"shake":0.012}' 330 270 '' 1920 1080 sovereign-24
run end_coastal_heli  coastal heli       '{"back":11,"side":9,"height":11,"fov":34,"rate":2.6,"ff":0.94,"lookUp":0.6,"lookAhead":9,"sideSwing":2.5}' 500 300 '' 1920 1080 sovereign-24

# --- Landscape 1920x1080: Mountain Pass (Kestrel 07) ---
run mountain_chase2   mountain chase     '{"dist":4.5,"height":1.15,"lookAhead":4.5,"lookUp":0.72,"fov":46,"fovSpeed":22,"lag":9,"shake":0.012}' 440 270 '' 1920 1080 kestrel-07
run mountain_heli2    mountain heli      '{"back":11,"side":9,"height":11,"fov":34,"rate":2.6,"ff":0.94,"lookUp":0.6,"lookAhead":9,"sideSwing":2.5}' 480 228 '' 1920 1080 kestrel-07
run mtn_pass2         mountain trackside '{"at":132,"latFromLine":2.6,"height":0.42,"fov":42,"pan":12,"lookUp":0.5}' 640 150 '' 1920 1080 kestrel-07

# --- Native portrait 1080x1620 ---
run portrait_ow_chase3 coastal chase     '{"dist":6.0,"height":1.5,"lookAhead":5.0,"lookUp":0.6,"fov":50,"fovSpeed":20,"lag":9,"shake":0.012}' 208 300 '' 1080 1620 apex-gp
run portrait_ow_heli   coastal heli      '{"back":11,"side":9,"height":12,"fov":42,"rate":2.6,"ff":0.94,"lookUp":0.6,"lookAhead":9,"sideSwing":2.5}' 480 300 '' 1080 1620 apex-gp
run portrait_mtn_chase mountain chase    '{"dist":6.5,"height":1.6,"lookAhead":5.0,"lookUp":0.62,"fov":50,"fovSpeed":20,"lag":7,"shake":0.012}' 430 240 '' 1080 1620 kestrel-07
run portrait_mtn_heli  mountain heli     '{"back":11,"side":9,"height":12,"fov":42,"rate":2.6,"ff":0.94,"lookUp":0.6,"lookAhead":9,"sideSwing":2.5}' 480 240 '' 1080 1620 kestrel-07
echo "ALL DONE"
