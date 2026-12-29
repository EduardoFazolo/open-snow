"""The real shape of the cliffs. python3 tools/bake_crags.py <raw> data/baked
The game's ground is a smooth 2 m winter surface. The laser saw the rock itself at 1 m. This keeps the difference, where there is rock:
crags.r8       pages of 68 x 68 cells of 1 m (64 and a rim of 2), 5 cm per step, 128 = on the winter surface (curve coefficients, like the other height maps); 240 pages per row
crags.idx      u16 per 64 m square of the ski area: 0 no page, else page number + 1
rock_4m.r8     how much bare rock a 4 m cell shows, by the rule the game's paint uses
Snow lies where the rock, looked at closely, is flat enough to hold it, and leaves the points that stick out of it."""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import HIGH, LOW, X0, Y1
RAW, D = Path(sys.argv[1]), Path(sys.argv[2]); T = json.loads((D/"terrain.json").read_text()); W, H = T["width"], T["height"]; PAGE, RIM, ROW = 64, 2, 240
near = np.memmap(D/"height_2m.f32", "<f4", "r", shape=(H, W)); ctl = np.memmap(D/"control_4m.rgba", "u1", "r", shape=(H // 2, W // 2, 4)); road = np.memmap(D/"roads_4m.rg8", "u1", "r", shape=(H // 2, W // 2, 2))
R8 = lambda a: np.clip(a, 0, 255).astype(np.uint8); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); M = 16
def laser(c0, r0, w, h): # 1 m cells, column and row from the north-west corner
    g = np.full((h, w), np.nan, np.float32)
    for tx in range(max(c0, 0) // 2000, min(c0 + w - 1, 2 * W - 1) // 2000 + 1):
        for ty in range(max(r0, 0) // 2000, min(r0 + h - 1, 2 * H - 1) // 2000 + 1):
            t = np.memmap(RAW/"mnt"/f"{X0 + tx * 2000}_{Y1 - ty * 2000 - 2000}.bil", "<f4", "r", shape=(2000, 2000)); a, b, c, d = max(c0, tx * 2000), min(c0 + w, tx * 2000 + 2000), max(r0, ty * 2000), min(r0 + h, ty * 2000 + 2000)
            g[c - r0:d - r0, a - c0:b - c0] = t[c - ty * 2000:d - ty * 2000, a - tx * 2000:b - tx * 2000]
    return np.where((g > LOW) & (g < HIGH), g, np.nan)
def surface(c0, r0, w, h):
    u, v = np.clip((np.arange(c0, c0 + w) + .5) / 2 - .5, 1, W - 3), np.clip((np.arange(r0, r0 + h) + .5) / 2 - .5, 1, H - 3); i, j = max(int(u[0]) - 3, 0), max(int(v[0]) - 3, 0)
    a = np.asarray(near[j:int(v[-1]) + 5, i:int(u[-1]) + 5]); V, U = np.meshgrid(v - j, u - i, indexing="ij"); return nd.map_coordinates(a, [V, U], order=3, prefilter=False, mode="nearest")
def bare(g, h): # the same rule as rockFn in src/terrain-view.js, without its noise
    gy, gx = np.gradient(nd.gaussian_filter(g, .8)); steep = np.degrees(np.arctan(np.hypot(gx, gy))); out = g - h; hollow = nd.gaussian_filter(g, 3) - g
    return ss(44, 58, steep - 9 * np.clip(hollow, -.8, .8)) + (1 - ss(44, 58, steep)) * ss(-.35, .25, out)
def block(rc):
    r, c = rc; w = h = 1024; g = laser(c - M, r - M, w + 2 * M, h + 2 * M); s = surface(c - M, r - M, w + 2 * M, h + 2 * M); g = np.where(np.isnan(g), s - 1, g); b = np.clip(bare(g, s), 0, 1); d = nd.spline_filter((g - s).astype(np.float64), 2, mode="mirror"); res = [] # curve coefficients: read back through the game's curve they give the laser's own heights, edges included
    y0, x0 = r // 4, c // 4; n = min(256, H // 2 - y0), min(256, W // 2 - x0); q = b[M:-M, M:-M].reshape(256, 4, 256, 4).mean((1, 3))[:n[0], :n[1]]; k = ctl[y0:y0 + n[0], x0:x0 + n[1]]
    q = q * (1 - np.minimum(k[..., 0] / 90., 1)) * (1 - ss(20, 60, road[y0:y0 + n[0], x0:x0 + n[1], 0].astype(float))) # never on runs and streets
    for j in range(0, 1024, PAGE):
        for i in range(0, 1024, PAGE):
            y, x = (r + j) // 4, (c + i) // 4
            if y >= H // 2 or x >= W // 2: continue
            t = (slice(j // 4, j // 4 + 16), slice(i // 4, i // 4 + 16)); wood = k[t][..., 2].mean() / 255
            if q[t].mean() * (1 - min(wood * 12, 1)) > .05: res.append(((r + j) // PAGE, (c + i) // PAGE, R8(d[M + j - RIM:M + j + PAGE + RIM, M + i - RIM:M + i + PAGE + RIM] * 20 + 128.5)))
    return y0, x0, R8(q * 255 + .5), res
if __name__ == "__main__":
    cover = np.zeros((H // 2, W // 2), np.uint8); idx = np.zeros((-(-H * 2 // PAGE), -(-W * 2 // PAGE)), np.uint16); pages = []
    with ThreadPoolExecutor(3) as ex:
        for y, x, q, res in ex.map(block, [(r, c) for r in range(0, H * 2, 1024) for c in range(0, W * 2, 1024)]):
            cover[y:y + q.shape[0], x:x + q.shape[1]] = q
            for r, c, p in res: pages.append(p); idx[r, c] = len(pages)
    n = len(pages); rows = -(-n // ROW); S = PAGE + 2 * RIM; a = np.full((rows * S, ROW * S), 128, np.uint8)
    for k, p in enumerate(pages): a[k // ROW * S:k // ROW * S + S, k % ROW * S:k % ROW * S + S] = p
    a.tofile(D/"crags.r8"); idx.tofile(D/"crags.idx"); cover.tofile(D/"rock_4m.r8"); print(f"{n} pages of {idx.size} ({n / idx.size:.0%}), {a.nbytes / 1e6:.0f} MB, picture {a.shape[1]} x {a.shape[0]}; bare rock {cover.mean() / 255:.1%}; idx {idx.shape}")
