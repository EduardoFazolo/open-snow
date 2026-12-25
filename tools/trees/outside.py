"""Do all faces look outwards? The game draws only the front of solid things, so a face wound the wrong way shows the inside of the far wall.
python outside.py public/trees   Exits with 1 if any solid part is inside out."""
import json, sys
import numpy as np
D = sys.argv[1]; d = json.load(open(D + "/forest.json")); B = open(D + "/forest.bin", "rb").read(); g = lambda n, t: np.frombuffer(B, t, d["parts"][n][1], d["parts"][n][0])
P = g("pos", "<i2").reshape(-1, 4)[:, :3] / 32767 * d["size"]; N = g("nrm", "i1").reshape(-1, 4)[:, :3] / 127; I = g("idx", "<u2").astype(np.int64); bad = 0
def share(r):
    if not r[1]: return None
    t = (I[r[0]:r[0] + r[1]] + r[2]).reshape(-1, 3); f = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]); a = np.linalg.norm(f, axis=1); return float((a * ((f * N[t].mean(1)).sum(1) > 0)).sum() / max(a.sum(), 1e-12))
for what, L in (("bough wood", [b["lod"][l]["solid"] for b in d["boughs"] for l in range(5)]), ("bough snow", [b["lod"][l][n] for b in d["boughs"] for l in range(5) for n in ("snow0", "snow1")]), ("trunks", [k["lod"][l]["solid"] for k in d["kinds"] for l in range(5)])):
    s = [x for x in map(share, L) if x is not None]; print(f"{what:11s} facing out: least {min(s):.2f}, middle {np.median(s):.2f}"); bad += min(s) < .9
sys.exit(bad > 0)
