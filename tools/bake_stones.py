"""Raw IGN data -> every stone that sticks out of the winter snow.   python3 tools/bake_stones.py <raw> <baked> [workers] [tile,tile or all] [folder of photos]
Order: once without photos (writes stones.candidates.npy), then tools/fetch_stone_photos.py, then again with them.

What was tested first (aerial photos at 0.2 m, by eye): the height-above-ground map (mnh) does NOT hold the boulders. Above the tree
line its blobs are shrubs, vehicles and noise on cliffs. The boulders were left in the 1 m bare ground, so that is the source here.
  boulders  bumps of the bare ground narrower than about 9 m that drop on all sides to plain ground (a ridge does not), and that the
            0.2 m photo shows as a block. The snow is laid again without them, so they stand in it instead of being a white mound under it.
            Each stone carries how deep the game must take that mound away (`dig`, see carve).
  ledges    small pieces on broken, stepped slopes, where the real 1 m ground stands out of the smooth 2 m surface the game draws.
  scree     too small for the laser. Scattered only on bare, rough, steep ground below a cliff, and only where taller than the snow.
stones.bin: u32 magic, stones, cells, 0 | u16 stones per 32 m cell | u16 x 8 per stone
stone: x, z in its cell (1/2047 m), top (0.05 m above 700), height, length, width (cm), yaw + 256 * seed,
       tone (5 bits) + 32 * warmth (3) + 256 * kind (2) + 1024 * dig (6, steps of 8 cm)
"""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).parent)); import snow

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
X0, X1, Y0, Y1, T, M, CELL = 943000, 961000, 6431000, 6447000, 2000, 128, 32
W2, H2 = (X1 - X0) // 2, (Y1 - Y0) // 2; WEST, NORTH = X0 - 952000, 6439000 - Y1
BOULDER, LEDGE, SCREE = 0, 1, 2
EYE8 = np.ones((3, 3))

def window(kind, x, y, px):
    """One tile with a margin of M metres from its neighbours. px = metres per cell. Outside the map: nothing."""
    n, m = T // px, M // px; out = np.full((n + 2 * m, n + 2 * m) + ((3,) if kind == "ortho" else ()), np.nan, np.float32)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            k = f"{x + i * T}_{y - j * T}"; f = RAW/kind/(k + (".jpg" if kind == "ortho" else ".bil"))
            if not f.exists(): continue
            a = np.asarray(Image.open(f).convert("RGB")) if kind == "ortho" else np.memmap(f, "<f4", "r", shape=(n, n))
            r0, c0 = max(j * n, -m), max(i * n, -m); r1, c1 = min((j + 1) * n, n + m), min((i + 1) * n, n + m)
            out[r0 + m:r1 + m, c0 + m:c1 + m] = a[r0 - j * n:r1 - j * n, c0 - i * n:c1 - i * n]
    return out

def part(a, x, y, px, m):
    """The same window out of one of the game's own maps."""
    r, c, n = (Y1 - y - T) // px, (x - X0) // px, T // px; i = np.clip(np.arange(r - m, r + n + m), 0, a.shape[0] - 1); j = np.clip(np.arange(c - m, c + n + m), 0, a.shape[1] - 1)
    return np.asarray(a[i[0]:i[-1] + 1, j[0]:j[-1] + 1])[np.ix_(i - i[0], j - j[0])]

def spline(c):
    """The height file holds B-spline coefficients at 2 m. This is the surface they make, at the centres of the 1 m cells."""
    def w(t): s = 1 - t; return np.array([s**3, 3*t**3 - 6*t*t + 4, 3*s**3 - 6*s*s + 4, t**3]) / 6
    for ax in (0, 1):
        c = np.moveaxis(c, ax, 0); p = np.pad(c, ((2, 2), (0, 0)), "edge"); n = len(c); o = np.empty((2 * n, c.shape[1]), np.float32); a, b = w(.75), w(.25)
        o[0::2] = sum(a[k] * p[k:k + n] for k in range(4)); o[1::2] = sum(b[k] * p[k + 1:k + 1 + n] for k in range(4)); c = np.moveaxis(o, 0, ax)
    return c

def shapes(lab, n, h):
    """Centre, length, width, direction and height of every labelled patch."""
    yy, xx = np.nonzero(lab); l = lab[yy, xx]; w = np.bincount(l, minlength=n + 1)[1:].astype(float); w1 = np.maximum(w, 1); mean = lambda v: np.bincount(l, v, n + 1)[1:] / w1
    cx, cy = mean(xx), mean(yy); dx, dy = xx - cx[l - 1], yy - cy[l - 1]; a, b, c = mean(dx * dx) + 1 / 12, mean(dy * dy) + 1 / 12, mean(dx * dy); t = np.sqrt(((a - b) / 2) ** 2 + c * c)
    top = np.full(n + 1, -1e9); np.maximum.at(top, l, h[yy, xx])
    return dict(x=cx, y=cy, area=w, L=4 * np.sqrt((a + b) / 2 + t), W=4 * np.sqrt(np.maximum((a + b) / 2 - t, .02)), yaw=.5 * np.arctan2(2 * c, a - b), h=top[1:])

def carve(shape, x, z, L, W, yaw, dig):
    """How much lower the 2 m map must be for the stones to stand free: a soft bowl under each. src/stones.js does exactly the same."""
    o = np.zeros(shape, np.float32)
    for a, b, l, w, t, d in zip(x / 2 - .5, z / 2 - .5, L / 2 + 1.6, W / 2 + 1.6, yaw, dig):
        r = l / 2; c0, c1, r0, r1 = max(int(np.ceil(a - r)), 0), min(int(a + r) + 1, shape[1]), max(int(np.ceil(b - r)), 0), min(int(b + r) + 1, shape[0])
        if c0 >= c1 or r0 >= r1: continue
        dx, dz = (np.arange(c0, c1) - a)[None] * 2, (np.arange(r0, r1) - b)[:, None] * 2; c, s = np.cos(t), np.sin(t); q = np.sqrt(((dx * c + dz * s) / l) ** 2 + ((dz * c - dx * s) / w) ** 2)
        k = np.clip((q - .45) / .55, 0, 1); o[r0:r1, c0:c1] = np.minimum(o[r0:r1, c0:c1], -d * (1 - k * k * (3 - 2 * k)))
    return o

def blur(a, r, step=2):
    """A wide soft blur worked out on a coarser grid."""
    n = a.shape[0] // step; g = nd.gaussian_filter(a.reshape(n, step, n, step).mean((1, 3)).astype(np.float32), r / step); return nd.zoom(g, step, order=1, mode="nearest", grid_mode=True)

def split(field, least, share, reach, allowed):
    """Every peak of a field owns the ground round it that rises to a fair share of its own height: one block each, also where they touch."""
    f = np.where(allowed, field, -9); tops, n = nd.label((f == nd.maximum_filter(f, 5)) & (f > least), EYE8)
    if not n: return tops, 0
    d, (iy, ix) = nd.distance_transform_edt(tops == 0, return_indices=True); own = tops[iy, ix]; top = np.zeros(n + 1, np.float32); r, c = np.nonzero(tops); np.maximum.at(top, tops[r, c], f[r, c]); return np.where((d < reach) & (f > share * top[own]), own, 0), n

def inside(p, x, y): return (p[:, 0] >= x - 952000) & (p[:, 0] < x - 952000 + T) & (p[:, 1] >= 6439000 - y - T) & (p[:, 1] < 6439000 - y)

PHOTOS = Path(sys.argv[5]) if len(sys.argv) > 5 else None; seen = None
def plain(raw, y, x, r):
    """Loose blocks lie on plain ground. Where the 18 m round it are rugged too, it is a piece of the mountain itself."""
    g = raw[y - 20:y + 20, x - 20:x + 20]; Y, X = np.mgrid[:40, :40]; d = np.hypot(Y - 20, X - 20); out = (d > r + 3) & (d < 18); A = np.c_[X[out], Y[out], np.ones(out.sum())]; p = np.linalg.lstsq(A, g[out] - g.mean(), rcond=None)[0]
    return np.sqrt(((g[out] - g.mean() - A @ p) ** 2).mean()) < 1.08 and (g - nd.gaussian_filter(g, 2))[out].std() < .42

def sure(at, L, W, yaw):
    """Does the 0.2 m photo (tools/fetch_stone_photos.py) show a block here?"""
    global seen
    if PHOTOS is None: return False
    if seen is None: names = [f for f in PHOTOS.glob("*.jpg")]; seen = cKDTree(np.array([[float(v) for v in f.stem.split("_")] for f in names])), names
    d, i = seen[0].query(at)
    if d > 1.2: return False
    a = np.asarray(Image.open(seen[1][i]).convert("RGB"), np.float32) / 255; lum = a.mean(2); yy, xx = (np.mgrid[:200, :200] + .5 - 100) * .2; c, s = np.cos(yaw), np.sin(yaw); q = np.hypot((xx * c + yy * s) / (L / 2), (yy * c - xx * s) / (W / 2))
    ring, rim, far = (q > 1.25) & (q < 2.4), (q > .7) & (q < 1.35), (q > 1.8) & (np.hypot(xx, yy) < 14); med = max(np.median(lum[ring]), .08); g = nd.gaussian_filter(lum, 1); edge = np.hypot(nd.sobel(g, 0), nd.sobel(g, 1)); green = 2 * a[..., 1] - a[..., 0] - a[..., 2]
    shade = lum < .6 * med; return med > .2 and shade[rim].mean() > .09 and shade[rim].mean() > 1.5 * shade[far].mean() and lum[q < 1].std() / med > .21 and edge[rim].mean() / med > .42 and edge[rim].mean() > 1.15 * edge[far].mean() and green[q < 1].mean() < .02 and nd.gaussian_filter(lum, 6)[far].std() / med < .22

def tile(xy):
    x, y = xy; raw = window("mnt", x, y, 1); raw[(raw < 300) | (raw > 4500)] = np.nan; hole = ~np.isfinite(raw)
    if hole.any(): raw = raw[tuple(nd.distance_transform_edt(hole, return_distances=False, return_indices=True))]
    can = np.nan_to_num(window("mnh", x, y, 2)); can = np.where((can > 0) & (can < 80), can, 0).repeat(2, 0).repeat(2, 1); rgb = np.nan_to_num(window("ortho", x, y, 1)) / np.float32(255)
    game2 = part(np.memmap(OUT/"height_2m.f32", "<f4", "r", shape=(H2, W2)), x, y, 2, M // 2).astype(np.float32); game = spline(game2)
    ctl = part(np.memmap(OUT/"control_4m.rgba", "u1", "r", shape=(H2 // 2, W2 // 2, 4)), x, y, 4, M // 4).repeat(4, 0).repeat(4, 1) / 255.; road = part(np.memmap(OUT/"roads_4m.rg8", "u1", "r", shape=(H2 // 2, W2 // 2, 2)), x, y, 4, M // 4)[..., 0].repeat(4, 0).repeat(4, 1) / 255.
    size = raw.shape[0]; ox, oz = x - 952000 - M, 6439000 - y - T - M  # world place of the window's corner
    # Never here: groomed runs, roads, houses, lift stations and pylons. A few metres of margin round each.
    shut = nd.maximum_filter((ctl[..., 0] > .10) | (road > .08), 7)
    town = np.zeros((size, size), bool)
    for bx, bz, ang, hw, hd, _ in np.fromfile(OUT/"buildings.box.f32", "<f4").reshape(-1, 6):
        r = np.hypot(hw, hd) + 25; c0, c1, r0, r1 = int(bx - r - ox), int(bx + r - ox) + 1, int(bz - r - oz), int(bz + r - oz) + 1
        if c1 <= 0 or r1 <= 0 or c0 >= size or r0 >= size: continue
        c0, r0 = max(c0, 0), max(r0, 0); town[r0:r1, c0:c1] = True; v, u = np.mgrid[r0:min(r1, size), c0:min(c1, size)]; dx, dz = u + .5 + ox - bx, v + .5 + oz - bz
        shut[r0:r1, c0:c1] |= (np.abs(dx * np.cos(ang) + dz * np.sin(ang)) < abs(hw) + 4) & (np.abs(dz * np.cos(ang) - dx * np.sin(ang)) < abs(hd) + 4)
    for l in json.loads((OUT/"resort.json").read_text())["lifts"]:
        for i, p in enumerate(l["pts"]):
            r = 22 if i in (0, len(l["pts"]) - 1) else 6; c, w = int(p[0] - ox), int(p[2] - oz)
            if -r < c < size + r and -r < w < size + r: shut[max(w - r, 0):max(w + r, 0), max(c - r, 0):max(c + r, 0)] = True
    s4 = nd.gaussian_filter(raw, 4); gy, gx = np.gradient(s4); slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    lum = rgb.mean(2); green = 2 * rgb[..., 1] - rgb[..., 0] - rgb[..., 2]; white = (lum > .80) & (rgb.max(2) - rgb.min(2) < .12)
    leaf = (nd.maximum_filter(can, 3) > .7) & ((slope < 48) | (green > .03)); ice = (ctl[..., 3] > .4) & white; found = []; margin = M
    def keep(p, ok): return {k: v[ok] for k, v in p.items()}
    def at(a, p): return nd.map_coordinates(a, [p["y"], p["x"]], order=1, mode="nearest")
    def add(p, kind, top, bottom): found.append(np.stack([p["x"] + .5 + ox, p["y"] + .5 + oz, top, bottom, p["L"], p["W"], p["yaw"], np.zeros(len(top)) + kind, p.get("dig", np.zeros(len(top)))], 1).astype(np.float64))
    # 1. Boulders: bumps too narrow to be a hill.
    d = raw - blur(raw, 7); q = size // 4; wide = nd.zoom(nd.gaussian_filter(nd.percentile_filter(d.reshape(q, 4, q, 4).mean((1, 3)), 30, size=4), .6), 4, order=1, mode="nearest", grid_mode=True); bump = np.minimum(d - nd.grey_opening(d, size=(9, 9)), d - wide)
    lab, n = split(bump, .6, .42, 6, (slope < 46) & ~shut & ~town); r, c = np.nonzero(lab); l = lab[r, c]; count = np.maximum(np.bincount(l, minlength=n + 1), 1); mean = lambda a: (np.bincount(l, a[r, c], n + 1) / count)[1:]
    def most(a): o = np.full(n + 1, -1e9); np.maximum.at(o, l, a[r, c]); return o[1:]
    a, k = np.gradient(raw - s4); steep = nd.maximum_filter(np.hypot(a, k), 3); b = shapes(lab, n, bump); pick = lambda ok: np.r_[False, ok][lab]
    ok = (b["h"] > .7) & (b["h"] > .30 * b["W"]) & (b["W"] < 7.5) & (b["area"] >= 3) & (b["L"] / b["W"] < 2.6) & (b["area"] / (np.pi / 4 * b["L"] * b["W"]) > .7) & (mean(green) < .03) & (mean(green) < mean(nd.uniform_filter(green, 15)) + .012) & (mean(leaf) < .25) & (mean(ice) < .5) & (most(steep) > .95)
    # A loose stone drops on every side to ground that is otherwise plain. A ridge, a spur or the lip of a cliff does not, and must
    # never be dug away. 32 heights round each candidate: do they lie on one plane, and does the stone stand clear of it?
    turn = np.arange(16) * np.pi / 8; R = []
    for more in (1.6, 3.6): u, v = (b["L"] / 2 + more)[:, None] * np.cos(turn), (b["W"] / 2 + more)[:, None] * np.sin(turn); ca, sa = np.cos(b["yaw"])[:, None], np.sin(b["yaw"])[:, None]; R.append((u * ca - v * sa, u * sa + v * ca))
    dx, dy = np.hstack([q[0] for q in R]), np.hstack([q[1] for q in R]); z0 = float(raw.mean()); H = nd.map_coordinates(raw - z0, [b["y"][:, None] + dy, b["x"][:, None] + dx], order=1, mode="nearest"); A = np.stack([np.ones_like(dx), dx, dy], -1)
    fit = np.linalg.solve(np.einsum("nki,nkj->nij", A, A) + np.eye(3) * 1e-6, np.einsum("nki,nk->ni", A, H)[..., None])[..., 0]; off = H - np.einsum("nki,ni->nk", A, fit); plane = np.vstack([np.zeros(3), fit])
    def flat(q, y, x): return z0 + plane[q, 0] + plane[q, 1] * (x - np.r_[0, b["x"]][q]) + plane[q, 2] * (y - np.r_[0, b["y"]][q])
    over = np.zeros_like(raw); over[r, c] = raw[r, c] - flat(l, r, c); stand = most(over); tilt = np.degrees(np.arctan(np.hypot(fit[:, 1], fit[:, 2])))
    ok &= (stand > .9) & (stand > 3.3 * np.sqrt((off ** 2).mean(1))) & (off.max(1) < .5 * stand) & (tilt < 34)
    deck = z0 + fit[:, 0] + np.clip((56 - tilt) / 18, 0, 1) * 1.05; rise = z0 + fit[:, 0] + stand - deck; ok &= rise > .3  # taller than the snow
    # Only what the sharp photo also shows as a block. On 72 judged by eye this is what told real ones from wrong ones: a shadow beside it,
    # a clear border, and an inside with faces instead of even grass or gravel. No photo, no boulder: a missing one harms nobody.
    cand = np.stack([b["x"] + .5 + ox, b["y"] + .5 + oz], 1); asked = cand[ok]
    for i in np.nonzero(ok)[0]: ok[i] = 20 < b["y"][i] < size - 21 and 20 < b["x"][i] < size - 21 and plain(raw, int(b["y"][i] + .5), int(b["x"][i] + .5), max(b["L"][i], b["W"][i]) * .46) and sure(cand[i], b["L"][i] * .92, b["W"][i] * .92, b["yaw"][i])
    # A block shows an edge or a shadow in the photo. An even patch of slope is not one. In deep shade the photo cannot tell; the laser decides.
    m13 = nd.uniform_filter(lum, 13); edge = np.sqrt(np.maximum(nd.uniform_filter(lum * lum, 13) - m13 * m13, 0)); ok &= (at(edge, b) > .054) | (at(m13, b) < .2)
    n2 = lambda a: a.reshape(size // 2, 2, size // 2, 2).mean((1, 3)); near = nd.maximum_filter(np.where(pick(ok), lab, 0), 5); rim = near > 0; q, w = np.nonzero(rim); base = raw.copy(); base[q, w] = np.minimum(raw[q, w], flat(near[q, w], q, w))
    def lay(g): g2 = n2(g); a, c = np.gradient(g2, 2); return snow.lay(g2, np.degrees(np.arctan(np.hypot(a, c))))
    # Warm rock melts and wind scours a hollow round it, deeper for a taller stone.
    p = keep(b, ok); p["L"] *= .92; p["W"] *= .92; mound = nd.uniform_filter(np.maximum(lay(raw) - lay(base), 0), 3); high = rise[ok]
    p["dig"] = np.round(np.clip(mound[p["y"].astype(int) // 2, p["x"].astype(int) // 2] + .05 * np.minimum(high, 2.5), 0, 5) / .08) * .08
    after = game + spline(carve(game2.shape, p["x"] + .5, p["y"] + .5, p["L"], p["W"], p["yaw"], p["dig"])); foot = nd.minimum_filter(after, 5); add(p, BOULDER, deck[ok] + high, at(foot, p) - .075 * p["L"] - .5)
    rim = nd.binary_dilation(rim, EYE8, iterations=1)
    # 2. Pieces of broken, stepped slopes: small, partly buried. Smooth walls and very steep ones get none, their shape is the ground's own.
    out = raw - after; step1 = raw - blur(raw, 5); rough = np.sqrt(np.maximum(blur(step1 * step1, 8), 0)); lab, n = split(out, .7, .4, 5, (slope > 32) & (slope < 55) & (rough > .55) & ~(rim | shut | leaf | ice))
    if n:
        p = shapes(lab, n, out); g = np.random.default_rng(x * 104729 + y); ok = (p["area"] >= 3) & (p["h"] > .3 * p["W"]) & (p["L"] / p["W"] < 5) & (g.random(n) < .55); p = keep(p, ok); m = len(p["h"])
        size = np.clip(.62 * np.sqrt(p["L"] * p["W"]) * g.uniform(.45, 1.1, m), .5, 3) * 1.0; flat = g.uniform(1.0, 1.5, m); p["L"], p["W"] = np.minimum(size * np.sqrt(flat), 3), size / np.sqrt(flat)
        # The game now raises the rock itself to where the laser saw it (tools/bake_crags.py). A piece sits on that, more than half of it inside.
        rock = np.clip(raw, after - 1.2, after + 5); here = at(rock, p); edge8 = np.stack([nd.map_coordinates(rock, [p["y"] + np.sin(e) * size * .45, p["x"] + np.cos(e) * size * .45], order=1, mode="nearest") for e in np.arange(8) * np.pi / 4])
        top = np.maximum(here, np.sort(edge8, 0)[5]) + .22 * size; deep = np.maximum((top - edge8.min(0) + .1) / .72, .7 * size); ok = deep < 2.1 * size; q = {k: v[ok] for k, v in p.items()}; add(q, LEDGE, top[ok], (top - deep)[ok])
    # 3. Scree: stony, grey, rough in the photo, steep, with a cliff above it.
    cliff = (slope > 50).astype(np.float32)[::4, ::4]; cw = nd.gaussian_filter(cliff, 9); above = nd.gaussian_filter(cliff * s4[::4, ::4], 9) / np.maximum(cw, 1e-4); under = ((cw > .02) & (above > s4[::4, ::4] + 4)).repeat(4, 0).repeat(4, 1)
    rough = np.sqrt(np.maximum(nd.uniform_filter(lum * lum, 7) - nd.uniform_filter(lum, 7) ** 2, 0)); stony = under & (slope > 30) & (slope < 52) & (green < .035) & ~white & (lum > .22) & (rough > .035) & ~shut & ~leaf & ~rim & (can < .5)
    rng = np.random.default_rng(x * 7919 + y); yy, xx = np.nonzero(stony); pick = rng.random(len(yy)) < .10 * np.clip(rough[yy, xx] / .09, .3, 1.2); yy, xx = yy[pick], xx[pick]; s = .5 * (1 - rng.random(len(yy))) ** (-1 / 2.3); high = s * rng.uniform(.5, .85, len(yy)); ground1 = s4[yy, xx] * .3 + raw[yy, xx] * .7; clear = ground1 + high - after[yy, xx]; ok = (s < 2.6) & (clear > .2)
    yy, xx, s, clear = yy[ok], xx[ok], s[ok], clear[ok]; p = dict(x=xx + rng.random(len(xx)) - .5, y=yy + rng.random(len(xx)) - .5, L=s * rng.uniform(1, 1.35, len(xx)), W=s * rng.uniform(.7, 1, len(xx)), yaw=rng.uniform(0, np.pi, len(xx))); t = at(after, p) + np.minimum(clear, .9 * s); add(p, SCREE, t, t - np.minimum(clear, .9 * s) - .45 * s - .2)
    a = np.concatenate(found); c, r = a[:, 0] - ox, a[:, 1] - oz; a = a[(c >= margin) & (c < margin + T) & (r >= margin) & (r < margin + T)]
    # Colour from the photo: brightness of the rock against the rock around it, and how warm it is.
    c, r = (a[:, 0] - ox).astype(int), (a[:, 1] - oz).astype(int); rock = ((green < .05) & ~white & (lum > .12)).astype(np.float32); local = blur(lum * rock, 25, 8) / np.maximum(blur(rock, 25, 8), .02)
    full = np.maximum(nd.gaussian_filter(rock, 1.5), .02); soft = lambda v: nd.gaussian_filter(v * rock, 1.5) / full; mine = soft(lum); tone = np.clip(.5 + .9 * (mine - local) + .55 * (local - .5), 0, 1)[r, c]; warm = np.clip(.5 + 2.2 * soft(rgb[..., 0] - rgb[..., 2]), 0, 1)[r, c]
    return np.column_stack([a, tone, warm]), asked[inside(asked, x, y)]

def pack(a):
    """Sorted into 32 m cells, 16 bytes each."""
    nx, nz = -(-(X1 - X0) // CELL), -(-(Y1 - Y0) // CELL); i, j = ((a[:, 0] - WEST) // CELL).astype(int), ((a[:, 1] - NORTH) // CELL).astype(int); cell = j * nx + i; o = np.lexsort((-a[:, 4], cell)); a, cell, i, j = a[o], cell[o], i[o], j[o]
    count = np.bincount(cell, minlength=nx * nz).astype("<u2"); u = np.empty((len(a), 8), "<u2"); seed = ((np.sin(a[:, 0] * 12.9898 + a[:, 1] * 78.233) * 43758.5453) % 1 * 256).astype(int); yaw = np.round((a[:, 6] % (2 * np.pi)) / (2 * np.pi) * 256).astype(int) % 256
    u[:, 0] = np.clip((a[:, 0] - WEST - i * CELL) * 2047, 0, 65535); u[:, 1] = np.clip((a[:, 1] - NORTH - j * CELL) * 2047, 0, 65535); u[:, 2] = np.round((a[:, 2] - 700) / .05)
    for k, v in ((3, a[:, 2] - a[:, 3]), (4, a[:, 4]), (5, a[:, 5])): u[:, k] = np.clip(np.round(v * 100), 20, 65000)
    u[:, 6] = yaw + 256 * seed; u[:, 7] = np.round(a[:, 9] * 31).astype(int) + 32 * np.round(a[:, 10] * 7).astype(int) + 256 * a[:, 7].astype(int) + 1024 * np.round(a[:, 8] / .08).astype(int); return count, u

if __name__ == "__main__":
    tiles = [(x, y) for x in range(X0, X1, T) for y in range(Y0, Y1, T)]
    if len(sys.argv) > 4 and sys.argv[4] != "all": tiles = [tuple(map(int, t.split("_"))) for t in sys.argv[4].split(",")]
    with ProcessPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 4) as ex: R = list(ex.map(tile, tiles))
    np.save(OUT/"stones.candidates.npy", np.concatenate([r[1] for r in R])); a = np.concatenate([r[0] for r in R]); count, u = pack(a)
    for k, name in enumerate(("boulders", "ledges", "scree")): s = a[a[:, 7] == k]; print(f"{name:9}{len(s):7}  length m", np.percentile(s[:, 4], [5, 50, 95, 100]).round(1) if len(s) else "", " height", np.percentile(s[:, 2] - s[:, 3], [5, 50, 95, 100]).round(1) if len(s) else "")
    f = OUT/("stones.bin" if len(tiles) == 72 else "stones.test.bin"); f.write_bytes(np.array([0x53544F4E, len(u), len(count), 0], "<u4").tobytes() + count.tobytes() + u.tobytes())
    print(f.name, round(f.stat().st_size / 1e6, 2), "MB; most stones in one cell", count.max())
