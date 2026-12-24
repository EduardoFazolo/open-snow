"""Where a thing in the film stands. python3 where.py key name solve.npz "t:x,y t:x,y ..." (its foot, pixels at 1280x720) [top y pixels: t:x,y>x2,y2 gives its height too]"""
import sys, numpy as np, film, relief
from scipy.spatial.transform import Rotation as R
key, name, src, obs = sys.argv[1:5]; f = film.Film(key, name); S = np.load(src); T, X = S['t'], S['x']
def eye(t):
    x = np.array([np.interp(t, T, X[:, c]) for c in range(6)]); return np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]), film.world(x[3]) * R.from_rotvec([np.radians(x[4]), np.radians(x[5]), 0]) * f.picture(t * film.FPS)
for o in obs.split():
    t, p = o.split(':'); t = float(t); q = [np.array([*map(float, a.split(','))]) for a in p.split('>')]; e, r = eye(t); d = r.apply(film.rays(q[0])); s = np.arange(1, 1500, .25); P = e + d * s[:, None]; under = P[:, 1] < relief.ground(P[:, 0], P[:, 2])
    k = under.argmax() if under.any() else None
    if k is None: print(t, 'never meets the ground'); continue
    h = ''
    if len(q) > 1: u = r.apply(film.rays(q[1])); D = np.hypot(*(P[k] - e)[[0, 2]]); h = f'height {D * (u[1] / np.hypot(u[0], u[2]) - d[1] / np.hypot(d[0], d[2])):.1f}'
    print(f'{t:.1f} foot at x {P[k][0]:.1f} z {P[k][2]:.1f}, {s[k]:.0f} m away', h)
def cross(obs):
    """Bearings only: where sight lines from several moments meet. Returns x, z, miss distances."""
    A = []; b = []; L = []
    for t, x, y in obs: e, r = eye(t); d = r.apply(film.rays(np.array([x, y], float))); u = d[[0, 2]] / np.hypot(d[0], d[2]); n = np.array([-u[1], u[0]]); A.append(n); b.append(n @ e[[0, 2]]); L.append((e, u, d))
    p = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)[0]; return p, np.array(A) @ p - b, [(float((p - e[[0, 2]]) @ u), float(e[1] + ((p - e[[0, 2]]) @ u) * d[1] / np.hypot(d[0], d[2]))) for e, u, d in L]
if len(sys.argv) > 5:
    o = [tuple(float(v) for v in a.replace(':', ',').split(',')) for a in sys.argv[5].split()]; p, m, L = cross(o); print('meets at', p.round(1), 'ground', relief.ground(*p).round(1), 'miss m', m.round(1), 'distance and height there', [(round(a), round(h, 1)) for a, h in L])
