"""Last step of the bake: hand-made places, then the game's own files.  usage: finish.py <fresh bake> <data/baked>
Order: bake_terrain, bake_resort, bake_roads, bake_lanes (all into the fresh folder), then this, then tools/resort/houses.py (docs/HOUSES.md), or the houses fall back to boxes. Last of all, after walls and stones: tools/bury.py."""
import json, sys, shutil
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import H, NORTH, W, WEST, by_hand
new, out = map(Path, sys.argv[1:3]); hand = by_hand("finish.json", {})
# Only what lies there all winter belongs in the map, never a bank of snow seen on one film's day.
a = np.fromfile(new/"height_2m.f32", "<f4").reshape(H, W).astype(np.float64); X, Z = np.arange(W)*2+WEST+1, np.arange(H)*2+NORTH+1
def ramp(x, z, dx, dz, x0, x1, z0, z1, top, soft=1.6):
    """A flat heap of snow at one altitude, in local metres (z along dx dz), easing down over `soft` metres at the sides and three times that at the far end."""
    i, j = np.nonzero(abs(X-x) < 40)[0], np.nonzero(abs(Z-z) < 40)[0]; L = np.hypot(dx, dz); dx, dz = dx/L, dz/L; u, v = X[i][None]-x, Z[j][:, None]-z; p, q = u*dz-v*dx, u*dx+v*dz
    e = lambda t: t*t*(3-2*t); k = e(np.clip((p-x0)/soft+1, 0, 1))*e(np.clip((x1-p)/soft+1, 0, 1))*e(np.clip((q-z0)/soft+1, 0, 1))*e(np.clip((z1-q)/(3*soft)+1, 0, 1)); s_ = np.ix_(j, i); a[s_] += np.maximum(top-a[s_], 0)*k
for h in hand.get("heaps", []): ramp(**h)
# The game reads this grid through a cubic B-spline, which rounds everything off. Storing spline coefficients makes the surface pass through the real heights.
s = nd.spline_filter(a, 3, output=np.float64, mode="mirror"); s = np.clip(s, a - 2.5, a + 2.5); print("sharpening, 1st to 99th percentile", np.percentile(s[::7, ::7] - a[::7, ::7], [1, 99]).round(2), "m"); s.astype("<f4").tofile(out/"height_2m.f32")
co = np.fromfile(new/"control_4m.rgba", np.uint8).reshape(H//2, W//2, 4)
co.tofile(out/"control_4m.rgba")
own = hand.get("shells", [])  # surveyed houses that the mountain's own built.js builds by hand
V = np.fromfile(new/"buildings.v.f32", "<f4").reshape(-1, 10); I = np.fromfile(new/"buildings.i.u32", "<u4").reshape(-1, 3); x0, z0, x1, z1 = hand.get("around", [0] * 4); near = (V[:, 0] > x0) & (V[:, 0] < x1) & (V[:, 2] > z0) & (V[:, 2] < z1); drop = np.zeros(len(V), bool); gone = 0
for k in np.unique(V[near, 9]):
    m = near & (V[:, 9] == k); e = V[m][:, [0, 2]]; mid = (e.min(0) + e.max(0)) / 2
    if min(np.hypot(*(mid - o)) for o in own) < 2.5: drop |= m; gone += 1
assert gone == len(own), gone
to = np.cumsum(~drop) - 1; I = I[~drop[I].any(1)]; V[~drop].tofile(out/"buildings.v.f32"); to[I].astype("<u4").tofile(out/"buildings.i.u32")
B = np.fromfile(new/"buildings.box.f32", "<f4").reshape(-1, 6); more = []
for b in hand.get("boxes", []):
    row = [*b["at"], np.arctan2(*b["turn"]), *b["half"], b["top"]]
    if "for" in b: B[np.hypot(B[:, 0]-b["for"][0], B[:, 1]-b["for"][1]).argmin()] = row
    else: more.append(row)
np.r_[B, np.array(more, "<f4").reshape(-1, 6)].astype("<f4").tofile(out/"buildings.box.f32")
for n in ("resort.json", "terrain.json", "trees.f32", "trees.cells.u32", "lanes_8m.f32", "roads_4m.rg8", "lamps.f32"): (new/n).exists() and shutil.copy(new/n, out/n)
