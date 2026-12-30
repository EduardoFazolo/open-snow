"""Ropes seen from the air, on made-up ground where the right answer is known. Run by tests/ropes.test.js."""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"mountain")); import ropes
N = 400; out = {}; up = lambda x: [[x, 790], [x, 10]]  # 800 m square, 2 m cells
open_ = np.zeros((N, N)); open_[20:380, 195:197] = open_[20:380, 203:205] = 12; open_[100, 260] = 9  # two ropes 5 m beside the line of a cable car, and one real tree farther off
m = ropes.seen(open_, [("cable_car", up(400))], 0, 0); out["ropes"] = [int((open_ > 0).sum()) - 1, int(m.sum())]; out["tree"] = bool(m[100, 260])
wood = (np.random.default_rng(3).random((N, N)) < .2) * 15.  # a wood that nobody cut, far below a cable car
out["under"] = int(ropes.seen(wood, [("cable_car", up(400))], 0, 0).sum())
g = ropes.seen(wood, [("gondola", up(400))], 0, 0); c = np.nonzero(g.any(0))[0]; out["cut"] = [int(c.min() * 2 + 1 - 400), int(c.max() * 2 + 1 - 400)]  # a gondola's strip through it
out["rails"] = int(ropes.seen(wood, [("magic_carpet", up(400)), ("station", up(300))], 0, 0).sum())
print(json.dumps(out))
