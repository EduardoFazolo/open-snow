"""How good is it, every 10 s, for a film in flat light (marks_<key>.json with "accelerometer"). python3 quality_flat.py key name start-iso final.npz hold1.npz[,hold2.npz..] sun.npz|none out.md
hold: whole.py run again with HOLD='some pylons', everything else the same. Place error: how far the path moves, in metres, at the seconds in which a left-out pylon was read: the honest number, for there the held-out path rests on its neighbours,
the accelerometer and the outlines alone. Sun: degrees between the sun seen through the cloud (sunspot.py, never used in the solve) and where it must stand. Joined by: share of seconds with a sure motion over the snow, the rest is accelerometer."""
import sys, json, datetime as D
import numpy as np
import film, relief
from shade import anti, turn
key, name, start, finalf, holdf, sunf, out = sys.argv[1:8]; f = film.Film(key, name); T0 = D.datetime.fromisoformat(start).replace(tzinfo=D.timezone.utc); S = np.load(finalf); at = lambda s, t: np.array([np.interp(t, s['t'], s['x'][:, c]) for c in range(6)])
marks = [m for m in json.loads((film.Path(__file__).parent / f'marks_{key}.json').read_text())['marks'] if m.get('sure', 3) <= 5 and 'free' not in m]


def miss(s, m, t, p):
    x = at(s, t); d = (turn(x) * f.picture(round(t * film.FPS / 2) * 2)).apply(film.rays(np.array(p, float))); dx, dz = m['at'][0] - x[0], m['at'][1] - x[1]; L = np.hypot(dx, dz); e = (np.arctan2(d[0], -d[2]) - np.arctan2(dx, -dz) + np.pi) % (2 * np.pi) - np.pi
    return t, e * L, (np.tan(np.arcsin(d[1])) * L + relief.ground(x[0], x[1]) + x[2] - m['y']) if 'y' in m else np.nan, L


used = np.array([miss(S, m, t, p) for m in marks for t, *p in m['seen']]); held, who = [], {}
for p_ in holdf.split(','):
    H = np.load(p_); names = set(H['held'].tolist()); lo, hi = (H['t'][0] + 5) * (H['t'][0] > 0), H['t'][-1] - 5  # a test may cover only a part of the ride
    for m in marks:
        if m['name'] not in names: continue
        for t, *p in m['seen']:
            if not lo <= t <= hi: continue
            r = [*miss(H, m, t, p), float(np.hypot(*(at(H, t) - at(S, t))[:2])), float(abs(at(H, t) - at(S, t))[3])]
            if r[0] not in [q[0] for q in who.get(m['name'].split(' ')[1], [])]: who.setdefault(m['name'].split(' ')[1], []).append(r)
            held.append(r)
held = np.array(held); E = np.zeros((0, 2))
if sunf != 'none':
    r = np.load(sunf)['r']; r = r[(r[:, 4] > 250) & (r[:, 5] > .45) & (r[:, 0] >= S['t'][0]) & (r[:, 0] <= S['t'][-1])]; E = np.array([(t, np.degrees(np.arccos(np.clip(turn(at(S, t)).apply(d) @ -anti(T0, t), -1, 1)))) for t, *d in r[:, :4]])
q, qt, sure = S['q'], S['t'], ~S['blind']; n = lambda a: a[np.isfinite(a)]; md = lambda a, k=2: f'{np.median(n(a)):.{k}f}' if len(n(a)) else '-'
rows = ['| seconds | sky edge px | far outlines px (chance) | sun, never used, deg | place error with the pylon left out, m | pylons used: sideways, height, m | eye over map snow m | joined by |', '|---|---|---|---|---|---|---|---|']
for a in range(0, int(qt[-1]) + 1, 10):
    k = (qt >= a) & (qt < a + 10); c = lambda M: M[(M[:, 0] >= a) & (M[:, 0] < a + 10)] if len(M) else np.zeros((0, 7)); u, h, e = c(used), c(held), c(E); s = sure[k].mean()
    rows.append(f"| {a} | {md(q[k, 6])} | {md(q[k, 0])} ({md(q[k, 4])}) | {md(e[:, 1])} | {md(h[:, 4], 1)} | {md(abs(u[:, 1]), 1)}, {md(abs(u[:, 2]), 1)} | {md(S['x'][k, 2])} | {'accelerometer' if s < .15 else 'snow' if s > .85 else f'accelerometer, snow {s * 100:.0f}%'}{', pylons' if len(u) else ''} |")
open(out, 'w', encoding='utf-8').write('\n'.join(rows) + '\n'); p9 = lambda a: f'median {np.median(n(abs(a))):.2f}, 90% {np.percentile(n(abs(a)), 90):.2f}, worst {n(abs(a)).max():.2f}' if len(n(a)) else '-'
print('used marks', len(used), 'sideways', p9(used[:, 1]), '| height', p9(used[:, 2])); print('LEFT OUT', len(held), 'sideways', p9(held[:, 1]), '| height', p9(held[:, 2]), '| path moved m', p9(held[:, 4]), '| compass moved', p9(held[:, 5]))
for w, r in who.items(): r = np.array(r); print('  left out', w, len(r), 'seconds', int(r[:, 0].min()), int(r[:, 0].max()), 'path moved m', p9(r[:, 4]))
if len(E): print('sun, never used', len(E), p9(E[:, 1]))
print('seconds without a sure motion over the snow', int((~sure).sum()), 'of', len(sure)); print('\n'.join(rows))
