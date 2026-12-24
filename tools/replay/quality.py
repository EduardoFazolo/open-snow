"""How good is it, every 10 s. python3 quality.py key name start-iso final.npz ride.npz held.npz att-held.npz shadow.npz[,more] out.md
Outline error: far outlines and the end of blue sky, in pixels at 1280 wide, next to what chance gives. Shadow or sun error: degrees, from the twin solution whose direction never saw that ten seconds (every other block).
Motion: metres the path and the measured motion over the snow drift apart in ten seconds. Eye: metres over the map's snow. Pylons: median sideways miss in metres."""
import sys, json, datetime as D
import numpy as np
import film, relief
from shade import anti, turn, slope
key, name, start, finalf, ridef, heldf, attf, shf, out = sys.argv[1:10]; f = film.Film(key, name); T0 = D.datetime.fromisoformat(start).replace(tzinfo=D.timezone.utc); S, Q, H, A = (np.load(p) for p in (finalf, ridef, heldf, attf)); snow = slope(key)
helmet = A['helmet']; at = lambda s, t: np.array([np.interp(t, s['t'], s['x'][:, c]) for c in range(s['x'].shape[1])])
sun = np.load(film.WORK / f'{key}sun.npz')['r']; sun = sun[(sun[:, 4] > 300) & (sun[:, 5] > .7)]; sh = np.concatenate([np.load(p)['r'] for p in shf.split(',')]); sh = sh[sh[:, 4] > .3]; E = []
for t, *d in np.r_[sun[:, :4], sh[:, :4]]:
    shadow = (abs(sh[:, 0] - t) < 1e-6).any(); x = at(H, t) if t >= H['t'][0] else np.r_[0, 0, 0, at(A, t)]; w = turn(x).apply(d) * (1 if shadow else -1); a = anti(T0, t)
    if shadow: a = a + (turn(x) * f.head(t * film.FPS)).apply(helmet) * np.clip(-(a @ turn(x).apply(snow(t))), .12, .9) / 1.65; a /= np.linalg.norm(a)
    E.append((t, np.degrees(np.arccos(np.clip(w @ a, -1, 1))), (t // 10) % 2 == 1))
E = np.array(E); marks = json.loads((film.Path(__file__).parent / f'marks_{key}.json').read_text()); P = []
for m in marks['marks']:
    if m.get('sure', 3) > 5: continue
    for t, *p in m['seen']: x = at(S, t); d = (turn(x) * f.picture(round(t * film.FPS / 2) * 2)).apply(film.rays(np.array(p, float))); dx, dz = m['at'][0] - x[0], m['at'][1] - x[1]; e = (np.arctan2(d[0], -d[2]) - np.arctan2(dx, -dz) + np.pi) % (2 * np.pi) - np.pi; P.append((t, abs(e) * np.hypot(dx, dz)))
P = np.array(P); q = Q['q']; qt = Q['t']; move = Q['motion']; md = lambda a: f'{np.median(a):.2f}' if len(a) else '-'; rows = ['| seconds | blue sky edge px | far outlines px (chance) | within 2 px (chance) | sun or shadow, held out, deg | path against motion m | eye over map snow m | pylons m |', '|---|---|---|---|---|---|---|---|']; n = lambda a: a[np.isfinite(a)]
for a in range(0, int(S['t'][-1]) + 1, 10):
    k = (qt >= a) & (qt < a + 10); e = E[(E[:, 0] >= a) & (E[:, 0] < a + 10) & (E[:, 2] > 0), 1]; h = S['x'][(S['t'] >= a) & (S['t'] < a + 10), 2]; p = P[(P[:, 0] >= a) & (P[:, 0] < a + 10), 1]
    rows.append(f"| {a} | {md(n(q[k, 6]))} | {md(n(q[k, 0]))} ({md(n(q[k, 4]))}) | {md(100 * n(q[k, 1]))[:-3] or '-'}% ({md(100 * n(q[k, 5]))[:-3] or '-'}%) | {md(e)} | {f'{move[k].sum():.1f}' if k.any() else '-'} | {np.median(h):.2f} | {md(p)} |")
open(out, 'w').write('\n'.join(rows) + '\n'); u = E[E[:, 2] > 0]; r = u[u[:, 0] > 400, 1]; s = u[u[:, 0] < 400, 1]; print('held-out sun', len(s), 'median deg', np.median(s).round(2), '90%', np.percentile(s, 90).round(2), '| held-out shadow', len(r), 'median', np.median(r).round(2), '90%', np.percentile(r, 90).round(2), '| pylon median m', np.median(P[:, 1]).round(2), '90%', np.percentile(P[:, 1], 90).round(1)); print('\n'.join(rows))
