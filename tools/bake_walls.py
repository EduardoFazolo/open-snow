"""Steep rock from the laser points themselves. python bake_walls.py <data/baked> <folder with point files>... [--shift north] [--box x0,z0,x1,z1]...
A height map holds one height per spot, so a wall is stretched in it: 12 hits fall on a square metre of rock, one height is kept. Here every wall is cut
into cubes of 13 m; each cube gets a small picture (96 x 96, every 25 cm) of how far the rock stands out from a plane that faces the wall squarely.
walls.json   the squares of 64 m that hold walls, and where each one's bytes begin
walls.bin    per square: 64 x 64 bytes "here the wall takes over from the ground", then per picture 8 floats (centre, direction it faces, spare) and 96 x 96
             u16: low 13 bits steps of 3 mm from the plane, 4096 = on it, 0 = nothing here; high 3 bits how much of the spot is snow
Points: ground, and unclassified ones that lie on it. Where plants or an overhang hide the rock, the ground as the game draws it fills the hole.
Snow: a layer up to half a metre deep lies on whatever is flat enough to hold it, with a smooth top; rock that stands higher pokes through. Where the
winter ground fills a hollow at the foot of a wall, the winter ground stays.
Coordinates are the points' own. --shift 0.5 moves them north to sit on a ground that is itself half a metre too far north."""
import json, os, sys, time
for k in ("OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "OMP_NUM_THREADS"): os.environ[k] = "1" # one thread per helper: more only wait for each other
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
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
    n1, n2 = flat(1), flat(2.6); hold = nd.gaussian_filter(np.minimum(ss(.50, .78, n1[..., 1]), ss(.50, .78, n2[..., 1])), 1.2); lift = n2[..., 1].clip(0) / np.maximum(n2 @ A, .35)
    bare = (1 - drift.reshape(N, N)) * ss(.25, .6, m.reshape(N, N)) # the winter ground has its snow already
    top = np.minimum(nd.gaussian_filter(rock, 1.8), rock + .25) + lift * (.62 * hold * bare - .14); snow = np.maximum(ss(-.02, .10, top - rock), np.maximum(drift.reshape(N, N), 1 - ss(.25, .6, m.reshape(N, N))) * ss(.55, .70, n2[..., 1])); out = (np.maximum(rock, top) - .15 * (1 - ss(0., .30, m.reshape(N, N))) + .012 * (1 - ss(.3, .5, m.reshape(N, N)))).ravel() # slips under the ground where the wall ends, so gently that its rim catches no light of its own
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

if __name__ == "__main__":
    args = sys.argv[1:]; shift = 0.; boxes = []
    if "--shift" in args: i = args.index("--shift"); shift = float(args[i + 1]); del args[i:i + 2]
    while "--box" in args: i = args.index("--box"); boxes.append(tuple(map(float, args[i + 1].split(",")))); del args[i:i + 2]
    D = Path(args[0]); files = []; want = set(); t0 = time.time()
    for folder in args[1:]:
        for f in sorted(Path(folder).glob("*.npz")):
            d = np.load(f); x, z = d["x"], d["z"]
            if len(x): files.append((str(f), (x.min(), z.min(), x.max(), z.max()))); want |= set(map(tuple, np.unique(np.stack([np.floor(x / SQ), np.floor((z - shift) / SQ)], 1).astype(int), axis=0).tolist()))
    want = [(i * SQ, j * SQ) for i, j in sorted(want) if not boxes or any(b[0] < i * SQ + SQ and b[2] > i * SQ and b[1] < j * SQ + SQ and b[3] > j * SQ for b in boxes)]; index, blob, count = [], [], 0
    with ProcessPoolExecutor(int(os.environ.get("HELPERS", 3))) as ex:
        for r in ex.map(square, [(D, files, x, z, shift) for x, z in want], chunksize=max(1, min(8, len(want) // 20))):
            if r is None: continue
            x, z, mask, pics = r; b = mask.tobytes() + b"".join(h.tobytes() + p.tobytes() for h, p in pics); index.append([x, z, len(pics), sum(map(len, blob))]); blob.append(b); count += len(pics)
    (D / "walls.bin").write_bytes(b"".join(blob)); (D / "walls.json").write_text(json.dumps(dict(cube=CUBE, n=N, res=RES, square=SQ, squares=index), separators=(",", ":")))
    print(f"{len(want)} squares looked at, {len(index)} with walls, {count} pictures, {sum(map(len, blob)) / 1e6:.0f} MB, {time.time() - t0:.0f} s")
