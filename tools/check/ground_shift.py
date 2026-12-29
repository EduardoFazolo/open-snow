"""Does the ground lie where the laser says? python3 tools/check/ground_shift.py <folder with *.bil ground, 1 m> <point folder>...
Per file of points: on open land of 4 to 35 degrees, how far east and south the map must be moved to fit the ground points best, and what is left in height."""
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
MNT = Path(sys.argv[1])
def one(f):
    d = np.load(f); k = d["c"] == 2; x, y, z = (d[n][k].astype(np.float64) for n in "xyz")
    if len(x) > 400000: s = np.random.default_rng(1).choice(len(x), 400000, replace=False); x, y, z = x[s], y[s], z[s]
    A, B, n = np.zeros((3, 3)), np.zeros(3), 0; keep = []
    for X in np.unique(np.floor((x - here.WEST) / 2000)).astype(int) * 2000 + here.WEST: # the squares of the near map
        for Z in np.unique(np.floor((z - here.NORTH) / 2000)).astype(int) * 2000 + here.NORTH:
            m = (x > X + 6) & (x < X + 1994) & (z > Z + 6) & (z < Z + 1994); g = MNT / f"{here.OX + X}_{here.OY - Z - 2000}.bil"
            if m.sum() < 500 or not g.exists(): continue
            i0, i1, j0, j1 = int(x[m].min() - X) - 5, int(x[m].max() - X) + 6, int(z[m].min() - Z) - 5, int(z[m].max() - Z) + 6; i0, j0 = max(i0, 0), max(j0, 0)
            h = np.asarray(np.memmap(g, "<f4", "r", shape=(2000, 2000))[j0:j1, i0:i1], np.float64); q = nd.gaussian_filter(h, 1); gz, gx = np.gradient(q); rough = np.abs(h - q)
            at = lambda a: nd.map_coordinates(a, [z[m] - Z - .5 - j0, x[m] - X - .5 - i0], order=1); a, b = at(gx), at(gz); s = np.degrees(np.arctan(np.hypot(a, b))); e = y[m] - at(h); o = (s > 4) & (s < 35) & (np.abs(e) < 1) & (at(rough) < .12)
            keep.append(np.stack([a[o], b[o], np.ones(o.sum()), e[o]], 1))
    if not keep or sum(map(len, keep)) < 2000: return Path(f).stem, None
    K = np.concatenate(keep)
    for _ in range(3): p = np.linalg.lstsq(K[:, :3], K[:, 3], rcond=None)[0]; r = K[:, 3] - K[:, :3] @ p; K = K[np.abs(r) < 3 * np.median(np.abs(r)) + .02]
    return Path(f).stem, (-p[0], -p[1], p[2], np.median(np.abs(K[:, 3])), np.median(np.abs(r)), len(K), min(np.ptp(K[:, 0]), np.ptp(K[:, 1])))
if __name__ == "__main__":
    F = [f for d in sys.argv[2:] for f in sorted(Path(d).glob("*.npz"))]
    with ProcessPoolExecutor(3) as ex: R = list(ex.map(one, F))
    G = np.array([r for _, r in R if r]); print(f"{len(G)} of {len(F)} squares have enough gentle open ground")
    for n, r in R:
        if r and np.hypot(r[0], r[1]) > .25: print(f"   {n}: map must move {r[0]:+.2f} m east, {r[1]:+.2f} m south")
    for i, n in enumerate(("move east", "move south", "height")): print(f"{n:11s} middle {np.median(G[:, i]):+.3f} m, 5 to 95 %: {np.percentile(G[:, i], 5):+.3f} to {np.percentile(G[:, i], 95):+.3f}")
    print(f"height left over on gentle ground, middle {np.median(G[:, 3]):.3f} m")
