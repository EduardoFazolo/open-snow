"""Direction on a day without sun or shadow: the end of the sky laid on the map's skyline. python3 skyvote.py key name place.npz out.npz [first last step] [reach deg, 0 = whole circle]
place.npz: t and x (x z in the first two columns, eye height in the third if there is one); direction columns 3 4 5 are the start when reach is given. Only mountains farther than FAR metres count (default 900): there 10 m of wrong place
is less than 0.6 degrees. Rows of out: t, compass, two tilts (as in attitude.py), points that fit, share that fits, median miss (deg), lead over the second best place on the circle, then the 3x3 certainty (1/deg^2).
TILT=9 in the environment also looks that many degrees to either side for the tilts: the camera's own sense of level can slip by 6 to 9 degrees for some seconds after a hard stop (r3, 254 s: -6.4, seen on skyline, near ridge and two pylons)."""
import sys, os, numpy as np, cv2
from multiprocessing import Pool
from scipy.optimize import least_squares
import film, relief, sky
from attitude import worlds
FAR = float(os.environ.get('FAR', 900)); STEP = .1; TILT = float(os.environ.get('TILT', 0)); AZS = np.arange(0, 360, STEP)


def profile(x, h, w=None):
    """Height of the far skyline in every direction of the compass, or only in those of w; nan where nothing far stands there."""
    at = np.arange(len(AZS)) if w is None else np.flatnonzero(w); eye = np.array([x[0], relief.ground(x[0], x[1]) + h, x[1]]); e = np.full(len(AZS), np.nan)
    for a in np.array_split(at, max(1, len(at) // 300)):  # small pieces stay in the processor's cache
        r = relief.outlines(eye, AZS[a]); r = r[(r[:, 3] > 0) & (r[:, 2] >= FAR)]; e[a[r[:, 0].astype(int)]] = np.degrees(r[:, 1])
    return e


def go(k, n): global f; cv2.setNumThreads(1); f = film.Film(k, n)


def one(a):
    t, x, reach = a; bad = [t] + [0] * 16
    try: i, im = next(f.frames(t, 1))
    except StopIteration: return bad
    q = sky.border(im) if f.sky == 'blue' else sky.cloudy(im)
    if len(q) < 50: return bad
    base = f.picture(i).apply(film.rays(q)); seen = None
    if reach > 0: w = worlds(x[3], x[4:5], x[5:6]).apply(base); a = np.degrees(np.arctan2(w[:, 0], -w[:, 2])) % 360; near = np.zeros(361); near[a.astype(int)] = 1; g = int(np.ceil(reach)) + 3; seen = np.convolve(np.r_[near[360 - g:360], near[:360], near[:g]], np.ones(2 * g + 1), 'valid')[(AZS % 360).astype(int)] > 0
    E = profile(x, x[2] if x[2] > 0 else 1.6, seen)
    def miss(v):
        w = worlds(v[0], np.atleast_1d(v[1]), np.atleast_1d(v[2])).apply(base); az = np.degrees(np.arctan2(w[:, 0], -w[:, 2])) % 360; el = np.degrees(np.arcsin(np.clip(w[:, 1], -1, 1))); u = az / STEP; j = u.astype(int) % len(E); return el - (E[j] * (1 - u % 1) + E[(j + 1) % len(E)] * (u % 1))
    def score(v, tol): m = miss(v); return np.nansum(1 / (1 + (m / tol)**2)) / len(q)
    if reach <= 0:
        ys = np.arange(0, 360, .5); z = np.array([max(score([y, b, c], 1.2) for b, c in ((0, 0), (1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5))) for y in ys]); y0 = ys[z.argmax()]; away = abs((ys - y0 + 180) % 360 - 180) > 8; lead = z.max() - z[away].max(); v = np.array([y0, 0, 0.]); wide = (2., 2.)
    else: v = np.array(x[3:6], float); lead = 0; wide = (reach, 1.5)
    if TILT and reach > 0: n_ = int(TILT / .75); u_ = np.arange(-n_, n_ + 1) * .75; g = np.stack(np.meshgrid(np.linspace(-reach, reach, 5), u_, u_[abs(u_) <= TILT * .6], indexing='ij'), -1).reshape(-1, 3) + [v[0], 0, 0]; v = g[int(np.argmax([score(u, .8) - .004 * np.hypot(u[1], u[2]) for u in g]))]; wide = (.8, .8)
    for tol, r, rt in ((1., wide[0], wide[1]), (.4, .6, .6), (.2, .2, .25), (.12, .08, .1)):
        g = np.stack(np.meshgrid(np.linspace(-r, r, 11), np.linspace(-rt, rt, 5), np.linspace(-rt, rt, 5), indexing='ij'), -1).reshape(-1, 3) + v; z = [score(u, tol) for u in g]; v = g[int(np.argmax(z))]
    s = least_squares(lambda u: np.nan_to_num(miss(u), nan=3.) / .12, v, loss='cauchy', max_nfev=20, diff_step=1e-4, x_scale=[1, 1, 1]); v = s.x; m = abs(miss(v)); k = m < .35; J = np.stack([(np.nan_to_num(miss(v + d)) - np.nan_to_num(miss(v - d))) / .1 for d in np.eye(3) * .05], 1)[k]
    H = J.T @ J / .2**2 * min(1, 25 / max(k.sum(), 1)) if k.sum() > 10 else np.zeros((3, 3)); return [t, *v, k.sum(), k.mean(), np.median(m[k]) if k.any() else 9, lead, *H.ravel()]


if __name__ == '__main__':
    key, name, src, out = sys.argv[1:5]; S = np.load(src); T, X = S['t'], S['x']; X = np.c_[X, np.zeros((len(X), 6 - X.shape[1]))] if X.shape[1] < 6 else X; a, b, d = (float(v) for v in sys.argv[5:8]) if len(sys.argv) > 7 else (T[0], T[-1], 1.); reach = float(sys.argv[8]) if len(sys.argv) > 8 else 0
    with Pool(film.WORKERS, go, (key, name)) as p: r = np.array(p.map(one, [(t, np.array([np.interp(t, T, X[:, c]) for c in range(6)]), reach) for t in np.arange(a, b, d)], chunksize=4))
    np.savez(out, r=r); g = r[(r[:, 4] > 60) & (r[:, 5] > .5)]; print(len(g), 'clear of', len(r), 'miss deg', np.median(g[:, 6]).round(3)); np.set_printoptions(precision=2, suppress=True, linewidth=160); print(r[::max(1, len(r) // 40), :8])
