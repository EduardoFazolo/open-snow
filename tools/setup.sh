#!/bin/bash
# Make a fresh checkout or worktree runnable. On the Mac the heavy files are cloned from the main checkout: instant, no disk used, and
# writing to your copy never touches anybody else's.   bash tools/setup.sh
set -e; cd "$(git rev-parse --show-toplevel)"; main="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"; mkdir -p data/baked shots
if [ "$main" != "$PWD" ]; then
  [ -e node_modules ] || cp -cR "$main/node_modules" node_modules 2>/dev/null || true
  for f in "$main"/data/baked/*; do [ -e "data/baked/$(basename "$f")" ] || cp -c "$f" data/baked/ 2>/dev/null || true; done
  for d in "$main"/mountains/*/maps; do m="mountains/$(basename "$(dirname "$d")")"; [ -e "$m/mountain.json" ] && [ ! -e "$m/maps" ] && cp -cR "$d" "$m/maps" 2>/dev/null || true; done  # other mountains, if they are there
fi
[ -e node_modules ] || npm ci
node tools/data.mjs get
