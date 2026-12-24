"""Direction from the one edge that cannot be mistaken: blue sky above, mountain below. python3 bluevote.py key name in.npz out.npz [reach deg]"""
import sys, numpy as np, cv2
from multiprocessing import Pool
from scipy.spatial.transform import Rotation as R
import film, relief, match
from sky import border
match.AZ = .15; key, name, src, dst = sys.argv[1:5]; REACH = float(sys.argv[5]) if len(sys.argv) > 5 else 3.
S = np.load(src); T, X = S['t'], S['x'].copy(); f = film.Film(key, name)
W = lambda v: film.world(v[3]) * R.from_rotvec([np.radians(v[4]), np.radians(v[5]), 0])
def colour(t):
    p = film.WORK / f'cache/{key}_{t:.2f}c.jpg'
    if not p.exists(): p.parent.mkdir(exist_ok=True); cv2.imwrite(str(p), next(f.frames(t, 1))[1], [1, 96])
    return cv2.imread(str(p))
def frame(k):
    im = colour(T[k]); q = border(im); i = int(round(T[k] * film.FPS / 2)) * 2; x = X[k]; base = f.picture(i)
    if len(q) < 70: return [0, 0, 0, 0, len(q)]
    P = match.predict(np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]), W(x) * base, 72); s = P['sky'] & (P['dist'] > 900)
    if s.sum() < 60: return [0, 0, 0, 0, len(q)]
    d, p0 = P['dir'][s], P['p'][s]; J = []
    for c in (3, 4, 5): v = x.copy(); v[c] += .3; J.append((film.pixels((W(v) * base).inv().apply(d)) - p0) / .3)
    J = np.nan_to_num(np.array(J)); o = np.argsort(p0[:, 0]); d, p0, J = d[o], p0[o], J[:, o]; c = np.zeros(3); r = REACH; step = r / 7; best = 0
    for tol in (9., 4., 2., 1.2, 1.2):
        a = np.arange(-r, r + 1e-6, step); D = np.stack(np.meshgrid(a, a, a, indexing='ij'), -1).reshape(-1, 3) + c; z = np.empty(len(D))
        for j, u in enumerate(D):
            pp = p0 + np.tensordot(u, J, 1); e = np.interp(q[:, 0], pp[:, 0], pp[:, 1], left=1e4, right=1e4) - q[:, 1]; z[j] = (1 / (1 + (e / tol)**2)).sum()
        z = z / len(q) - .015 * (D[:, 1:]**2).sum(1) / 4 - .004 * D[:, 0]**2; b = z.argmax(); c = D[b]; best = z[b]; r = step * 1.4; step = r / 3
    return [*c, best, len(q)]
if __name__ == '__main__':
    with Pool(7) as p: V = np.array(p.map(frame, range(len(T)), chunksize=6))
    ok = V[:, 3] > .27; x = X.copy(); print('clear votes', ok.mean().round(2))
    for c in range(3):
        y = X[ok, 3 + c] + V[ok, c]; m = np.array([np.median(y[max(0, k - 2):k + 3]) for k in range(len(y))]); x[:, 3 + c] = np.interp(T, T[ok], m)
    np.savez(dst, t=T, x=x, v=V)
