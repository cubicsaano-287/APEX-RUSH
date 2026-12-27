#!/usr/bin/env bash
cd "$(dirname "$0")"
run() { echo "=== $1"; node record.mjs "$@" 2>&1 | grep -E "loaded|frames on disk|RECORD|EVAL" | cut -c1-220; }
run 04_side_dolly_nitro coastal side '{"lat":4.6,"side":1,"fwdFrom":3.4,"fwdTo":-3.4,"height":0.85,"fov":34,"rate":5,"ff":0.9,"lookUp":0.55,"lookFwd":0.6,"f0":0,"f1":240}' 360 240
run 05_trackside_tele_apex coastal trackside '{"at":118,"lat":8.6,"height":2.2,"fov":22,"pan":9}' 640 300
run 06_trackside_low_pass coastal trackside '{"at":104,"latFromLine":2.6,"height":0.42,"fov":42,"pan":12,"lookUp":0.5}' 640 215
run 08_rear_wheel_low coastal side '{"lat":2.5,"side":1,"fwdFrom":-5.4,"fwdTo":-4.4,"height":0.62,"fov":36,"rate":16,"ff":1,"lookUp":0.62,"lookFwd":1.0,"f0":0,"f1":240}' 360 240
run 10_neon_heli neon heli '{"back":11,"side":8,"height":10,"fov":36,"rate":2.8,"ff":0.94,"lookUp":0.5,"lookAhead":8,"sideSwing":2.0}' 430 250 '&time=night&weather=rain&fx=high'
echo "ALL DONE 2"
