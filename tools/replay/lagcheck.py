"""Are the lens and the delay right for this film? python3 lagcheck.py key name [t t t ...] (seconds with far mountains and a turning camera; none: chosen from the motion record. Needs the film)
Far things must stay still once the camera's turning is taken out. Prints what is left over, in pixels, for other delays, picture times (dt) and focal lengths, and the best of each. Numbers for films.json: lag and dt in frames of 59.94.
The third table shifts the film against its record at every stretch by itself: the same number from beginning to end means that nothing was cut out."""
import sys, numpy as np, cv2, film
from concurrent.futures import ThreadPoolExecutor
from scipy.optimize import minimize
key, name = sys.argv[1:3]; f = film.Film(key, name); up = film.FPS / f.rate; L0, D0 = film.LAG, film.DT; cv2.setNumThreads(1); far = lambda p, i: f.picture(i).apply(film.rays(p))[:, 2] < .1  # above or near the level


def chosen():
    T = np.arange(5, f.n / film.FPS - 5, .5); P, Q = f.picture(T * film.FPS), f.picture((T + .5) * film.FPS); w = np.degrees((P * Q.inv()).magnitude()) * 2; el = np.degrees(np.arcsin(-P.apply([0, 0, 1.])[:, 2])); el2 = np.degrees(np.arcsin(-Q.apply([0, 0, 1.])[:, 2])); o = []
    for lo in (-6, -16, -26):  # a film that looks down all day still shows mountains at the top edge
        for t in T[(w > 12) & (w < 70) & (np.minimum(el, el2) > lo) & (np.maximum(el, el2) < 28)]:
            if all(abs(t - u) > 3 for u in o): o.append(t)
        if len(o) > 40: break
    o = sorted(o); return o[::max(1, len(o) // 60)]


def tracks(t):
    A = []; fr = list(f.frames(t, 31, 1, gray=True))
    for a in range(0, len(fr) - 10, 5):
        i, p = fr[a]; c = cv2.goodFeaturesToTrack(p, 250, .01, 12)
        if c is None: continue
        q, ok = c.copy(), np.ones(len(c), bool)
        for b in range(a + 1, a + 11):
            h, g = fr[b - 1][1], fr[b][1]; n, s, _ = cv2.calcOpticalFlowPyrLK(h, g, q, None, winSize=(19, 19)); r, s2, _ = cv2.calcOpticalFlowPyrLK(g, h, n, None, winSize=(19, 19)); ok &= (s[:, 0] > 0) & (s2[:, 0] > 0) & (np.linalg.norm((r - q)[:, 0], axis=1) < .3); q = n
            if b - a in (3, 10): A.append(np.c_[np.full(ok.sum(), i), np.full(ok.sum(), fr[b][0]), c[ok, 0], q[ok, 0], np.full(ok.sum(), t)])
    return np.concatenate(A) if A else np.zeros((0, 7))


def left(lag, dt, F=1., shift=0, B=None):
    B = A if B is None else B; film.LAG, film.DT = lag, dt; L = dict(film.LENS, F=film.LENS['F'] * F); e = np.linalg.norm(f.picture(B[:, 0] + shift).apply(film.rays(B[:, 2:4], L)) - f.picture(B[:, 1] + shift).apply(film.rays(B[:, 4:6], L)), axis=1) * L['F']
    return np.array([np.percentile(e[B[:, 6] == t], 30) for t in np.unique(B[:, 6])])  # near things and moving clouds are the other 70 percent at worst


if __name__ == '__main__':
    ts = [float(t) for t in sys.argv[3:]] or chosen()
    with ThreadPoolExecutor(film.WORKERS) as ex: A = np.concatenate(list(ex.map(tracks, ts)))
    A = A[far(A[:, 2:4], A[:, 0])]; A = np.concatenate([A[A[:, 6] == t][:900] for t in np.unique(A[:, 6]) if (A[:, 6] == t).sum() > 60]); S = lambda *a: np.minimum(left(*a), 2).mean(); print(len(A), 'points in', len(np.unique(A[:, 6])), 'stretches; now lag', L0, 'dt', D0, 'left over', S(L0, D0).round(3))
    r = min((minimize(lambda v: S(L0 + v[0] * up * .3, v[1]), [0, d], method='Nelder-Mead', options=dict(maxfev=45, initial_simplex=[[0, d], [1, d], [0, d + .6]])) for d in (D0, D0 - 1.5, D0 + 1.5)), key=lambda r: r.fun); lag, dt = L0 + r.x[0] * up * .3, r.x[1]
    print('best: lag', lag.round(2), f'({(lag / up).round(2)} of the film\'s own frames)', 'dt', dt.round(2), 'left over', round(r.fun, 3)); print('focal  ', {k: round(float(S(lag, dt, k)), 3) for k in (.98, .99, .995, 1, 1.005, 1.01, 1.02)})
    z = np.arange(-4, 4.1, .5); m = np.array([left(lag, dt, 1., s) for s in z]); print('shift of picture against record, by stretch (second: frames)', {int(t): float(z[k]) for t, k in zip(np.unique(A[:, 6]), m.argmin(0))})
