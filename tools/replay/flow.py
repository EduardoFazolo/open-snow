"""How the snow moves past the lens: python3 flow.py key name t0 t1 out.npz
Every 0.1 s: velocity over eye height (1/s, record's frame), the snow's own tilt, and how well a flat patch of snow explains the motion."""
import sys, numpy as np, cv2
from scipy.optimize import least_squares
import film
key, name, t0, t1, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
f = film.Film(key, name); cv2.setNumThreads(1); GAP = 3; rows = []; obs = []
mask = np.zeros((720, 1280), np.uint8); mask[4:716, 4:1276] = 255
prev = None; last = np.array([0, 0, -1., 0, 0, 0])  # normal (down positive z: up is -z), T/h


def predict(d1, x):
    n = x[:3] / np.linalg.norm(x[:3]); s = d1 @ n; return d1 / np.maximum(s, 1e-3)[:, None] * -1 - x[3:] if False else d1 / np.where(s < -.01, -s, np.nan)[:, None] - x[3:]


for i, im in f.frames(t0, int((t1 - t0) * 29.97 / GAP), GAP, gray=True):
    im = im.copy()
    if prev is not None:
        i0, a = prev; Ra, Rb = f.picture(i0), f.picture(i); c = cv2.goodFeaturesToTrack(a, 420, .003, 16, mask=mask)
        if c is not None and len(c) > 20:
            p = c[:, 0].astype(float); d1 = Ra.apply(film.rays(p)); X = predict(d1, last); far = np.isnan(X[:, 0]); X[far] = d1[far]; g = film.pixels(Rb.inv().apply(X)); bad = ~np.isfinite(g).all(1); g[bad] = p[bad]
            q, st, _ = cv2.calcOpticalFlowPyrLK(a, im, c, g[:, None].astype(np.float32), winSize=(23, 23), maxLevel=3, flags=cv2.OPTFLOW_USE_INITIAL_FLOW); b, s2, _ = cv2.calcOpticalFlowPyrLK(im, a, q, c.copy(), winSize=(23, 23), maxLevel=3, flags=cv2.OPTFLOW_USE_INITIAL_FLOW)
            ok = (st[:, 0] > 0) & (s2[:, 0] > 0) & (np.linalg.norm((b - c)[:, 0], axis=1) < .5); p, q = p[ok], q[ok, 0].astype(float); d1 = Ra.apply(film.rays(p))
            use = d1[:, 2] > .05  # looks down: snow
            Rbi = Rb.inv()

            def res(v, sel):
                n = np.array([v[0], v[1], -1]); n /= np.linalg.norm(n); s = -(d1[sel] @ n); X = d1[sel] / np.maximum(s, .02)[:, None] - v[2:]; r = film.pixels(Rbi.apply(X)) - q[sel]; return np.nan_to_num(np.clip(r, -60, 60), nan=60).ravel()
            best = None
            if use.sum() > 25:
                for st0 in (np.r_[-last[0] / last[2], -last[1] / last[2], last[3:]], np.zeros(5)):
                    s = least_squares(res, st0, args=(use,), loss='cauchy', f_scale=1.0, x_scale=[.2, .2, .3, .3, .3], max_nfev=25)
                    if best is None or s.cost < best.cost: best = s
                    if best.cost / use.sum() < 1.2: break
                v = best.x; e = np.linalg.norm(best.fun.reshape(-1, 2), axis=1); inl = e < 2
                rows.append([i0, i, *v, inl.mean(), np.median(e), use.sum()]); n = np.array([v[0], v[1], -1]); last = np.r_[n / np.linalg.norm(n), v[2:]] if inl.mean() > .35 else last
            else: rows.append([i0, i, 0, 0, 0, 0, 0, 0, 99, use.sum()])
            k = np.random.default_rng(i).permutation(len(p))[:200]; obs.append(np.c_[np.full(len(k), i0), np.full(len(k), i), p[k], q[k]])
    prev = (i, im)
np.savez(out, rows=np.array(rows), obs=np.concatenate(obs).astype(np.float32)); r = np.array(rows); print(t0, len(r), 'inliers', np.median(r[:, 7]).round(2), 'err', np.median(r[:, 8]).round(2), 'speed/h', np.median(np.linalg.norm(r[:, 4:7], axis=1) / .1001).round(2), flush=True)
