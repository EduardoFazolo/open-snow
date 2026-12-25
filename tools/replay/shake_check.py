"""Does the picture tremble like the film's? Quick part of the picture's motion (what is left after a 0.4 s smoothing), far and near. python3 shake_check.py film.mp4 game.mp4"""
import sys, numpy as np, cv2
from scipy.ndimage import gaussian_filter1d as G
def run(p):
    c = cv2.VideoCapture(p); a = None; o = []
    while True:
        k, f = c.read()
        if not k: break
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        if a is not None:
            q = cv2.goodFeaturesToTrack(a, 700, .004, 12); r, s, _ = cv2.calcOpticalFlowPyrLK(a, g, q, None, winSize=(25, 25), maxLevel=4); s = s[:, 0] > 0; q, r = q[s, 0], r[s, 0]; row = []
            for lo, hi in ((100, 300), (560, 715)): m = (q[:, 1] > lo) & (q[:, 1] < hi); row += list(np.median(r[m] - q[m], 0)) if m.sum() > 8 else [np.nan] * 2
            o.append(row)
        a = g
    o = np.array(o); return np.array([np.interp(np.arange(len(o)), np.nonzero(np.isfinite(v))[0], v[np.isfinite(v)]) for v in o.T]).T
A, B = run(sys.argv[1]), run(sys.argv[2]); n = min(len(A), len(B)); A, B = A[:n], B[:n]
for k, w in enumerate(('far, sideways', 'far, up and down', 'near, sideways', 'near, up and down')): a, b = (v[:, k] - G(v[:, k], 5) for v in (A, B)); print(f'{w:18} trembling px: film {a.std():.2f} game {b.std():.2f}, together {np.corrcoef(a, b)[0, 1]:.2f}')
