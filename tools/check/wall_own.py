"""One place, one picture. python wall_own.py <data/baked> count [squares]   |   apply [x0,z0,x1,z1]
A wall is made of pictures that look at the rock from different sides. Where a picture sees rock nearly edge-on, one of its steps of 25 cm is stretched to a metre
and more, and it stands a little off the picture that faces the same rock squarely: the two came through each other as planks and white teeth. So
  own      a spot seen edge-on goes where another picture faces the same place clearly better,
  scraps   what then hangs on nothing (less than 4 square metres) goes too, where other rock is there.
No rock is added, so the files keep their size and the outline of the rock stays the laser's. count: how many of these faults there are."""
import json, sys, os, time
for k in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS"): os.environ[k] = "1"
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
D = Path(sys.argv[1]); I = json.loads((D / "walls.json").read_text()); N, SQ, T = I["n"], I["square"], I["touch"]; ST = I["starts"]; ONE = 32 + N * N * 2; PRE = SQ * SQ + T * T * 2; HALF = I["cube"] / 2 + .3
KEYS = {(int(s[0]), int(s[1])): s for s in I["squares"]}; g = (np.arange(N) + .5 - N / 2) * .25
ASKEW, GAIN, NEAR, SOME, STEP, SCRAP = .65, .08, .6, 7, .6, 60
H = np.memmap(D / "height_2m.f32", "<f4", "r").reshape(here.H, here.W)
def high(x, z): u, v = (x - here.WEST) / 2 - .5, (z - here.NORTH) / 2 - .5; i, j = u.astype(int), v.astype(int); a, b = u - i, v - j; return (H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b

def where(s): at = int(s[3]); k = max(i for i, b in enumerate(ST) if b <= at); return k, at - ST[k] + PRE
def pictures(s, mid=None):
    k, at = where(s); raw = np.fromfile(D / f"walls{k}.bin", "u1", int(s[2]) * ONE, offset=at).reshape(-1, ONE); out = []
    for b in raw:
        h = np.frombuffer(b[:32].tobytes(), "<f4").astype(float); C, A = h[:3], h[3:6]
        if mid is not None and np.abs(C[[0, 2]] - mid).max() > SQ / 2 + 14: continue
        p = np.frombuffer(b[32:].tobytes(), "<u2").reshape(N, N); r = p & 8191; on = r > 0; d = (r - 4096.) * .003; U = np.array([A[2], 0, -A[0]]); U /= np.linalg.norm(U); V = np.cross(A, U)
        q = C + g[None, :, None] * U + g[:, None, None] * V + d[..., None] * A; w = nd.gaussian_filter(on * 1., .8) + 1e-6; gv, gu = np.gradient(nd.gaussian_filter(np.where(on, d, 0), .8) / w, .25)
        f = 1 / np.sqrt(1 + gu * gu + gv * gv); out.append((q, on, (p >> 13) == 7, (np.abs(q - C) <= HALF).all(-1), f, d, p, (A - gu[..., None] * U - gv[..., None] * V) * f[..., None], A))
    return out
def pieces(on, d):
    """Which spots hang together: neighbours less than STEP apart in depth. Grown on a grid twice as fine, where the in-between cells are the joints."""
    G = np.zeros((2 * N - 1, 2 * N - 1), bool); G[::2, ::2] = on; G[::2, 1::2] = on[:, 1:] & on[:, :-1] & (np.abs(np.diff(d, axis=1)) < STEP); G[1::2, ::2] = on[1:] & on[:-1] & (np.abs(np.diff(d, axis=0)) < STEP); l, n = nd.label(G); l = l[::2, ::2]; return l, np.bincount(l.ravel(), minlength=n + 1)
def look(s):
    X, Z = int(s[0]), int(s[1]); mine = pictures(s); every = list(mine)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            if (i or j) and (n := KEYS.get((X + i * SQ, Z + j * SQ))): every += pictures(n, np.array([X + SQ / 2, Z + SQ / 2]))
    use = [on & ~lip & inn for _, on, lip, inn, *_ in every]; P = np.concatenate([e[0][u] for e, u in zip(every, use)]); W = np.concatenate([e[4][u] for e, u in zip(every, use)]); M = np.concatenate([e[7][u] for e, u in zip(every, use)]); K = np.repeat(np.arange(len(every)), [u.sum() for u in use]); t = cKDTree(P) if len(P) else None
    def covered(at, least, k):
        """Do better pictures go on here to all sides? Rock that only stands beside it is no cover: counted as such, it opened windows in good walls."""
        e, i = t.query(at, 32, distance_upper_bound=NEAR); i = np.minimum(i, len(P) - 1); ok = np.isfinite(e) & (K[i] != k) & (W[i] > least[:, None]); n = np.maximum(ok.sum(1), 1)[:, None]
        o = ((P[i] - at[:, None]) * ok[..., None]).sum(1) / n; v = (M[i] * ok[..., None]).sum(1); v /= np.linalg.norm(v, axis=1, keepdims=True) + 1e-9; return (ok.sum(1) >= SOME) & (np.linalg.norm(o - (o * v).sum(1, keepdims=True) * v, axis=1) < NEAR * .4)
    gone, num = [], np.zeros(6)
    for k, (q, on, lip, inn, f, d, p, _, A) in enumerate(mine):
        m = np.zeros((N, N), bool); a = on & ~lip & (f < ASKEW)
        if a.any() and t:
            ii, jj = np.nonzero(a); at, own = [q[a]], [np.arange(len(ii))] # the spot itself, and the steps to its neighbours that would tear open with it
            for y, x in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                i2, j2 = np.clip(ii + y, 0, N - 1), np.clip(jj + x, 0, N - 1); l = np.linalg.norm(q[i2, j2] - q[a], axis=1); k2 = on[i2, j2] & ~lip[i2, j2] & (l < 4)
                for w in (.5, .25): u = k2 & ((w == .5) | (l > 1)); at.append(q[a][u] + (q[i2, j2][u] - q[a][u]) * w); own.append(np.nonzero(u)[0])
            own = np.concatenate(own); m[a] = np.bincount(own, ~covered(np.concatenate(at), f[a][own] + GAIN, k), len(ii)) == 0
        seen = nd.binary_dilation(inn & on) & on; num[1] += (m & inn).sum(); m1 = nd.binary_closing(np.pad(m, 2), np.ones((2, 2)))[2:-2, 2:-2] & on & (f < ASKEW + .1); m |= m1
        new = d
        l, size = pieces(on & ~m & seen, new); small = (l > 0) & (size[l] < SCRAP)
        if small.any() and t:
            y = np.zeros((N, N), bool); y[small] = covered(q[small], np.full(small.sum(), .1), k) | (size[l[small]] < 4); num[2] += (y & inn).sum(); m |= y
        m |= on & lip & (nd.binary_dilation(m, np.ones((5, 5))) & ~nd.binary_dilation(on & ~lip & ~m, np.ones((3, 3)))); num[0] += (on & inn).sum(); num[3] += sum((on[a] & on[b] & inn[a] & (np.abs(d[a] - d[b]) > 1)).sum() for a, b in ((np.s_[:, 1:], np.s_[:, :-1]), (np.s_[1:], np.s_[:-1]))); k2 = on & ~m; num[4] += sum((k2[a] & k2[b] & inn[a] & (np.abs(new[a] - new[b]) > 1)).sum() for a, b in ((np.s_[:, 1:], np.s_[:, :-1]), (np.s_[1:], np.s_[:-1]))); num[5] += 1; r = np.where(np.abs(new - d) > .0015, (np.clip(np.round(new / .003) + 4096, 1, 8191).astype(int) + (p & 0xe000)), p); r = np.where(m, 0, r).astype('<u2'); gone.append(None if (r == p).all() else r.tobytes())
    return s, gone, num
if __name__ == "__main__":
    t0 = time.time(); todo = I["squares"]; do = sys.argv[2]
    if do == "count": n = int(sys.argv[3]) if len(sys.argv) > 3 else 200; todo = [todo[i] for i in np.linspace(0, len(todo) - 1, min(n, len(todo))).astype(int)]
    elif len(sys.argv) > 3: x0, z0, x1, z1 = map(float, sys.argv[3].split(",")); todo = [s for s in todo if s[0] + SQ > x0 and s[0] < x1 and s[1] + SQ > z0 and s[1] < z1]
    with ProcessPoolExecutor(int(os.environ.get("HELPERS", 5))) as pool: R = list(pool.map(look, todo, chunksize=4))
    n = sum(r[2] for r in R); print(f"{len(R)} squares, {n[5]:.0f} pictures, {n[0]:.0f} spots: shown better by another {n[1] / n[0]:.2%}, scraps {n[2] / n[0]:.2%}, steps of more than a metre {n[3]:.0f} -> {n[4]:.0f}, {time.time() - t0:.0f} s")
    if do == "apply": # only once everything has been looked at, so no square sees a neighbour that is already changed
        files = [open(D / f"walls{k}.bin", "r+b") for k in range(len(ST))]
        for s, gone, _ in R:
            k, at = where(s)
            for i, m in enumerate(gone):
                if m: files[k].seek(at + i * ONE + 32); files[k].write(m)
