"""The whole ride at once. python3 solve.py key name seeds.json out.npz [rounds]
Unknown every STEP seconds: place on the map, eye height over the map's snow, compass drift, two small tilts of the camera's own idea of down.
Pulled by: the map's outlines against edges in every frame, the measured motion over the snow, and the slowness of the sensor's drift."""
import sys, json, time
from multiprocessing import Pool
import numpy as np, cv2
from scipy.sparse import coo_matrix, csc_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial.transform import Rotation as R
import film, relief, match
match.AZ = .2
key, name, seedf, out = sys.argv[1:5]; ROUNDS = [float(a) for a in (sys.argv[5] if len(sys.argv) > 5 else '16,12,9,7,5,4,4').split(',')]
seed = json.load(open(seedf)); STEP = seed['step']; T = np.arange(seed['t0'], seed['t1'], STEP); N = len(T); f = film.Film(key, name); H0 = seed.get('h', 1.15)
F = np.load(film.WORK / f'{key}flow.npz'); ft, fv = F['t'], np.nan_to_num(F['v'])
W = lambda v: film.world(v[3]) * R.from_rotvec([np.radians(v[4]), np.radians(v[5]), 0])
def pose(x): return np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]])
def moved(yaw):
    """Motion between moments, map axes, for a compass curve yaw (one value per moment)."""
    y = np.radians(np.interp(ft, T, yaw)); c, s = np.cos(y), np.sin(y); e = np.cumsum(np.r_[0, (fv[:, 0] * s + fv[:, 1] * c)]) * .1001; n = np.cumsum(np.r_[0, -(fv[:, 0] * c - fv[:, 1] * s)]) * .1001; tt = np.r_[ft, ft[-1] + .1]
    return np.stack([np.diff(np.interp(T, tt, e)), np.diff(np.interp(T, tt, n))], 1)
def picture(k):
    p = film.WORK / f'cache/{key}_{T[k]:.2f}.png'
    if p.exists(): return cv2.imread(str(p), 0)
    p.parent.mkdir(exist_ok=True)
    for i, im in f.frames(T[k], 1, gray=True): cv2.imwrite(str(p), im); return im
def border(k):
    p = film.WORK / f'cache/{key}_{T[k]:.2f}b.npy'
    if not p.exists(): import sky; np.save(p, sky.border(next(f.frames(T[k], 1))[1]))
    return np.load(p)
def frame(a):
    k, x, reach = a; i = int(round(T[k] * film.FPS / 2)) * 2; g = picture(k); base = f.picture(i); P = match.predict(pose(x), W(x) * base, 64); n = len(P['p'])
    if n < 40: return k, None
    o, w = match.edges(g, P, reach, soft=1.3); q = border(k)
    if len(q) > 40:  # where blue sky ends on the mountain there is no doubt: take that instead of the nearest edge
        c = np.clip(np.searchsorted(q[:, 0], P['p'][:, 0]), 1, len(q) - 1); c -= abs(q[c - 1, 0] - P['p'][:, 0]) < abs(q[c, 0] - P['p'][:, 0]); hit = P['sky'] & (abs(q[c, 0] - P['p'][:, 0]) < 3); d = (q[c, 1] - P['p'][:, 1]) * P['n'][:, 1]
        good = hit & (abs(d) < reach * 3 + 4); o = np.where(good, d, o); w = np.where(good, 2.5, np.where(hit, 0, w))
    ok = w > 0
    if ok.sum() < 40: return k, None
    X, p0, nn = P['X'][ok], P['p'][ok], P['n'][ok]; o = o[ok]; w = w[ok] * np.where(P['sky'][ok], 1.6, 1.) * np.where(P['dist'][ok] > 300, 1.2, .5)
    def pr(v): return (np.nan_to_num(film.pixels((W(v) * base).inv().apply(X - pose(v))), nan=-99) * nn).sum(1)
    q0 = pr(x); r = q0 - (p0 * nn).sum(1) - o; J = np.stack([(pr(x + d) - q0) / d.sum() for d in np.diag([.2, .2, .05, .05, .05, .05])], 1)
    c = max(reach * .22, .9); u = w / (1 + (r / c)**2); sky = P['sky'][ok]; far = P['dist'][ok] > 1200
    m = lambda s: float(np.median(abs(r[s]))) if s.sum() > 15 else np.nan
    return k, (J.T * u @ J, J.T * u @ r, m(sky | far), float((abs(r[sky | far]) < 2).mean()) if (sky | far).sum() > 15 else np.nan, int(ok.sum()), m(~far))
def main():
    yaw = np.interp(T, *zip(*seed['yaw'])); a = np.array(seed['anchors'], float); d = moved(yaw); path = np.r_[[[0, 0]], np.cumsum(d, 0)]
    for c in (0, 1): path[:, c] += np.interp(T, a[:, 0], a[:, 1 + c] - np.interp(a[:, 0], T, path[:, c]))
    x = np.c_[path, np.full(N, H0), yaw, np.interp(T, *zip(*seed['tilt_a'])), np.interp(T, *zip(*seed['tilt_b']))]
    if 'start' in seed: x = np.load(seed['start'])['x']
    idx = lambda k, c: k * 6 + c; t0 = time.time()
    with Pool(7) as pool:
        for n, reach in enumerate(ROUNDS):
            res = dict(pool.imap_unordered(frame, [(k, x[k], reach) for k in range(N)], chunksize=6)); I, J, V = [], [], []; g = np.zeros(N * 6); q = np.full((N, 4), np.nan)
            for k, r in res.items():
                if r is None: continue
                A, b, *q[k] = r; s = .12 / (1 if reach <= 5 else 1.5)  # neighbouring points on an edge are not independent
                ii, jj = np.meshgrid(range(6), range(6), indexing='ij'); I += list(k * 6 + ii.ravel()); J += list(k * 6 + jj.ravel()); V += list((A * s).ravel()); g[k * 6:k * 6 + 6] += b * s
            rows = []
            def add(cs, r, sig): rows.append((cs, r, 1 / sig))
            d = moved(x[:, 3])
            for k in range(N - 1):
                for c in (0, 1): add({idx(k + 1, c): 1, idx(k, c): -1}, x[k + 1, c] - x[k, c] - d[k, c], .06 + .05 * np.hypot(*d[k]))
                add({idx(k + 1, 2): 1, idx(k, 2): -1}, x[k + 1, 2] - x[k, 2], .06 * STEP**.5)
            for k in range(N): add({idx(k, 2): 1}, x[k, 2] - H0, .3); add({idx(k, 4): 1}, x[k, 4], 4.); add({idx(k, 5): 1}, x[k, 5], 4.)
            for k in range(1, N - 1):
                for c, sig in ((3, .02), (4, .12), (5, .12)): add({idx(k - 1, c): 1, idx(k, c): -2, idx(k + 1, c): 1}, x[k - 1, c] - 2 * x[k, c] + x[k + 1, c], sig * STEP)
            for cs, r, w in rows:
                for a1, v1 in cs.items():
                    g[a1] += v1 * r * w * w
                    for a2, v2 in cs.items(): I.append(a1); J.append(a2); V.append(v1 * v2 * w * w)
            H = csc_matrix(coo_matrix((V, (I, J)), shape=(N * 6, N * 6))); dx = -spsolve(H, g).reshape(N, 6); dx[:, :2] = np.clip(dx[:, :2], -6, 6); dx[:, 3:] = np.clip(dx[:, 3:], -.8, .8); x = x + dx
            print(f'round {n} reach {reach:.0f} far px {np.nanmedian(q[:, 0]):.2f} within 2px {np.nanmean(q[:, 1]):.2f} near px {np.nanmedian(q[:, 3]):.2f} step {np.median(np.hypot(*dx[:, :2].T)):.2f} m {np.median(abs(dx[:, 3])):.3f} deg {time.time() - t0:.0f}s', flush=True)
    np.savez(out, t=T, x=x, q=q); d = moved(x[:, 3]); e = np.diff(x[:, :2], axis=0) - d; L = np.hypot(*d.T); print('motion disagreement per step m', np.median(np.hypot(*e.T)).round(3), 'length', L.sum().round(1), 'map', np.hypot(*np.diff(x[:, :2], axis=0).T).sum().round(1))
    for k in range(0, N, max(1, int(20 / STEP))): s = slice(k, k + int(20 / STEP)); print(int(T[k]), x[k, :2].round(1), 'h', x[k, 2].round(2), 'yaw', x[k, 3].round(2), 'tilt', x[k, 4:].round(2), 'px', np.nanmedian(q[s, 0]).round(2), 'in2', np.nanmean(q[s, 1]).round(2), 'near', np.nanmedian(q[s, 3]).round(2))
if __name__ == '__main__': main()
