"""How bright the day was, second by second: snow within 40 m in the film against the same patch in the game. python3 daylight.py key name solve.npz prefix t,t,...
Draw the pictures first (shots.mjs). Every other second is kept aside to judge the smooth line laid through the rest. DAY=--write writes `daylight` into weather/<key>.json, KIND=passing the shade of single clouds."""
import os, sys, json, numpy as np, cv2
from pathlib import Path
key, name, src, pre, ts = sys.argv[1:6]; sys.argv = sys.argv[:4] + ['x', ts]; kind = os.environ.get('KIND', 'daylight'); from compare import scene, f, G
W = Path(__file__).parent / f'weather/{key}.json'; day = json.loads(W.read_text()); old = day[0].get(kind) or [[0, 1]]; w = np.array([.21, .72, .07]); rows = []
for t in [float(a) for a in ts.split(',')]:
    p = G / f'{pre}_{t:g}.png'
    if not p.exists(): continue
    m = scene(t)['hit'] < 40
    if m.sum() < 400: continue
    a, b = [(cv2.resize(q, (160, 90), interpolation=cv2.INTER_AREA).astype(float)[m][:, ::-1] / 255)**2.2 for q in (next(f.frames(t, 1))[1], cv2.imread(str(p)))]
    A, B = np.median(a, 0), np.median(b, 0); rows.append((t, np.log((A @ w) / (B @ w)) + np.log(np.interp(t, *np.array(old).T)), min(m.sum(), 3000), A[2] / A[0], B[2] / B[0]))
r = np.array(rows); print('blue over red: film', np.median(r[:, 3]).round(3), 'game', np.median(r[:, 4]).round(3))
def line(q, at, width):
    k = np.exp(-.5 * ((at[:, None] - q[:, 0]) / width)**2) * q[:, 2]
    for _ in range(4): m = (k @ q[:, 1]) / k.sum(1); k = k * (1 / (1 + (np.abs(q[:, 1] - m[:, None]) / .15)**2)) if _ < 3 else k
    return m
a, b = r[::2], r[1::2]
for width in (15, 25, 40, 70, 1e4): print(f'line {width:g} s wide: kept-aside seconds off by {np.exp(np.abs(np.r_[b[:, 1] - line(a, b[:, 0], width), a[:, 1] - line(b, a[:, 0], width)]).mean()) - 1:.3f}')
print('as it was', (np.exp(np.abs(r[:, 1] - np.log(np.interp(r[:, 0], *np.array(old).T))).mean()) - 1).round(3)); print([(int(t), round(float(np.exp(v)), 2)) for t, v in r[:, :2]])
if len(sys.argv) and '--write' in os.environ.get('DAY', ''):
    at = np.arange(r[0, 0], r[-1, 0] + 1, 20.); day[0][kind] = [[float(t), round(float(np.exp(v)), 3)] for t, v in zip(at, line(r, at, 25))]; W.write_text(json.dumps(day)); print('wrote', day[0][kind])
