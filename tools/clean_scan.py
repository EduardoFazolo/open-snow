"""Takes the scratches out of the grain scan. The photographed snow had some straight marks and hooks in it, 10 to 50 cm long; laid over the whole mountain every
2 m they made a pattern that everybody sees. Each mark is covered with clean grain from another place of the same scan, and what is broader than a finger goes.
usage: clean_scan.py <in.webp> <out.webp>        (bake_scans.py does it by itself)"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
g = lambda x, s: nd.gaussian_filter(x, s, mode="wrap")
def broad(d, s=12): return np.hypot(g(d[..., 0], s), g(d[..., 1], s))
def clean(a):  # a: 0..1, slope in red and green, brightness in blue; its edges meet
    mid = a.mean((0, 1)); d = a - mid; d = d - np.stack([g(d[..., k], 24) for k in range(3)], -1)
    for turn in range(3):
        b = broad(d); usual = np.median(b); marks = nd.binary_dilation(nd.binary_opening(b > 2.9 * usual, iterations=3), iterations=26)
        if not marks.any(): break
        # tiles that meet at the border belong together: count the marks on the scan laid 2 by 2 and keep one of each
        n = len(d); rng = np.random.default_rng(7 + turn); near = g(marks.astype(np.float32), 9); left = marks.copy(); out = d.copy()
        cells = 128
        for j in range(0, n, cells):
            for i in range(0, n, cells):
                if not marks[j:j + cells, i:i + cells].any(): continue
                pad = 24; J = np.arange(j - pad, j + cells + pad) % n; I = np.arange(i - pad, i + cells + pad) % n
                best = min(((marks[np.ix_((J + y) % n, (I + x) % n)].mean() + 0.2 * b[np.ix_((J + y) % n, (I + x) % n)].max(), y, x) for y, x in rng.integers(0, n, (240, 2))))
                e = np.clip(np.minimum(np.arange(len(J)) + 1, len(J) - np.arange(len(J))) / (2 * pad), 0, 1); e = e * e * (3 - 2 * e)
                w = (np.clip(near[np.ix_(J, I)] * 1.6, 0, 1) * np.outer(e, e))[..., None]; at = np.ix_(J, I)
                out[at] = out[at] * np.sqrt(1 - w) + d[np.ix_((J + best[1]) % n, (I + best[2]) % n)] * np.sqrt(w)
        d = out
    d = d - np.stack([g(d[..., k], 10) for k in range(3)], -1)
    b = broad(d); print("grain: marks left", f"{(b > 5 * np.median(b)).mean():.4%}", "widest", round(float(b.max() / np.median(b)), 1), "times the usual")
    return np.clip(d + mid, 0, 1) # the grain keeps its strength; without the marks the snow is calmer, and that is wanted
if __name__ == "__main__":
    a = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(np.float32) / 255
    Image.fromarray((clean(a) * 255).round().astype(np.uint8)).save(sys.argv[2], quality=93, method=5)
