"""Grow the forest's building blocks: needle by needle twigs, whole boughs, the snow lying on them, trunks, and the plan of every tree.

  python build.py <folder with the bark scans> public/trees

Everything is grown from measured sizes (needle length and count, twig spacing, bough length, crown width) and one set of random numbers, so
the same call always gives the same forest. Needles are drawn as single thin blades, then photographed straight down into one picture (`leaf`),
with their surface direction and height in a second one (`form`). Boughs carry those pictures close up. A picture of the whole bough takes over
further away. Snow is a real volume: it settles on what the bough catches from above, is rounded off, and becomes a mesh.
Bough space: z outwards along the bough, y up, x across. Metres.
"""
import ctypes, json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
import fast_simplification

SCAN, OUT = Path(sys.argv[1]), Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
lib = Path(tempfile.mkdtemp()) / "raster.so"
subprocess.check_call(["cc", "-O3", "-shared", "-fPIC", "-o", str(lib), str(Path(__file__).parent / "raster.c")])
C = ctypes.CDLL(str(lib)); F32 = np.ctypeslib.ndpointer(np.float32)
C.raster.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_long, F32, F32, F32]
RECIPE = json.loads((Path(__file__).parent / "species.json").read_text()); SPECIES = RECIPE["species"]   # every number that makes a spruce a spruce
AW, AH = 4096, 2048
NEAR, FAR = 1 / .0007, 1 / .0044       # pixels per metre for twigs and for whole boughs
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
V3 = lambda *a: np.array(a, np.float64)


# ---- blades: thin ribbons from A to B, used for needles, twigs and buds alike -------------------------------------------------------------
class Blades:
    def __init__(s): s.a, s.b, s.w, s.c = [], [], [], []
    def add(s, a, b, w0, w1, col):
        a = np.atleast_2d(a); n = len(a); s.a.append(a); s.b.append(np.atleast_2d(b)); s.w.append(np.stack([np.broadcast_to(w0, n), np.broadcast_to(w1, n)], 1)); s.c.append(np.broadcast_to(col, (n, 3)))
    def done(s): return tuple(np.concatenate(x) for x in (s.a, s.b, s.w, s.c))


def picture(bl, rect, ppm, up=1, ss=3):
    """Look straight down (axis `up`) on blades. rect = (x0, x1, z0, z1): x goes to columns, z to rows. Returns colour, cover, direction, height."""
    a, b, w, c = bl; x0, x1, z0, z1 = rect; k = ppm * ss; W, H = int(round((x1 - x0) * ppm)) * ss, int(round((z1 - z0) * ppm)) * ss
    d = unit(b - a); side = np.stack([d[:, 2], np.zeros(len(d)), -d[:, 0]], 1); L = np.linalg.norm(side, axis=1, keepdims=True); side = np.where(L > .05, side / np.maximum(L, 1e-6), [1, 0, 0])
    top = np.cross(d, side); top *= np.sign(top[:, 1:2] + 1e-9)
    def corner(p, r, s): return np.concatenate([((p + side * (r[:, None] * s))[:, [0]] - x0) * k, ((p + side * (r[:, None] * s))[:, [2]] - z0) * k, p[:, [1]], c, side * s * .82 + top * .57], 1)
    q = [corner(a, w[:, 0] / 2, -1), corner(a, w[:, 0] / 2, 1), corner(b, w[:, 1] / 2, 1), corner(b, w[:, 1] / 2, -1)]
    v = np.stack([q[0], q[1], q[2], q[0], q[2], q[3]], 1).reshape(-1, 9).astype(np.float32).copy()
    z = np.full(W * H, -1e9, np.float32); o = np.zeros((W * H, 6), np.float32); C.raster(W, H, 6, len(v) // 3, v, z, o)
    z = z.reshape(H, W); o = o.reshape(H, W, 6); on = z > -1e8
    # what lies deep between other blades sees less sky
    lvl = np.where(on, z, 0).astype(np.float32); s = .006 * k if ppm > 1000 else .02 * k; g = nd.gaussian_filter(lvl, s); gw = nd.gaussian_filter(on.astype(np.float32), s); deep = g / np.maximum(gw, 1e-3) - lvl
    ao = np.clip(1 - np.maximum(deep, 0) / (.012 if ppm > 1000 else .05), .25, 1) * (1 - .25 * gw)
    o[..., :3] *= ao[..., None]
    box = lambda a: a.reshape(H // ss, ss, W // ss, ss, -1).mean((1, 3))
    cov = box(on.astype(np.float32)); m = np.maximum(cov, 1e-6)
    return dict(col=box(o[..., :3] * on[..., None]) / m, cov=cov[..., 0], n=box(o[..., 3:] * on[..., None]) / m, h=(box(lvl * on) / m)[..., 0], rect=rect)


# ---- twigs --------------------------------------------------------------------------------------------------------------------------------
def line(p0, d, n, step, r, wander=.06, pull=V3(0, 0, 0)):
    P = [np.array(p0, float)]; d = unit(np.array(d, float))
    for _ in range(n): d = unit(d + r.normal(0, wander, 3) * [1, .5, 1] + pull); P.append(P[-1] + d * step)
    return np.array(P)

def needles(B, P, r, per_m, length, tilt, width, dark, light, lift=.25, brown=.02, bundle=1):
    """bundle: so many needles leave from one point and spread only a little, as on a stone pine (5)."""
    seg = np.diff(P, axis=0); L = np.linalg.norm(seg, axis=1); n = max(2, int(L.sum() * per_m / bundle)); t = np.repeat(np.sort(r.random(n)) * L.sum(), bundle); n = len(t); i = np.minimum(np.searchsorted(np.cumsum(L), t), len(L) - 1); f = (t - (np.cumsum(L) - L)[i]) / L[i]
    p = P[i] + seg[i] * f[:, None]; d = unit(seg[i]); across = unit(np.cross(d, [0, 1, 0])); up = np.cross(across, d); a = np.repeat(r.random(n // bundle), bundle) * 2 * np.pi + (r.normal(0, .16, n) if bundle > 1 else 0)
    e = across * np.cos(a)[:, None] + up * np.maximum(np.sin(a), -lift)[:, None]; ang = tilt * (1 + (np.repeat(r.normal(0, .22, n // bundle), bundle) + r.normal(0, .10, n) if bundle > 1 else r.normal(0, .16, n))); tip = np.clip((L.sum() - t) / .03, 0, 1); ang = ang * (.35 + .65 * tip)
    q = unit(d * np.cos(ang)[:, None] + unit(e) * np.sin(ang)[:, None] + r.normal(0, .06, (n, 3))); l = length * (1 + r.normal(0, .14, n)) * (.75 + .25 * tip)
    k = r.random(n)[:, None]; col = dark * (1 - k) + light * k; col = col * (1 + .35 * (1 - tip[:, None])) * np.exp(r.normal(0, .16, (n, 1))); dead = r.random(n) < brown; col[dead] = V3(.10, .062, .028) * np.exp(r.normal(0, .3, (dead.sum(), 1)))
    m = p + q * (l * .55)[:, None]; B.add(p, m, width * .9, width, col * .8); B.add(m, p + q * l[:, None] + V3(0, -.0006, 0), width, width * .25, col * 1.12)

def wood(B, P, w0, w1, col, r):
    n = len(P) - 1; f = np.arange(n + 1) / n; w = w0 + (w1 - w0) * f; B.add(P[:-1], P[1:], w[:-1], w[1:], col * np.exp(r.normal(0, .12, (n, 1))))

def twig(kind, L, seed):
    """One side twig with everything on it, grown from its recipe: an axis, side shoots on it, shoots on those, and leaves, buds and cones where the
    recipe wants them. It lies along z, starts at 0, is L long. Returns blades and its half width."""
    R = SPECIES[kind]["twig"]; r = np.random.default_rng(seed); B = Blades(); half = R["half"][0] * L + R["half"][1]; levels = R["levels"]; bark = V3(*R["bark"]); leaf_ = R.get("leaf"); buds = R.get("buds"); ends = []
    def shoot(P, k):
        l = levels[k]; step = l["step"]; total = (len(P) - 1) * step; wood(B, P, *l["thick"], bark * l.get("tone", 1), r); Q = P[min(int(len(P) * l.get("bare", 0)), len(P) - 2):]
        if leaf_ and l.get("leaves", 0): needles(B, Q, r, l["leaves"], leaf_["length"], leaf_["tilt"], leaf_["width"], V3(*leaf_["dark"]), V3(*leaf_["light"]), lift=leaf_["lift"], brown=leaf_["brown"], bundle=leaf_.get("bundle", 1))
        if buds: # little knobs along the wood, where next year's leaves sleep
            n = max(1, int(total / buds["gap"])); even = buds.get("even", 0); g = (np.arange(n) + .5 + r.normal(0, .16, n)) / n * (len(P) - 1) if even else r.random(n) * (len(P) - 1); g = np.clip(g, 0, len(P) - 1.001); i = g.astype(int); p = P[i] + (P[i + 1] - P[i]) * (g - i)[:, None]; d = unit(P[i + 1] - P[i])
            e = unit(np.cross(d, [0, 1, 0])) * (np.where(np.arange(n) % 2, 1, -1)[:, None] if even else r.choice([-1, 1], (n, 1))) + r.normal(0, .5, (n, 3)) + d * buds["forward"] # even: at equal distances, left and right in turn
            B.add(p, p + unit(e) * buds["size"][0], buds["size"][1], buds["size"][2], bark * buds["tone"])
        if k: ends.append(P[len(P) // 2])
        if k + 1 == len(levels): return
        n = levels[k + 1]; z, side = n["from"] + n.get("from_share", 0) * total, 1
        while z < total * (1 - n.get("tip_free", 0)) - .015:
            gap = r.uniform(*n["gap"])
            if r.random() >= n.get("missing", 0): # shoots that never grew leave gaps
                f = z / total; i = min(int(z / step), len(P) - 2); d = unit(P[i + 1] - P[i]); room = half * (1 - f) ** n["taper"] * min(1, n["foot"] + f * 5) if k == 0 else total - z; l1 = room * r.uniform(*n["reach"])
                if l1 > n["least"]:
                    a = side * r.uniform(*n["angle"]); c, w = np.cos(a), np.sin(a); d = V3(d[0] * c + d[2] * w, d[1] + r.normal(*n["rise"]), d[2] * c - d[0] * w); x, y, g = n["pull"]
                    shoot(line(P[i], d, max(2, int(l1 / n["step"])), n["step"], r, n["wander"], V3(-side * x, y, g)), k + 1)
            side = -side if k == 0 else r.choice([-1, 1]); z += gap
    shoot(line((0, 0, 0), (0, 0, 1), int(L / levels[0]["step"]), levels[0]["step"], r, .035), 0)
    for _ in range(int(L * R.get("cones", 0))): # last year's cones stay on: little brown eggs of overlapping scales
        p = ends[r.integers(len(ends))] + V3(0, .006, 0); u = unit(r.normal(0, 1, 3) * [1, .3, 1]); x = unit(np.cross(u, [0, 1, 0])) # each sits on a shoot
        for t in range(9):
            w = .0056 * np.sqrt(max(.08, 1 - ((t - 3.2) / 5.6) ** 2)); c = p + u * (t - 4) * .0021 + V3(0, .0007 * t, 0)
            for k in (-1, 0, 1) if t % 2 else (-.55, .55): a = c + x * k * w * .62; B.add(a, a + unit(u + x * k * .55) * .0046, w * .85, w * .30, V3(.125, .076, .043) * r.uniform(.7, 1.25))
    return B.done(), half


# ---- the shared picture --------------------------------------------------------------------------------------------------------------------
leaf = np.zeros((AH, AW, 4), np.float32); form = np.zeros((AH, AW, 3), np.float32); form[..., :2] = .5
cur = [4, 4, 0]
def put(p, deep):
    h, w = p["cov"].shape
    if cur[0] + w + 4 > AW: cur[0] = 4; cur[1] += cur[2] + 8; cur[2] = 0
    x, y = cur[0], cur[1]; assert y + h < AH, ("picture is full", y, h); cur[0] += w + 8; cur[2] = max(cur[2], h)
    on = p["cov"] > .02; idx = nd.distance_transform_edt(~on, return_distances=False, return_indices=True); fill = lambda a: a[tuple(idx)]
    leaf[y:y + h, x:x + w, :3] = fill(p["col"]); leaf[y:y + h, x:x + w, 3] = p["cov"]; n = unit(fill(p["n"])); n = n * np.sign(n[..., 1:2] + 1e-9)
    form[y:y + h, x:x + w] = np.stack([n[..., 0] * .5 + .5, n[..., 2] * .5 + .5, np.clip(fill(p["h"]) / deep * .5 + .5, 0, 1)], -1)
    return [x / AW, y / AH, (x + w) / AW, (y + h) / AH]

for k, v in list(SPECIES.items()): # a species may have other twigs for close up, drawn like those of any species
    if "close" in v: SPECIES[k + ":close"] = v["close"]
TWIGS = {k: v["twigs"] for k, v in SPECIES.items()}
for L, kind, i in sorted(((L, k, i) for k, v in TWIGS.items() for i, L in enumerate(v)), reverse=True): # longest first, so the picture fills up without gaps
    bl, half = twig(kind, L, 100 + i * 7 + len(kind)); half = min(half, float(np.abs(np.r_[bl[0][:, 0], bl[1][:, 0]]).max()) + .004); rect = (-half, half, -.02, max(L, float(bl[1][:, 2].max())) + .006)
    TWIGS[kind] = list(TWIGS[kind]); TWIGS[kind][i] = dict(L=L, half=half, bl=bl, rect=rect, uv=put(picture(bl, rect, NEAR), .05))
print("twigs drawn, rows used", cur[1] + cur[2], flush=True)


# ---- vertex store --------------------------------------------------------------------------------------------------------------------------
class Store:
    pos, nrm, tan, uv, mix, idx, n = [], [], [], [], [], [], 0
def emit(P, N, T, UV, M, I):
    """M: part (0 leaf, 1 snow, 2 bark), depth of snow or bark scale, place along the bough, openness to the sky."""
    s = Store; a = sum(len(i) for i in s.idx); s.pos.append(P); s.nrm.append(unit(N)); s.tan.append(unit(T)); s.uv.append(UV); s.mix.append(M); s.idx.append(np.asarray(I).ravel()); assert len(P) < 65536; b = s.n; s.n += len(P); return [a, np.asarray(I).size, b] # first index, how many, first corner: every shape counts its own corners from 0
def join(parts):
    if not parts: return [0, 0, 0]
    o = 0; q = []
    for p in parts: q.append(p[5] + o); o += len(p[0])
    return emit(*[np.concatenate([np.asarray(p[i], float) for p in parts]) for i in range(5)], np.concatenate(q))
def tube(P, R, sides, part=2, scale=1., ao=1., tile=.8, lobes=None, close=False):
    P = np.asarray(P, float); n = len(P); d = unit(np.gradient(P, axis=0)); ref = V3(1, 0, 0) if abs(d[:, 0]).mean() < .7 else V3(0, 0, 1); x = unit(np.cross(d, ref)); y = np.cross(d, x); a = np.arange(sides + 1) / sides * 2 * np.pi
    e = x[:, None] * np.cos(a)[None, :, None] + y[:, None] * np.sin(a)[None, :, None]; rr = np.asarray(R)[:, None] * (np.ones((n, sides + 1)) if lobes is None else lobes(a)); V = P[:, None] + e * rr[..., None]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); round_ = max(1, round(2 * np.pi * float(np.max(R)) / tile)); uv = np.stack(np.broadcast_arrays(a[None] / (2 * np.pi) * round_, s[:, None] / tile), -1)
    q = np.arange((n - 1) * (sides + 1)).reshape(n - 1, -1)[:, :-1].ravel(); I = np.stack([q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1], 1); t = np.repeat(d[:, None], sides + 1, 1); f = np.linspace(0, 1, n)[:, None] * np.ones(sides + 1); m = np.stack([np.full(f.shape, part), np.full(f.shape, scale), f, np.broadcast_to(np.asarray(ao).reshape(-1, 1), f.shape)], -1)
    return V.reshape(-1, 3), e.reshape(-1, 3), t.reshape(-1, 3), uv.reshape(-1, 2), m.reshape(-1, 4), I


# ---- boughs --------------------------------------------------------------------------------------------------------------------------------
class Card:
    """A twig picture bent into place: starts at o, runs along d, sags with its own weight, its two halves folded down like a roof."""
    def __init__(s, tw, o, d, k, sag, fold, roll, t, ao): s.tw, s.o, s.d, s.k, s.sag, s.fold, s.t, s.ao = tw, np.asarray(o), unit(np.asarray(d, float)), k, sag, fold, t, ao; x = unit(np.cross(V3(0, 1, 0), s.d)); y = np.cross(s.d, x); s.x = x * np.cos(roll) + y * np.sin(roll); s.y = np.cross(s.d, s.x); h = np.random.default_rng(int(abs(np.dot(s.o, [7919, 104729, 1299709]) * 1e3)) + int(1e4 * abs(roll) + 1)); s.twist, s.wave, s.ph = h.normal(0, .55), h.uniform(.02, .06), h.uniform(0, 6.28)
    def at(s, p):
        # no twig is a flat fan: it winds about its own axis and ripples along it
        q = p * s.k; L = s.tw["L"] * s.k; g = q[:, 2:3] / L; w = s.twist * np.clip(g, 0, 1.2); cx, sx = np.cos(w), np.sin(w); X, Y = s.x * cx + s.y * sx, s.y * cx - s.x * sx
        return s.o + s.d * q[:, 2:3] + X * q[:, 0:1] + Y * (q[:, 1:2] - s.fold * np.abs(q[:, 0:1])) + s.y * (s.wave * L * (np.sin(g * 5 + s.ph) - np.sin(s.ph)) * np.clip(g * 2, 0, 1)) + V3(0, -1, 0) * (s.sag * q[:, 2:3] ** 2 / L)
    def blades(s): a, b, w, c = s.tw["bl"]; return s.at(a), s.at(b), w * s.k, c   # no shade painted in: the light works it out, and twice is too dark
    def flat(s, big=1):
        """Two triangles instead of four: from 29 m on the fold along the middle is no more than two dots high. The sheet lies at the mean height of the fold."""
        k, f = s.k, s.fold; s.k, s.fold = k * big, f / 2; P, N, tx, uv, M, _ = s.mesh(1); s.k, s.fold = k, f; e = [0, 2, 3, 5]; return P[e], N[[1, 1, 4, 4]], tx[e], uv[e], M[e], np.array([[0, 2, 1], [1, 2, 3]])
    def mesh(s, nu, big=1):
        if big != 1: k = s.k; s.k = k * big; m = s.mesh(nu); s.k = k; return m
        x0, x1, z0, z1 = s.tw["rect"]; U = np.linspace(z0, z1, nu + 1); G = np.array([[x, 0, z] for z in U for x in (x0, 0, x1)]); P = s.at(G); e = 1e-3; tx = s.at(G + [e, 0, 0]) - P; tx[1::3] = s.x * e; tz = s.at(G + [0, 0, e]) - P; u0, v0, u1, v1 = s.tw["uv"]
        uv = np.array([[a, v0 + (v1 - v0) * i / nu] for i in range(nu + 1) for a in (u0, (u0 + u1) / 2, u1)]); q = [i * 3 + j for i in range(nu) for j in (0, 1)]; I = np.array([[i, i + 3, i + 1, i + 1, i + 3, i + 4] for i in q])
        N = np.cross(tz, tx); M = np.array([[0, 0, s.t, s.ao]] * len(P)); return P, N, tx, uv, M, I

def noise(shape, s, r): a = nd.gaussian_filter(r.normal(0, 1, shape), s, mode="wrap"); return a / a.std()

SNOW_AT = {}
def snow(pic, load, seed, L, line_only, fingers=False, axis=None):
    """Snow lies where the bough catches it from above, heaps up, bridges small gaps, rounds itself off and breaks into clumps."""
    r = np.random.default_rng(seed); cell = .01; pad = 8; per = cell * FAR; h, w = (int(s / per) for s in pic["cov"].shape); fine = nd.uniform_filter  # picture dots per snow cell
    at_ = np.mgrid[0:h, 0:w]; zoom = lambda a: nd.map_coordinates(fine(a, 2), [(at_[0] + .5) * per - .5, (at_[1] + .5) * per - .5], order=1); cov, hgt = np.pad(zoom(pic["cov"]), pad), np.pad(zoom(pic["h"] * pic["cov"]), pad)
    soft = 1.2 if line_only else 2.2; g = nd.gaussian_filter(cov, soft); H = nd.gaussian_filter(hgt, soft) / np.maximum(g, 1e-3); far = nd.distance_transform_edt(g < .03, return_distances=False, return_indices=True); H = H[tuple(far)]; H = nd.gaussian_filter(H, 1.5)
    n1, n2, n3 = noise(g.shape, 7, r), noise(g.shape, 4.5, r), noise(g.shape, 1.8, r); gy, gx = np.gradient(H); steep = np.clip((np.hypot(gx, gy) / cell - .7) / .9, 0, 1)
    z_ = (np.arange(g.shape[0]) - pad + .5) * cell + pic["rect"][2]; x_ = (np.arange(g.shape[1]) - pad + .5) * cell + pic["rect"][0]; slow = lambda q: (lambda a: a / a.std())(nd.gaussian_filter1d(r.normal(0, 1, len(z_) + 200), q))[100:-100]
    if line_only: # bare wood holds a thin roll of snow on the branch itself, in stretches
        W = (.024 + .030 * load) * np.clip((.97 - z_ / L) / .2, .05, 1) ** .5 * np.clip(1 + .2 * slow(8), .6, 1.5); q = (x_[None] - np.interp(z_, axis[:, 2], axis[:, 0])[:, None]) / W[:, None]
        s = 1 - q ** 2 + .12 * n2 - 1.5 * nd.binary_opening(slow(10) > .1 + .9 * load, np.ones(7)).astype(float)[:, None]; w0, T = 2.8, .016 + .030 * load; H = np.repeat(np.interp(z_, axis[:, 2], axis[:, 1])[:, None], g.shape[1], 1) + .006 - .25 * W[:, None] * np.minimum(q ** 2, 2)
    else: # one long cushion rides on the branch: as wide as the load, round at the edge, hanging over on both sides. A light load breaks into a few cushions with a clean gap between them, never into flakes
        W = (.064 + .120 * load) * min(1.15, (L / 2.2) ** .5) * (.5 + .5 * np.sin(np.pi * np.clip(z_ / L * .85 + .15, 0, 1))) * np.clip((.97 - z_ / L) / .16, .05, 1) ** .5 * np.clip(1 + .17 * slow(12), .65, 1.4); off = x_[None] - (np.interp(z_, axis[:, 2], axis[:, 0]) + .22 * W * slow(13))[:, None]; q = off / W[:, None]
        gap = nd.binary_opening(slow(11) > (.22 if fingers else 1.22), np.ones(12)).astype(float)[:, None] # a gap is a hand wide or it is none
        s = 1 - q ** 2 + .24 * n1 + .10 * n2 + 1.1 * np.clip(g - .58, -.45, .3) - .25 * steep - 1.5 * gap
        s = np.maximum(s - 3 * np.maximum(np.abs(q) - 1.2, 0), .8 - .9 * np.abs(q) - 2 * gap) # never a thin neck in the middle: two lumps joined by one look like a bird
        w0, T = 7.5, .040 + .072 * load; H = nd.gaussian_filter(H, 3) - .20 * W[:, None] * np.minimum(q ** 2, 2)
    zz = (np.arange(g.shape[0]) - pad + .5) * cell + pic["rect"][2]; s = s - 2 * np.clip(1 - (zz - .05 - .07 * L) / .06, 0, 1)[:, None]   # next to the trunk the crown keeps the snow off
    inside = (s > 0) & (g > (.10 if line_only else .30)); lab, k = nd.label(inside); size = np.bincount(lab.ravel()); inside &= size[lab] > (10 if line_only else 260 * min(1, L / 2) ** 1.5)
    if not line_only: # a cushion is longer than it is wide: short stumps look like the head of an animal
        long = np.array([0] + [b[0].stop - b[0].start for b in nd.find_objects(lab)]); inside &= long[lab] > 34 * min(1, L / 2)
    lab, k = nd.label(inside); new = np.zeros_like(inside); cols = np.arange(g.shape[1]) # its outline changes slowly along the branch and closes round at both ends: a sudden step makes shoulders, and shoulders a head
    for i, b in enumerate(nd.find_objects(lab)):
        m = lab[b[0]] == i + 1; n_ = len(m); a_, b_ = m.argmax(1).astype(float), g.shape[1] - 1 - m[:, ::-1].argmax(1).astype(float); smooth = lambda v: nd.gaussian_filter1d(v, 9, mode="nearest"); mid, half = smooth((a_ + b_) / 2), smooth((b_ - a_) / 2)
        u = np.minimum(np.arange(n_), np.arange(n_)[::-1]) + .5; half = half * np.sqrt(np.clip(1 - (1 - np.clip(u / np.maximum(half * 1.3, 6), 0, 1)) ** 2, 0, 1)); new[b[0]] |= np.abs(cols[None] - mid[:, None]) < half[:, None] * (1 + .10 * n2[b[0]] + .13 * n3[b[0]])
    inside = new
    if line_only: # a side twig is as thin as a match: snow on it would seem to hang in the air. Only what lies on the branch itself stays
        q = np.round([(axis[:, 2] - pic["rect"][2]) / cell + pad - .5, (axis[:, 0] - pic["rect"][0]) / cell + pad - .5]).astype(int); q = np.clip(q, 0, np.array(g.shape)[:, None] - 1); lab, _ = nd.label(inside); inside &= np.isin(lab, np.setdiff1d(lab[q[0], q[1]], [0]))   # no crumbs hanging in the air
    d = nd.gaussian_filter(nd.distance_transform_edt(inside), .8) * inside; th = T * np.sqrt(np.clip(1 - (1 - np.clip(d / w0, 0, 1)) ** 2, 0, 1)) * (np.clip(.90 + .24 * n1 + .18 * n2 + .12 * n3, .35, 1.7) if line_only else np.clip(.95 + .16 * n1 + .09 * n2 + .05 * n3, .55, 1.4)) * (1 if not line_only else np.clip(nd.gaussian_filter(inside.astype(float), 5) * 1.5, .35, 1.25))
    lo, hi = H[g > .03].min() - .14, H[g > .03].max() + .26; Y = np.arange(lo, hi, cell)[:, None, None]; bottom = H - .008 - .26 * th
    ys = np.arange(len(Y)); n3d = nd.gaussian_filter(r.normal(0, 1, (len(Y),) + g.shape), 1.5, mode="wrap"); n3d /= n3d.std(); n3e = nd.gaussian_filter(r.normal(0, 1, (len(Y),) + g.shape), 3.2, mode="wrap"); n3e /= n3e.std(); lump = (n3d * .55 + n3e * .7) * cell * (.55 if line_only else 1.05) # crumbs of 3 cm, lumps of 8
    vol = np.clip((H + th + lump - Y) / cell + .5, 0, 1) * np.clip((Y - bottom + lump) / cell + .5, 0, 1) * inside; vol = nd.gaussian_filter(vol.astype(np.float32), .8)
    vol[0] = vol[-1] = 0; vol[:, 0] = vol[:, -1] = 0; vol[:, :, 0] = vol[:, :, -1] = 0   # closed all round: a lump cut off by the box shows as a sheet of paper
    if line_only and vol.max() > .42: # every piece must lie on the branch, measured in space
        lab, k = nd.label(vol > .42); w = np.argwhere(lab); near = cKDTree(axis).query(np.stack([(w[:, 2] - pad + .5) * cell + pic["rect"][0], w[:, 0] * cell + lo, (w[:, 1] - pad + .5) * cell + pic["rect"][2]], 1))[0]; ok = np.zeros(k + 1, bool); ok[lab[tuple(w[near < .022].T)]] = True; vol = np.where(ok[lab] | (vol < .3), vol, 0); vol = np.where(nd.binary_dilation(ok[lab], iterations=2), vol, 0)
    if vol.max() < .55: return None
    v, tri, *_ = marching_cubes(vol, .42); big = tri
    grad = np.stack(np.gradient(nd.gaussian_filter(vol, .8)), -1); x0, _, z0, _ = pic["rect"]
    outside = nd.distance_transform_edt(vol <= .42)
    def level(target):
        a, b = v, big
        for agg in (3, 4, 5, 6, 7, 8, 9): # as gently as will do: a hasty cut leaves fins
            if len(b) > target * 1.12: a, b = fast_simplification.simplify(v.astype(np.float32), big.astype(np.int32), target_count=int(target), agg=agg)
        a, b = np.asarray(a, float), np.asarray(b)
        if len(b) < len(big): # the simplifier folds some triangles into thin fins: whatever stands in the air, away from the snow, goes
            w = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]]) / np.array([[3], [6], [6], [6]]); m = np.einsum('sk,nkd->nsd', w, a[b]); far = nd.map_coordinates(outside, m.reshape(-1, 3).T, order=1).reshape(-1, 4).max(1); b = b[far < 1.6 + .35 * np.sqrt(len(big) / len(b))]
        q = np.stack([nd.map_coordinates(grad[..., i], a.T, order=1) for i in range(3)], 1); N = -unit(q)[:, [2, 0, 1]]
        if line_only and len(b): # simplified pieces keep to the branch as well
            k, lb = connected_components(coo_matrix((np.ones(len(b) * 2), (np.r_[b[:, 0], b[:, 1]], np.r_[b[:, 1], b[:, 2]])), (len(a),) * 2), directed=False); dd = cKDTree(axis).query(np.stack([(a[:, 2] - pad + .5) * cell + x0, a[:, 0] * cell + lo, (a[:, 1] - pad + .5) * cell + z0], 1))[0]; low = np.full(k, 9.); np.minimum.at(low, lb, dd); b = b[low[lb[b[:, 0]]] < .045]
        P = np.stack([(a[:, 2] - pad + .5) * cell + x0, a[:, 0] * cell + lo, (a[:, 1] - pad + .5) * cell + z0], 1); t = nd.map_coordinates(th, a[:, 1:].T, order=1); b = np.asarray(b); face = np.cross(P[b[:, 1]] - P[b[:, 0]], P[b[:, 2]] - P[b[:, 0]]); flip = (face * N[b].mean(1)).sum(1) < 0; b = np.where(flip[:, None], b[:, ::-1], b)
        M = np.stack([np.ones(len(P)), np.clip(t / .12, 0, 1), np.clip(P[:, 2] / L, 0, 1), np.clip(.62 + .38 * N[:, 1], .2, 1)], 1); return P, N, np.tile(V3(1, 0, 0), (len(P), 1)), P[:, [0, 2]] * .5, M, b
    return level, len(big)

def bough(species, L, seed, loads, dead=False):
    S = SPECIES[species]; r = np.random.default_rng(seed); tw = TWIGS["broad" if dead else species]; cards = []; n = 24; t = np.linspace(0, 1, n + 1)
    lift, sag, curl = S["lift"], S["sag"], S["curl"]; k = r.uniform(.8, 1.2); wig = nd.gaussian_filter1d(np.cumsum(r.normal(0, S["wander"], (n + 1, 2)), 0), 1.6, axis=0)
    A = np.stack([wig[:, 0] * L, L * (lift * t - sag * k * t ** 1.7 + curl * t ** 3.4) + wig[:, 1] * L * .4, L * t * .97], 1); A -= A[0]; D = unit(np.gradient(A, axis=0)); at = lambda f: (V3(*[np.interp(f, t, A[:, i]) for i in range(3)]), unit(V3(*[np.interp(f, t, D[:, i]) for i in range(3)])))
    side = 1; f = S["bare"]; gap = S["gap"] / L * (1 if L > 1 else .85); widest = S["wide"] * L
    while f < .985 and not (dead and f > .8):
        o, d = at(f); env = (1 - f) ** .62 * min(1, .35 + f * 2.4); l = max(widest * env * r.uniform(.72, 1.18), S["least"]); a = side * r.uniform(.72, 1.02) * (1 - .35 * f); x = V3(d[0] * np.cos(a) + d[2] * np.sin(a), d[1], d[2] * np.cos(a) - d[0] * np.sin(a))
        hang = S["rise"], S["droop"]; x[1] += hang[0] + r.normal(0, .2); q = min(tw, key=lambda q: abs(np.log(q["L"] / l)) + r.random() * .15)
        cards.append(Card(q, o, x, l / q["L"], hang[1] * r.uniform(.5, 1.5), S["fold"] * r.uniform(.6, 1.4), r.normal(0, .38), f, .50 + .5 * min(1, f * 1.25 + .1)))
        if S["second"] >= 1 or (S["second"] > 0 and r.random() < S["second"]): # a second twig, turned on edge, so a bough is full from the side too
            y = x * (1 if S["twin"] == "up" else .8) + V3(0, .35 if S["twin"] == "up" else -r.uniform(.45, 1.5), 0); cards.append(Card(q, o, y, l / q["L"] * (.78 if S["twin"] == "up" else r.uniform(.6, .95)), hang[1], .2, r.choice([-1, 1]) * r.uniform(.7, 1.3), f, .42 + .4 * f))
        if dead: f += gap * r.uniform(1.2, 3.5)
        side = -side; f += gap * r.uniform(.7, 1.3)
    if not dead: o, d = at(.86 if species != "pine" else .8); q = tw[-2]; l = L * .16 + .08; cards.append(Card(q, o, d, l / q["L"], .05, .2, 0, 1, 1))
    close = S.get("close") if not dead else None; near = cards; bends = (close or {}).get("bends", (5, 4)) # into how many pieces a twig bends
    if close: # up to 6 m: finer twigs, more of them. Further off the denser ones stand in for them, at the same cover
        h = np.random.default_rng(seed + 7000); fine_ = TWIGS[species + ":close"]; near = []
        for c in cards:
            for j in range(int(close["times"] + h.random())): # 1.3: one, and every third time a second
                l = c.k * c.tw["L"] * h.uniform(.75, 1.15); q = min(fine_, key=lambda q: abs(np.log(q["L"] / l)) + h.random() * .2)
                near.append(Card(q, c.o + c.d * h.uniform(0, .02), c.d + h.normal(0, .22, 3) + V3(0, -close["hang"] * h.uniform(.4, 1.5), 0), l / q["L"], c.sag * 1.4, .1, h.uniform(-1.4, 1.4), c.t, c.ao))
    B = [c.blades() for c in cards]; R = np.interp(t, [0, 1], [.0085 * L ** .8 + .003, S["tip"]]); bark = V3(*S["wood"])
    B.append((A[:-1], A[1:], np.stack([R[:-1], R[1:]], 1) * 2, np.tile(bark, (n, 1)))); bl = tuple(np.concatenate([b[i] for b in B]) for i in range(4)); lo = np.minimum(bl[0], bl[1]).min(0); hi = np.maximum(bl[0], bl[1]).max(0)
    rect = (lo[0] - .01, hi[0] + .01, min(lo[2], 0) - .01, hi[2] + .01); pic = picture(bl, rect, FAR, ss=4); deep = max(hi[1], -lo[1]); uv = put(pic, .5); on = pic["cov"] > .1
    # the far stand-in: one sheet laid over the real top of the bough
    top = nd.gaussian_filter(np.where(on, pic["h"], 0), 9) / np.maximum(nd.gaussian_filter(on.astype(float), 9), .02)
    def sheet(nx, nz):
        X, Z = np.linspace(rect[0], rect[1], nx + 1), np.linspace(rect[2], rect[3], nz + 1); xx, zz = np.meshgrid(X, Z); hh, ww = pic["cov"].shape; c = [(zz.ravel() - rect[2]) / (rect[3] - rect[2]) * (hh - 1), (xx.ravel() - rect[0]) / (rect[1] - rect[0]) * (ww - 1)]
        idx = nd.distance_transform_edt(nd.gaussian_filter(on.astype(float), 9) < .06, return_distances=False, return_indices=True); y = nd.map_coordinates(nd.gaussian_filter(top[tuple(idx)], 6), c, order=1); edge = np.abs(xx.ravel() / max(rect[1], -rect[0])); y = y - .16 * edge ** 1.5 * (rect[1] - rect[0]) * (.7 if species == "spruce" else .2)
        P = np.stack([xx.ravel(), y, zz.ravel()], 1); g = P.reshape(nz + 1, nx + 1, 3); du, dv = np.gradient(g, axis=1), np.gradient(g, axis=0); N = np.cross(dv, du).reshape(-1, 3); UV = np.stack([uv[0] + (uv[2] - uv[0]) * c[1] / (ww - 1), uv[1] + (uv[3] - uv[1]) * c[0] / (hh - 1)], 1); q = np.array([j * (nx + 1) + i for j in range(nz) for i in range(nx)])
        f = np.clip(P[:, 2] / L, 0, 1); return P, N, du.reshape(-1, 3), UV, np.stack([0 * f, 0 * f + 1, f, .5 + .5 * np.minimum(1, f * 1.25 + .1)], 1), np.stack([q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2], 1)
    ao = lambda m: .62 + .38 * np.linspace(0, 1, m); i0, i1, i2 = np.arange(0, n + 1), np.arange(0, n + 1, 6), np.arange(0, n + 1, 8); st = lambda i, s: join([tube(A[i], R[i], s, scale=.3, ao=ao(len(i)), tile=.35)])
    lod = [dict(leaf=join([c.mesh(bends[0]) for c in near]), solid=st(i0, 9)), dict(leaf=join([c.mesh(bends[1]) for c in near]), solid=st(i0, 6)), dict(leaf=join([c.mesh(2) for c in (near if close and close.get("levels", 2) > 2 else cards)]), solid=st(i1, 4)), dict(leaf=join([c.mesh(1, 1.22 if species != "pine" else 1) for c in cards[::2 if species != "pine" else 1]] + [cards[-1].mesh(1)]), solid=st(i1, 3)), dict(leaf=join([c.flat(1.65 if species == "spruce" else 1.2) for c in cards[::6 if species == "spruce" else 2]] + [cards[-1].flat()]), solid=st(np.array([0, n // 2, n]), 3))] # never one painted sheet per bough: at 40 m it looks like cut paper
    if species == "broad" and not dead: # bare twigs painted on one big sheet look like feathers: these keep their real twigs all the way out. (Larches do not: theirs are so fine that they vanish.)
        lod[3]["leaf"] = join([c.mesh(1) for c in cards]); lod[4]["leaf"] = join([c.flat(1.3) for c in cards[::3]] + [cards[-1].flat()]); lod[4]["solid"] = st(np.array([0, n // 2, n]), 3)
    if not S["evergreen"] or dead: # bare wood carries snow on its branches, not on its finest twigs
        q = [(A[:-1], A[1:], np.stack([R[:-1], R[1:]], 1) * 2 + .012, np.ones((n, 3)))]
        for c in cards:
            z = np.linspace(0, c.tw["L"] * .8, 9); e = c.at(np.stack([0 * z, 0 * z, z], 1)); q.append((e[:-1], e[1:], np.full((8, 2), .011), np.ones((8, 3))))
        pic = picture(tuple(np.concatenate([b[i] for b in q]) for i in range(4)), rect, FAR, ss=4)
    fingers = S["evergreen"] and not dead
    for j, load in enumerate(loads):
        s = snow(pic, load, seed * 10 + j, L, not S["evergreen"] or dead, bool(fingers) and load < .6, np.stack([np.interp(np.linspace(0, 1, 400), t, A[:, i]) for i in range(3)], 1)); k = (L / 2.2) ** 1.3
        for i, target in enumerate((6000, 1800, 480, 170, 70)): lod[i][f"snow{j}"] = join([s[0](max(target * k, 24 if i > 2 else 60))]) if s else [0, 0, 0]
    return dict(species=species, L=L, lod=lod)

BOUGHS = {}
def grow(name, *a, **k): BOUGHS[name] = bough(*a, **k); print(name, [(l["leaf"][1] // 3, l["solid"][1] // 3, *[l[s][1] // 3 for s in l if s.startswith("snow")]) for l in BOUGHS[name]["lod"]], flush=True)
LOADS = {k: v["snow"] for k, v in SPECIES.items() if ":" not in k}
SIZES = {k: v["boughs"] for k, v in SPECIES.items() if ":" not in k}
for L, sp, i in sorted(((L, k, i) for k, v in SIZES.items() for i, L in enumerate(v)), reverse=True): grow(f"{sp}{i}", sp, L, 7 + i * 13 + len(sp), LOADS[sp])
grow("dead0", "spruce", 1.1, 77, (.12, .05), dead=True)
print("rows used", cur[1] + cur[2], flush=True); names = list(BOUGHS)


# ---- whole trees ---------------------------------------------------------------------------------------------------------------------------
def quat(x, y, z):
    m = np.stack([x, y, z], 1); w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2; X = np.sqrt(max(0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2; Y = np.sqrt(max(0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2; Z = np.sqrt(max(0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2
    return [np.copysign(X, m[2, 1] - m[1, 2]), np.copysign(Y, m[0, 2] - m[2, 0]), np.copysign(Z, m[1, 0] - m[0, 1]), w]
def frame(d, roll=0): z = unit(d); x = np.cross(V3(0, 1, 0), z); x = unit(x if np.linalg.norm(x) > .05 else V3(1, 0, 0)); y = np.cross(z, x); return quat(x * np.cos(roll) + y * np.sin(roll), y * np.cos(roll) - x * np.sin(roll), z)

KINDS = []
def tree(name, species, H, crown, shape, start, gap, per, up, down, load, r0, bark, seed, dead=0, sparse=0., broken=0., sweep=.0, fork=False, green=1., dust=.3):
    """up, down: how steeply boughs rise at the top and hang at the foot, in radians."""
    r = np.random.default_rng(seed); rec = []; lib_ = sorted(n for n in names if n.startswith(species)); Ls = np.array([BOUGHS[n]["L"] for n in lib_]); tubes = []
    ph = r.uniform(0, 6.28, 3); crook = .024 if fork else .013; mid = lambda y: V3(np.sin(y / H * 5 + ph[0]) * crook * H * min(1, y / H * 3) + sweep * (1 - np.exp(-y / 1.1)), y, np.sin(y / H * 4 + ph[1]) * .008 * H * min(1, y / H * 3)); top = H * (1 - broken)
    bulge = r.uniform(0, 6.28, 3); rad = lambda y: r0 * (np.clip(1 - y / H, 0, 1) ** .85 * .93 + .012) * (1 + .035 * np.sin(y * 2.3 + bulge[0]) + .03 * np.sin(y * 5.1 + bulge[1]) + .02 * np.sin(y * 9.7 + bulge[2])); depth = lambda y, reach: 1.
    def hold(d, w, roll): # snow slides off what leans, whether the bough climbs or lies on its side: thin bare wood from 22 degrees on, needles from 36
        lean = np.degrees(np.arccos(np.clip(np.sqrt(max(0, 1 - float(unit(np.asarray(d, float))[1]) ** 2)) * np.cos(roll), 0, 1))); lo, hi = SPECIES[species]["sheds"]
        return -3. if w < 0 else w * (1 - (lean - lo) / (hi - lo)) if lo < lean < hi else w if lean <= lo else -3.
    def add(p, d, want, s=None, roll=None, lib=None, w=None, shade=1.):
        roll = r.normal(0, .3) if roll is None else roll
        i = int(np.argmin(np.abs(np.log(Ls / want)) + r.random(len(Ls)) * .22)) if lib is None else None; name_ = lib_[i] if lib is None else lib; k = want / BOUGHS[name_]["L"]; rec.append([*p, float(np.clip(k, .45, 1.6)), *frame(d, roll), names.index(name_), r.random(), shade, hold(d, load if w is None else w, roll)])
    if fork: # broad-leaved trees: limbs that divide again and again, boughs only at the ends
        def limb(p, d, l, w, lv): # one arm carries on where its parent ends, just as thick; the others leave from its side
            q = line(p, d, 6, l / 6, r, .10, V3(0, .05, 0)); tubes.append((q, np.linspace(w, w * .66, 7) * np.r_[1.32, 1.08, np.ones(5)] * np.exp(r.normal(0, .045, 7)), lv)); on = unit(q[6] - q[4])
            if lv >= 4 or w < .010:
                for f in (.25, .5, .75, 1): i = int(6 * f); a = r.uniform(0, 6.28); e = unit(q[min(i, 6)] - q[max(i - 1, 0)]) + V3(np.cos(a), .15, np.sin(a)) * (.9 if f < 1 else .15); add(q[min(i, 6)], e, crown * r.uniform(.38, .62))
                return
            limb(q[6], on + r.normal(0, .16, 3), l * r.uniform(.72, .88), w * .66, lv + 1)
            for _ in range(r.integers(1, 4) if lv > 1 else 2): a = r.uniform(0, 6.28); limb(q[r.integers(2, 6)], on + V3(np.cos(a), r.uniform(-.1, .4), np.sin(a)) * r.uniform(.6, 1.05), l * r.uniform(.55, .8), w * r.uniform(.4, .55), lv + 1)
        fork_at = H * start; stem = float(rad(fork_at))
        if per < 4:
            for i in range(per): a = ph[0] + (i + r.uniform(-.2, .2)) * 2 * np.pi / per; t = r.uniform(.12, .22) if i == 0 else r.uniform(.35, .7); limb(mid(fork_at * (1 if i == 0 else r.uniform(.80, .97))), V3(np.cos(a) * t, 1, np.sin(a) * t), H * r.uniform(.20, .25), stem * (.96 if i == 0 else r.uniform(.5, .72)), 1)
        else:
            for _ in range(per): a = r.uniform(0, 6.28); limb(mid(0) + V3(np.cos(a), 0, np.sin(a)) * .15, V3(np.cos(a) * r.uniform(.25, .7), 1, np.sin(a) * r.uniform(.25, .7)), H * r.uniform(.24, .33), r0 * r.uniform(.45, .7), 2)
        top = H * start * 1.02 if per < 4 else .02
    else:
        y = start * H; a0 = r.uniform(0, 6.28); lo = y
        while y < top - .25:
            f = (y - lo) / (H - lo); R = crown * ((1 - f) ** shape * (min(1, .72 + f * 2.2)) + .03) * r.uniform(.82, 1.16); n = max(3, int(round(per * (1 if f < .75 else .75)))); a0 += 2.4 + r.normal(0, .3)
            for j in range(n):
                if r.random() < sparse: continue
                a = a0 + (j + r.normal(0, .16)) / n * 2 * np.pi; yy = y + r.normal(0, .42) * gap; e = -down + (up + down) * f ** 1.1 + r.normal(0, .19); want = R * r.uniform(.5, 1.3) / max(np.cos(e), .5); d = V3(np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)); add(mid(yy) + V3(np.cos(a), 0, np.sin(a)) * rad(yy) * .6, d, max(want, .22), shade=.72 + .28 * f)
            y += gap * (1 - .45 * f) * r.uniform(.82, 1.18)
        if not broken:
            for j in range(4): a = r.uniform(0, 6.28); add(mid(top - .12 * j - .1), V3(np.cos(a), 1.1 - .2 * j, np.sin(a)), .30 + .06 * j)
            add(mid(top - .35), V3(.02, 1, .02), .5, lib=f"{species}{len(Ls) - 1}", w=load * .5)
        for _ in range(dead): y = r.uniform(.05, 1) * start * H + .35; a = r.uniform(0, 6.28); e = r.uniform(-.5, .05); add(mid(y), V3(np.cos(a), e, np.sin(a)), r.uniform(.4, 1.1), lib="dead0", w=.3, shade=.7)
    bare_to = (H * start if not fork else H * start * .9) + (.12 * H if not fork else 0)
    for _ in range(int(np.clip(bare_to * 3.2, 0, 26))):
        y = r.uniform(.25, max(bare_to, .3)); a = r.uniform(0, 6.28); w = r.uniform(.006, .017) * min(1.3, r0 / .15); l = (r.uniform(.03, .10) if r.random() < .6 else r.uniform(.2, .75)) * min(1, H / 10); o = mid(y) + V3(np.cos(a), 0, np.sin(a)) * rad(y) * .7; d = unit(V3(np.cos(a), r.uniform(-.7, .45), np.sin(a)))
        tubes.append((line(o, d, 4, (l + rad(y) * .4) / 4, r, .26, V3(0, -.05, 0)), np.array([1.9, 1.15, .9, .65, .25]) * w, 3))
    rec = rec[:255]; lod = []
    for sides, rows, deepest in ((32, 48, 9), (22, 34, 9), (11, 16, 9), (6, 8, 9), (4, 4, 9)): # every limb at every level: boughs grow on the finest ones
        # the roots spread inside the melted hollow, below the level of the snow around
        y = np.concatenate([[-3., -.7, -.35, -.12] if sides > 5 else [-3.], np.geomspace(.03, 1, rows) ** 1.2 * top]); f = np.exp(-np.maximum(y + .3, 0) / (.24 + .7 * r0)) * (1.35 if fork else 1.15); ph2 = r.uniform(0, 6.28); P = np.array([mid(max(v, 0)) * [1, 0, 1] + V3(0, v, 0) for v in y])
        lobes = lambda a: 1 + f[:, None] * (.35 + 1.1 * np.clip(np.sin(a * 2 + ph2) * .6 + np.sin(a * 5 + ph[2]) * .55, 0, 1) ** 1.4) + .045 * np.sin(a * 3 + y[:, None] * 2.1) + .035 * np.sin(a * 5 - y[:, None] * 3.7 + ph[0]) + .03 * np.sin(a * 2 + y[:, None] * 6.3 + ph[1])
        parts = [tube(P, np.maximum(rad(np.maximum(y, 0)), .006), sides, scale=1, ao=np.clip(.55 + .45 * np.exp(-y / (start * H + .01)), .45, 1), tile=.9, lobes=lobes)]
        thin = lambda n: np.unique(np.linspace(0, n - 1, max(2, int(np.ceil((n - 1) / (1 if sides > 10 else 2 if sides > 5 else 6))) + 1)).round().astype(int)) # fewer points further off, both ends always
        parts += [tube(q[thin(len(q))], w[thin(len(q))], max(3, sides // (lv + 1)), scale=1, ao=.85, tile=.7) for q, w, lv in tubes if lv <= deepest and (sides > 5 or len(q) > 5)] # old stubs are too small to see from there
        lod.append(dict(solid=join(parts)))
    rec = np.array(rec, np.float32); reach = float(np.quantile(np.hypot(rec[:, 0], rec[:, 2]) + rec[:, 3] * .8 * np.array([BOUGHS[names[int(i)]]["L"] for i in rec[:, 8]]), .9))
    ends = [q[1] + q[3] * BOUGHS[names[int(q[8])]]['L'] * 2 * (q[5] * q[6] - q[7] * q[4]) for q in rec]
    KINDS.append(dict(top=float(max([top] + ends) + .25), name=name, species=species, H=H, reach=max(reach, crown * .6), foot=start * H, load=load, bark=bark, r0=r0, shape=shape, green=green, dust=dust, broad=fork, lod=lod, rec=rec)); print(name, len(rec), "boughs, reach", round(reach, 2), [l["solid"][1] // 3 for l in lod], flush=True)

#     name           species   H    crown shape start gap per  up   down load  r0   bark
for t in RECIPE["trees"]: tree(**t)

# ---- write ---------------------------------------------------------------------------------------------------------------------------------
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055); byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(byte(np.dstack([srgb(leaf[..., :3] * 4 ** .5), leaf[..., 3]])), "RGBA").save(OUT / "leaf.webp", quality=90, alpha_quality=95, method=6, exact=True)   # colour is stored twice as bright: needles are dark
Image.fromarray(byte(form)).save(OUT / "form.webp", quality=88, method=6)
def cracked(fine, grain, seed=5, n=1024, wide=14, tall=3.3):
    """Bark of an old larch or pine, one tile 0.9 m wide: long plates pushed apart by the growing trunk, deep furrows between them, thin scales flaking off on top.
    wide, tall: plates across and up. fine, grain: colour and height of a scan, for what is smaller than a scale. Returns colour and height, both repeat."""
    r = np.random.default_rng(seed); f = lambda s, sx=1: noise((n, n), (s, s * sx), r); y, x = np.mgrid[0:n, 0:n] / n
    wx, wy = f(30, .7) * .009 + f(9, .6) * .0034 + f(3.2, .8) * .0022, f(34) * .014 + f(5) * .004
    def cells(nx, ny, k): # distance to the nearest border between plates, 0 on it; and a number of its own for each plate
        q = np.random.default_rng(k); m = int(nx * ny); p = np.stack([(np.arange(m) * .61803 + q.random()) % 1, (np.arange(m) + q.random(m)) / m], 1); p[:, 0] = (p[:, 0] + q.normal(0, .25 / nx, m)) % 1
        P = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); own = np.tile(q.random(m), 9); d, i = cKDTree(P * [nx, ny]).query(np.stack([(x + wx).ravel() * nx, (y + wy).ravel() * ny], 1), k=2, workers=4); return ((d[:, 1] - d[:, 0]) / 2).reshape(n, n), own[i[:, 0]].reshape(n, n)
    e, own = cells(wide, tall, seed); e2, own2 = cells(wide * 2.3, tall * 3.4, seed + 1); ramp = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    deep = ramp(e + f(4, .5) * .009, .015, .15); thin = ramp(e2 + f(3) * .012, .0, .09); g = (grain - nd.gaussian_filter(grain, 12, mode="wrap")); g = g / g.std()
    flake = f(17, .7) * .55 + f(7, .8) * .32 + f(2.6) * .16; step = flake * 2.4 + own * 3; layer = np.floor(step) + ramp(step - np.floor(step), .0, .16); layer = layer - nd.gaussian_filter(layer, 40, mode="wrap") # thin sheets, one on the other, each with a torn edge
    H = deep * (.60 + .12 * own + .07 * np.clip(layer, -2, 2) + .05 * thin) + g * .035 * (.4 + .6 * deep) + f(1.6, .6) * .02
    scale = ramp(-layer * .5 + f(18) * .3, -.1, .9); tone = fine.mean(2, keepdims=True); tone = np.clip(tone / nd.gaussian_filter(tone, (20, 20, 0), mode="wrap"), .5, 1.7)
    grey, red, pit = V3(.066, .056, .050), V3(.066, .047, .037), V3(.020, .012, .008) # linear, before the shader's 2.7
    col = grey * (1 - scale[..., None]) + red * scale[..., None]; soft = deep[..., None] ** .7; col = pit * (1 - soft) + col * soft; col = col * (.85 + .3 * own[..., None]) * tone ** 1.3 * (.8 + .2 * thin[..., None]) * (1 + .13 * np.clip(layer, -2, 2)[..., None]) * np.exp(f(1.5, .7) * .10)[..., None]
    return col, np.clip((H - H.mean()) / H.std() * .2 + .55, 0, 1)
strip = []
for d in ("fir", "pine"):
    im = lambda k: np.asarray(Image.open(SCAN / d / f"bark_{k}_2k.jpg").convert("RGB").resize((1024, 1024), Image.LANCZOS), np.float32) / 255
    if d == "pine": c, h = cracked(im("diff"), im("disp")[..., 0]); strip.append(np.dstack([srgb(c), h])); continue
    strip.append(np.dstack([im("diff") * (.45 + .55 * im("ao")), np.clip((lambda h: (h - nd.gaussian_filter(h, 40, mode="wrap")) / h.std() * .2 + .5)(im("disp")[..., 0]), 0, 1)]))
Image.fromarray(byte(np.concatenate(strip)), "RGBA").save(OUT / "bark.webp", quality=88, alpha_quality=90, method=6, exact=True)
s = Store; cat = np.concatenate; P = cat(s.pos).astype("<f4"); N, T, UV, M, I = cat(s.nrm), cat(s.tan), cat(s.uv), cat(s.mix), cat(s.idx).astype("<u2")
i8 = lambda a: np.clip(np.round(a * 127), -127, 127).astype("i1"); u8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype("u1")
far = float(np.abs(P).max()) * 1.0001; q16 = np.round(P / far * 32767).astype("<i2"); tight = lambda a: a if a.max() > 65535 else a.astype("<u2")
pack = [np.c_[q16, np.zeros(len(P), "<i2")], i8(np.c_[N, M[:, 3]]), i8(np.c_[T, M[:, 1]]), np.round(np.clip(np.where(M[:, :1] > .5, (UV + 8) / 64, UV), 0, 1) * 65535).astype("<u2"), np.c_[M[:, 0].astype("u1"), u8(M[:, 1]), u8(M[:, 2]), u8(M[:, 3])], I]; R = cat([k["rec"] for k in KINDS]).astype("<f4"); pack.append(R)
at = []; blob = b""
for a in pack: at.append([len(blob), a.size]); blob += a.tobytes(); blob += b"\0" * (-len(blob) % 4)
(OUT / "forest.bin").write_bytes(blob); o = 0; kinds = []
for k in KINDS: n = len(k["rec"]); kinds.append({**{a: b for a, b in k.items() if a != "rec"}, "first": o, "count": n}); o += n
(OUT / "forest.json").write_text(json.dumps(dict(parts=dict(zip(("pos", "nrm", "tan", "uv", "mix", "idx", "rec"), at)), boughs=[dict(name=n, **BOUGHS[n]) for n in names], kinds=kinds, twigs={n: [dict(uv=[round(v, 5) for v in q["uv"]], w=round(q["half"], 4), L=q["L"]) for q in TWIGS[n]] for n in SPECIES if ":" not in n}, species={n: dict(evergreen=s["evergreen"], **s["look"]) for n, s in SPECIES.items() if ":" not in n}, vertices=len(P), size=far), separators=(",", ":")))
print("vertices", len(P), "triangles", len(I) // 3, "MB", round(len(blob) / 1e6, 1))
