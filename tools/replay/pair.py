"""Film and game side by side. python3 pair.py key name prefix out.jpg t,t,t : film left, game right, with plain numbers (never upload unpublished films)."""
import sys, numpy as np, cv2, film
from pathlib import Path
key, name, pre, out, ts = sys.argv[1:6]; f = film.Film(key, name); G = Path(__file__).resolve().parents[2] / 'shots/replay/game'; rows = []
for t in map(float, ts.split(',')):
    a = next(f.frames(t, 1))[1].copy(); b = cv2.imread(str(G / f'{pre}_{t:g}.png')); la, lb = (cv2.cvtColor(q, cv2.COLOR_BGR2LAB).astype(float) for q in (a, b)); m = lambda q, s: np.round(q[s].mean((0, 1)), 0).astype(int)
    for n, s in (('sky', np.s_[20:120, 700:1200]), ('snow', np.s_[480:700, 100:500])): print(f'{t:g} {n:5} film bgr {m(a, s)} game {m(b, s)}  texture {a[s].std((0, 1)).mean():.1f} {b[s].std((0, 1)).mean():.1f}')
    rows.append(np.hstack([a, b]))
cv2.imwrite(out, np.vstack(rows), [1, 90])
