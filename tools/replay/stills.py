"""Still frames for solving without the film. python3 stills.py key name t0 t1 [every 0.5]    writes cache/<key>_<second>c.jpg in the work folder (private: never in git, never uploaded)"""
import sys, numpy as np, cv2, film
from concurrent.futures import ThreadPoolExecutor
key, name, a, b = sys.argv[1:5]; dt = float(sys.argv[5]) if len(sys.argv) > 5 else .5; f = film.Film(key, name); (film.WORK / 'cache').mkdir(exist_ok=True)
def one(t):
    p = film.WORK / f'cache/{key}_{t:.2f}c.jpg'
    if p.exists(): return 0
    for _, im in f.frames(t, 1): cv2.imwrite(str(p), im, [1, 95]); return 1
    return 0
with ThreadPoolExecutor(film.WORKERS) as ex: print('saved', sum(ex.map(one, np.arange(float(a), float(b), dt))))
