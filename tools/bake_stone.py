"""How the rock of all mountains looks, 40 x 40 km. python3 tools/bake_stone.py <raw> data/baked   (after bake_peaks, bake_rock, bake_crags)
rock_10m.r8     how much bare rock each 10 m cell shows, from 5 m laser slopes: steep and jutting out = bare, hollows = snow
stone_20m.rgba  R how layered (0 massive granite, 1 striped limestone), G how light (128 = measured average), B, A the layers' upward normal, east and south
control_4m      its rock channel (G) is replaced by rock_4m.r8, made from the 1 m laser"""
import sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import H, NORTH, W, WEST, WIDE
RAW, D = Path(sys.argv[1])/"peaks", Path(sys.argv[2]); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def mosaic(kind, n):
    a = np.zeros((8 * n, 8 * n), np.float32)
    for i, x in enumerate(range(WIDE[0], WIDE[2], 5000)):
        for j, y in enumerate(range(WIDE[1], WIDE[3], 5000)): a[(7 - j) * n:(8 - j) * n, i * n:(i + 1) * n] = np.fromfile(RAW/f"{kind}_{x}_{y}.bil", "<f4").reshape(n, n)
    return a
shrink = lambda a, k: a.reshape(a.shape[0] // k, k, a.shape[1] // k, k).mean((1, 3))
g, p = mosaic("ground", 1000), mosaic("plain", 1000); ok = (g > 100) & (g < 4900); k = np.where(ok, np.clip(nd.gaussian_filter(ok.astype(np.float32), 6) * 2 - 1, 0, 1), 0); a = (np.where(ok, g, 0) * k + p * (1 - k)).astype(np.float32); del g, p, ok, k
gy, gx = np.gradient(nd.gaussian_filter(a, .6), 5); steep = np.degrees(np.arctan(np.hypot(gx, gy))); del gx, gy; hollow = nd.gaussian_filter(a, 2.5) - a; del a
rock = shrink(ss(40, 55, steep - 2.2 * np.clip(hollow, -4, 4)), 2); del steep, hollow
# Where both are known, the 1 m laser decides how much the coarse rule should say.
I0, J0 = (WEST + 20000) // 20, (NORTH + 20000) // 20; inner = np.s_[J0:J0 + H // 10, I0:I0 + W // 10]  # the near map in the 20 m cells of the wide one
near = np.fromfile(D/"rock_4m.r8", np.uint8).reshape(H // 2, W // 2)[:, :].astype(np.float32) / 255; ctl = np.memmap(D/"control_4m.rgba", "u1", "r+", shape=(H // 2, W // 2, 4)); free = (ctl[..., 0] < 5) & (ctl[..., 2] < 5)
n20, f20 = shrink(near[:, :], 5), shrink(free.astype(np.float32), 5) > .98; r20 = shrink(rock, 2)[inner]; m = f20
q = np.linspace(0, 1, 401); A, B = np.quantile(r20[m], q), np.quantile(n20[m], q); print("rock share, same ground: 1 m laser %.3f, 5 m rule %.3f, agreement %.2f" % (n20[m].mean(), r20[m].mean(), np.corrcoef(n20[m], r20[m])[0, 1]))
u, i = np.unique(A, return_index=True); rock = np.interp(rock, u, B[i]).astype(np.float32); print("after matching %.3f; all mountains %.3f" % (shrink(rock, 2)[inner][m].mean(), rock.mean()))
(np.clip(rock, 0, 1) * 255).round().astype(np.uint8).tofile(D/"rock_10m.r8")
ctl[..., 1] = np.fromfile(D/"rock_4m.r8", np.uint8).reshape(H // 2, W // 2); ctl.flush()
r, l = (np.fromfile(D/f"{f}_20m.rgba", np.uint8).reshape(2000, 2000, 4) for f in ("rock", "rock_layers")); first, second, part = r[..., 0] >> 4, r[..., 0] & 15, r[..., 1] / 255.
#          granite gneiss amphib schist shale limest dolom sandst
lay = np.array([.10, .45, .30, .65, .95, 1.0, .55, .85] + [.4] * 8); tone = np.array([1.06, 1.0, .98, .98, .84, .94, 1.08, .78] + [1.] * 8); mixed = lambda t: t[first] * part + t[second] * (1 - part)
nx, nz = (l[..., 0].astype(np.float32) - 128) / 127, (l[..., 1].astype(np.float32) - 128) / 127; trust = ss(.12, .45, l[..., 2] / 255.); sm = lambda a: nd.gaussian_filter(a.astype(np.float32), 2.0)
w = sm(trust) + 1e-3; nx, nz = sm(nx * trust) / w, sm(nz * trust) / w; t = np.clip(sm(trust), 0, 1); nx, nz = nx * t + .80 * (1 - t), nz * t + .12 * (1 - t)  # where nobody measured: steep, facing east, as most gneiss here
L = sm(mixed(lay)) * (.45 + .55 * t); G = sm(mixed(tone)) * 128
np.stack([L * 255, G, nx * 127 + 128, nz * 127 + 128], -1).clip(0, 255).round().astype(np.uint8).tofile(D/"stone_20m.rgba"); print("layered %.2f, trusted %.2f" % (L.mean(), t.mean()))
