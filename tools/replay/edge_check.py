"""Skyline of film and game, frame by frame: python3 edge_check.py film.mp4 game.mp4 [game is ahead by n frames]"""
import sys, numpy as np, cv2, sky
def load(p):
    c = cv2.VideoCapture(p); o = []
    while True:
        k, f = c.read()
        if not k: return o
        o.append(f)
A, B = load(sys.argv[1]), load(sys.argv[2]); off = int(sys.argv[3]) if len(sys.argv) > 3 else 0; M = []; S = []
for k in range(max(off, 0), min(len(A), len(B)) - 1, 3):
    p, q = sky.border(A[k]), sky.border(B[k - off])
    if min(len(p), len(q)) < 40: continue
    d = dict(q); e = np.array([d[x] - y for x, y in p if x in d])
    if len(e) < 30: continue
    e = e[abs(e) < 40]; M.append(np.median(e)); S.append(np.median(abs(e - np.median(e))))
M = np.array(M); print(len(M), 'frames with clear sky; game lower than film by', np.median(M).round(2), 'px, size of error median', np.median(abs(M)).round(2), 'worst tenth', np.percentile(abs(M), 90).round(2), 'left within a frame', np.median(S).round(2), 'jump from frame to frame', np.median(abs(np.diff(M))).round(2))
