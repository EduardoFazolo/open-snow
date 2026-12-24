"""Does the picture move the same way? python3 motion_check.py film.mp4 game.mp4 : sizes of the differences in how the two pictures flow, in pixels per frame at 1280 wide"""
import sys, numpy as np, cv2
def load(p):
    c = cv2.VideoCapture(p); o = []
    while True:
        k, f = c.read()
        if not k: return o
        o.append(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY))
A, B = load(sys.argv[1]), load(sys.argv[2]); n = min(len(A), len(B)); print(n, 'frames'); r = []
def field(a, b):
    p = cv2.goodFeaturesToTrack(a, 900, .003, 10); q, s, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, winSize=(25, 25), maxLevel=4); z, s2, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, winSize=(25, 25), maxLevel=4); ok = (s[:, 0] > 0) & (s2[:, 0] > 0) & (np.linalg.norm((z - p)[:, 0], axis=1) < .4); p, q = p[ok, 0], q[ok, 0]; g = np.full((4, 6, 2), np.nan)
    for i in range(4):
        for j in range(6):
            m = (p[:, 1] // 180 == i) & (p[:, 0] // 213.4 == j)
            if m.sum() >= 5: g[i, j] = np.median(q[m] - p[m], 0)
    return g
for k in range(0, n - 1, 5): r.append((field(A[k], A[k + 1]), field(B[k], B[k + 1])))
a, b = np.array([x[0] for x in r]), np.array([x[1] for x in r]); d = np.linalg.norm(a - b, axis=-1); s = np.linalg.norm(a, axis=-1)
for i, w in enumerate(('top', 'upper middle', 'lower middle', 'bottom')): print(f'{w:13} film moves {np.nanmedian(s[:, i]):5.2f}  differs by {np.nanmedian(d[:, i]):.2f}, worst tenth {np.nanpercentile(d[:, i], 90):.2f}')
for off in range(-3, 4):
    e = [np.nanmedian(np.linalg.norm(field(A[k], A[k + 1]) - field(B[k + off], B[k + off + 1]), axis=-1)) for k in range(5, n - 6, 13)]; print('shifted', off, 'frames:', np.round(np.nanmean(e), 3))
