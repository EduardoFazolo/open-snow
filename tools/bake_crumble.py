"""Ridden snow, broken by a hundred edges: python3 tools/bake_crumble.py [out.webp]
What lies on a run at noon, measured against the reference film: lumps of 2 to 9 cm, soft and knobbly, frozen together in low heaps, hardly a gap between them.
Every lump is laid down for itself on a square of 7.68 m that repeats, on top of what lies there already. Where little lies the whole field is sunk into the ground (src/snow/chop.js),
so its highest lumps must look right alone too. The game lays the square down smaller (3.3 m, and once turned at 2.6 m), which gave the crumbs of the film, and once larger and blurred for the clumps they lie in.
Red, green: slope east and south, (value - 0.502) * 8. Blue: height, 0 .. 0.10 m."""
import sys
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

N, CELL, TOP = 1536, 0.005, 0.10
rng = np.random.default_rng(4122025)


def smooth(size, k=4):
    f = gaussian_filter(rng.standard_normal((N // k, N // k)), size / CELL / k / 2.5, mode='wrap')
    f = np.asarray(Image.fromarray(np.pad(f, 2, mode='wrap').astype(np.float32)).resize(((N // k + 4) * k,) * 2, Image.BICUBIC))[2 * k:-2 * k, 2 * k:-2 * k] if k > 1 else f
    return f / f.std()


heaps = 0.55 * smooth(0.34) + 0.45 * smooth(0.16)
h = 0.014 + 0.0085 * heaps  # low heaps under everything
bend = [0.62 * smooth(0.05, 2) + 0.38 * smooth(0.02, 1) for _ in range(2)]
skin = 0.6 * smooth(0.028, 1) + 0.4 * smooth(0.012, 1)
odds = np.cumsum(np.exp(0.6 * heaps[::4, ::4]).ravel()); odds /= odds[-1]


def lay(cx, cy, r, flat):
    m = int(r / CELL * 1.6) + 2
    ix, iy = np.arange(int(cx / CELL) - m, int(cx / CELL) + m + 1), np.arange(int(cy / CELL) - m, int(cy / CELL) + m + 1)
    at = np.ix_(iy % N, ix % N)
    gx, gy = np.meshgrid(ix * CELL - cx, iy * CELL - cy)
    gx, gy = gx + 0.22 * r * bend[0][at], gy + 0.22 * r * bend[1][at]
    ground, t, k = h[at], rng.random() * 3.1416, rng.uniform(1.0, 1.5)
    u, v = (gx * np.cos(t) + gy * np.sin(t)) / r, (gy * np.cos(t) - gx * np.sin(t)) / r * k
    d = np.maximum(1 - u * u - v * v, 0)
    tip = rng.uniform(-0.45, 0.45), rng.uniform(-0.45, 0.45)  # no lump lies level
    body = d ** 0.62 * r * flat * (1 + tip[0] * u + tip[1] * v) * (1 + 0.13 * skin[at])
    near = ground[max(m - 2, 0):m + 3, max(m - 2, 0):m + 3]
    rest = 0.6 * near.mean() + 0.4 * near.min() - 0.22 * r * flat
    h[at] = np.where(d > 0, np.maximum(ground, rest + body), ground)


def place():
    j = min(np.searchsorted(odds, rng.random()), odds.size - 1)
    return ((j % (N // 4)) + rng.random()) * 4 * CELL, ((j // (N // 4)) + rng.random()) * 4 * CELL


count = 0
# the large ones first, the fine ones into and onto them
for n, small, large, power in ((3600, 0.022, 0.050, 1.7), (46000, 0.011, 0.024, 1.3), (60000, 0.0055, 0.012, 1.0)):
    for _ in range(n):
        cx, cy = place()
        r = small + (large - small) * rng.random() ** power
        lay(cx, cy, r, rng.uniform(0.55, 0.95)); count += 1
        for _ in range(rng.integers(1, 4) if r > 0.011 else 0):  # knobs frozen to it
            a, s = rng.random() * 6.283, r * rng.uniform(0.35, 0.95)
            lay(cx + np.cos(a) * s, cy + np.sin(a) * s, r * rng.uniform(0.3, 0.62), rng.uniform(0.7, 1.05)); count += 1
h += 0.0009 * skin
h = gaussian_filter(h, 0.75, mode='wrap')  # the sun has rounded the edges by a few millimetres
h -= np.percentile(h, 0.5)
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * CELL)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * CELL)
img = np.stack([0.502 + gx / 8, 0.502 + gy / 8, h / TOP], -1)
out = sys.argv[1] if len(sys.argv) > 1 else 'public/scan/crumble.webp'
Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out, quality=88, method=6)
np.save('/tmp/crumble_h.npy', h.astype(np.float32)) if len(sys.argv) > 2 else None
print(count, 'lumps; height in cm at 1 10 50 80 90 97 99.7 %:', np.round(np.percentile(h, [1, 10, 50, 80, 90, 97, 99.7]) * 100, 1), 'slope', round(float(np.hypot(gx, gy).mean()), 2))
