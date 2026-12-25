"""Twelve broken blocks of gneiss, worked out once.   python3 tools/bake_stone_shapes.py data/baked

Each is several flat-faced blocks grown round one middle: steps, ledges and missing corners with flat planes in between, never a blown-up ball.
Two or three joints run right across, facets break the faces at 1/3 and 1/10 of the size. Numbers 0 to 5 are low, 6 to 11 tall: broad below and
stepped towards the top, for stones that stand high. Every point is one distance from the middle, so each size of model uses the same surface.
stone_shapes.bin: u32 magic, shapes, map size N, radius size M | per shape: 8 f32 (scale x y z: units of the build per box; middle x y z;
  foot: how far down it keeps getting wider, 0 to 1; native height against width) | per shape: f32 radius[M+1][M+1] | per shape: rgba8 map[N][N]
map: r, g surface direction n.xz / (1 + n.y) / 4 + 0.5 | b open to the sky (dark in hollows) | a how well snow lies here
Unit box of a shape: x and z from -0.5 to 0.5, y from -1 (bottom) to 0 (top).
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
SHAPES, N, M = 12, 512, 128

def dirs(u, v):
    """Octahedral map: a square folded round a ball, y up in its middle. Works a little outside -1..1 too."""
    u, v = np.where(np.abs(v) > 1, -u, u), np.where(np.abs(u) > 1, -v, v); u, v = np.where(np.abs(u) > 1, np.sign(u) * 2 - u, u), np.where(np.abs(v) > 1, np.sign(v) * 2 - v, v)
    y = 1 - np.abs(u) - np.abs(v); t = np.maximum(-y, 0); d = np.stack([u - np.sign(u) * t, y, v - np.sign(v) * t], -1); return d / np.linalg.norm(d, axis=-1, keepdims=True)

def unfold(d):
    a = d / np.abs(d).sum(-1, keepdims=True); x, y, z = a[..., 0], a[..., 1], a[..., 2]; s = lambda k: np.where(k >= 0, 1., -1.)
    return np.where(y >= 0, x, (1 - np.abs(z)) * s(x)), np.where(y >= 0, z, (1 - np.abs(x)) * s(z))

class Noise:
    def __init__(self, r): self.g = r.random((24, 24, 24)).astype(np.float32)
    def __call__(self, p, f):
        q = p * f + 50; i = np.floor(q); t = q - i; return nd.map_coordinates(self.g, np.moveaxis(i + t * t * (3 - 2 * t), -1, 0), order=1, mode="grid-wrap") - .5

def unit(v): return v / np.linalg.norm(v, axis=-1, keepdims=True)

class Stone:
    def __init__(self, k):
        r = np.random.default_rng(9300 + k * 17); self.noise = Noise(r); self.tall = k >= SHAPES // 2; top = r.uniform(.40, .52) if self.tall else r.uniform(.20, .27); self.parts = []
        turn = r.random() * 6.28; narrow = r.uniform(.62, .85); many = 4
        for i in range(many):
            # The first block is the broad one that lies in the snow. Those after it are smaller or cut otherwise, each with its own height.
            f = i / (many - 1); n = int(r.integers(4, 7)); g = r.uniform(.55, 1.45, n); az = turn + r.uniform(-.5, .5) + np.cumsum(g) / g.sum() * 6.283; P = []
            if self.tall: size, high = (.50, top * .42) if i == 0 else (r.uniform(.46, .50) - .20 * f, top * (.42 + .58 * f) * r.uniform(.95, 1))
            else: size, high = (.50, top * .62) if i == 0 else (r.uniform(.30, .47), top * r.uniform(.72, 1) if i > 1 else top)
            shift = turn + r.uniform(0, 6.28); lean = r.uniform(0, .12)
            for q in az:
                far = size / np.sqrt(np.cos(q - turn) ** 2 + (np.sin(q - turn) / narrow) ** 2) * r.uniform(.86, 1.05) + lean * np.cos(q - shift); up = r.uniform(.0, .42) if i == 0 or self.tall else r.uniform(-.12, .5)
                P.append((np.array([np.cos(q), up, np.sin(q)]), max(far, .17)))
            b = r.random() * 6.28; P.append((np.array([np.cos(b) * .1, 1, np.sin(b) * .1]) * np.array([r.uniform(.3, 2), 1, r.uniform(.3, 2)]), high))
            for j in range(int(r.integers(1, 3))): q = b + 2 + j * 2.1 + r.normal() * .4; t = r.uniform(.3, .85); P.append((np.array([np.cos(q) * t, 1, np.sin(q) * t]), high * r.uniform(1.02, 1.25)))
            for j in range(3): q = b + j * 2.1; P.append((np.array([np.cos(q) * .35, -1, np.sin(q) * .35]), .30))
            N0 = np.array([p[0] for p in P]); l = np.linalg.norm(N0, axis=1); N0 /= l[:, None]; d = np.array([p[1] for p in P]) / np.where(np.abs(N0[:, 1]) > .5, l, 1)
            # Corners and long edges broken off, in three sizes, so none runs far.
            for depth, cnt in ((.86, 3), (.95, 4)):
                D = unit(r.normal(size=(1200, 3)) + [0, .3, 0]); V = D * self.reach(D, N0, d)[:, None]
                for m in unit(r.normal(size=(cnt, 3)) + [0, .45, 0]): h = (V @ m).max(); N0 = np.vstack([N0, m]); d = np.r_[d, max(h * r.uniform(depth, 1 - (1 - depth) * .35), .15)]
            self.parts.append((N0, d))
        # Joints right across the stone, roughly upright, two or three, each side a little shifted.
        self.joints = [(unit(np.array([np.cos(turn + a), r.uniform(-.35, .35), np.sin(turn + a)])), r.uniform(-.13, .13), r.uniform(.007, .012), r.uniform(.030, .055), r.uniform(-.018, .018)) for a in (r.uniform(-.3, .3), 1.2 + r.uniform(-.3, .3), 2.2 + r.uniform(-.3, .3))[:2 + k % 2]]
        self.joints.append((unit(np.array([r.normal() * .25, 1, r.normal() * .25])), top * r.uniform(.25, .5), .006, .026, r.uniform(-.012, .012))); self.bed = self.joints[-1][0]
        def cells(space, much, tilt): c = r.uniform(-.75, .75, (int((1.5 / space) ** 3), 3)); return cKDTree(c), c, r.uniform(-1, 1, len(c)) * much, r.normal(size=(len(c), 3)) * tilt, r.random(len(c))
        self.big = cells(.30, .008, .07); self.mid = cells(.12, .0030, .07); self.small = cells(.045, .0010, .07)
    @staticmethod
    def reach(D, N0, d, k=.0022):
        """Distance to the first plane in each direction, corners rounded by about a centimetre and a half on a stone of two metres."""
        q = np.maximum(D @ N0.T, 1e-3) / d; m = q.max(-1); k = k / .35 * m[..., None]; return 1 / (m + k[..., 0] * np.log(np.exp((q - m[..., None]) / k).sum(-1)))
    def facets(self, p, C, soft):
        tree, c, h, g, own = C; d, i = tree.query(p, k=2, workers=1); o = [h[i[..., k]] + (g[i[..., k]] * (p - c[i[..., k]])).sum(-1) for k in (0, 1)]; gap = d[..., 1] - d[..., 0]; w = np.clip(gap / soft, 0, 1) * .5 + .5; return o[0] * w + o[1] * (1 - w), gap, np.minimum(own[i[..., 0]], own[i[..., 1]])
    def __call__(self, D):
        w = self.noise; E = unit(D + np.stack([w(D + 3, 2.3), w(D + 7, 2.3), w(D + 11, 2.3)], -1) * .030 + np.stack([w(D + 5, 8.), w(D + 9, 8.), w(D + 13, 8.)], -1) * .010); R = np.max([self.reach(E, *p) for p in self.parts], axis=0); c = N // 24; R = np.minimum(R, nd.grey_opening(R, size=(c, c), mode="nearest") + .03); p = E * R[..., None]
        for n, off, wide, deep, slip in self.joints:
            s = p @ n - off + w(p + 17, 3.) * .025 + w(p + 19, 11.) * .006; open_ = np.clip(w(p + 23, 3.5) * 2.4 + 1.0, .45, 1.3); R = R + slip * np.tanh(s / .004) * .5 - deep * open_ * np.exp(-(s / (wide * open_)) ** 2)
        a, gap, own = self.facets(p, self.big, .010); R = R + a - .008 * np.exp(-gap / .006) * (own < .20); a, gap, own = self.facets(p, self.mid, .007); R = R + a - .004 * np.exp(-gap / .004) * (own < .12); R = R + self.facets(p, self.small, .008)[0]
        s = p @ self.bed / .045 + w(p, 4.) * 1.6; t = s - np.floor(s); R = R - .0030 * (np.minimum(t * 1.2, (1 - t) * 6) - .5) * np.clip(w(p + 21, 4.) * 4 + .3, 0, 1.2)
        return R + w(p, 29.) * .0022 + w(p + 2, 61.) * .0016

def make(k):
    s = Stone(k); pad = 3; e = (np.arange(-pad, N + pad) + .5) / N * 2 - 1; D = dirs(*np.meshgrid(e, e)); R = s(D); P = D * R[..., None]; g = np.arange(M + 1) / M * 2 - 1; r0 = nd.gaussian_filter(R, .8); C = dirs(*np.meshgrid(g, g))
    def look(d, A): u, v = unfold(d); return nd.map_coordinates(A, [(v + 1) / 2 * N - .5 + pad, (u + 1) / 2 * N - .5 + pad], order=1, mode="nearest")
    rad = look(C, r0); lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); scale = hi - lo; mid = np.array([-(lo[0] + hi[0]) / 2 / scale[0], -hi[1] / scale[1], -(lo[2] + hi[2]) / 2 / scale[2]])
    # Direction of the surface, from its neighbours on the map.
    dv, du = np.gradient(P, axis=(0, 1)); n = unit(np.cross(dv, du) + 1e-12); n *= np.where((n * D).sum(-1) < 0, -1, 1)[..., None]
    # Open sky: sixteen short looks round every point.
    rs = np.random.default_rng(5); seen = np.zeros(R.shape, np.float32); W = 0
    for v in unit(rs.normal(size=(18, 3))):
        h = unit(n * 1.05 + v)
        for t, w in ((.025, 1), (.06, 1), (.13, .8), (.27, .6)): q = P + n * .006 + h * t; l = np.linalg.norm(q, axis=-1); seen += w * (l > look(q / l[..., None], R)); W += w
    ao = np.clip(seen / W, 0, 1)
    # Snow lies where it is flat, stays in hollows and steps, and leaves crests. Seen from above, on a grid.
    G = 224; gi = lambda p: np.clip(((p[..., [2, 0]] - lo[[2, 0]]) / scale[[2, 0]] * (G - 8) + 4), 0, G - 1); ij = gi(P).round().astype(int); top = np.full((G, G), lo[1]); np.maximum.at(top, (ij[..., 0], ij[..., 1]), P[..., 1])
    top = nd.grey_closing(top, size=3); sink = nd.gaussian_filter(top, 5) - top; wide = nd.gaussian_filter(top, 13) - top; I = np.moveaxis(gi(P), -1, 0); at = lambda A: nd.map_coordinates(A, I, order=1)
    soft = nd.gaussian_filter(n, (2.2, 2.2, 0)); soft = unit(soft); lie = np.clip((soft[..., 1] - .50) / .42, 0, 1); hold = lie * np.clip(.52 + at(sink) * 11 + at(wide) * 2.2, 0, 1) * (P[..., 1] > at(top) - .035); hold = nd.gaussian_filter(hold, 1.0)
    c = slice(pad, -pad); m = n * scale; m = unit(m); st = m[..., [0, 2]] / np.maximum(1 + m[..., 1:2], .3); img = np.concatenate([st / 4 + .5, ao[..., None], hold[..., None]], -1)[c, c]
    # Above this depth it hardly has an underside: down to here it may show, further down it must be in the ground.
    under = (nd.gaussian_filter(n, (6, 6, 0))[..., 1] < -.30); foot = np.percentile((hi[1] - P[..., 1][under]) / scale[1], 3)
    return np.r_[scale, mid, foot, scale[1] / np.sqrt(scale[0] * scale[2])].astype("<f4"), rad.astype("<f4"), (np.clip(img, 0, 1) * 255).round().astype(np.uint8)

if __name__ == "__main__":
    with ProcessPoolExecutor(3) as ex: R = list(ex.map(make, range(SHAPES)))
    f = Path(sys.argv[1])/"stone_shapes.bin"; f.write_bytes(np.array([0x53485053, SHAPES, N, M], "<u4").tobytes() + b"".join(r[0].tobytes() for r in R) + b"".join(r[1].tobytes() for r in R) + b"".join(r[2].tobytes() for r in R))
    print(f.name, round(f.stat().st_size / 1e6, 1), "MB; height against width", " ".join(f"{r[0][7]:.2f}" for r in R), "| foot", " ".join(f"{r[0][6]:.2f}" for r in R))
