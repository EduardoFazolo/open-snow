"""Lift, station and ride become one film. python3 join.py key name att.npz lift.npz ride.npz t_off t_on station-flow.npz[,more] out.npz [bent a-b,...]
Between leaving the chair (t_off) and the first solved second of the ride only the measured motion is known: it is laid between the two solved ends, and the gap it leaves is printed.
t_on: the second in which the rider stands on the snow after leaving the chair, a few seconds after t_off (NOT the start of the solved ride: the eye would sink slowly through the station).
bent: times when the rider leans over the board; there the eye is nearer to the snow and the motion scales with it. Also writes <key>flow_all.npz, the motion for the whole film."""
import sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
import film, relief
from attitude import worlds
key, name, attf, liftf, ridef, t_off, t_on, fs, out = sys.argv[1:10]; t_off, t_on = float(t_off), float(t_on); BENT = [tuple(map(float, a.split('-'))) for a in sys.argv[10].split(',')] if len(sys.argv) > 10 else []
A, L, S = np.load(attf), np.load(liftf), np.load(ridef); r = np.concatenate([np.load(p)['rows'] for p in fs.split(',')]); r = r[np.unique(r[:, 0], return_index=True)[1]]; ft = r[:, 0] / film.FPS; v = r[:, 4:7] / .1001 * 1.65; ok = r[:, 7] > .5
F = np.load(film.WORK / f'{key}flow.npz'); k = (ft >= t_off) & (ft < F['t'][0] - .05); T2 = np.r_[ft[k], F['t']]; V2 = np.r_[v[k], F['v']]; G2 = np.r_[ok[k], F['good'] & np.isfinite(F['v']).all(1)]
tall = np.full(len(T2), 1.65)
for a, b in BENT: tall[(T2 > a) & (T2 < b)] = .65  # the board as a ruler
tall = gaussian_filter1d(tall, 5); V2 = np.stack([np.interp(T2, T2[G2], V2[G2, c]) for c in range(3)], 1) * (tall / 1.65)[:, None]; scale = float(S['scale']); T0 = np.arange(0, t_off, .1); V = np.r_[np.zeros((len(T0), 3)), V2]; T = np.r_[T0, T2]; G = np.r_[np.ones(len(T0), bool), G2]
np.savez(film.WORK / f'{key}flow_all.npz', t=T, v=V * scale, good=G)
att = lambda t: np.stack([np.interp(t, A['t'], A['x'][:, c]) for c in range(3)], 1); t = np.arange(0, S['t'][-1] + 1); n = len(t); x = np.zeros((n, 6)); x[:, 3:] = att(t)
rk = np.searchsorted(t, S['t']); x[rk] = S['x']; lk = t <= min(t_off, L['t'][-1]); lt = lambda c: np.interp(t[lk], L['t'], L['x'][:, c]); x[lk, 0], x[lk, 1], x[lk, 2] = lt(0), lt(1), lt(2)
# the solved ride corrects the direction a little; let that correction fade in over the station
j0 = rk[0]; e = S['x'][0, 3:] - att(S['t'][:1])[0]; m = (t > t_off) & (t < t[j0]); x[m, 3:] += e * ((t[m] - t_off) / (t[j0] - t_off))[:, None]
w = worlds(*[np.interp(T2, t, x[:, c]) for c in (3, 4, 5)]).apply(V2) * scale; P = np.r_[[[0, 0, 0]], np.cumsum(w, 0) * .1001]; tt = np.r_[T2, T2[-1] + .1]; at = lambda u: np.stack([np.interp(u, tt, P[:, c]) for c in (0, 2)], -1)
a = x[lk][-1, :2]; b = x[j0, :2]; u0 = t[lk][-1]; gap = (b - a) - (at(t[j0]) - at(u0)); print('leaves the chair at', a.round(1), 'ride begins at', b.round(1), 'measured motion', (at(t[j0]) - at(u0)).round(1), 'gap spread over the station m', gap.round(1))
way = np.r_[0, np.cumsum(np.hypot(w[:, 0], w[:, 2]))]; way = np.interp(t, tt, way); share = (way[m] - np.interp(u0, t, way)) / (way[j0] - np.interp(u0, t, way))  # by distance moved
x[m, :2] = a + at(t[m]) - at(u0) + gap * share[:, None]
# eye height: hanging, then standing, bent while strapping in
ya = relief.ground(*a) + x[lk][-1, 2]; stand = 1.6; h = np.full(n, stand)
for p, q in BENT: h[(t > p) & (t < q)] = stand - .95
h = gaussian_filter1d(h, 1.); g = relief.ground(x[:, 0], x[:, 1]); s = np.clip((t - u0) / max(t_on - u0, 1), 0, 1); s = s * s * (3 - 2 * s); x[m, 2] = (ya * (1 - s) + (g + h) * s)[m] - g[m]
# In the station the chair runs level, seat just over the ramp, while the hill below falls away: the last six seconds glide from the rope down to that height.
g = relief.ground(x[:, 0], x[:, 1]); deck = np.mean(g[(t >= t_on - 1) & (t <= t_on + 1)]); k = (t > t_off - 8) & (t < t_on); y = g + x[:, 2]; y0 = y[t <= t_off - 8][-1]; s = np.clip((t - (t_off - 8)) / 6, 0, 1); s = s * s * (3 - 2 * s); x[k, 2] = (y0 * (1 - s) + (deck + 1.5) * s)[k] - g[k]
np.savez(out, t=t, x=x); print('seconds', n, 'saved', out)
