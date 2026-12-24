#!/bin/zsh
# Measures the frame rate only while no other program is using the graphics chip, and checks again afterwards.
# Gives up after about 28 minutes. Never stops or changes other programs.
cd "$(dirname "$0")/.."
others() { python3 -I tools/gpu_who.py | grep -v WindowServer | awk '{s+=$1} END {printf "%d", s}'; }
for i in {1..100}; do
  a=$(others); if (( a < 13 )); then sleep 4; a=$(others); fi
  if (( a < 13 )); then
    echo "graphics chip free (others $a%), low power mode $(pmset -g | awk '/lowpowermode/{print $2}')"; node tools/fps.mjs '' 0.85; z=$(others); echo "others afterwards: $z%"
    if (( z < 20 )); then echo "FINISHED: valid"; exit 0; fi; echo "something else started during the test, trying again"
  fi
  sleep 11
done
echo "FINISHED: the graphics chip was never free long enough"
