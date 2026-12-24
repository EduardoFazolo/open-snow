"""Is the lens and the 59.45 frame delay right for this film? python3 lagcheck.py key name t t t ... (seconds in which far mountains fill the upper half; needs the film)
Far things must stay still once the camera's turning is taken out. Prints what is left over, in pixels, for other delays and focal lengths: the smallest should stand at 59.45 and 1.000."""
import sys, numpy as np, cv2, film
key, name = sys.argv[1:3]; f = film.Film(key, name); A = []
for t in map(float, sys.argv[3:]):
    p = None
    for i, im in f.frames(t, 13, 3, gray=True):
        if p is not None:
            a = cv2.goodFeaturesToTrack(p[1][:400], 200, .01, 12)
            if a is not None:
                b, s, _ = cv2.calcOpticalFlowPyrLK(p[1], im, a, None, winSize=(21, 21)); c, s2, _ = cv2.calcOpticalFlowPyrLK(im, p[1], b, None, winSize=(21, 21)); k = (s[:, 0] > 0) & (s2[:, 0] > 0) & (np.linalg.norm((c - a)[:, 0], axis=1) < .3); A.append(np.c_[np.full(k.sum(), p[0]), np.full(k.sum(), i), a[k, 0], b[k, 0]])
        p = (i, im)
A = np.concatenate(A); up = f.picture(A[:, 0]).apply(film.rays(A[:, 2:4]))[:, 2] < .03; A = A[up]  # above the level: far
def left(lag, F):
    film.LAG = lag; L = dict(film.LENS, F=film.LENS['F'] * F); d = f.picture(A[:, 0]).apply(film.rays(A[:, 2:4], L)) - f.picture(A[:, 1]).apply(film.rays(A[:, 4:6], L)); return np.median(np.linalg.norm(d, axis=1)) * L['F']
print(len(A), 'points'); print('delay  ', {g: round(float(left(g, 1)), 3) for g in (57.45, 58.45, 58.95, 59.2, 59.45, 59.7, 59.95, 60.45, 61.45)}); print('focal  ', {k: round(float(left(59.45, k)), 3) for k in (.96, .98, .99, 1, 1.01, 1.02, 1.04)})
