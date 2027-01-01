#!/bin/bash
# One machine, many agents: wait for a turn before anything that opens a browser or loads the graphics chip.
#   bash tools/turn.sh node tools/check/views.mjs ...          one of two places
#   ALONE=1 bash tools/turn.sh node tools/check/pace.mjs ...   both places, for speed measurements
# Keep a turn short (about a minute). A turn whose owner died is freed by itself.
# On the Windows PC there is one turn at a time. Nowhere does a turn begin while the computer is short of memory: it waits five minutes, then gives up (75).
# First come, first served: whoever waits leaves a note in `line` and only the oldest may take a place. Without it a job that wants both held one of them idle for minutes while others slipped into the second.
# Finished work goes before work that is still being tried: tools/ship.sh asks with AHEAD=<seconds>. Nothing else does.
Q="${TMPDIR:-/tmp}/open-snow-turns"; mkdir -p "$Q/line"; got=(); note=""
free() { for s in "${got[@]}"; do rm -rf "$s"; done; got=(); }; trap 'free; [ -n "$note" ] && rm -f "$note"' EXIT; trap 'exit 130' INT TERM
first() { local f p; for f in $(ls "$Q/line" | sort -n); do p=${f#*-}; [ "$p" = $$ ] && return 0; kill -0 "$p" 2>/dev/null && return 1; rm -f "$Q/line/$f"; done; return 0; }
take() { if mkdir "$1" 2>/dev/null; then echo $$ > "$1/pid"; got+=("$1"); return 0; fi; p=$(cat "$1/pid" 2>/dev/null); if [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; then rm -rf "$1"; fi; return 1; }
[ "$(uname)" = Darwin ] || ALONE=1
# Called again by a script that already has its turn: no second wait. The outer one held its place while the inner one stood in line for it, and nobody got on for a quarter of an hour.
held=0; for k in a b; do [ -n "$IN_TURN" ] && [ "$(cat "$Q/$k/pid" 2>/dev/null)" = "$IN_TURN" ] && held=$((held+1)); done
if [ $held -gt 0 ]; then
  if [ -n "$ALONE" ] && [ "$(uname)" = Darwin ] && [ $held -lt 2 ]; then echo "turn.sh: this needs both places, but the turn it runs in holds one: start the outer one with ALONE=1" >&2; exit 64; fi
  trap - EXIT; exec "$@"
fi
roomy() {
  if [ "$(uname)" = Darwin ]; then [ "$(sysctl -n kern.memorystatus_vm_pressure_level 2>/dev/null || echo 1)" -lt 2 ]
  else [ "$(awk '/^MemFree/ { print int($2 / 1024) }' /proc/meminfo 2>/dev/null || echo 99999)" -ge "${ROOM:-9000}" ]; fi
}
n=0; until roomy; do [ $n -eq 0 ] && echo "turn.sh: little memory left, waiting" >&2; sleep 10; n=$((n+1)); [ $n -gt 30 ] && { echo "turn.sh: still little memory, try later" >&2; exit 75; }; done
note="$Q/line/$(($(date +%s) - ${AHEAD:-0}))-$$"; : > "$note"
while :; do
  first || { sleep 1; continue; }
  if [ -n "$ALONE" ]; then if take "$Q/a"; then n=0; until take "$Q/b"; do sleep 1; n=$((n+1)); [ $n -gt 240 ] && break; done; [ ${#got[@]} -eq 2 ] && break; free; fi
  else take "$Q/b" && break; take "$Q/a" && break; fi
  sleep 1
done
rm -f "$note"; note=""; export IN_TURN=$$
"$@"
