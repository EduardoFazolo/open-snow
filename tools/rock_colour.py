"""Colour of each rock, measured on IGN aerial photos: steep, sunlit, no snow, no plants. The numbers in docs/ROCK.md come from here. About 30 s.
python3 tools/bake_rock.py <geo> data/baked <geo>/units.txt   first (writes the helper files), then
python3 tools/rock_colour.py data/baked <raw/ortho> <extra> <geo>/units.solid.npy     extra: o_X_Y.jpg (1 m) + h_X_Y.bil (2 m heights) outside the near map"""
import glob, os, re, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "mountain")); from here import H, W, WIDE, X0, Y1
baked, raw, extra, solid = sys.argv[1:5]; K = ["granite", "gneiss", "amphibolite", "schist", "shale", "limestone", "dolomite", "sandstone"]; SNOW, Y = 99, np.array([.2126, .7152, .0722], np.float32)
def one(f):
    m = re.search(r"(\d{6})_(\d{7})\.jpg", f); x, y = int(m[1]), int(m[2]); a = np.asarray(Image.open(f).convert("RGB"), np.float32) / 255
    a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).reshape(1000, 2, 1000, 2, 3).mean((1, 3)) # linear light, 2 m cells
    if os.path.basename(f).startswith("o_"): h = np.fromfile(f"{extra}/h_{x}_{y}.bil", "<f4").reshape(1000, 1000)
    else: h = np.array(np.memmap(baked + "/height_2m.f32", "<f4", "r", shape=(H, W))[(Y1 - y - 2000) // 2:(Y1 - y) // 2, (x - X0) // 2:(x - X0) // 2 + 1000])
    if not (h > 100).all(): return None
    gz, gx = np.gradient(nd.gaussian_filter(h, 1), 2); l = np.sqrt(1 + gx ** 2 + gz ** 2); n = np.stack([-gx / l, 1 / l, -gz / l], -1); slope = np.degrees(np.arccos(n[..., 1]))
    J, I = slice((WIDE[3] - y - 2000) // 20, (WIDE[3] - y) // 20), slice((x - WIDE[0]) // 20, (x - WIDE[0]) // 20 + 100); up = lambda q: np.repeat(np.repeat(np.array(q[J, I]), 10, 0), 10, 1); grid = lambda name: np.memmap(f"{baked}/{name}", np.uint8, "r", shape=(2000, 2000, 4))
    R, wood, sure = up(grid("rock_20m.rgba")), up(grid("cover_20m.rgba"))[..., 0], up(np.load(solid, mmap_mode="r")); L = a @ Y; mn, mx = a.min(-1), a.max(-1)
    plants = (a[..., 1] > 1.03 * a[..., 0]) & (a[..., 1] > 1.1 * a[..., 2]); snow = nd.binary_dilation((L > .5) | ((L > .3) & (mn / mx > .86)), iterations=2)
    rock = (slope > 45) & ~snow & ~plants & (wood < 20) & (sure > 240) & (R[..., 2] < 30) & (R[..., 3] < 10) & (R[..., 1] > 235)
    if rock.sum() < 1500: return None
    q = np.flatnonzero(rock)[::max(1, rock.sum() // 15000)]; nn, v = n.reshape(-1, 3)[q], np.sqrt(L.ravel()[q]); best = (-1,) # where the sun stood: the direction that explains the light best
    for az in range(90, 271, 6):
        for el in range(28, 69, 5):
            A, E = np.radians(az), np.radians(el); s = np.array([np.sin(A) * np.cos(E), np.sin(E), -np.cos(A) * np.cos(E)]); k = np.corrcoef(np.maximum(nn @ s, 0), v)[0, 1]
            if k > best[0]: best = (k, s)
    k, s = best; lit = n @ s; shade = np.zeros_like(h, bool); flat = np.hypot(s[0], s[2]); t = 2
    if k < .35: return None
    while t < 350: shade |= nd.shift(h, (-s[2] / flat * t / 2, -s[0] / flat * t / 2), order=0, mode="nearest") > h + t * s[1] / flat + 1.5; t = t * 1.13 + 1
    good = rock & (lit > .55) & ~nd.binary_dilation(shade, iterations=2); o = {}
    firn = (slope < 25) & (lit > .6) & nd.binary_erosion((L > .45) & (mn / mx > .85), iterations=4)
    for i, w in [(SNOW, firn)] + [(i, good & (R[..., 0] >> 4 == i)) for i in range(8)]:
        if w.sum() > 400: j = np.flatnonzero(w)[::max(1, w.sum() // 4000)]; c = a.reshape(-1, 3)[j]; o[i] = int(w.sum()), c, c / (.22 + .78 * lit.ravel()[j])[:, None] # turned to face the sun
    return f"{x}_{y}", o
if __name__ == "__main__":
    with Pool(5) as p: T = dict(r for r in p.imap_unordered(one, sorted(glob.glob(raw + "/*.jpg")) + sorted(glob.glob(extra + "/o_*.jpg")), chunksize=2) if r)
    snow = {t: np.median(o[SNOW][2], 0) for t, o in T.items() if SNOW in o}; S = np.median(list(snow.values()), 0); print(len(T), "photos; old summer snow facing the sun", S.round(3), "in", len(snow))
    rows = [(t, i, np.log(np.median(v[2], 0)), min(v[0], 20000) ** .5) for t, o in T.items() for i, v in o.items() if i < 7]; N = sorted({r[0] for r in rows}); A, B = np.zeros((len(rows) + 1, len(N) + 7)), np.zeros((len(rows) + 1, 3))
    for q, (t, i, v, w) in enumerate(rows): A[q, N.index(t)] = A[q, len(N) + i] = w; B[q] = v * w # one brightness per photo, one colour per rock (sandstone shares no photo with the others)
    A[-1, len(N):] = 1e3; z = np.linalg.lstsq(A, B, rcond=None)[0]; base = np.median(z[:len(N)], 0)
    for i in range(8):
        v = [o[i] for o in T.values() if i in o]; c = np.concatenate([q[1] for q in v]); q = [(o[i][2], snow[t], o[i][0]) for t, o in T.items() if i in o and t in snow]
        near = np.average([np.median(a, 0) / s for a, s, _ in q], 0, [min(w, 20000) for *_, w in q]).round(3) if q else "-"
        print(f"{K[i]:12} photos {len(v):2} px {sum(q[0] for q in v):8}  as photographed {np.median(c, 0).round(3)} p15..p85 {np.percentile(c @ Y, 15):.2f}..{np.percentile(c @ Y, 85):.2f}  same light {np.exp(base + z[len(N) + i]).round(3) if i < 7 else '-'}  against snow beside it {near}")
