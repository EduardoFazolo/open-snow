"""The chairlift: a camera on a rope. python3 lift.py key name att.npz out.npz t0 t1 [hold every n-th sighting]
Unknown: how far along the rope at every second (nearly steady speed), how far left of the line and how high the eye hangs at every pylon. Known: the pylons, the direction from attitude.py.
The feet of the pylons (marks_<key>.json) give bearing and depth below the eye."""
import sys, json
import numpy as np
from scipy.optimize import least_squares
import film, relief
from shade import turn


def main():
    key, name, attf, out, t0, t1 = sys.argv[1:7]; hold = int(sys.argv[7]) if len(sys.argv) > 7 else 0; f = film.Film(key, name); M = json.loads((film.Path(__file__).parent / f'marks_{key}.json').read_text())['lift']; P = relief.lift(M['name'])[:, [0, 2]]; n = len(P); g = relief.ground(P[:, 0], P[:, 1]); A = np.load(attf); T = np.arange(float(t0), float(t1))
    cum = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; ob = np.array(M['feet'], float); used = np.ones(len(ob), bool)
    if hold: used[hold - 1::hold] = False
    att = np.stack([np.interp(ob[:, 1], A['t'], A['x'][:, c]) for c in range(3)], 1); D = np.array([(turn(np.r_[0, 0, 0, a]) * f.picture(t * film.FPS)).apply(film.rays(o[2:4])) for a, t, o in zip(att, ob[:, 1], ob)]); az = np.arctan2(D[:, 0], -D[:, 2]); el = np.arcsin(D[:, 1]); foot = ob[:, 0].astype(int); N = len(T)
    def place(s, side, H):
        i = np.clip(np.searchsorted(cum, s, 'right') - 1, 0, n - 2); L = cum[i + 1] - cum[i]; u = (s - cum[i]) / L; d = (P[i + 1] - P[i]) / L[:, None]; p = P[i] + d * (s - cum[i])[:, None] + side * np.stack([d[:, 1], -d[:, 0]], 1)  # left of travel
        y = (g[i] + H[i]) * (1 - u) + (g[i + 1] + H[i + 1]) * u - 4 * .018 * L * u * (1 - u); return p, y
    def parts(x): return x[:N], x[N], x[N + 1:N + 1 + n]
    along = np.gradient(P, axis=0); along /= np.hypot(*along.T)[:, None]  # every pylon may stand a little off its survey point along the line
    def miss(x):
        s, side, H = parts(x); p, y = place(np.interp(ob[:, 1], T, s), side, H); v = P[foot] + along[foot] * x[N + 1 + n:][foot][:, None] - p; r = np.hypot(*v.T); a = (np.degrees(np.arctan2(v[:, 0], -v[:, 1]) - az) + 180) % 360 - 180; return np.stack([a, np.degrees(np.arctan2(g[foot] - y, r) - el)], 1), r
    def res(x):
        s, side, H = parts(x); e, r = miss(x); k = used; w = 1 / np.stack([np.hypot(.4, np.degrees(.6 / r)), np.hypot(.6, np.degrees(.25 / r))], 1); q = (e * w)[k]; q = q / np.sqrt(1 + (q / 4)**2); return np.r_[q.ravel(), np.diff(s, 2) / .03, (np.diff(s) - 4.2) / 1.5 * .2, (side - 2.5) / 1, (H - 8) / 4, np.diff(H) / 2, x[N + 1 + n:] / 2]
    p0 = np.array([[2, 7], [7, 127], [14, 309]]); x = np.r_[np.interp(T, p0[:, 1], cum[p0[:, 0]]) + np.where(T < 7, (T - 7) * 4, 0) + np.where(T > 309, (T - 309) * 4, 0), 2.5, np.full(n, 8.), np.zeros(n)]
    s_ = least_squares(res, x, x_scale='jac', max_nfev=60); x = s_.x; s, side, H = parts(x); e, r = miss(x); p, y = place(s, side, H); X = np.c_[p, y - relief.ground(p[:, 0], p[:, 1]), [np.interp(T, A['t'], A['x'][:, c]) for c in range(3)][0], *[np.interp(T, A['t'], A['x'][:, c]) for c in (1, 2)]]
    np.savez(out, t=T, x=X, s=s, side=side, H=H); v = np.diff(s); print('speed m/s', v.mean().round(2), 'range', v.min().round(2), v.max().round(2), '| left of the line', side.round(2), '| eye over the pylon feet', H.round(1), '| pylons off the survey along the line m', x[N + 1 + n:].round(1))
    for nm, k in (('used', used), ('HELD OUT', ~used)):
        if k.any(): print(nm, k.sum(), 'sideways miss m median', np.median(abs(np.radians(e[k, 0]) * r[k])).round(2), 'max', abs(np.radians(e[k, 0]) * r[k]).max().round(2), '| up-down deg median', np.median(abs(e[k, 1])).round(2), 'max', abs(e[k, 1]).max().round(2))
    print(np.c_[ob[:, :2], r, e].round(1).tolist())


if __name__ == '__main__': main()
