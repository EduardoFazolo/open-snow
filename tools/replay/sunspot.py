"""The sun itself, when it is in the picture. python3 sunspot.py key name t0 t1 dt out.npz : t, direction in the camera's record (3), area of the white disc, roundness"""
import sys, numpy as np, cv2, film
from multiprocessing import Pool
def go(k, n): global f; cv2.setNumThreads(1); f = film.Film(k, n)
def one(t):
    try: i, im = next(f.frames(t, 1))
    except StopIteration: return [t] + [0] * 5
    g = cv2.GaussianBlur(im.min(2), (0, 0), 2); m = (g > 247).astype(np.uint8); n, l, s, c = cv2.connectedComponentsWithStats(m)
    if n < 2: return [t] + [0] * 5
    k = 1 + np.argmax(s[1:, 4]); w, h, a = s[k, 2:5]; edge = s[k, 0] < 3 or s[k, 1] < 3 or s[k, 0] + w > 1277 or s[k, 1] + h > 717
    return [t, *f.picture(i).apply(film.rays(c[k])), 0 if edge else a, min(w, h) / max(w, h) * min(a / (w * h * .785), 1)]
if __name__ == '__main__':
    key, name, a, b, d, out = sys.argv[1:7]
    with Pool(film.WORKERS, go, (key, name)) as p: r = np.array(p.map(one, np.arange(float(a), float(b), float(d)), chunksize=8))
    np.savez(out, r=r); g = r[(r[:, 4] > 300) & (r[:, 5] > .7)]; print('sun seen', len(g), 'of', len(r)); print(np.c_[g[::max(1, len(g) // 25), 0], g[::max(1, len(g) // 25), 4:]].round(2))
