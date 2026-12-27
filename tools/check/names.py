"""Can the names over the shops be read? From the street, 7 m before each and 2 m lower, a look at 27 points of it: how many are hidden. python tools/check/names.py [data/baked] [other resort.json]: how many names are half hidden or worse."""
import json, sys
from pathlib import Path
import numpy as np
B = Path(sys.argv[1] if len(sys.argv) > 1 else "data/baked"); V = np.fromfile(B/"buildings.v.f32", "<f4").reshape(-1, 10); P = V[np.fromfile(B/"buildings.i.u32", "<u4").reshape(-1, 3)][:, :, :3].astype(float); mid = P.mean(1); span = np.abs(P - mid[:, None]).max((1, 2))
signs = json.loads(Path(sys.argv[2] if len(sys.argv) > 2 else B/"resort.json").read_text(encoding="utf8"))["signs"]; bad = []
for name, x, z, y, tx, tz, w in signs:
    c = np.array([x, y, z]); t = np.array([tx, 0, tz]); o = np.array([-tz, 0, tx]); eye = c + o * 7 - [0, 2, 0]; near = np.hypot(mid[:, 0] - x, mid[:, 2] - z) < 9 + span; a, e1, e2 = P[near, 0], P[near, 1] - P[near, 0], P[near, 2] - P[near, 0]; hidden = 0
    for u in np.linspace(-.46, .46, 9):
        for v in (-.16, 0, .16):
            d = c + t * u * w + [0, v, 0] - eye; q = np.cross(d, e2); det = (e1 * q).sum(1); ok = abs(det) > 1e-9; det = np.where(ok, det, 1); s = eye - a; i = (s * q).sum(1) / det; r = np.cross(s, e1); j = (r @ d) / det; k = (e2 * r).sum(1) / det
            hidden += bool((ok & (i >= 0) & (j >= 0) & (i + j <= 1) & (k > .35) & (k < .995)).any())  # what stands close before the eye does not count: one would step aside
    if hidden > 13: bad.append((hidden, name))
print(f"{len(signs)} names, {len(bad)} of them at least half hidden:", ", ".join(n.encode("ascii", "replace").decode() for _, n in sorted(bad, reverse=True)))
