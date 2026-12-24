"""Slope of the snow under the board, film against map. python3 slopes.py key solve.npz out.npz : prints places where they differ by more than 3 degrees for at least 2 s. Nothing in the solve uses this, so it is a free test."""
import sys, numpy as np, film, relief
from attitude import worlds
key, src, out = sys.argv[1:4]; F = np.load(film.WORK / f'{key}flow.npz'); S = np.load(src); q, t, g = F['r'], F['t'], F['good']; k = g & (q[:, 7] > .6) & (t < S['t'][-1]) & (t > S['t'][0]); t = t[k]; n = np.c_[q[k, 2], q[k, 3], -np.ones(k.sum())]; n /= np.linalg.norm(n, axis=1)[:, None]
at = lambda c: np.interp(t, S['t'], S['x'][:, c]); w = worlds(at(3), at(4), at(5)).apply(n); x, z = at(0), at(1); s = np.stack([-w[:, 0] / w[:, 1], -w[:, 2] / w[:, 1]], 1)
def fit(px, pz, r=4.):  # the map's slope over the patch of snow the camera looks at (about 4 m around)
    o = np.array([(a, b) for a in (-r, 0, r) for b in (-r, 0, r)]); h = np.stack([relief.ground(px + a, pz + b) for a, b in o], 1); return np.stack([(h * o[:, 0]).sum(1), (h * o[:, 1]).sum(1)], 1) / (o[:, 0]**2).sum()
m = fit(x, z); T = np.arange(np.ceil(S['t'][0]), S['t'][-1], 1.); med = lambda a: np.array([np.median(a[abs(t - u) < 1], 0) if (abs(t - u) < 1).sum() > 5 else [np.nan] * a.shape[1] for u in T]); fs, ms, P = med(s), med(m), med(np.c_[x, z]); d = np.degrees(np.arctan(np.hypot(*(fs - ms).T))); steep = lambda a: np.degrees(np.arctan(np.hypot(*a.T)))
np.savez(out, t=T, film=fs, map=ms, place=P); print('seconds', np.isfinite(d).sum(), 'difference median deg', np.nanmedian(d).round(2), 'within 2 deg', np.nanmean(d < 2).round(2), 'within 3', np.nanmean(d < 3).round(2), '| steepness film minus map median', np.nanmedian(steep(fs) - steep(ms)).round(2))
b = np.nan_to_num(d) > 3; e = np.flatnonzero(np.diff(np.r_[0, b, 0]))
for a, c in zip(e[::2], e[1::2]):
    if c - a >= 2: u = slice(a, c); print(f'{T[a]:.0f}-{T[c - 1]:.0f} s at {np.nanmean(P[u], 0).round()} film {np.nanmedian(steep(fs[u])):.1f} deg, map {np.nanmedian(steep(ms[u])):.1f} deg, tilt between {np.nanmedian(d[u]):.1f}, map rises more towards {np.degrees(np.arctan2(*(np.nanmedian(ms[u] - fs[u], 0) * [1, -1]))) % 360:.0f} deg from north')
