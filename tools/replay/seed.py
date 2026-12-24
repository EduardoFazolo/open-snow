"""The first path: the measured motion laid on the map from one known place. python3 seed.py key att.npz second x z out.npz [t0 t1]
Give a second at which you know where the rider is (next to a pylon, leaving a lift). whole.py starts from this; within about 15 m is good enough, 50 m along the slope is NOT."""
import sys, numpy as np, film, relief
from attitude import worlds
key, attf, t, x, z, out = sys.argv[1:7]; t, x, z = float(t), float(x), float(z); A = np.load(attf); F = np.load(film.WORK / f'{key}flow.npz'); g = F['good'] & np.isfinite(F['v']).all(1); ft = F['t']; v = np.stack([np.interp(ft, ft[g], F['v'][g, c]) for c in range(3)], 1)
w = worlds(*[np.interp(ft, A['t'], A['x'][:, c]) for c in range(3)]).apply(v) * .97; P = np.r_[[[0, 0, 0]], np.cumsum(w, 0) * .1001]; tt = np.r_[ft, ft[-1] + .1]; T = np.arange(np.ceil(ft[0]), ft[-1]); at = lambda u: np.stack([np.interp(u, tt, P[:, c]) for c in range(3)], -1); p = at(T) - at(t)
X = np.c_[p[:, 0] + x, p[:, 2] + z, np.full(len(T), 1.6), *[np.interp(T, A['t'], A['x'][:, c]) for c in range(3)]]; np.savez(out, t=T, x=X); g0 = relief.ground(X[:, 0], X[:, 1]); d = p[:, 1] - (g0 - relief.ground(x, z)); print('height along the path, motion minus map (should wander by metres, not tens):')
for k in range(0, len(T), 30): print(int(T[k]), X[k, :2].round(), round(float(d[k]), 1))
