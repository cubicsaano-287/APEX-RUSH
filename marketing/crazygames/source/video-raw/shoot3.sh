#!/usr/bin/env bash
cd "$(dirname "$0")"
run() { echo "=== $1"; node record.mjs "$@" 2>&1 | grep -E "loaded|frames on disk|RECORD|EVAL" | cut -c1-220; }
run 05_trackside_tele_apex coastal trackside '{"at":118,"lat":8.6,"height":2.2,"fov":22,"pan":9}' 640 200
run 06_trackside_low_pass coastal trackside '{"at":104,"latFromLine":2.6,"height":0.42,"fov":42,"pan":12,"lookUp":0.5}' 690 120
echo "ALL DONE 3"
