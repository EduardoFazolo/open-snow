"""Are two walls drawn in the same place? They flicker through each other. python tools/check/twice.py [data/baked]: how much wall lies double, and where."""
import sys, pathlib, collections
import numpy as np
from shapely import Polygon, STRtree
b = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data/baked"); v = np.fromfile(b / "buildings.v.f32", "<f4").reshape(-1, 10).astype(float); t = np.fromfile(b / "buildings.i.u32", "<u4").reshape(-1, 3)
p = v[t][..., :3]; n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); size = np.linalg.norm(n, axis=1); kind = v[t[:, 0], 8]
keep = (size > .4) & (abs(n[:, 1]) < .05 * size) & ((kind == 0) | (kind == 11)); p, n, size, kind, seed = p[keep], n[keep], size[keep], kind[keep], v[t[keep, 0], 9]
d = n / size[:, None]; mid = p.mean(1); found = collections.Counter(); where = {}; total = 0.
tree = STRtree([Polygon(q[:, [0, 2]]).envelope.buffer(.02) for q in p]); A, B = tree.query(tree.geometries, predicate="intersects")
ok = (A < B) & (abs((d[A] * d[B]).sum(1)) > .9995); A, B = A[ok], B[ok]; gap = abs(((mid[A] - mid[B]) * d[A]).sum(1)); ok = gap < .05; A, B = A[ok], B[ok]
for i, j in zip(A, B):
    if d[i] @ d[j] < 0: continue  # back to back: only one is seen
    e = np.array([-d[i, 2], 0, d[i, 0]]); f = lambda q: Polygon([(x @ e, x[1]) for x in q]); a = f(p[i]).buffer(0).intersection(f(p[j]).buffer(0)).area
    if a > .15: k = (float(seed[i]), float(seed[j]), kind[i] + kind[j]); found[k] += a; total += a; where[k] = mid[i].round(1).tolist()
print(f"{len(p)} pieces of wall, {total:.0f} m2 double in {len(found)} pairs of houses, same house {sum(a for k, a in found.items() if k[0] == k[1]):.0f}")
for k, a in found.most_common(25): print(f"{a:7.1f} m2", k, where[k])
