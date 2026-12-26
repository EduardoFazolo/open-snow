"""Chopped snow, built piece by piece: python3 tools/bake_chop.py [out.webp]
What skis leave at the edge of a run: lumps of every size lying on and against each other. No noise function looks like that, so every
lump is laid down for itself on a square of 7.68 m that repeats: first parents (few big, very many small), then what broke off them.
Red, green: slope east and south, (value - 0.502) * 8. Blue: height, 0 .. 0.16 m."""
import sys
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

N, CELL, TOP = 1536, 0.005, 0.16
rng = np.random.default_rng(20261226)


def field(size, power=1.0):
    """Soft random field that repeats, 0..1, with forms of `size` metres."""
    f = gaussian_filter(rng.standard_normal((N // 8, N // 8)), size / CELL / 8 / 2.5, mode='wrap')
    r = f.argsort(axis=None).argsort().reshape(f.shape) / f.size
    return np.kron(r, np.ones((8, 8))) ** power


# The same everywhere: where lumps lie and how thick is said by the ground (src/snow/chop.js). Heaps baked in here came back every ten metres and lay across the run
# as islands that belonged to nothing. Only a little unevenness from hand to hand.
heap = gaussian_filter(0.42 + 0.30 * field(0.22), 6, mode='wrap')
odds = (heap ** 1.7 + 0.03).ravel()[:: 7]
odds = np.cumsum(odds / odds.sum())


def rough(size):
    f = gaussian_filter(rng.standard_normal((N, N)), size / CELL / 2.5, mode='wrap')
    return f / f.std()


# Nothing that broke is a ball: every outline is pushed about by these, more the larger the lump.
bend_x, bend_y = 0.6 * rough(0.045) + 0.4 * rough(0.018), 0.6 * rough(0.045) + 0.4 * rough(0.018)
skin = 0.55 * rough(0.03) + 0.45 * rough(0.012)
h = 0.010 * heap


def lay(cx, cy, r):
    """One lump: a few rounded, slightly flattened balls frozen together, resting on what lies there already."""
    m = int(r / CELL * 1.7) + 3
    ix, iy = np.arange(int(cx / CELL) - m, int(cx / CELL) + m + 1), np.arange(int(cy / CELL) - m, int(cy / CELL) + m + 1)
    gx, gy = np.meshgrid(ix * CELL - cx, iy * CELL - cy)
    at = np.ix_(iy % N, ix % N)
    gx, gy = gx + 0.24 * r * bend_x[at], gy + 0.24 * r * bend_y[at]
    ground = h[at]
    rest = 0.72 * ground[m, m] + 0.28 * ground[max(m - 3, 0):m + 4, max(m - 3, 0):m + 4].min()
    out = np.zeros_like(gx)
    chip = 1 + 0.16 * skin[at]
    for k in range(1 if r < 0.012 else rng.integers(3, 6)):
        q = r if k == 0 else r * rng.uniform(0.35, 0.75)
        a, s = rng.random() * 6.283, 0 if k == 0 else r * rng.uniform(0.35, 0.8)
        t, k2 = rng.random() * 3.14, rng.uniform(1.0, 1.55)
        x, y = gx - np.cos(a) * s, gy - np.sin(a) * s
        u, v = (x * np.cos(t) + y * np.sin(t)) / q, (y * np.cos(t) - x * np.sin(t)) / q * k2
        d = 1 - u * u - v * v
        out = np.maximum(out, np.where(d > 0, np.sqrt(np.maximum(d, 0)), 0) ** 1.15 * q * chip * rng.uniform(0.62, 0.95))
    h[at] = np.where(out > 0, np.maximum(ground, rest + out - 0.25 * r), ground)


count = 0
for i in range(23600):
    j = min(np.searchsorted(odds, rng.random()), odds.size - 1) * 7
    cy, cx = (j // N + rng.random()) * CELL, (j % N + rng.random() * 7) * CELL
    big = 0.0062 * (1 - rng.random()) ** (-1 / 1.3)
    big = min(big, 0.075 * rng.uniform(0.6, 1.0))
    lay(cx, cy, big)
    count += 1
    for _ in range(int(2 + 130 * big)):  # what broke off it lies round it, most of it close by
        a, s = rng.random() * 6.283, big * (0.9 + rng.exponential(1.6))
        lay(cx + np.cos(a) * s, cy + np.sin(a) * s, big * rng.uniform(0.12, 0.55))
        count += 1
h += 0.0016 * skin * np.clip(h / 0.02, 0, 1)
h = gaussian_filter(h, 0.7, mode='wrap')  # the sun has rounded the edges by a few millimetres
h -= np.percentile(h, 1)
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * CELL)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * CELL)
img = np.stack([0.502 + gx / 8, 0.502 + gy / 8, h / TOP], -1)
out = sys.argv[1] if len(sys.argv) > 1 else 'public/scan/chop.webp'
Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out, quality=88, method=6)
print(count, 'lumps; height in cm at 10 50 80 90 97 99.7 %:', np.round(np.percentile(h, [10, 50, 80, 90, 97, 99.7]) * 100, 1))
if len(sys.argv) > 2:  # a look at it: low sun from the left
    L = np.array([-0.75, 0.42, -0.35]); L /= np.linalg.norm(L)
    sh = np.zeros_like(h); step = L[1] / np.hypot(L[0], L[2])
    for d in range(1, 60):
        q = np.roll(h, (int(round(-L[2] / np.hypot(L[0], L[2]) * d)), int(round(-L[0] / np.hypot(L[0], L[2]) * d))), (0, 1))
        sh = np.maximum(sh, q - h - step * d * CELL)
    n = 1 / np.sqrt(1 + gx * gx + gy * gy)
    lit = np.clip((-gx * L[0] + L[1] - gy * L[2]) * n, 0, 1) * (1 - np.clip(sh / 0.004, 0, 1))
    c = lit[..., None] * np.array([1.45, 1.4, 1.3]) + np.array([0.24, 0.29, 0.38]) * n[..., None]
    Image.fromarray((np.clip(c / (c + 0.45) * 1.35, 0, 1) ** (1 / 1.6) * 255).astype(np.uint8)).save(sys.argv[2])
