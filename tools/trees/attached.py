"""Does every bough grow out of wood that is really drawn? At each level of detail, measure how far the foot of each bough is from the trunk and limbs of
that same level.  python attached.py public/trees   Exits with 1 if any bough starts in the air."""
import json, sys
import numpy as np
from scipy.spatial import cKDTree
D = sys.argv[1]; d = json.load(open(D + "/forest.json")); B = open(D + "/forest.bin", "rb").read(); g = lambda n, t: np.frombuffer(B, t, d["parts"][n][1], d["parts"][n][0])
P = g("pos", "<i2").reshape(-1, 4)[:, :3] / 32767 * d["size"]; I = g("idx", "<u2").astype(np.int64); R = g("rec", "<f4").reshape(-1, 12); bad = 0
def fill(r, step=.03): # points spread over the surface, and which way it faces there
    t = P[(I[r[0]:r[0] + r[1]] + r[2]).reshape(-1, 3)]; face = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); way = []; n = np.clip(np.ceil(np.linalg.norm(t - np.roll(t, 1, 1), axis=2).max(1) / step), 2, 60).astype(int); out = []
    for k in np.unique(n): a, b = np.meshgrid(np.arange(k + 1) / k, np.arange(k + 1) / k); m = a + b <= 1.0001; w = np.stack([1 - a[m] - b[m], a[m], b[m]], 1); out.append(np.einsum("sk,nkd->nsd", w, t[n == k]).reshape(-1, 3)); way.append(np.repeat(face[n == k], len(w), 0))
    return np.concatenate(out), np.concatenate(way)
# (boughs of conifers are rooted in the core of the trunk, where old stubs begin as well: up to its own thickness is attached)
for k in d["kinds"]:
    foot = R[k["first"]:k["first"] + k["count"], :3]; line = []
    for l, limit in enumerate((.06, .06, .10, .16, .30)): p, f = fill(k["lod"][l]["solid"]); e, i = cKDTree(p).query(foot); e = np.where(((foot - p[i]) * f[i]).sum(1) < 0, 0, e); thick = 0 if k["broad"] else k["r0"] * (np.clip(1 - foot[:, 1] / k["H"], 0, 1) ** .85 * .93 + .012); n = int((e > limit + thick * .75).sum()); bad += n; line.append(f"L{l} {n:3d} loose, worst {e.max() * 100:4.0f} cm")
    print(f"{k['name']:13s}", " | ".join(line))
print("boughs starting in the air:", bad); sys.exit(bad > 0)
