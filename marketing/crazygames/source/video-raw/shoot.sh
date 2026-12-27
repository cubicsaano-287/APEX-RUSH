#!/usr/bin/env bash
# Records the raw-clip sample set. Each clip is its own fresh run of the build.
cd "$(dirname "$0")"
run() { echo "=== $1"; node record.mjs "$@" 2>&1 | grep -E "loaded|frames on disk|RECORD|EVAL" | cut -c1-220; }

run 01_grid_orbit coastal orbit '{"ang0":-150,"rate":26,"radius":6.6,"h0":1.05,"h1":0.2,"dur":5.5,"fov":38,"rate2":9,"ff":0.92}' 95 330
run 02_launch_chase_low coastal chase '{"dist":4.5,"height":1.12,"lookAhead":4.5,"lookUp":0.78,"fov":44,"fovSpeed":20,"lag":9,"shake":0.012}' 110 360
run 03_straight_heli coastal heli '{"back":11,"side":9,"height":11,"fov":34,"rate":2.6,"ff":0.94,"lookUp":0.6,"lookAhead":9,"sideSwing":2.5}' 470 390
run 04_corner_side_dolly coastal side '{"lat":4.8,"side":1,"fwdFrom":3.6,"fwdTo":-3.2,"height":0.85,"fov":34,"rate":5,"ff":0.9,"lookUp":0.55,"lookFwd":0.6,"f0":0,"f1":360}' 530 360
run 05_trackside_tele_apex coastal trackside '{"at":124,"lat":8.4,"height":2.6,"fov":25,"pan":9}' 470 420
run 06_trackside_low_pass coastal trackside '{"at":100,"latFromLine":3.4,"height":0.45,"fov":46,"pan":10,"lookUp":0.5}' 655 240
run 07_front_trackback coastal side '{"lat":1.7,"side":1,"fwdFrom":7.6,"fwdTo":6.3,"height":0.8,"fov":42,"rate":4,"ff":0.88,"lookUp":0.55,"lookFwd":0,"f0":0,"f1":360}' 630 330
run 08_rear_wheel_low coastal side '{"lat":1.75,"side":1,"fwdFrom":-3.4,"fwdTo":-2.3,"height":0.4,"fov":28,"rate":16,"ff":1,"lookUp":0.42,"lookFwd":0.5,"f0":0,"f1":300}' 355 270
run 09_neon_chase_rain neon chase '{"dist":4.6,"height":1.15,"lookAhead":4.6,"lookUp":0.8,"fov":44,"fovSpeed":20,"lag":9,"shake":0.012}' 430 250 '&time=night&weather=rain&fx=high'
run 10_neon_trackside_low neon trackside '{"at":56,"latFromLine":3.0,"height":0.42,"fov":44,"pan":10,"lookUp":0.5}' 430 210 '&time=night&weather=rain&fx=high'
echo "ALL DONE"
