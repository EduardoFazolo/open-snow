#!/bin/bash
# One machine, many agents: wait for a turn before anything that opens a browser or loads the graphics chip.
#   bash tools/turn.sh node tools/check/views.mjs ...          one of two places
#   ALONE=1 bash tools/turn.sh node tools/check/pace.mjs ...   both places, for speed measurements
# Keep a turn short (about a minute). A turn whose owner died is freed by itself.
Q="${TMPDIR:-/tmp}/open-snow-turns"; mkdir -p "$Q"; got=()
free() { for s in "${got[@]}"; do rm -rf "$s"; done; got=(); }; trap free EXIT; trap 'exit 130' INT TERM
take() { if mkdir "$1" 2>/dev/null; then echo $$ > "$1/pid"; got+=("$1"); return 0; fi; p=$(cat "$1/pid" 2>/dev/null); if [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; then rm -rf "$1"; fi; return 1; }
while :; do
  if [ -n "$ALONE" ]; then if take "$Q/a"; then n=0; until take "$Q/b"; do sleep 1; n=$((n+1)); [ $n -gt 240 ] && break; done; [ ${#got[@]} -eq 2 ] && break; free; fi
  else take "$Q/b" && break; take "$Q/a" && break; fi
  sleep $((1 + RANDOM % 3))
done
"$@"
