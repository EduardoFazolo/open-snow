#!/bin/bash
# Put finished work on main: rebase, test, really open the game, push, then refresh the checkout that is played from.
#   git commit first, then: bash tools/ship.sh
set -e; cd "$(git rev-parse --show-toplevel)"; main="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"; L="${TMPDIR:-/tmp}/open-snow-ship"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "commit your changes first"; exit 1; }
until mkdir "$L" 2>/dev/null; do p=$(cat "$L/pid" 2>/dev/null || true); if [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; then rm -rf "$L"; fi; sleep 2; done; echo $$ > "$L/pid"
port=$((5400 + RANDOM % 400)); server=; trap 'rm -rf "$L"; [ -n "$server" ] && kill $server 2>/dev/null' EXIT
git fetch -q origin; git rebase origin/main || { echo "conflict: solve it keeping BOTH sides' intent, git rebase --continue, then run this again"; exit 1; }
node tools/data.mjs get; node --test tests/*.test.js
npx vite --port $port --strictPort > "$L/server.log" 2>&1 & server=$!
for i in $(seq 90); do curl -s -o /dev/null "http://localhost:$port/" && break; kill -0 $server 2>/dev/null || { echo "the test server did not start (stop your own server in this checkout first):"; head -5 "$L/server.log"; exit 1; }; sleep 1; done # a busy Mac needs longer than a few seconds
bash tools/turn.sh node tools/check/smoke.mjs $port
bash tools/turn.sh node tools/check/warm.mjs $port
bash tools/turn.sh node tools/check/budget.mjs $port
git push origin HEAD:main
if [ "$main" != "$PWD" ] && [ "$(git -C "$main" branch --show-current)" = main ]; then git -C "$main" pull -q --ff-only && (cd "$main" && node tools/data.mjs get) || echo "main checkout not refreshed (it has local changes): tell the lead"; fi
echo "shipped $(git rev-parse --short HEAD)"
