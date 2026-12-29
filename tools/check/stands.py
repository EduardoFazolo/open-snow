"""Does everything stand on the ground? python3 tools/check/stands.py <raw with true mnt> <baked> [<baked to compare with>]
Houses: the lowest edge of every shell against the snow under each of its lowest corners. Lifts: snow under pylons and stations, against the laser's bare ground there."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
RAW = Path(sys.argv[1]); out = {}
def bare(x, z):
    h = np.full(len(x), np.nan)
    for i, (a, b) in enumerate(zip(x, z)):
        X, Z = int((a - here.WEST) // 2000) * 2000 + here.WEST, int((b - here.NORTH) // 2000) * 2000 + here.NORTH; f = RAW/"mnt"/f"{here.OX + X}_{here.OY - Z - 2000}.bil"
        if f.exists(): m = np.memmap(f, "<f4", "r", shape=(2000, 2000)); h[i] = nd.map_coordinates(np.asarray(m[max(int(b - Z) - 2, 0):int(b - Z) + 3, max(int(a - X) - 2, 0):int(a - X) + 3], float), [[b - Z - .5 - max(int(b - Z) - 2, 0)], [a - X - .5 - max(int(a - X) - 2, 0)]], order=1, mode="nearest")[0]
    return h
for D in map(Path, sys.argv[2:]):
    H = np.memmap(D/"height_2m.f32", "<f4", "r", shape=(here.H, here.W)); snow = lambda x, z: nd.map_coordinates(H, [(z - here.NORTH) / 2 - .5, (x - here.WEST) / 2 - .5], order=3, prefilter=False)
    V = np.fromfile(D/"buildings.v.f32", "<f4").reshape(-1, 10); o = np.argsort(V[:, 9], kind="stable"); V = V[o]; cut = np.flatnonzero(np.diff(V[:, 9])) + 1; air, deep = [], []
    g = snow(V[:, 0], V[:, 2])
    for p, q in zip(np.r_[0, cut], np.r_[cut, len(V)]):
        y = V[p:q, 1]; low = y < y.min() + .3; air.append((y[low] - g[p:q][low]).max()); deep.append((g[p:q] - y.max()).max())
    air, deep = np.array(air), np.array(deep); R = json.loads((D/"resort.json").read_text()); P, S = [], []
    for l in R["lifts"]:
        a = np.array(l["pts"], float); S += [a[0], a[-1]]; P += list(a[1:-1])
    S, P = np.array(S), np.array(P); name = lambda f: f"median {np.nanmedian(f):.2f} m, 1 to 99 %: {np.nanpercentile(f, 1):.2f} to {np.nanpercentile(f, 99):.2f}"
    print(f"== {D}\nhouses {len(air)}: lowest edge above the snow at {(air > .05).sum()}, worst {air.max():.2f} m; buried whole {(deep > 0).sum()}")
    for n, q in (("pylons", P), ("stations", S)):
        inside = (abs(q[:, 0]) < 8900) & (abs(q[:, 2]) < 7900); q = q[inside]; s = snow(q[:, 0], q[:, 2]); d = s - bare(q[:, 0], q[:, 2]); print(f"{n} {len(q)}: snow over bare laser ground {name(d)}; rope over snow {name(q[:, 1] - s)}"); out.setdefault(n, []).append((q, s))
if len(sys.argv) > 3:
    for n, v in out.items():
        m = v[0][1] - v[1][1]; w = np.argsort(-abs(m))[:4]; print(f"{n}: snow height first against second, median {np.median(m):+.3f} m, 5 to 95 % {np.percentile(m, 5):+.2f} to {np.percentile(m, 95):+.2f}; largest " + ", ".join(f"{m[i]:+.2f} at ({v[0][0][i][0]:.0f}, {v[0][0][i][2]:.0f})" for i in w))
