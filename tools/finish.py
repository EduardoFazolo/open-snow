"""Last step of the bake: hand-made places, then the game's own files.  usage: finish.py <fresh bake> <data/baked>
Order: bake_terrain, bake_resort, bake_roads, bake_lanes (all into the fresh folder), then this."""
import json, sys, shutil
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
new, out = map(Path, sys.argv[1:3]); W, H = 9000, 8000
a = np.fromfile(new/"height_2m.f32", "<f4").reshape(H, W).astype(np.float64); X, Z = np.arange(W)*2-9000+1, np.arange(H)*2-8000+1
def bank(x, z, sx, sz, h, turn=0.0):
    i, j = np.nonzero(abs(X-x) < 14)[0], np.nonzero(abs(Z-z) < 14)[0]; u, v = X[i][None]-x, Z[j][:, None]-z; p, q = u*np.cos(turn)+v*np.sin(turn), -u*np.sin(turn)+v*np.cos(turn); a[np.ix_(j, i)] += h*np.exp(-((p/sx)**2+(q/sz)**2))
bank(-3965.6, 825.6, 4.0, 2.5, 1.05, -.35); bank(-3969.6, 823, 2.6, 2.0, .45, -.45); bank(-3981, 818, 1.8, 6, .35, .38)
def ramp(x, z, dx, dz, x0, x1, z0, z1, top, soft=1.6):
    """A flat heap of snow at one altitude, in local metres (z along dx dz), easing down over `soft` metres at the sides and three times that at the far end."""
    i, j = np.nonzero(abs(X-x) < 40)[0], np.nonzero(abs(Z-z) < 40)[0]; L = np.hypot(dx, dz); dx, dz = dx/L, dz/L; u, v = X[i][None]-x, Z[j][:, None]-z; p, q = u*dz-v*dx, u*dx+v*dz
    e = lambda t: t*t*(3-2*t); k = e(np.clip((p-x0)/soft+1, 0, 1))*e(np.clip((x1-p)/soft+1, 0, 1))*e(np.clip((q-z0)/soft+1, 0, 1))*e(np.clip((z1-q)/(3*soft)+1, 0, 1)); s_ = np.ix_(j, i); a[s_] += np.maximum(top-a[s_], 0)*k
ramp(-3969.5, 795.7, 51, 106, .9, 5.4, 5.1, 8.9, 2410.1)  # where riders of the Crêtes chair stand up; edge and height from the film at 343 and 346 s
# The game reads this grid through a cubic B-spline, which rounds everything off. Storing spline coefficients makes the surface pass through the real heights.
s = nd.spline_filter(a, 3, output=np.float64, mode="mirror"); s = np.clip(s, a - 2.5, a + 2.5); print("sharpening, 1st to 99th percentile", np.percentile(s[::7, ::7] - a[::7, ::7], [1, 99]).round(2), "m"); s.astype("<f4").tofile(out/"height_2m.f32")
co = np.fromfile(new/"control_4m.rgba", np.uint8).reshape(H//2, W//2, 4)
for x, z in ((-3966, 824), (-3962, 824), (-3970, 824), (-3966, 820), (-3962, 820), (-3982, 812), (-3982, 816)): co[int((z+8000)//4), int((x+9000)//4), 0] = 0  # nobody grooms the banks
co.tofile(out/"control_4m.rgba")
own = [(-3991.4, 841.1), (-4001.6, 850.4), (-3972.8, 815.5), (-3970, 795.9), (-3956.3, 792.5)]  # surveyed shells that src/resort/summit.js builds by hand
V = np.fromfile(new/"buildings.v.f32", "<f4").reshape(-1, 10); I = np.fromfile(new/"buildings.i.u32", "<u4").reshape(-1, 3); near = (V[:, 0] > -4030) & (V[:, 0] < -3930) & (V[:, 2] > 770) & (V[:, 2] < 880); drop = np.zeros(len(V), bool); gone = 0
for k in np.unique(V[near, 9]):
    m = near & (V[:, 9] == k); e = V[m][:, [0, 2]]; mid = (e.min(0) + e.max(0)) / 2
    if min(np.hypot(*(mid - o)) for o in own) < 2.5: drop |= m; gone += 1
assert gone == 5, gone
to = np.cumsum(~drop) - 1; I = I[~drop[I].any(1)]; V[~drop].tofile(out/"buildings.v.f32"); to[I].astype("<u4").tofile(out/"buildings.i.u32")
B = np.fromfile(new/"buildings.box.f32", "<f4").reshape(-1, 6); B[np.hypot(B[:, 0]-own[0][0], B[:, 1]-own[0][1]).argmin()] = [-3989.9, 841.6, np.arctan2(-13.6, 5.8), 6.6, 3.3, 2413]
np.r_[B, np.array([[-3956.3, 853.4, np.arctan2(8, 38), 3.6, 2.3, 2413]], "<f4")].astype("<f4").tofile(out/"buildings.box.f32")
for n in ("resort.json", "terrain.json", "trees.f32", "trees.cells.u32", "lanes_8m.f32", "roads_4m.rg8", "lamps.f32"): shutil.copy(new/n, out/n)
