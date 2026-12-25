"""LOOK at a solution. python3 show.py key name start-iso solve.npz out.jpg t t t ...
Red: the map's skyline. Green: nearer edges. Yellow: surveyed pylons. White rings: marks of marks_<key>.json that carry an altitude, where the map has them; a thin line leads to where they were read in the picture. Magenta cross: where the camera's own shadow must fall (the bump on the helmet's shadow)."""
import sys, json, datetime as D, numpy as np, cv2, film, relief, match
from shade import anti, turn
key, name, start, src, out = sys.argv[1:6]; match.AZ = .2; f = film.Film(key, name); T0 = D.datetime.fromisoformat(start).replace(tzinfo=D.timezone.utc); S = np.load(src); ims = []; mf = film.Path(__file__).parent / f'marks_{key}.json'; MARKS = [m for m in json.loads(mf.read_text())['marks'] if 'y' in m] if mf.exists() else []
for t in map(float, sys.argv[6:]):
    x = np.array([np.interp(t, S['t'], S['x'][:, c]) for c in range(6)]); i, im = next(f.frames(t, 1)); a = im.copy(); e = np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]); r = turn(x) * f.picture(i); P = match.predict(e, r, 64)
    for (u, v), s in zip(P['p'], P['sky']): cv2.circle(a, (int(u), int(v)), 1, (0, 0, 255) if s else (0, 255, 0), -1)
    for l in relief.resort['lifts']:
        for j, u in enumerate(np.array(l['pts'], float)[:, :3]):
            if np.hypot(u[0] - e[0], u[2] - e[2]) > 700: continue
            foot = np.array([u[0], float(relief.ground(u[0], u[2])), u[2]]); top = np.array(l['heads'][j][:3], float) if l.get('heads') else foot + [0, float(l.get('mast', 10)), 0]; L = r.inv().apply(foot + (top - foot) * np.linspace(0, 1, 12)[:, None] - e); q = film.pixels(L)
            if np.isfinite(q).all() and (L[:, 2] > 0).all() and abs(q).max() < 5000: cv2.polylines(a, [q.astype(np.int32)], False, (0, 230, 255), 2)
    for m in MARKS:
        L = r.inv().apply(np.array([m['at'][0], m['y'], m['at'][1]]) - e); q = film.pixels(L)
        if L[2] <= 0 or not np.isfinite(q).all() or abs(q).max() > 3000 or np.hypot(m['at'][0] - e[0], m['at'][1] - e[2]) > 700: continue
        cv2.circle(a, (int(q[0]), int(q[1])), 7, (255, 255, 255), 2)
        for s_, *p in m['seen']:
            if abs(s_ - t) < .3: cv2.line(a, (int(q[0]), int(q[1])), (int(p[0]), int(p[1])), (255, 255, 0), 1)
    q = film.pixels(r.inv().apply(anti(T0, i / film.FPS)))
    if np.isfinite(q).all() and abs(q).max() < 3000: cv2.drawMarker(a, (int(q[0]), int(q[1])), (255, 0, 255), cv2.MARKER_CROSS, 40, 2)
    cv2.putText(a, f'{t:g}', (10, 40), 0, 1.2, (0, 255, 255), 3); ims.append(cv2.resize(a, (960, 540), interpolation=cv2.INTER_AREA))
if len(ims) % 2: ims.append(np.zeros_like(ims[0]))
cv2.imwrite(out, np.vstack([np.hstack(ims[k:k + 2]) for k in range(0, len(ims), 2)]))
