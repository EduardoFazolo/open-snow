"""Steep rock from the laser points themselves. python bake_walls.py <data/baked> <folder with point files>... [--shift north] [--box x0,z0,x1,z1]...
A height map holds one height per spot, so a wall is stretched in it: 12 hits fall on a square metre of rock, one height is kept. Here every wall is cut
into cubes of 13 m; each cube gets a small picture (96 x 96, every 25 cm) of how far the rock stands out from a plane that faces the wall squarely.
walls.json   the squares of 64 m that hold walls, and where each one's bytes begin
walls0.bin.. per square: 64 x 64 bytes "here the wall takes over from the ground", then what you touch (see touch below), then per picture 8 floats (centre, direction it faces, spare) and 96 x 96
             u16: low 13 bits steps of 3 mm from the plane, 4096 = on it, 0 = nothing here; high 3 bits how much of the spot is snow
Points: ground, and unclassified ones that lie on it. Where plants or an overhang hide the rock, the ground as the game draws it fills the hole.
Snow: a layer up to half a metre deep lies on whatever is flat enough to hold it, with a smooth top; rock that stands higher pokes through. Where the
winter ground fills a hollow at the foot of a wall, the winter ground stays.
Coordinates are the points' own. --shift 0.5 moves them north to sit on a ground that is itself half a metre too far north."""
import json, os, sys, time
for k in ("OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "OMP_NUM_THREADS"): os.environ[k] = "1" # one thread per helper: more only wait for each other
from concurrent.futures import ProcessPoolExecutor
from collections import deque
from functools import lru_cache
import hashlib
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
CUBE, N, RES, SQ, WAY = 13.0, 96, .25, 64, 33.0  # WAY: rim of points fetched round a square, so neighbours agree
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

class Ground:
    """The surface as the game draws it without this: the winter map, and on rock what the 1 m laser map adds."""
    def __init__(s, D, x0, z0, x1, z1):
        T = json.loads((D / "terrain.json").read_text()); W, H = T["width"], T["height"]; s.x0, s.z0, s.st = x0, z0, .5
        x, z = np.arange(x0, x1, s.st), np.arange(z0, z1, s.st)
        def read(name, kind, shape, cell, order, chan=None):
            a = np.memmap(D / name, kind, "r", shape=shape); u, v = (x - T["west"]) / cell - .5, (z - T["north"]) / cell - .5; i, j = int(u[0]) - 3, int(v[0]) - 3
            q = np.asarray(a[j:int(v[-1]) + 5, i:int(u[-1]) + 5], np.float64) if chan is None else np.asarray(a[j:int(v[-1]) + 5, i:int(u[-1]) + 5, chan], np.float64)
            return nd.map_coordinates(q, np.meshgrid(v - j, u - i, indexing="ij"), order=order, prefilter=False, mode="nearest")
        h = read("height_2m.f32", "<f4", (H, W), 2, 3); s.much = read("control_4m.rgba", "u1", (H // 2, W // 2, 4), 4, 1, 1) / 255; run = read("control_4m.rgba", "u1", (H // 2, W // 2, 4), 4, 1, 0) / 255
        idx = np.fromfile(D / "crags.idx", "<u2").reshape(H * 2 // 64, -1); tex = np.memmap(D / "crags.r8", "u1", "r").reshape(-1, 240 * 68); up = np.zeros_like(h)
        for r in range(int((z0 - T["north"]) // 64), int((z1 - T["north"]) // 64) + 1):
            for c in range(int((x0 - T["west"]) // 64), int((x1 - T["west"]) // 64) + 1):
                if not (n := int(idx[r, c])): continue
                p = tex[(n - 1) // 240 * 68:(n - 1) // 240 * 68 + 68, (n - 1) % 240 * 68:(n - 1) % 240 * 68 + 68].astype(float); X, Z = T["west"] + c * 64, T["north"] + r * 64
                i, j = np.nonzero((x >= X) & (x < X + 64))[0], np.nonzero((z >= Z) & (z < Z + 64))[0]
                if len(i) and len(j): up[np.ix_(j, i)] = nd.map_coordinates(p, np.meshgrid(z[j] - Z + 1.5, x[i] - X + 1.5, indexing="ij"), order=2, prefilter=False) * .05 - 6.4
        s.h = h + np.clip(up, -1.2, 5) * ss(.16, .5, s.much); s.run = run
        gz, gx = np.gradient(nd.gaussian_filter(s.h, 2), s.st); s.gx, s.gz = gx, gz; s.wet = h; gz, gx = np.gradient(nd.gaussian_filter(h, 2), s.st); s.lies = 1 - ss(1.0, 1.35, np.hypot(gx, gz)) # winter snow stays put up to about 50 degrees
    def at(s, a, x, z): return nd.map_coordinates(a, [(z - s.z0) / s.st, (x - s.x0) / s.st], order=1, mode="nearest")

@lru_cache(4)
def cloud(f): d = np.load(f); k = (d["c"] == 2) | (d["c"] == 1); a = np.stack([d["x"][k], d["y"][k], d["z"][k], d["c"][k]], 1); return a[np.argsort(a[:, 0])] # by x, so a square is a short stretch
def points(files, box, shift):
    out = []
    for f, b in files:
        if b[0] > box[2] or b[2] < box[0] or b[1] - shift > box[3] or b[3] - shift < box[1]: continue
        a = cloud(f); i, j = np.searchsorted(a[:, 0], [box[0], box[2]]); a = a[i:j]; a = a[(a[:, 2] - shift > box[1]) & (a[:, 2] - shift < box[3])]; out.append(a - [0, 0, shift, 0])
    if not out: return np.zeros((0, 3))
    a = np.concatenate(out); a = a if len(out) == 1 else a[np.unique(np.round(a[:, :3] @ [1, 1e4, 1e8] * 100), return_index=True)[1]]; g = a[a[:, 3] == 2, :3]; o = a[a[:, 3] == 1, :3] # the same point may lie in two files
    if len(o) and len(g): o = o[cKDTree(g).query(o, distance_upper_bound=.7)[0] < .7]
    return np.concatenate([g, o]) if len(o) else g

def facing(P, G):
    """Which way the rock faces at every point, from its 12 neighbours; outwards is where the ground's own slope looks."""
    t = cKDTree(P); d, i = t.query(P, 12); q = P[i] - P[i].mean(1, keepdims=True); w, v = np.linalg.eigh(np.einsum("nki,nkj->nij", q, q)); n = v[:, :, 0]
    out = np.stack([-G.at(G.gx, P[:, 0], P[:, 2]), np.ones(len(P)), -G.at(G.gz, P[:, 0], P[:, 2])], 1); n *= np.where((n * out).sum(1) < 0, -1, 1)[:, None]; return n, d[:, -1]

def frame(A):
    if np.hypot(A[0], A[2]) < .05: A = np.array([.05, 1, 0.])
    A = A / np.linalg.norm(A); U = np.array([A[2], 0, -A[0]]); U /= np.linalg.norm(U); return A, U, np.cross(A, U)

def picture(C, A0, P, nor, W, G):
    A, U, V = frame(A0); k = (np.abs(P - C) < CUBE / 2 + 3).all(1) & (nor @ A > -.1); g = (np.arange(N) + .5 - N / 2) * RES; vv, uu = np.meshgrid(g, g, indexing="ij"); uv = np.stack([uu, vv], -1).reshape(-1, 2)
    # the game's own ground along the same direction: the outermost crossing
    c = np.linspace(-12, 12, 25); cv, cu = np.meshgrid(c, c, indexing="ij"); s = np.linspace(14, -14, 57); q = C + cu[..., None, None] * U + cv[..., None, None] * V + s[:, None] * A; f = q[..., 1] - G.at(G.h, q[..., 0], q[..., 2]); hit = np.where((f < 0).any(-1), (f < 0).argmax(-1), 56)
    base = nd.map_coordinates(s[hit], [uv[:, 1] + 12, uv[:, 0] + 12], order=1) + .25; q0 = C + uv[:, :1] * U + uv[:, 1:] * V
    for _ in range(5): q = q0 + base[:, None] * A; f = q[:, 1] - G.at(G.h, q[:, 0], q[:, 2]); base = np.clip(base - np.clip(f / np.maximum(A[1] - G.at(G.gx, q[:, 0], q[:, 2]) * A[0] - G.at(G.gz, q[:, 0], q[:, 2]) * A[2], .35), -1, 1), -14, 14)
    here = base.copy(); sure = np.zeros(len(uv))
    near0 = (np.abs(q - C) < CUBE / 2 + 3).all(1) # the rest of the picture is never drawn
    if k.sum() > 30 and near0.any():
        every, uv = uv, uv[near0]; base0, base = base, base[near0]
        R = P[k] - C; ruv = np.stack([R @ U, R @ V], 1); a = R @ A; t = cKDTree(ruv); d, i = t.query(uv, 14); z = a[i]; reach = np.clip(d[:, 6], .30, 1.2)
        # where one thing stands before another, keep the front one: a mean of both would hang in the air between them
        o = np.argsort(-z, 1); zo = np.take_along_axis(z, o, 1); do = np.take_along_axis(d, o, 1); near = do < reach[:, None] * 1.6; zz = np.where(near, zo, np.nan); last = np.maximum.accumulate(np.where(near, np.arange(14), -1), 1); prev = np.take_along_axis(zo, np.maximum(np.c_[np.full(len(uv), -1), last[:, :-1]], 0), 1)
        jump = near & (np.c_[np.full(len(uv), -1), last[:, :-1]] >= 0) & (prev - zo > .9); keep = near & (np.cumsum(jump, 1) == 0) ; first = np.cumsum(near & (np.cumsum(jump, 1) == 0), 1)[:, -1]; lone = first < 3
        keep = np.where(lone[:, None], near & (np.cumsum(jump, 1) <= 1), keep); w = np.exp(-(do / reach[:, None]) ** 2 * 1.4) * keep + 1e-9 * near
        # a small tilted plane through the neighbours, read at the middle
        ii = np.take_along_axis(i, o, 1); du, dv = ruv[ii, 0] - uv[:, None, 0], ruv[ii, 1] - uv[:, None, 1]; X = np.stack([np.ones_like(du), du, dv], -1); M = np.einsum("nk,nki,nkj->nij", w, X, X) + np.diag([1e-9, 4e-3, 4e-3]); b = np.einsum("nk,nki,nk->ni", w, X, zo); z1 = np.linalg.solve(M, b[..., None])[:, 0, 0]
        lo, hi = np.where(keep, zo, 1e9).min(1), np.where(keep, zo, -1e9).max(1); z1 = np.clip(z1, lo - .05, hi + .05); sure = 1 - ss(.8, 1.5, d[:, 2]); part = np.where(sure > 0, z1 * sure + base * (1 - sure), base); uv, base = every, base0; here = base.copy(); here[near0] = part
    q = C + uv[:, :1] * U + uv[:, 1:] * V + here[:, None] * A; m = W(q[:, 0], q[:, 2]); deep = G.at(G.wet, q[:, 0], q[:, 2]) - q[:, 1]; drift = ss(0, .25, deep) * G.at(G.lies, q[:, 0], q[:, 2]); rock = (base + (here - base) * ss(.25, .75, m) * (1 - drift)).reshape(N, N)
    # snow: how flat the rock is at a hand and at a step, then a smooth sheet over it
    def flat(k): dv, du = np.gradient(nd.gaussian_filter(rock, k), RES); n = A - du[..., None] * U - dv[..., None] * V; n /= np.linalg.norm(n, axis=-1, keepdims=True); return n
    n1, n2, n3 = flat(1.6), flat(2.6), flat(4.5)
    # Snow needs a place to start: a ledge or a gully a metre or more across. From there it spreads as far as the rock is not too steep for it, and what is
    # too small to start on stays bare. That gives patches of every size and whole faces without any, never a sprinkle of equal specks.
    hollow = (nd.gaussian_filter(rock, 9) - nd.gaussian_filter(rock, 3)) / 1.5 # how far it lies back behind its surroundings
    y = n3[..., 1] + np.clip(hollow, -.35, .35) * .45; seed = (y > .70) & (n2[..., 1] > .55); spread = (y > .52) & (n1[..., 1] > .40)
    name, many = nd.label(spread); size = np.bincount(name.ravel(), seed.ravel(), many + 1) * RES * RES; size[0] = 0; rest = ~(size > 1.2)[name]; holes, many = nd.label(rest); area = np.bincount(holes.ravel(), minlength=many + 1) * RES * RES; area[0] = 0; lies = ~rest | ((area < .8)[holes] & (holes > 0) & (n1[..., 1] > .3))
    hold = nd.gaussian_filter(lies * 1., 1.3); lift = n2[..., 1].clip(0) / np.maximum(n2 @ A, .35)
    bare = (1 - drift.reshape(N, N)) * ss(.25, .6, m.reshape(N, N)) # the winter ground has its snow already
    sheet = nd.gaussian_filter(rock, 3.2); deep = .06 + .5 * ss(.52, .85, y) # thin on a steep slab, half a metre on a ledge
    full = ss(.35, .75, hold) * bare; top = np.minimum(sheet, rock + .35) + lift * (deep * full - .16 * (1 - full)); top = np.where(hold > .35, np.maximum(top, rock + (deep * ss(.4, .9, hold) - .02) * lift * .5 * bare), top - .3 * bare)
    snow = np.maximum(ss(-.02, .08, top - rock), np.maximum(drift.reshape(N, N), 1 - ss(.25, .6, m.reshape(N, N))) * ss(.55, .70, n2[..., 1])); out = (np.maximum(rock, top) - .15 * (1 - ss(0., .30, m.reshape(N, N))) + .012 * (1 - ss(.3, .5, m.reshape(N, N)))).ravel() # slips under the ground where the wall ends, so gently that its rim catches no light of its own
    q = C + uv[:, :1] * U + uv[:, 1:] * V + out[:, None] * A; far = (np.abs(q - C) > CUBE / 2 + 1.2).any(1).reshape(N, N); out = out.reshape(N, N)
    return A, (np.clip(np.round(out / .003) + 4096, 1, 8191).astype(int) + (np.round(snow * 7).astype(int) << 13)).astype("<u2"), ~far, m.reshape(N, N)

def square(job):
    D, files, X, Z, shift = job; box = (X - WAY, Z - WAY, X + SQ + WAY, Z + SQ + WAY); P = points(files, box, shift)
    if len(P) < 400: return None
    G = Ground(D, *box); n = int(SQ + 2 * WAY); ix, iz = (P[:, 0] - box[0]).astype(int), (P[:, 2] - box[1]).astype(int); num = np.bincount(iz * n + ix, minlength=n * n).reshape(n, n); lap = np.bincount(iz * n + ix, P[:, 1], minlength=n * n).reshape(n, n)
    c = np.arange(n) + .5; own = G.at(G.h, *(np.meshgrid(box[0] + c, box[1] + c))); g = np.where(num > 2, lap / np.maximum(num, 1), own); gz, gx = np.gradient(nd.gaussian_filter(g, 1.2)); steep = np.degrees(np.arctan(np.hypot(gx, gz)))
    rock = np.maximum(G.at(G.much, *(np.meshgrid(box[0] + c, box[1] + c))), 0); run = G.at(G.run, *(np.meshgrid(box[0] + c, box[1] + c)))
    w = ss(42, 54, steep) * (nd.maximum_filter(num, 5) > 2) * (1 - ss(.1, .4, run)); known = nd.binary_closing(np.pad(num > 0, 8, mode='edge'), iterations=4)[8:-8, 8:-8]; w *= ss(2, 5, nd.distance_transform_edt(np.pad(known, 1, constant_values=True))[1:-1, 1:-1]) # let go before the points end
    w = nd.binary_opening(w > .4, iterations=1) * 1.; w = nd.gaussian_filter(nd.maximum_filter(w, footprint=np.hypot(*np.mgrid[-2:3, -2:3]) < 2.6), 1.0)
    if w[int(WAY):int(WAY) + SQ, int(WAY):int(WAY) + SQ].max() < .3: return None
    W = lambda x, z: nd.map_coordinates(w, [z - box[1] - .5, x - box[0] - .5], order=1, mode="nearest"); nor, wide = facing(P, G); m = W(P[:, 0], P[:, 2])
    # the ground's own surface counts too, where no point fell; both only choose the cubes and which way they face
    e = np.arange(0, n, .5) + .25; ex, ez = np.meshgrid(box[0] + e, box[1] + e); B = np.stack([ex.ravel(), G.at(G.h, ex.ravel(), ez.ravel()), ez.ravel()], 1); bm = W(B[:, 0], B[:, 2]); bn = np.stack([-G.at(G.gx, B[:, 0], B[:, 2]), np.ones(len(B)), -G.at(G.gz, B[:, 0], B[:, 2])], 1); size = np.linalg.norm(bn, axis=1); bn /= size[:, None]
    allP = np.concatenate([P[m > .05], B[bm > .05]]); allN = np.concatenate([nor[m > .05], bn[bm > .05]]); allA = np.concatenate([1 / np.maximum(np.abs(nor[m > .05][:, 1]), .15) / 11, size[bm > .05] * .25]); cube = np.floor(allP / CUBE).astype(int); res = []
    for key in np.unique(cube, axis=0):
        C = (key + .5) * CUBE
        if not (X <= C[0] < X + SQ and Z <= C[2] < Z + SQ): continue
        k = (cube == key).all(1); nn, aa = allN[k], allA[k]
        if aa.sum() < .3: continue
        left = np.ones(len(nn), bool); total = aa.sum()
        for turn in range(3):
            A = (nn[left] * aa[left, None]).sum(0)
            for _ in range(4): A /= np.linalg.norm(A) + 1e-9; u = nn @ A; A = (nn * (aa * left * np.clip(u - .3, 0, 1))[:, None]).sum(0); A = A if np.linalg.norm(A) > 1e-6 else nn[left][0]
            A /= np.linalg.norm(A); a, pic, inside, near = picture(C, A, P, nor, W, G); pic = np.where(nd.binary_dilation(inside & (near > .02), iterations=6), pic, 0); res.append((np.r_[C, a, 0, 0].astype("<f4"), pic.astype("<u2")))
            left &= nn @ a < .35
            if aa[left].sum() < max(.15 * total, 6): break
    if not res: return None
    i = int(WAY); return X, Z, np.clip(ss(.36, .80, w[i:i + SQ, i:i + SQ]) * 255 + .5, 0, 255).astype("u1"), res

T = 260 # (nothing above this line may change without baking every square again, not even a word: the stamp is made of it. In the finished file the snow is in sixths, and 7 marks the folded edge of a lip.) what you touch: heights every 25 cm, two more than the square on every side
SEWN = 3 # times round: both sides of a seam move, so they need a few steps to meet
def held(kept, x, z, turn=0):
    """The pictures of one finished square, or None."""
    f = Path(kept) / f"{x}_{z}{f'.sewn{turn}' if turn else ''}"; b = f.read_bytes() if f.exists() else b""
    if not b: return None
    size = 32 + N * N * 2; return np.frombuffer(b[:SQ * SQ], "u1").reshape(SQ, SQ), [(np.frombuffer(b[o:o + 32], "<f4"), np.frombuffer(b[o + 32:o + size], "<u2").reshape(N, N)) for o in range(SQ * SQ, len(b), size)]

def sew(job):
    """Two pictures that look at the same rock from different sides do not quite agree on it, by up to a metre where the points are thin, and at the cut between
    two cubes that shows as a sheet ending in mid-air. So every spot moves to the common mean of all pictures that see it. What a picture has to say
    fades from 1.2 m inside its cube to 1.2 m outside: at the cut itself both count the same and must meet."""
    kept, X, Z, turn, D = job; mask, own = held(kept, X, Z, turn - 1); every = [(h, p) for h, p in own]
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            if (i or j) and (r := held(kept, X + i * SQ, Z + j * SQ, turn - 1)): every += [(h, p) for h, p in r[1] if X - 14 < h[0] < X + SQ + 14 and Z - 14 < h[2] < Z + SQ + 14]
    g = (np.arange(N) + .5 - N / 2) * RES; vv, uu = np.meshgrid(g, g, indexing="ij"); S = []
    for h, p in every:
        C, A = h[:3].astype(float), h[3:6].astype(float); A, U, V = frame(A); raw = p & 8191; ok = raw > 0; a = (raw.astype(float) - 4096) * .003; w = nd.gaussian_filter(ok * 1., .8) + 1e-6; soft = nd.gaussian_filter(a * ok, .8) / w
        dv, du = np.gradient(soft, RES); n = A - du[..., None] * U - dv[..., None] * V; n /= np.linalg.norm(n, axis=-1, keepdims=True); S.append((C, A, U, V, a, ok, (p >> 13) / (7. if turn == 1 else 6.), C + uu[..., None] * U + vv[..., None] * V + a[..., None] * A, n))
    if turn > SEWN: G = Ground(D, X - 20, Z - 20, X + SQ + 20, Z + SQ + 20)
    out = [mask.tobytes()]; inner = lambda r: ss(CUBE / 2 + 1.2, CUBE / 2 - 1.2, np.abs(r).max(-1))
    for i, (h, p) in enumerate(own):
        C, A, U, V, a, ok, snow, q, n = S[i]
        if turn > SEWN: out += [h.tobytes(), hem(i, p, S, G).tobytes()]; continue
        at = np.nonzero(ok & (np.abs(q - C) < CUBE / 2 + 1.2).all(-1)); P, m = q[at], n[at]; mine = np.maximum(inner(P - C), 1e-3) * np.clip(m @ A, .1, 1) ** 2
        total, move, white = mine.copy(), np.zeros(len(P)), mine * snow[at]
        for j, (Cj, Aj, _, _, _, okj, snj, qj, nj) in enumerate(S):
            if j == i or np.abs(Cj - C).max() > CUBE + .1: continue
            w = inner(P - Cj); k = np.nonzero(w > 0)[0]
            if not len(k): continue
            s = okj & (nj @ A > .2) & (np.abs(qj - Cj) < CUBE / 2 + 1.6).all(-1); Q = qj[s]
            if len(Q) < 4: continue
            R, r = (Q - C) @ np.stack([U, V, A], 1), (P[k] - C) @ np.stack([U, V, A], 1); d, t = cKDTree(R * [1, 1, .35]).query(r * [1, 1, .35], 4); ns = nj[s][t]; e = r[:, None] - R[t]
            up = ns @ A; z = R[t, 2] - ((ns @ U) * e[..., 0] + (ns @ V) * e[..., 1]) / up; side = np.hypot(e[..., 0], e[..., 1]); u = np.exp(-(side / .2) ** 2) * ss(.2, .45, up) + 1e-9; dz = (z * u).sum(1) / u.sum(1) - r[:, 2]
            w = w[k] * np.clip(m[k] @ Aj, .1, 1) ** 2 * ss(.40, .22, side.min(1)) * ss(3, 2, np.abs(dz)) * ss(.2, .45, up.max(1)); total[k] += w; move[k] += w * dz; white[k] += w * (snj[s][t] * u).sum(1) / u.sum(1)
        field, there = np.zeros((N, N)), np.zeros((N, N)); field[at] = move / total; there[at] = 1; field = nd.gaussian_filter(field, .8) / np.maximum(nd.gaussian_filter(there, .8), 1e-3) * (there > 0); sn = snow.copy(); sn[at] = white / total
        new = np.where(ok, np.clip(np.round((a + field) / .003) + 4096, 1, 8191).astype(int) + (np.round(sn.clip(0, 1) * 6).astype(int) << 13), 0).astype("<u2"); out += [h.tobytes(), new.tobytes()]
    f = Path(kept) / f"{X}_{Z}.sewn{turn}"; f.with_suffix(".part").write_bytes(b"".join(out)); f.with_suffix(".part").rename(f); return X, Z

def hem(i, p, S, G):
    """What still ends in mid-air is a lip: the rock above stands out over the rock below, and the laser saw no underside. Its outermost hand's breadth is
    folded straight back onto whatever lies behind it, rock or ground. The outline stays, the hole behind it is closed."""
    C, A, U, V, a, ok, _, q, _ = S[i]; reach = np.abs(q - C).max(-1); at = np.nonzero(ok & (reach > CUBE / 2 + .02) & (reach < CUBE / 2 + 1.2)); P = q[at]; M = np.stack([U, V, A], 1)
    if not len(P): return p
    meets = np.zeros(len(P), bool); back = np.full(len(P), -9.); r = (P - C) @ M
    for j, (Cj, _, _, _, _, okj, _, qj, _) in enumerate(S):
        if j == i or np.abs(Cj - C).max() > CUBE + .1: continue
        Q = qj[okj & (np.abs(qj - Cj) < CUBE / 2 + .3).all(-1)]
        if len(Q) < 12: continue
        R = (Q - C) @ M; d, t = cKDTree(R[:, :2]).query(r[:, :2], 12, distance_upper_bound=.30); fine = np.isfinite(d); dz = np.where(fine, R[np.minimum(t, len(R) - 1), 2] - r[:, 2:], np.nan)
        meets |= (np.abs(np.nan_to_num(dz, nan=9.)) < .18).any(1); back = np.maximum(back, np.where(np.nan_to_num(dz, nan=9.) < 0, dz, -9.).max(1))
    away = np.zeros(len(P)) # the ground behind it, along the same line
    for _ in range(12): Y = P - A * away[:, None]; away += np.clip((Y[:, 1] - G.at(G.h, Y[:, 0], Y[:, 2])) / np.maximum(A[1] + G.at(G.gx, Y[:, 0], Y[:, 2]) * -A[0] + G.at(G.gz, Y[:, 0], Y[:, 2]) * -A[2], .3), -.8, .8)
    back = np.maximum(back, np.where((away > 0) & (away < 8), -away, -9.)); k = ~meets & (back > -8.5) & (back < -.15)
    # A lip folds as one: spot by spot, some folded and others not, it came out as a row of teeth. Small gaps join in, single spots stay out, and the depth runs evenly along it.
    here, fold, deep = np.zeros((N, N), bool), np.zeros((N, N), bool), np.zeros((N, N)); here[at] = 1; fold[at] = k; deep[at] = np.where(k, back, 0)
    w = nd.gaussian_filter(fold * 1., 1.); deep = nd.gaussian_filter(deep, 1.) / np.maximum(w, 1e-3); fold = nd.binary_opening(nd.binary_closing(np.pad(fold, 3), np.ones((3, 3)), 2)[3:-3, 3:-3] & here, np.ones((2, 2))) & (w > .02); new = p.copy()
    new[fold] = (np.clip(np.round((a[fold] + deep[fold] - .1) / .003) + 4096, 1, 8191).astype(int) + (7 << 13)).astype("<u2"); return new

def touch(job):
    """The top of what is drawn in a square, less the ground the rider would stand on without it. In steps of 2 mm."""
    D, X, Z, mask, pics, alone = job; n = 536; box = (X - 1.5, Z - 1.5, X + 65.5, Z + 65.5); G = Ground(D, X - 4, Z - 4, X + 68, Z + 68); c = np.arange(n) * .125 + .0625; x, z = np.meshgrid(box[0] + c, box[1] + c)
    m = nd.map_coordinates(mask / 255., [z - Z + 3.5, x - X + 3.5], order=1, mode="nearest"); here = G.at(G.h, x, z); long = np.sqrt(1 + G.at(G.gx, x, z) ** 2 + G.at(G.gz, x, z) ** 2).clip(1, 4)
    top = np.full(n * n, -1e9); f = np.arange(0, N - 1 + 1e-6, .25); fv, fu = np.meshgrid(f, f, indexing="ij"); g = (f + .5 - N / 2) * RES
    for h, p in pics:
        C, A = h[:3].astype(float), h[3:6].astype(float); U = np.array([A[2], 0, -A[0]]); U /= np.linalg.norm(U); V = np.cross(A, U); raw = p & 8191; ok = nd.minimum_filter(raw > 0, 2, origin=-1)[fv.astype(int), fu.astype(int)]
        t = nd.map_coordinates((raw.astype(float) - 4096) * .003, [fv, fu], order=1); q = g[None, :, None] * U + g[:, None, None] * V + t[..., None] * A; ok &= (np.abs(q) < CUBE / 2 + .3).all(-1); q = q[ok] + C
        i, j = ((q[:, 0] - box[0]) * 8).astype(int), ((q[:, 2] - box[1]) * 8).astype(int); k = (q[:, 0] >= box[0]) & (q[:, 2] >= box[1]) & (i < n) & (j < n); np.maximum.at(top, j[k] * n + i[k], q[k, 1])
    top = np.maximum(top.reshape(n, n), here - 1.6 * m * long); lay = nd.gaussian_filter(top - G.at(G.wet, x, z), 1.0); c = np.arange(T) * .25 - .375; x, z = np.meshgrid(X + c, Z + c)
    lay = nd.map_coordinates(lay, [(z - box[1]) * 8 - .5, (x - box[0]) * 8 - .5], order=1, mode="nearest")
    lay = nd.spline_filter(lay, order=3, mode="mirror") # so that the game's soft curve runs through the heights, not beside them
    for dx, dz in alone: lay *= ss(0, 5, np.hypot(np.maximum(np.maximum(X + dx * SQ - x, x - X - dx * SQ - SQ), 0), np.maximum(np.maximum(Z + dz * SQ - z, z - Z - dz * SQ - SQ), 0))) # nobody next door: it must have gone by the border
    return np.clip(np.round(lay / .002), -32767, 32767).astype("<i2").tobytes()

def trim(job):
    """Nothing may stand higher than the highest laser point within 2 m, or than the winter ground, plus the snow: filled gaps ran on past a ridge and stood against the sky."""
    JUMP, ALONE, FOLD = 1.2, .5, 2.5 # metres
    kept, x, z, turn, D, files, shift = job; r = held(kept, x, z, turn)
    G = Ground(Path(D), x - 12, z - 12, x + SQ + 12, z + SQ + 12); P = points(files, (x - 11, z - 11, x + SQ + 11, z + SQ + 11), shift); n = G.wet.shape; top = np.full(n, -1e9)
    if len(P): i, j = ((P[:, 0] - G.x0) / G.st).astype(int), ((P[:, 2] - G.z0) / G.st).astype(int); np.maximum.at(top, (j, i), P[:, 1])
    near = cKDTree(P[:, :3]) if len(P) else None; flat = cKDTree(P[:, [0, 2]]) if len(P) else None
    def empty(m):
        """The laser looks down from an aeroplane. Where it met something well below a spot and nothing above it, its light went through that spot: no rock is there."""
        out = np.zeros(len(m), bool)
        for i, c in enumerate(flat.query_ball_point(m[:, [0, 2]], .5) if len(m) and flat else []):
            if len(c): y = P[c, 1] - m[i, 1]; out[i] = (y < -.8).sum() > 1 and y.max() < .25
        return out
    v, u = np.mgrid[-4:5, -4:5]; top = np.maximum(nd.maximum_filter(top, footprint=u * u + v * v <= 17), G.wet) + .9; g = (np.arange(N) + .5 - N / 2) * RES; out = [r[0].tobytes()]; cut = 0
    for h, p in r[1]:
        C, A = h[:3].astype(float), h[3:6].astype(float); U = np.array([A[2], 0, -A[0]]); U /= np.linalg.norm(U); V = np.cross(A, U); raw = p & 8191; q = C + g[None, :, None] * U + g[:, None, None] * V + ((raw.astype(float) - 4096) * .003)[..., None] * A
        high = (raw > 0) & (q[..., 1] > G.at(top, q[..., 0], q[..., 2]))
        # Two neighbours metres apart with no laser point between them, and the line between them hanging in the air: that is a bridge between two rocks, not a rock.
        real = (raw > 0) & (p >> 13 < 7); jumps = []
        for s, e in (((slice(None), slice(None, -1)), (slice(None), slice(1, None))), ((slice(None, -1), slice(None)), (slice(1, None), slice(None)))):
            k = real[s] & real[e] & (np.abs(raw[s].astype(int) - raw[e]) > JUMP / .003); m0, m1 = q[s][k], q[e][k]; ok = np.zeros(len(m0), bool)
            if not len(m0) or near is None: continue
            for w in (.5, .3, .7, .15, .85): # one spot of the line in proven open air is enough: a long bridge starts and ends close to rock
                m = m0 + (m1 - m0) * w; o = ~ok; o[o] = near.query(m[o])[0] > ALONE; o[o] = empty(m[o]); ok |= o
            a = np.argwhere(k)[ok]; b = a + ([0, 1] if s[0] == slice(None) else [1, 0]); jumps.append((a, b))
        for a, b in jumps: # the one that stands further from any point goes
            worse = near.query(q[a[:, 0], a[:, 1]])[0] > near.query(q[b[:, 0], b[:, 1]])[0]; g1 = np.where(worse[:, None], a, b); high[g1[:, 0], g1[:, 1]] = 1
        # The fold behind a lip belongs to its rock: where that went, or where it runs back for metres through the open air, it is a pole standing there.
        lip = (raw > 0) & (p >> 13 == 7) & ~high; rock = (raw > 0) & (p >> 13 < 7) & ~high; t = np.where(rock, raw, 0).astype(float); n1 = nd.uniform_filter(rock * 1., 5); mean = nd.uniform_filter(t, 5) / np.maximum(n1, 1e-6)
        long = np.abs(raw - mean) * .003 > FOLD; m = q - A * ((raw - mean) * .0015)[..., None]; long &= lip; long[long] = empty(m[long])
        high |= lip & ((n1 < .5 / 25) | long)
        cut += high.sum(); out += [h.tobytes(), np.where(high, 0, p).astype("<u2").tobytes()]
    f = Path(kept) / f"{x}_{z}.sewn{turn + 1}"; f.with_suffix(".part").write_bytes(b"".join(out)); f.with_suffix(".part").rename(f); return int(cut)

def changed(D, old, M, want):
    """The squares whose ground, amount of rock or runs differ between two bakes, with the rim a square looks at."""
    W, H, w0, n0 = M["width"], M["height"], M["west"], M["north"]; a, b = (np.memmap(p / "height_2m.f32", "<f4", "r", shape=(H, W)) for p in (D, old)); c, d = (np.memmap(p / "control_4m.rgba", "u1", "r", shape=(H // 2, W // 2, 4)) for p in (D, old)); out = set()
    for x, z in want:
        i, j, k = int(x - WAY - w0) // 2 - 3, int(z - WAY - n0) // 2 - 3, int(SQ + 2 * WAY) // 2 + 7; q = np.s_[max(j, 0):j + k, max(i, 0):i + k]; r = np.s_[max(j // 2, 0):(j + k) // 2 + 1, max(i // 2, 0):(i + k) // 2 + 1, :2]
        if np.abs(a[q] - b[q]).max() > .01 or np.abs(c[r].astype(int) - d[r]).max() > 2: out.add((x, z))
    return out

@lru_cache(None)
def twin(a, b): return a.exists() == b.exists() and (not a.exists() or os.path.samefile(a, b) or a.read_bytes() == b.read_bytes())

if __name__ == "__main__":
    args = sys.argv[1:]; shift = 0.; boxes = []
    if "--shift" in args: i = args.index("--shift"); shift = float(args[i + 1]); del args[i:i + 2]
    while "--box" in args: i = args.index("--box"); boxes.append(tuple(map(float, args[i + 1].split(",")))); del args[i:i + 2]
    old = None
    if "--from" in args: i = args.index("--from"); old = Path(args[i + 1]); del args[i:i + 2] # an earlier bake of the same points: what stands on unchanged ground is taken over
    D = Path(args[0]); files = []; want = set(); t0 = time.time()
    for folder in args[1:]:
        for f in sorted(Path(folder).glob("*.npz")):
            d = np.load(f); x, z = d["x"], d["z"]
            if len(x): files.append((str(f), (x.min(), z.min(), x.max(), z.max()))); want |= set(map(tuple, np.unique(np.stack([np.floor(x / SQ), np.floor((z - shift) / SQ)], 1).astype(int), axis=0).tolist()))
    want = [(i * SQ, j * SQ) for i, j in sorted(want) if not boxes or any(b[0] < i * SQ + SQ and b[2] > i * SQ and b[1] < j * SQ + SQ and b[3] > j * SQ for b in boxes)]; index, count, found = [], 0, {}
    # the map ends somewhere: a square that needs ground from beyond its border has none to stand on
    M = json.loads((D / "terrain.json").read_text()); inside = lambda a, low, size: low <= a - 32 and a + SQ + 32 <= low + size; want = [w for w in want if inside(w[0], M["west"], M["width"] * M["step"]) and inside(w[1], M["north"], M["height"] * M["step"])]
    # every finished square is kept, so a run that was stopped goes on where it was. Only as long as the first half of this file and the ground stay the same
    kept = D / "walls_work"; stamp = hashlib.sha256(Path(__file__).read_text().split("\nT = ")[0].encode() + str((shift, (D / "height_2m.f32").stat().st_size, os.path.realpath(D / "height_2m.f32"), (D / "height_2m.f32").stat().st_mtime)).encode()).hexdigest(); kept.mkdir(exist_ok=True)
    if not (kept / "stamp").exists() or (kept / "stamp").read_text() != stamp:
        for f in kept.iterdir(): f.unlink()
        (kept / "stamp").write_text(stamp)
    if old: moved = changed(D, old, M, want); print(f"{len(moved)} of {len(want)} squares stand on changed ground", flush=True)
    def take(w, end, inputs): # the old result still holds if nothing it was made from has changed
        a, b = old / "walls_work" / f"{w[0]}_{w[1]}{end}", kept / f"{w[0]}_{w[1]}{end}"
        if not b.exists() and a.exists() and all(twin(old / "walls_work" / n, kept / n) for n in inputs): os.link(a, b)
    if old:
        for w in want:
            if w not in moved: take(w, "", [])
    left = [w for w in want if not (kept / f"{w[0]}_{w[1]}").exists()]
    with ProcessPoolExecutor(int(os.environ.get("HELPERS", 3))) as ex:
        for k, (w, r) in enumerate(zip(left, ex.map(square, [(D, files, x, z, shift) for x, z in left], chunksize=max(1, min(8, len(left) // 20))))):
            f = kept / f"{w[0]}_{w[1]}"; f.with_suffix(".part").write_bytes(b"" if r is None else r[2].tobytes() + b"".join(h.tobytes() + p.tobytes() for h, p in r[3])); f.with_suffix(".part").rename(f)
            if k % 100 == 99: print(f"{k + 1} of {len(left)} squares, {time.time() - t0:.0f} s", flush=True)
        there = {w for w in want if (kept / f"{w[0]}_{w[1]}").stat().st_size}; near = lru_cache(400)(lambda x, z: held(kept, x, z, SEWN + 2))
        if not there: sys.exit("no walls here")
        text = Path(__file__).read_text(); stamp = hashlib.sha256((stamp + text[text.index("def sew"):text.index("def touch")] + str(sorted(there))).encode()).hexdigest()
        if not (kept / "sewn").exists() or (kept / "sewn").read_text() != stamp:
            for f in kept.glob("*.sewn*"): f.unlink()
            (kept / "sewn").write_text(stamp)
        for turn in range(1, SEWN + 2):
            twin.cache_clear(); end = f".sewn{turn - 1}" if turn > 1 else ""
            if old:
                for w in there:
                    if turn <= SEWN or w not in moved: take(w, f".sewn{turn}", [f"{w[0] + i * SQ}_{w[1] + j * SQ}{end}" for i in (-1, 0, 1) for j in (-1, 0, 1)])
            left = [w for w in sorted(there) if not (kept / f"{w[0]}_{w[1]}.sewn{turn}").exists()]
            for k, _ in enumerate(ex.map(sew, [(str(kept), x, z, turn, D) for x, z in left], chunksize=max(1, min(8, len(left) // 20)))):
                if k % 200 == 199: print(f"{k + 1} of {len(left)} squares sewn, round {turn}, {time.time() - t0:.0f} s", flush=True)
        stamp = hashlib.sha256((stamp + text[text.index("def trim"):text.index("if __name__")]).encode()).hexdigest()
        if not (kept / "trimmed").exists() or (kept / "trimmed").read_text() != stamp:
            for f in kept.glob(f"*.sewn{SEWN + 2}"): f.unlink()
            (kept / "trimmed").write_text(stamp)
        if old:
            for w in there:
                if w not in moved: take(w, f".sewn{SEWN + 2}", [f"{w[0]}_{w[1]}.sewn{SEWN + 1}"])
        left = [w for w in sorted(there) if not (kept / f"{w[0]}_{w[1]}.sewn{SEWN + 2}").exists()]
        gone = sum(ex.map(trim, [(str(kept), x, z, SEWN + 1, str(D), files, shift) for x, z in left], chunksize=8)); print(f"{gone} spots cut that stood in the air, {time.time() - t0:.0f} s", flush=True)
        def jobs():
            for x, z in sorted(there):
                wide = np.zeros((SQ + 8, SQ + 8), "u1"); pics = []; alone = []
                for dx in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        w = (x + dx * SQ, z + dz * SQ)
                        if w not in there: alone.append((dx, dz)); continue
                        r = near(*w); big = np.zeros((SQ * 3, SQ * 3), "u1"); big[(dz + 1) * SQ:(dz + 2) * SQ, (dx + 1) * SQ:(dx + 2) * SQ] = r[0]; wide = np.maximum(wide, big[SQ - 4:2 * SQ + 4, SQ - 4:2 * SQ + 4])
                        pics += [(h, p) for h, p in r[1] if x - 9 < h[0] < x + SQ + 9 and z - 9 < h[2] < z + SQ + 9]
                yield x, z, ex.submit(touch, (D, x, z, wide, pics, alone))
        # files of less than a gigabyte: larger ones cannot be stored. Where a square begins counts through all of them
        for f in D.glob("walls*.bin"): f.unlink()
        starts, out, at = [], None, 0; wait = deque(); todo = jobs()
        while True:
            while len(wait) < 12 and (j := next(todo, None)): wait.append(j)
            if not wait: break
            x, z, t = wait.popleft(); mask, pics = near(x, z); b = mask.tobytes() + t.result() + b"".join(h.tobytes() + p.tobytes() for h, p in pics)
            if out is None or at + len(b) - starts[-1] > 9.5e8:
                if out: out.close()
                out = open(D / f"walls{len(starts)}.bin", "wb"); starts.append(at)
            out.write(b); index.append([x, z, len(pics), at]); count += len(pics); at += len(b)
        out.close()
    (D / "walls.json").write_text(json.dumps(dict(sewn=1, cube=CUBE, n=N, res=RES, square=SQ, touch=T, starts=starts, squares=index), separators=(",", ":")))
    print(f"{len(want)} squares looked at, {len(index)} with walls, {count} pictures, {at / 1e6:.0f} MB in {len(starts)} files, {time.time() - t0:.0f} s")
