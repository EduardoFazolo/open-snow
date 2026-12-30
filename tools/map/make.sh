#!/bin/bash
# The whole fast map of a mountain and its place on the website: bash tools/map/make.sh <port> <mountain> [hour of its portrait: 16.5] [folder for the pictures of the ground]
# Your server runs on <port>, and the mountain stands in the game already (docs/MOUNTAINS.md); PYTHON=<the one tools/mountain/make.mjs made, py/bin/python beside its raw data>. Some 15 minutes, 3 GB in the folder; what is painted already is not painted again. How it works: docs/MAP.md
set -e; cd "$(git rev-parse --show-toplevel)"; port=$1 id=$2 hour=${3:-16.5} work=${4:-${TMPDIR:-/tmp}/open-snow-map/$2} python=${PYTHON:-python3}
[ -n "$id" ] || { sed -n 2,3p "$0"; exit 1; }
chrome() { bash tools/turn.sh node "$@"; } # one at a time with everybody else on this machine
$python tools/map/plan.py "$id" "$work"
for size in m i n j; do chrome tools/map/paint.mjs "$port" "$id" "$work" $size; done
$python tools/map/bake.py "$id" "$work"
$python tools/map/about.py "$id"
chrome tools/map/first.mjs "$port" "$id"
chrome tools/site/pictures.mjs "$port" "$id" "$hour"
chrome tools/site/pictures.mjs "$port" "$id" "$(node -p "(JSON.parse(require('fs').readFileSync('public/maps/$id/map.json')).hour ?? 15) + 0.2")" "public/maps/$id" map,maptall
node tools/site/ready.mjs
echo "the map of $id is ready: look at http://localhost:$port/map.html?m=$id, then node tools/data.mjs put, and commit"
