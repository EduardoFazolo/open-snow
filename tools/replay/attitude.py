"""Which way the camera's record is turned, without the map: sun, own shadow and gravity.
python3 attitude.py key name start-iso t0 t1 out.npz sun.npz|none shadow.npz[,more]|none|"t:x,y t:x,y" [hold]
The third form of shadow: pixels of the top of the helmet's shadow clicked by hand, for a first direction.    hold: leave out every other 10 s of shadow and sun and report on them
Unknown every second: compass drift and two tilts (as in solve.py), plus one constant error of the accelerometer and where the helmet's top sits next to the lens.
Without sun and shadow: VOTES=votes.npz in the environment takes the directions skyvote.py read from the far skyline; sun and shadow are then "none". They are held out in the same way."""
import sys, os, datetime as D
import numpy as np
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix
from scipy.ndimage import gaussian_filter1d as G
from scipy.spatial.transform import Rotation as R
import film
from shade import anti, slope
HELMET = np.array([.089, .178, -.192])


def worlds(y, a, b):
    M = R.from_matrix(np.array([film.world(v).as_matrix() for v in np.atleast_1d(y)])); return M * R.from_rotvec(np.radians(np.stack([a, b, np.zeros_like(a)], -1)))


def gravity(f, key, t, s=1.5):
    """Up in the record's axes: accelerometer minus the measured change of speed, averaged over s seconds. Also the body rotation, for the constant error."""
    i = np.arange(f.n); T = i / film.FPS; g = f._q(i).apply(f.acc); p = film.WORK / f'{key}flow.npz'; acc = np.zeros_like(g); sure = np.ones(f.n)
    if p.exists():
        F = np.load(p); ft, v, ok = F['t'], np.nan_to_num(F['v']), F['good'] & np.isfinite(F['v']).all(1); vv = np.stack([np.interp(T, ft[ok], v[ok, c], left=0, right=0) for c in range(3)], 1); acc = np.gradient(G(vv, s * 60, axis=0), T, axis=0) / 9.81
        sure = np.where((T < ft[0]) | (T > ft[-1]), 1., G(np.interp(T, ft, ok.astype(float)), s * 60))
    k = np.clip(np.round(t * film.FPS).astype(int), 0, f.n - 1); return (G(g, s * 60, axis=0) - acc)[k], sure[k], acc[k]


def felt(f, acc, T, X):
    """The accelerometer added up twice, in the game's axes, 10 a second: times and metres. acc is its constant error (from this solve), X compass and tilts at the seconds T. What is left of its errors grows slowly and must be taken
    out by places known from elsewhere; what happens within a few seconds is true."""
    i = np.arange(f.n); t = i[::6] / film.FPS; g = f._q(i).apply(f.acc - acc) * 9.81; g = np.stack([np.convolve(g[:, c], np.ones(6) / 6, 'same') for c in range(3)], 1)[::6]
    g = worlds(*[np.interp(t, T, X[:, c]) for c in range(3)]).apply(g); g[:, 1] -= 9.81; return t, np.cumsum(np.cumsum(g, 0), 0) * (6 / film.FPS)**2


def main():
    key, name, start, t0, t1, out, sunf, shf = sys.argv[1:9]; hold = len(sys.argv) > 9; f = film.Film(key, name); T0 = D.datetime.fromisoformat(start).replace(tzinfo=D.timezone.utc); K = np.arange(float(t0), float(t1) + 1); n = len(K); snow = slope(key)
    r = np.load(sunf)['r'] if sunf != 'none' else np.zeros((0, 6)); r = r[(r[:, 4] > 300) & (r[:, 5] > .7)]
    if ':' in shf: h = np.array([[float(t), *f.picture(round(float(t) * film.FPS / 2) * 2).apply(film.rays(np.array([float(v) for v in p.split(',')]))), 1] for t, p in (o.split(':') for o in shf.split())])  # clicked by hand
    elif shf == 'none': h = np.zeros((0, 5))
    else: h = np.concatenate([np.load(p)['r'] for p in shf.split(',')]); h = h[h[:, 4] > .3]
    P = np.r_[np.c_[r[:, :4], np.zeros(len(r))], np.c_[h[:, :4], np.ones(len(h))]]; P = P[(P[:, 0] >= K[0]) & (P[:, 0] <= K[-1])]; t, d, isa = P[:, 0], P[:, 1:4], P[:, 4] > 0; test = hold & ((t // 10) % 2 == 1)
    A = np.array([anti(T0, u) for u in t]).reshape(-1, 3); up = np.array([0, 1., 0]) - A * A[:, 1:2]; up /= np.linalg.norm(up, axis=1)[:, None]; rt = np.cross(A, up); d = np.where(isa[:, None], d, -d); nn = np.array([snow(u) for u in t]).reshape(-1, 3); head = f.head(t * film.FPS) if len(t) else None
    gt = np.arange(K[0], K[-1], .5); g, sure, acc = gravity(f, key, gt); q = f._q(gt * film.FPS); shake = np.linalg.norm(acc, axis=1)
    # directions read from the far skyline: a rough one near the running middle is needed before it counts
    Z = np.load(os.environ['VOTES'])['r'] if os.environ.get('VOTES') else np.zeros((0, 17)); Z = Z[(Z[:, 4] > 60) & (Z[:, 5] > .3) & (Z[:, 0] >= K[0]) & (Z[:, 0] <= K[-1])]; zt = Z[:, 0]; ztest = hold & ((zt // 10) % 2 == 1)
    if len(Z):
        zy = np.degrees(np.unwrap(np.radians(Z[:, 1]))); q_ = np.array([np.median(zy[max(0, j - 12):j + 13]) for j in range(len(Z))]); ok = (abs(zy - q_) < 4) & (np.hypot(Z[:, 2], Z[:, 3]) < 12); Z, zt, ztest, zy = Z[ok], zt[ok], ztest[ok], zy[ok]
        zl = np.array([np.linalg.cholesky(np.linalg.inv(np.linalg.inv(h.reshape(3, 3) + np.eye(3) * 1e-3) + np.eye(3) * .15**2)).T for h in Z[:, 8:17]])
    def far(x): y, a, b, _, _ = split(x); return np.stack([at(zt, y) - zy, at(zt, a) - Z[:, 2], at(zt, b) - Z[:, 3]], 1) if len(Z) else np.zeros((0, 3))
    def rfar(x):
        if not len(Z): return np.zeros(0)
        e = np.einsum('kij,kj->ki', zl, far(x)) * .5; m2 = (e**2).sum(1) / 4; return (e * np.sqrt(np.log1p(m2) / np.maximum(m2, 1e-12))[:, None] * ~ztest[:, None]).ravel()
    def split(x): return x[:n], x[n:2 * n], x[2 * n:3 * n], x[3 * n:3 * n + 3], x[3 * n + 3:3 * n + 6]
    at = lambda u, y: np.interp(u, K, y)
    def shadow(x):
        if not len(t): return np.zeros((0, 2))
        y, a, b, _, m = split(x); C = worlds(at(t, y), at(t, a), at(t, b)); w = C.apply(d); s = np.clip(-(A * C.apply(nn)).sum(1), .12, .9); M = (C * head).apply(m) * isa[:, None] * (s / 1.65)[:, None]; return np.degrees(np.stack([((w - A - M) * rt).sum(1), ((w - A - M) * up).sum(1)], 1))
    def down(x): y, a, b, e, _ = split(x); C = worlds(at(gt, y), at(gt, a), at(gt, b)); u = C.apply(g - q.apply(e)); return np.degrees(u[:, [0, 2]])
    ws = np.where(isa, 1 / .4, 1 / .6) * np.sqrt(np.where(isa, .5, 1)); wg = np.sqrt(.5 / 3) / (.6 + 6 * shake + 3 * (1 - sure)); rob = lambda e, c: e * np.sqrt(np.log1p((np.hypot(*e.T) / c)**2) / np.maximum((np.hypot(*e.T) / c)**2, 1e-12))[:, None]
    sd = (.5, 1.) if len(Z) else (.06, .25); wg = wg / 2.5 if len(Z) else wg  # with votes for every second: let the level slip; the accelerometer leans the same wrong way as the camera's level in a hard stop
    def res(x): y, a, b, e, m = split(x); dd = lambda v: np.diff(v, 2); jump = (lambda e: e * np.sqrt(np.log1p((e / 3)**2) / np.maximum((e / 3)**2, 1e-12))) if len(Z) else lambda e: e; return np.r_[rob(shadow(x) * (ws * ~test)[:, None], 2.).ravel(), rob(down(x) * wg[:, None], 2.5).ravel(), dd(y) / .012, jump(dd(a) / sd[0]), jump(dd(b) / sd[0]), jump(np.diff(a) / sd[1]), jump(np.diff(b) / sd[1]), (m - HELMET) / .04, e / .03, rfar(x)]
    # who depends on whom
    rows = []; N = 3 * n + 6
    def link(u, extra): k = np.clip(np.searchsorted(K, u, 'right') - 1, 0, n - 2); return [[c * n + j + z for c in range(3) for z in (0, 1)] + extra for j in k for _ in range(2)]
    rows += link(t, list(range(3 * n + 3, N))) + link(gt, [3 * n, 3 * n + 1, 3 * n + 2])
    for c in range(3): rows += [[c * n + j, c * n + j + 1, c * n + j + 2] for j in range(n - 2)]
    for c in (1, 2): rows += [[c * n + j, c * n + j + 1] for j in range(n - 1)]
    rows += [[3 * n + 3 + j] for j in range(3)] + [[3 * n + j] for j in range(3)]; rows += [[c * n + j + z for c in range(3) for z in (0, 1)] for j in np.clip(np.searchsorted(K, zt, 'right') - 1, 0, n - 2) for _ in range(3)]; S = lil_matrix((len(rows), N), dtype=np.int8)
    for j, c in enumerate(rows): S[j, c] = 1
    x0 = np.zeros(N); x0[3 * n + 3:] = HELMET
    # first compass curve: heading of every sun and shadow, taken level
    w = film.world(0).apply(d); az = np.degrees(np.arctan2(w[:, 0], -w[:, 2])); want = np.degrees(np.arctan2(A[:, 0], -A[:, 2])); raw = (want - az + 180) % 360 - 180; o = np.argsort(t); raw = np.degrees(np.unwrap(np.radians(raw[o]))); o = o if len(t) else np.argsort(zt); ts_ = t if len(t) else zt; raw = raw if len(t) else zy; med = np.array([np.median(raw[max(0, j - 7):j + 8]) for j in range(len(raw))]); x0[:n] = np.interp(K, ts_[o], med); x0[:n] += 360 * round((190 - np.median(x0[:n])) / 360) if len(t) else 0
    if len(Z):  # start on the votes themselves: from a smooth start a slip of the camera's level is taken for bad votes
        for c in (0, 1): u = Z[~ztest, 2 + c]; x0[(1 + c) * n:(2 + c) * n] = np.interp(K, zt[~ztest], np.array([np.median(u[max(0, j - 1):j + 2]) for j in range(len(u))]))
    s = least_squares(res, x0, jac_sparsity=S, x_scale='jac', max_nfev=40 if not len(Z) else 80, verbose=0); x = s.x; y, a, b, e, m = split(x); E = shadow(x); H = np.hypot(*E.T); g_ = down(x); np.savez(out, t=K, x=np.stack([y, a, b], 1), acc=e, helmet=m, far=np.c_[zt, far(x), ztest], meas=np.c_[t, isa, E, test], grav=np.c_[gt, g_])
    print('steps', s.nfev, 'accelerometer error g', e.round(3), 'helmet m', m.round(3), '| gravity off deg', np.median(np.hypot(*g_.T)).round(2))
    if len(Z):
        zf = far(x)
        for nm2, z in (('used', ~ztest), ('HELD OUT', ztest)):
            if z.any(): print('skyline', nm2, z.sum(), 'median deg: compass', np.median(abs(zf[z, 0])).round(2), 'tilts', np.median(abs(zf[z, 1:]), 0).round(2), '80%', np.percentile(abs(zf[z]), 80, axis=0).round(2))
    for nm, q_ in (('sun', ~isa), ('shadow', isa)):
        for nm2, z in (('used', ~test), ('HELD OUT', test)):
            k = q_ & z
            if k.any(): print(nm, nm2, k.sum(), 'median deg', np.median(H[k]).round(2), '80%', np.percentile(H[k], 80).round(2), 'bias', np.median(E[k], 0).round(2))
    for u in range(int(K[0]), int(K[-1]), 50): j = int(u - K[0]); k = (t >= u) & (t < u + 50); print(u, 'compass', y[j].round(2), 'rate', ((y[min(j + 50, n - 1)] - y[j]) / 50).round(3), 'tilt', a[j].round(2), b[j].round(2), 'px', len(H[k]), np.median(H[k]).round(2) if k.any() else '-')


if __name__ == '__main__': main()
