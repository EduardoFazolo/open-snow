"""The rider's own shadow as a measurement. The camera sits on the helmet, so the point opposite the sun is the camera's own shadow, whatever the map says.
python3 shade.py key name start-iso guess.npz t0 t1 dt out.npz [reach deg] [workers]
Shaded snow is bluer than sunlit snow whatever its texture: cut the shadow out by colour, then take the end where the head is.
Rows: t, direction in the camera's record (3), quality 0..1, offset from the guess right and up (deg), width near the head (eye heights), contrast."""
import sys, datetime as D
import numpy as np, cv2
from multiprocessing import Pool
from scipy.spatial.transform import Rotation as R
import film
N = 200


def anti(start, t):
    az, el = film.sun(start + D.timedelta(seconds=float(t))); a, e = np.radians(az), np.radians(el); return -np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])


def turn(x): return film.world(x[3]) * R.from_rotvec([np.radians(x[4]), np.radians(x[5]), 0])


def slope(key):
    F = np.load(film.WORK / f'{key}flow.npz'); r, t = F['r'], F['t']; good = F['good']; n = np.c_[r[good, 2], r[good, 3], -np.ones(good.sum())]; n /= np.linalg.norm(n, axis=1)[:, None]; tt = t[good]
    def at(s):  # median snow normal over a second, record's axes (z down)
        m = abs(tt - s) < .6; return np.median(n[m], 0) if m.sum() > 2 else np.array([0, 0, -1.])
    return at


def setup(key, name, start):
    global f, T0, snow; cv2.setNumThreads(1); f = film.Film(key, name); T0 = D.datetime.fromisoformat(start).replace(tzinfo=D.timezone.utc); snow = slope(key)


def find(a, debug=False):
    t, x, reach = a; none = [t, 0, 0, 0, 0, 0, 0, 0, 0]
    try: i, im = next(f.frames(t, 1))
    except StopIteration: return none
    rot = turn(x) * f.picture(i); d0 = anti(T0, t); s = float(np.clip(-(d0 @ turn(x).apply(snow(t))), .12, .9))
    up = np.array([0, 1., 0]) - d0 * d0[1]; up /= np.linalg.norm(up); rt = np.cross(d0, up); r = np.radians(reach); S = max(r + .75 * s, .2); g = np.linspace(-S, S, N); px = g[1] - g[0]
    v = d0 + g[None, :, None] * rt - (g[:, None, None] + .3 * s) * up; p = film.pixels(rot.inv().apply(v.reshape(-1, 3))).reshape(N, N, 2)
    ok = np.isfinite(p).all(-1) & (p[..., 0] > 2) & (p[..., 0] < 1277) & (p[..., 1] > 2) & (p[..., 1] < 717); q = np.nan_to_num(p, nan=-9).astype(np.float32)
    c = cv2.GaussianBlur(im, (0, 0), 1.2).astype(np.float32); c = cv2.remap(c, q[..., 0], q[..., 1], cv2.INTER_LINEAR); b = np.log((c[..., 0] + 4) / (c[..., 2] + 4)); lum = c.mean(-1); snowy = ok & (lum > 45)
    if snowy.mean() < .15: return none
    b = cv2.GaussianBlur(np.where(snowy, b, np.median(b[snowy])).astype(np.float32), (0, 0), 1.5); z = b[snowy]; lo, hi = np.percentile(z, [1, 99.5]); u = np.uint8(np.clip((b - lo) / max(hi - lo, 1e-3) * 255, 0, 255)); th = cv2.threshold(u[snowy], 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[0]
    m = (u > th) & snowy; con = float(np.median(b[m]) - np.median(b[snowy & ~m])) if m.any() and (snowy & ~m).any() else 0
    if con < .05: return none
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)); n, lab, st, _ = cv2.connectedComponentsWithStats(m); best = None; H = s / px  # one eye height in cells
    c0 = N / 2 - .5; row0 = c0 - .3 * s / px
    for k in range(1, n):
        if st[k, 4] < .035 * H * H: continue
        y, xx = np.nonzero(lab == k); top = y.min(); near = y < top + .16 * H; tipx = xx[y < top + max(.03 * H, 1.5)].mean(); tipy = top
        if top < 3: continue  # comes in from outside
        w = [np.ptp(xx[(y >= top + a_ * H) & (y < top + a_ * H + 2)]) / H if ((y >= top + a_ * H) & (y < top + a_ * H + 2)).any() else 0 for a_ in (.06, .14, .3, .5)]
        tall = (y.max() - top) / H; dist = np.hypot(tipx - c0, tipy - row0) * np.degrees(px)
        if dist > reach: continue
        # a head and shoulders: narrow at the top, body-wide below, long
        shape = np.exp(-((w[1] - .17) / .13)**2) * np.exp(-((max(w[2], w[3]) - .33) / .28)**2) * min(tall / .55, 1); val = shape * np.exp(-.5 * (dist / reach)**2)
        if best is None or val > best[0]: best = (val, shape, tipx, tipy, w[1], k)
    if best is None: return none
    _, shape, tx, ty, w, k = best; a_, e_ = (tx - c0) * px, -(ty - row0) * px; d = d0 + a_ * rt + e_ * up; d /= np.linalg.norm(d)
    row = [t, *turn(x).inv().apply(d), shape * min(con / .12, 1), np.degrees(a_), np.degrees(e_), w, con]
    return (row, u, lab == k) if debug else row


if __name__ == '__main__':
    key, name, start, src, t0, t1, dt, out = sys.argv[1:9]; reach = float(sys.argv[9]) if len(sys.argv) > 9 else 5; nw = int(sys.argv[10]) if len(sys.argv) > 10 else film.WORKERS; S = np.load(src); T, X = S['t'], S['x']
    if X.shape[1] == 3: X = np.c_[np.zeros((len(X), 3)), X]  # straight from attitude.py
    with Pool(nw, setup, (key, name, start)) as p: r = np.array(p.map(find, [(t, np.array([np.interp(t, T, X[:, c]) for c in range(6)]), reach) for t in np.arange(float(t0), float(t1), float(dt))], chunksize=4))
    np.savez(out, r=r); np.set_printoptions(precision=2, suppress=True, linewidth=150); g = r[r[:, 4] > .35]; print(len(g), 'of', len(r), 'offset median', np.median(g[:, 5:7], 0), 'spread', np.median(abs(g[:, 5:7] - np.median(g[:, 5:7], 0)), 0), 'over 1 deg', (np.hypot(*(g[:, 5:7] - np.median(g[:, 5:7], 0)).T) > 1).mean())
    if len(r) < 60: print(r[:, [0, 4, 5, 6, 7, 8]])
