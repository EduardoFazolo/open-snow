"""Does every piece of snow sit on something? For each bough, level and load: split the snow into separate pieces and measure how far each is from the
nearest wood or needles it could lie on.  python floating.py public/trees   Prints the worst pieces; exits with 1 if any hangs free."""
import json, sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
D = sys.argv[1]; d = json.load(open(D + "/forest.json")); B = open(D + "/forest.bin", "rb").read(); g = lambda n, t: np.frombuffer(B, t, d["parts"][n][1], d["parts"][n][0])
P = g("pos", "<i2").reshape(-1, 4)[:, :3] / 32767 * d["size"]; I = g("idx", "<u2").astype(np.int64); bad = 0
def fill(r, step=.02): # points spread over the triangles
    if not r[1]: return np.empty((0, 3))
    t = P[(I[r[0]:r[0] + r[1]] + r[2]).reshape(-1, 3)]; n = np.maximum(2, np.ceil(np.linalg.norm(t - np.roll(t, 1, 1), axis=2).max(1) / step).astype(int)); out = []
    for k in np.unique(n): a, b = np.meshgrid(np.arange(k + 1) / k, np.arange(k + 1) / k); m = a + b <= 1.0001; w = np.stack([1 - a[m] - b[m], a[m], b[m]], 1); out.append((w[None, :, :, None] * t[n == k][:, None]).sum(2).reshape(-1, 3))
    return np.concatenate(out)
for b in d["boughs"]:
    bare = b["species"] in ("larch", "broad") or b["name"].startswith("dead")
    for l, s in enumerate(b["lod"]):
        # on bare trees only the branch itself counts, and the full-detail one: that is what must be seen under the snow
        hold = cKDTree(np.concatenate([fill(s["solid"]), fill(s["leaf"])])) ; wood = cKDTree(fill(s["solid"])) if s["solid"][1] else None
        for n in ("snow0", "snow1"):
            o, c, base = s[n]
            if not c: continue
            t = (I[o:o + c] + base).reshape(-1, 3); u, v = np.unique(t, return_inverse=True); v = v.reshape(-1, 3); k, lab = connected_components(coo_matrix((np.ones(len(v) * 2), (np.r_[v[:, 0], v[:, 1]], np.r_[v[:, 1], v[:, 2]])), (len(u),) * 2), directed=False)
            dist, dw = hold.query(P[u])[0], wood.query(P[u])[0] if wood else np.zeros(len(u)); lone = [(np.where(lab == i)[0]) for i in range(k)]; gap = np.array([dist[q].min() for q in lone]); gw = np.array([dw[q].min() for q in lone]); limit = [.03, .03, .04, .09, .15][l]; free = gw > [.04, .04, .05, .09, 9][l] if bare else gap > limit; bad += int(free.sum())
            print(f"{b['name']:8s} L{l} {n} pieces {k:3d}  furthest from anything {gap.max() * 100:5.1f} cm  {free.sum()} free" + (f"  from a branch {gw.max() * 100:5.1f} cm" if bare else ""))
for b in d["boughs"]: # open edges: snow must be a closed body
    for n in ("snow0", "snow1"):
        o, c, base = b["lod"][0][n]
        if not c: continue
        _, v = np.unique(np.round(P[(I[o:o + c] + base)] * 1e4).astype(int), axis=0, return_inverse=True); v = v.reshape(-1, 3); e = np.sort(np.r_[v[:, :2], v[:, 1:], v[:, [2, 0]]], 1); e = e[e[:, 0] != e[:, 1]]; once = (np.unique(e, axis=0, return_counts=True)[1] == 1).sum(); print(b["name"], n, "open edges", once) if once > 20 else None
print("hanging free:", bad); sys.exit(bad > 0)
