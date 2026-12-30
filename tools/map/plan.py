# plan.py <mountain> <folder>: which squares the game has to paint from above for the fast map (paint.mjs), written to <folder>/plan.json.
import json, pathlib, sys
import numpy as np
from lib import Land, ROOT, span, tiles

land, work = Land(sys.argv[1]).heights(), pathlib.Path(sys.argv[2])
work.mkdir(parents=True, exist_ok=True)
have = tiles(land)
print({l: len(t) for l, t in have.items()}, sum(map(len, have.values())), "tiles")
# name of the size: across a square, metres; how high the eye stands over it; the level it is painted for
SIZES = {"n": (1024, 9000, 8), "i": (2048, 16000, 7), "j": (2048, 16000, 7), "m": (8192, 50000, 5), "w": (32768, 90000, 3)}
out = []
for name, (size, up, level) in SIZES.items():
    k = round(size / span(level))
    want = have[level]
    if name == "j":  # only where no n lies: the picture of level 7 shows the bare ground too
        want = {(x, y) for x, y in want if (2 * x, 2 * y) not in have[8]}
    for x, y in sorted({(x // k, y // k) for x, y in want}):
        cx, cz = -ROOT / 2 + (x + 0.5) * size, -ROOT / 2 + (y + 0.5) * size
        g = land.height(np.linspace(cx - size / 2, cx + size / 2, 9), np.linspace(cz - size / 2, cz + size / 2, 9), size / 8)
        out.append({"name": f"{name}_{x}_{y}", "x": cx, "z": cz, "y": round(float(g.mean()), 1), "size": size, "up": up})
(work / "plan.json").write_text(json.dumps(out))
print(len(out), "squares", {n: sum(o["name"][0] == n for o in out) for n in SIZES})
