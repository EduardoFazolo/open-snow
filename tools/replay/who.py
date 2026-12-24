"""Which surveyed pylon is this? python3 who.py key name solve-or-seed.npz "t:x,y t:x,y ..." (pixels of a pylon's foot or axis at 1280x720). Lists the nearest in direction with distance and sideways miss."""
import sys, numpy as np, film, relief
from shade import turn
key, name, src, obs = sys.argv[1:5]; f = film.Film(key, name); S = np.load(src); L = [(l['name'], i, p[0], p[2]) for l in relief.resort['lifts'] for i, p in enumerate(l['pts'])]
for o in obs.split():
    t, p = o.split(':'); t = float(t); x = np.array([np.interp(t, S['t'], S['x'][:, c]) for c in range(6)]); d = (turn(x) * f.picture(round(t * film.FPS / 2) * 2)).apply(film.rays(np.array([float(a) for a in p.split(',')]))); az = np.degrees(np.arctan2(d[0], -d[2])); c = []
    for n, j, X, Z in L:
        dx, dz = X - x[0], Z - x[1]; D = np.hypot(dx, dz); e = (np.degrees(np.arctan2(dx, -dz)) - az + 180) % 360 - 180
        if D < 450 and abs(e) < 20: c.append((abs(e), f'{n} {j} at [{X:.1f}, {Z:.1f}] {e:+.1f} deg, {D:.0f} m away, sideways {np.radians(e) * D:+.0f} m'))
    print(t, p, '|', ' ; '.join(a for _, a in sorted(c)[:4]))
