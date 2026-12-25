"""Where does a rock wall end in mid-air? python wall_edges.py <data/baked> <folder with walls.json> [squares at most] [x,z,radius]
Every wall is a set of small pictures. Where one ends, another picture or the ground must carry on, or it looks like a sheet of card cut with scissors.
Counts the metres of such open edge: ends that stand more than 15 cm above the ground and more than 20 cm from any other picture. Lists the worst places."""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).parents[1]))
from bake_walls import Ground, frame

D, F = Path(sys.argv[1]), Path(sys.argv[2])
I = json.loads((F / "walls.json").read_text()); N, SQ, T = I["n"], I["square"], I["touch"]; HALF = I["cube"] / 2 + .3 # the same cut as in src/walls.js
files = sorted(F.glob("walls[0-9]*.bin"), key=lambda p: int(p.stem[5:])); starts = I.get("starts", [0])
SQS = I["squares"]; keys = {(int(s[0]), int(s[1])): s for s in SQS}
g = (np.arange(N) + .5 - N / 2) * .25; vv, uu = np.meshgrid(g, g, indexing="ij")

def pictures(s):
    at = int(s[3]); size = SQ * SQ + T * T * 2 + int(s[2]) * (32 + N * N * 2); k = max(i for i, b in enumerate(starts) if b <= at); raw = np.fromfile(files[k], "u1", size, offset=at - starts[k])
    one = 32 + N * N * 2; body = raw[SQ * SQ + T * T * 2:].reshape(-1, one); out = []
    for b in body:
        h = np.frombuffer(b[:32].tobytes(), "<f4"); v = np.frombuffer(b[32:].tobytes(), "<u2").reshape(N, N); C, A = h[:3].astype(float), h[3:6].astype(float); A, U, V = frame(A)
        q = C + uu[..., None] * U + vv[..., None] * V + (((v & 8191).astype(float) - 4096) * .003)[..., None] * A; val = (v & 8191) > 0; lip = (v >> 13) == 7 if I.get('sewn') else np.zeros_like(val); out.append((q, val, lip, val & (np.abs(q - C) <= HALF).all(-1), C))
    return out

def drawn(q, val, lip, on, C):
    """Every spot the mesh of one picture covers, and its rim: where steps are long, the strip between two corners counts too, up to the cut of the cube."""
    P, E = [q[on]], []
    for dy, dx in ((0, 1), (1, 0)):
        a, b, va, vb, oa, ob = q[:N - dy, :N - dx], q[dy:, dx:], val[:N - dy, :N - dx], val[dy:, dx:], on[:N - dy, :N - dx], on[dy:, dx:]
        both = va & vb; free = lip[:N - dy, :N - dx] | lip[dy:, dx:]; l = np.linalg.norm(b - a, axis=-1)
        k = both & (oa | ob) & (l > .35); A, B, L, F = a[k], b[k], l[k], free[k]
        if len(A):
            n = np.minimum(np.ceil(L / .25), 60).astype(int); i = np.repeat(np.arange(len(A)), n); t = (np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n) + .5) / n[i]; c = A[i] + (B - A)[i] * t[:, None]; P.append(c[F[i] | (np.abs(c - C) <= HALF).all(1)])
        for k, A, B in ((oa & ~ob & vb & ~free, a, b), (ob & ~oa & va & ~free, b, a)): # leaves the cube on the way: the rim lies on the cut
            A, B = A[k], B[k]; r, d = A - C, B - A; t = np.where(np.abs(d) > 1e-6, (np.sign(d) * HALF - r) / np.where(np.abs(d) > 1e-6, d, 1), 9).min(1).clip(0, 1); E.append(A + d * t[:, None])
        for k, A in ((oa & ~vb, a), (ob & ~va, b)): E.append(A[k])
    return np.concatenate(P), np.concatenate(E)

def look(s):
    X, Z = int(s[0]), int(s[1]); every = list(pictures(s)); mine = len(every)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            if (i or j) and (n := keys.get((X + i * SQ, Z + j * SQ))): every += [p for p in pictures(n) if (np.abs(p[4][[0, 2]] - [X + SQ / 2, Z + SQ / 2]) < SQ / 2 + 14).all()]
    D3 = [drawn(*p) for p in every]; pts, who = np.concatenate([a for a, _ in D3]), np.concatenate([np.full(len(a), i) for i, (a, _) in enumerate(D3)])
    G = Ground(D, X - 16, Z - 16, X + SQ + 16, Z + SQ + 16); tree = cKDTree(pts); bad = [np.zeros((0, 5))]
    for i in range(mine):
        e = D3[i][1]
        if not len(e): continue
        up = e[:, 1] - G.at(G.h, e[:, 0], e[:, 2]); off = up / np.sqrt(1 + G.at(G.gx, e[:, 0], e[:, 2]) ** 2 + G.at(G.gz, e[:, 0], e[:, 2]) ** 2)
        d, j = tree.query(e, 32, distance_upper_bound=.45); other = np.where(np.isfinite(d), who[np.minimum(j, len(who) - 1)], i) != i; near = np.where(other, d, 9).min(1)
        k = (off > .15) & (near > .20); bad.append(np.c_[e[k], off[k], near[k]])
    return X, Z, mine, np.concatenate(bad)

if __name__ == "__main__":
    todo = SQS
    if len(sys.argv) > 4: x, z, r = map(float, sys.argv[4].split(",")); todo = [s for s in SQS if abs(s[0] + SQ / 2 - x) < r + SQ / 2 and abs(s[1] + SQ / 2 - z) < r + SQ / 2]
    most = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    if most and len(todo) > most: todo = [todo[i] for i in np.linspace(0, len(todo) - 1, most).astype(int)]
    with ProcessPoolExecutor(4) as pool: R = list(pool.map(look, todo, chunksize=2))
    m = lambda b: len(b) * .2; total = sum(m(b) for *_, b in R); pics = sum(n for _, _, n, _ in R)
    print(f"{len(R)} squares, {pics} pictures: {total:.0f} m of open edge, {total / max(pics, 1):.2f} m a picture; standing off more than half a metre: {sum(m(b[b[:, 3] > .5]) for *_, b in R):.0f} m")
    spots = []
    for X, Z, n, b in R:
        if not len(b): continue
        c = np.floor(b[:, :3] / 4).astype(int); u, i, k = np.unique(c, axis=0, return_inverse=True, return_counts=True); spots += [(k[t] * .2, *b[i.ravel() == t][:, :5].mean(0)) for t in range(len(u))]
    for l, x, y, z, off, near in sorted(spots, reverse=True)[:12]: print(f"  {l:5.1f} m at {x:.1f}, {z:.1f}, height {y:.1f}: {off:.2f} m off the ground")
