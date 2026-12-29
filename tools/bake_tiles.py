"""How finely each piece of ground must be drawn. python3 tools/bake_tiles.py data/baked
The far ground is drawn in square tiles of 32 x 32 steps, steps of 4, 8 ... 512 m. For every tile of every size this measures how far its
flat triangles miss the true surface, so the game can take the largest tile whose fault stays under a pixel: small triangles on crests and
needles, large ones on smooth slopes. tiles.bin: per size, coarse to fine, rows from north: u16 fault (cm), i16 lowest, i16 highest (half metres). terrain.json remembers how the faults were counted."""
import sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import FAR0, FAR1, WIDE0, WIDE1
D = Path(sys.argv[1]); HALF, Q, STEPS = 49152, 32, [512, 256, 128, 64, 32, 16, 8, 4]
u16 = lambda f, k, o: np.fromfile(D/f, "<u2").reshape(4000, 4000).astype(np.float32) * k + o
peak, far = u16("peak_10m.u16", WIDE1, WIDE0), u16("far_25m.u16", FAR1, FAR0)
import json; T = json.loads((D/"terrain.json").read_text()); near = np.memmap(D/"height_2m.f32", "<f4", "r", shape=(T["height"], T["width"]))
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def curve(c, x, z, x0, z0, cell): # the same cubic curve as the game's groundFn
    u, v = np.clip((x - x0) / cell - .5, 1, c.shape[1] - 3), np.clip((z - z0) / cell - .5, 1, c.shape[0] - 3)
    i0, i1, j0, j1 = int(u.min()) - 2, int(u.max()) + 4, int(v.min()) - 2, int(v.max()) + 4; i0, j0 = max(i0, 0), max(j0, 0)
    a = np.asarray(c[j0:j1, i0:i1], np.float32); V, U = np.meshgrid(v - j0, u - i0, indexing="ij")
    return nd.map_coordinates(a, [V, U], order=3, prefilter=False, mode="nearest")
def ground(x, z):
    X, Z = np.meshgrid(x, z); m = 1 - ss(18800, 19800, np.maximum(abs(X), abs(Z))); h = np.zeros_like(X, np.float32)
    if m.max() > 0: h += curve(peak, x, z, -20000, -20000, 10) * m
    if m.min() < 1: h += curve(far, x, z, -50000, -50000, 25) * (1 - m)
    w, n, W, H = T["west"], T["north"], T["width"] * 2, T["height"] * 2
    if x[-1] > w and x[0] < w + W and z[-1] > n and z[0] < n + H:
        k = ss(20, 600, np.minimum(np.minimum(X - w, w + W - X), np.minimum(Z - n, n + H - Z)))
        if k.max() > 0: h = h * (1 - k) + curve(near, x, z, w, n, 2) * k
    return h
out = {s: np.zeros((2 * HALF // (Q * s),) * 2 + (3,), np.float32) for s in STEPS}; root = Q * STEPS[0]
for J in range(2 * HALF // root):
    for I in range(2 * HALF // root):
        x0, z0 = I * root - HALF, J * root - HALF; c = max(abs(x0 + root / 2), abs(z0 + root / 2)) - root / 2
        fine = 4 if c < 19800 else 16; n = root // fine; ax = np.arange(n + 1, dtype=np.float64) * fine; h = ground(x0 + ax, z0 + ax)
        gz, gx = np.gradient(h, fine); flat = 1 / np.sqrt(1 + gx * gx + gz * gz); del gx, gz; worst = None
        for s in STEPS[::-1]:
            k = s // fine; t = root // (Q * s); b = n // t if t else n
            if k < 1: e = np.zeros((t, t), np.float32); lo = hi = None
            else:
                g = h[::k, ::k]; f = (np.arange(n) % k) / k; i = np.arange(n) // k; A, B, C, E = g[np.ix_(i, i)], g[np.ix_(i, i + 1)], g[np.ix_(i + 1, i)], g[np.ix_(i + 1, i + 1)]; fx, fz = f[None, :], f[:, None]
                odd = ((i[None, :] + i[:, None]) % 2).astype(bool)  # the diagonal turns from square to square, as in the drawn grid
                p = np.where(odd, np.where(fx + fz < 1, A + (B - A) * fx + (C - A) * fz, E + (C - E) * (1 - fx) + (B - E) * (1 - fz)), np.where(fx > fz, A + (B - A) * fx + (E - B) * fz, A + (C - A) * fz + (E - C) * fx))
                squares = lambda a: a.reshape(t, b, t, b).swapaxes(1, 2).reshape(t, t, b * b); off = squares(abs(p - h[:-1, :-1]) * flat[:-1, :-1]); del p
                e = np.partition(off, -max(1, b * b // 50), 2)[..., -max(1, b * b // 50)] if b > 1 else off[..., 0]  # one point in fifty may be further off
                # One in fifty of what one sees, not of the map: a flat ridge over a high wall is a thin strip on the map, but the triangle that misses it stands as a wall itself, and hung there as a smooth curtain of the ridge's snow.
                up = np.where(odd, fx + fz < 1, fx > fz); left = np.where(odd, up, ~up); size = squares(np.sqrt(1 + (np.where(up, B - A, E - C) ** 2 + np.where(left, C - A, E - B) ** 2) / s ** 2)); del A, B, C, E, up, left
                if b > 1 and (steep := size.max(2) > 2).any():
                    o_, w_ = off[steep], size[steep]; k_ = np.argsort(-o_, 1); seen = np.cumsum(np.take_along_axis(w_, k_, 1), 1); first = (seen > seen[:, -1:] / 50).argmax(1)[:, None]
                    e[steep] = np.maximum(e[steep], np.take_along_axis(np.take_along_axis(o_, k_, 1), first, 1)[:, 0])
            q = h[:-1, :-1].reshape(t, n // t, t, n // t); lo, hi = q.min((1, 3)), q.max((1, 3))
            if worst is not None: e = np.maximum(e, worst.reshape(t, 2, t, 2).max((1, 3)))
            worst = e; o = out[s][J * t:(J + 1) * t, I * t:(I + 1) * t]; o[..., 0], o[..., 1], o[..., 2] = e, lo, hi
    print("row", J, flush=True)
with open(D/"tiles.bin", "wb") as f:
    for s in STEPS:
        o = out[s]; r = np.empty(o.shape, "<i2"); r[..., 0] = np.clip(np.ceil(o[..., 0] * 100), 0, 65535).astype("<u2").view("<i2"); r[..., 1] = np.floor(o[..., 1] * 2) - 2; r[..., 2] = np.ceil(o[..., 2] * 2) + 2; r.tofile(f)
        print(f"steps of {s:3d} m: {o.shape[0]}^2 tiles, fault middle {np.median(o[..., 0]):.1f} m, worst tenth {np.percentile(o[..., 0], 90):.1f} m")
(D/"terrain.json").write_text(json.dumps({**T, "tiles": "seen"}))  # how the faults were counted: src/far-tiles.js
