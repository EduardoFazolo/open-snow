"""The mountains around the resort, 40 x 40 km, from real laser heights. python3 tools/bake_peaks.py data/raw data/baked
peak_10m.u16  ground, 16 bits, `wide` in mountain.json says from where and in which steps (curve coefficients, like the near map)
far_25m.u16   the skyline, 16 bits, `far` in mountain.json
cover_20m.rgba  R trees, G how much sky a place sees, B bare rock (from 5 m slopes), A how broken the ground is (nobody reads it; tools/mountain/beyond.py puts the woods further out in its place)"""
import sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import FAR0, FAR1, M, WIDE, WIDE0, WIDE1
raw, out = Path(sys.argv[1])/"peaks", Path(sys.argv[2])
def mosaic(kind, n):
    a = np.zeros((8 * n, 8 * n), np.float32)
    for i, x in enumerate(range(WIDE[0], WIDE[2], 5000)):
        for j, y in enumerate(range(WIDE[1], WIDE[3], 5000)): a[(7 - j) * n:(8 - j) * n, i * n:(i + 1) * n] = np.fromfile(raw/f"{kind}_{x}_{y}.bil", "<f4").reshape(n, n)
    return a
def shrink(a, k): h, w = a.shape; return a.reshape(h // k, k, w // k, k).mean((1, 3))
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
g, p = mosaic("ground", 1000), mosaic("plain", 1000); ok = (g > 100) & (g < 4900); print(f"laser covers {ok.mean():.2%}")
k = np.where(ok, np.clip(nd.gaussian_filter(ok.astype(np.float32), 6) * 2 - 1, 0, 1), 0) # no step where the two sources meet
a5 = (np.where(ok, g, 0) * k + p * (1 - k)).astype(np.float32); del g, p, ok, k
gy, gx = np.gradient(nd.gaussian_filter(a5, 0.7), 5); steep = np.degrees(np.arctan(np.hypot(gx, gy))); del gx, gy
rock = shrink(ramp(41, 53, steep), 4); rough = shrink(steep ** 2, 4) - shrink(steep, 4) ** 2; del steep
a = shrink(a5, 2).astype(np.float64); del a5
np.clip((nd.spline_filter(a, 3, mode="mirror") - WIDE0) / WIDE1, 0, 65535).round().astype("<u2").tofile(out/"peak_10m.u16")
h = shrink(a, 2).astype(np.float32); seen = np.zeros_like(h); n = 16 # share of the sky left open by the slopes around
for d in range(n):
    t = d * 2 * np.pi / n; top = np.zeros_like(h)
    for s in (1.5, 3, 5, 8, 13, 21, 34, 55, 90):
        q = nd.shift(h, (np.cos(t) * s, np.sin(t) * s), order=1 if s < 6 else 0, mode="nearest"); top = np.maximum(top, (q - h) / (s * 20))
    seen += 1 / (1 + top * top) / n
w = mosaic("wood", 500); w = shrink(np.where((w > 2.5) & (w < 60), 1, 0).astype(np.float32), 2)
c = np.stack([w, seen, rock, np.clip(np.sqrt(np.maximum(rough, 0)) / 20, 0, 1)], -1); (np.clip(c, 0, 1) * 255).round().astype(np.uint8).tofile(out/"cover_20m.rgba")
print("trees %.1f%%, rock %.1f%%, open sky %.2f..%.2f" % (w.mean() * 100, rock.mean() * 100, *np.percentile(seen, (1, 99))))
f = np.fromfile(out/"far_25m.f32", "<f4"); print("skyline", f.min(), f.max()); assert f.max() < (top := M["maps"].get("top", 9e9)), f"maps.top in mountain.json is {top}: a summit of {f.max():.0f} m stands in sight, and shadows from there would be cut off. Name a height above it, or leave it out"; np.clip((f - FAR0) / FAR1, 0, 65535).round().astype("<u2").tofile(out/"far_25m.u16")
from PIL import Image
Image.fromarray((np.clip(c[..., [2, 0, 1]], 0, 1) * 255).astype(np.uint8)).resize((1000, 1000)).save("/tmp/cover.png")
