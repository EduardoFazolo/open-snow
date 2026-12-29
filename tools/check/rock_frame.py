"""How much painted rock has its blocks drawn out into stripes? python tools/check/rock_frame.py data/baked   (needs numpy, seconds)
The blocks are counted from the origin along the rock's own directions (stone_20m.rgba). Where these turn from one place to the next, the pattern is pushed along by
kilometres times the turn. Counted: 4 m cells with rock where it is squeezed or stretched more than three times, with the directions as the map has them (smooth) and
as heldFn in src/terrain-view.js holds them still."""
import sys
import numpy as np
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
D = sys.argv[1] + "/"; C = np.memmap(D + "control_4m.rgba", "u1", "r").reshape(here.H // 2, here.W // 2, 4)[..., 1]; S = np.memmap(D + "stone_20m.rgba", "u1", "r").reshape(2000, 2000, 4)
i, j = np.nonzero(C[8:-8, 8:-8] > 10); some = np.random.default_rng(1).choice(len(i), 400000); x, z = (j[some] + 8.5) * 4 + here.WEST, (i[some] + 8.5) * 4 + here.NORTH
def lay(x, z):
    u, v = (x + 20000) / 20 - .5, (z + 20000) / 20 - .5; a, b = u.astype(int), v.astype(int); s, t = (u - a)[:, None], (v - b)[:, None]; q = lambda k, l: S[l, k].astype(float) / 255
    return (q(a, b) * (1 - s) + q(a + 1, b) * s) * (1 - t) + (q(a, b + 1) * (1 - s) + q(a + 1, b + 1) * s) * t
def held(l, x, z):
    sin = np.sin; a = sin(x * .31 + 1.7 * sin(z * .17)) + .6 * sin(z * .83 - 1.3 * sin(x * .47)) + .35 * sin(x * 2.1 + 2 * sin(z * 1.7)); b = sin(z * .27 + 1.9 * sin(x * .21)) + .6 * sin(x * .71 - 1.3 * sin(z * .53)) + .35 * sin(z * 2.3 + 2 * sin(x * 1.9))
    n = np.array([3, 8, 8]); r = l.copy(); r[:, [0, 2, 3]] = np.floor(l[:, [0, 2, 3]] * n + np.stack([a, b, a - b], 1) * .08 + .5) / n; return r
def blocks(l, x, z):
    e = (l[:, 2:] * 255 - 128) / 127; n = np.stack([e[:, 0], np.sqrt(np.maximum(1 - (e ** 2).sum(1), .03)), e[:, 1]], 1); n /= np.linalg.norm(n, axis=1, keepdims=True); a = np.stack([n[:, 2] + 1e-3, 0 * x, -n[:, 0]], 1); a /= np.linalg.norm(a, axis=1, keepdims=True); d = np.cross(n, a); w = np.stack([x, 0 * x + 2200, z], 1)
    return np.stack([(w * a).sum(1) / (1.4 + 2 * l[:, 0]), (w * n).sum(1), (w * d).sum(1) / 1.5], 1)
for name, f in (("smooth, as before", lambda l, x, z: l), ("held still, as now", held)):
    at = lambda x, z: blocks(f(lay(x, z), x, z), x, z); o = at(x, z); push = np.maximum(np.linalg.norm(at(x + .1, z) - o, axis=1), np.linalg.norm(at(x, z + .1) - o, axis=1)) / .1 # true rock: never more than 1
    print(f"{name}: drawn out more than three times on {(push > 3).mean():.1%} of the painted rock")
