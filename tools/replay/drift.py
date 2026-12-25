"""Motion over smooth snow in flat light, where single points (flow.py) find nothing and hand back their own guess. python3 drift.py key name t0 t1 out.npz [workers]
All the near snow is laid over the next picture at once: every speed and direction up to 14 m/s is tried and the best overlap wins, then speed and tilt of the snow are refined. Needs the camera's full film (.MP4): previews and
uploads have lost the snow's grain, and what is left of it moves with the far mountains. Rows are those of flow.py (i0, i, tilt 2, speed over eye height * 0.1 s 3, trust 0..1, 0, points) and then: overlap at the best speed, overlap at the best
speed at least 1.2 m/s away from it, overlap at rest. trust > .5 is good: the best overlap must stand clear of all others. If 'at rest' reaches half of the best, trust is 0: in flat light the snow's grain is missing even in the camera's own film (r3, 140 to 160 s, checked on the .MP4), what is left moves with the far mountains and gives a sure and wrong 0 m/s."""
import sys, numpy as np, cv2, film
from multiprocessing import Pool
from scipy.optimize import least_squares
U, V = np.meshgrid(np.arange(14, 1268, 5), np.arange(14, 708, 5)); PX = np.stack([U.ravel(), V.ravel()], 1); RAY = film.rays(PX.astype(float)); GAP = 3; T_ = GAP / 29.97
_v = np.arange(-8.5, 8.51, .5); GRID = np.stack(np.meshgrid(_v, _v, indexing='ij'), -1).reshape(-1, 2); GRID = GRID[np.hypot(*GRID.T) < 8.6]


def grain(g, a, b): g = g.astype(np.float32); d = cv2.GaussianBlur(g, (0, 0), a) - cv2.GaussianBlur(g, (0, 0), b); return np.clip(d / (np.sqrt(cv2.GaussianBlur(d * d, (0, 0), 24)) + .25), -3, 3)


def go(k, n):
    global f, hint; cv2.setNumThreads(1); f = film.Film(k, n); p = film.WORK / f'{k}flow.npz'; hint = np.load(p)['r'] if p.exists() else np.zeros((1, 10))


def pair(i0, A, i1, B):
    Ra, Rb = f.picture(i0), f.picture(i1).inv().as_matrix(); d = Ra.apply(RAY); k = (d[:, 2] > .13) & (d[:, 2] < .97); n = int(k.sum()); none = [i0, i1, 0, 0, 0, 0, 0, 0, 99, n, 0, 0, 0]
    if n < 1200: return none
    d = d[k]; p = PX[k]; w = np.sqrt(np.minimum(1, d[:, 2] / .3)); out = []
    def look(im, v, nx=0., ny=0., s=slice(None)):
        m = np.array([nx, ny, -1.]); m /= np.linalg.norm(m); X = d[s] / np.maximum(-(d[s] @ m), .03)[:, None] - np.asarray(v); q = film.pixels(X @ Rb.T); ok = np.isfinite(q).all(1) & (q[:, 0] > 5) & (q[:, 0] < 1275) & (q[:, 1] > 5) & (q[:, 1] < 715); m_ = len(q); q = np.resize(np.where(ok[:, None], q, 0).astype(np.float32), (-(-m_ // 64) * 64, 2))  # in rows of 64: OpenCV takes no picture longer than 32767
        return cv2.remap(im, q[:, 0].reshape(-1, 64), q[:, 1].reshape(-1, 64), cv2.INTER_LINEAR).ravel()[:m_], ok
    def same(a, b, ok, ww): a, b, ww = a[ok], b[ok], ww[ok]; return float((ww * a * b).sum() / np.sqrt((ww * a * a).sum() * (ww * b * b).sum() + 1e-6)) if ok.sum() > 700 else 0.
    h = hint[np.argmin(abs(hint[:, 0] - i0))]; h = h if abs(h[0] - i0) < 4 and h[7] > .5 and np.hypot(h[2], h[3]) < .9 else np.zeros(10); tilt = h[2:4]  # flow.py's answer is one more place to look, and its tilt of the snow is good even where its speed is not
    A0, B0 = grain(A, 2.6, 9), grain(B, 2.6, 9); a = A0[p[:, 1], p[:, 0]]; s = np.arange(0, len(d), max(1, len(d) // 5000)); z = np.array([same(a[s], *look(B0, [*(g * T_), g @ tilt * T_], *tilt, s=s), w[s]) for g in GRID]); A1, B1 = grain(A, 1., 5), grain(B, 1., 5); a = A1[p[:, 1], p[:, 0]]; best = None
    order = np.argsort(-z); starts = []
    for j in order:  # the three best separate peaks go on
        if all(np.hypot(*(GRID[j] - u)) > .9 for u in starts): starts.append(GRID[j])
        if len(starts) == 3: break
    starts.append(h[4:6] / T_); off = np.stack(np.meshgrid(np.linspace(-.45, .45, 7), np.linspace(-.45, .45, 7), indexing='ij'), -1).reshape(-1, 2); peak = []
    for g in starts:
        y = [same(a[s], *look(B1, [*((g + o) * T_), (g + o) @ tilt * T_], *tilt, s=s), w[s]) for o in off]; j = int(np.argmax(y)); peak.append((y[j], g + off[j]))
    peak.sort(key=lambda q: -q[0]); c0, g = peak[0]
    def res(x):
        b, ok = look(B1, x[2:] * T_, x[0], x[1], s); return np.r_[np.where(ok, (b - a[s]) * w[s], 1.2), (x[:2] - tilt) / .35 * 8, (x[4] - x[2:4] @ x[:2]) / .6 * 4]
    r = least_squares(res, [*tilt, *g, g @ tilt], loss='soft_l1', max_nfev=12, diff_step=3e-3, x_scale=[.1, .1, .3, .3, .3]).x; c1 = same(a, *look(B1, r[2:] * T_, r[0], r[1]), w)
    if c1 < c0 or np.hypot(*(r[2:4] - g)) > 1.: r = np.r_[tilt, g, g @ tilt]; c1 = max(c0, 1e-3)
    far = [q for q in peak[1:] if np.hypot(*(q[1] - r[2:4])) > .7]; c2 = max([q[0] for q in far] + [0]); rest = same(a, *look(B1, [0, 0, 0]), w)
    return [i0, i1, r[0], r[1], *(r[2:] * T_), 0. if rest > c1 * .5 else float(np.clip((c1 - .06) / .12, 0, 1) * np.clip((c1 / max(c2, .02) - 1.1) / .6, 0, 1)), 0, n, c1, c2, rest]


def part(a):
    t0, t1 = a; prev = None; R = []
    for i, im in f.frames(t0, int(round((t1 - t0) * 29.97 / GAP)) + 1, GAP, gray=True):
        im = im.copy()
        if prev: R.append(pair(*prev, i, im))
        prev = (i, im)
    return R


if __name__ == '__main__':
    key, name, t0, t1, out = sys.argv[1:6]; t0, t1 = float(t0), float(t1); cuts = np.arange(t0, t1, 5.005)
    with Pool(int(sys.argv[6]) if len(sys.argv) > 6 else film.WORKERS, go, (key, name)) as p: r = np.array([q for a in p.map(part, [(c, min(c + 5.005, t1)) for c in cuts], chunksize=1) for q in a])
    r = r[np.argsort(r[:, 0], kind='stable')]; r = r[np.r_[True, np.diff(r[:, 0]) > 2]]; v = r[:, 4:7] / .1001 * 1.65; good = r[:, 7] > .5; v[~good] = np.nan; np.savez(out, r=r, t=r[:, 0] / film.FPS, v=v, good=good); sp = np.linalg.norm(v, axis=1)
    print(len(r), 'steps,', round(good.mean() * 100), '% sure'); step = max(5, (t1 - t0) / 70)
    for a in np.arange(t0, t1, step): m = (r[:, 0] / film.FPS >= a) & (r[:, 0] / film.FPS < a + step); print(f'{a:.0f}: sure {good[m].mean():.2f} speed {np.nanmedian(sp[m]) if (good & m).any() else np.nan:.1f} m/s, overlap best {np.median(r[m, 10]):.2f} second {np.median(r[m, 11]):.2f} at rest {np.median(r[m, 12]):.2f}')
