"""Bend a film's cloud numbers until the game's sky looks like the film's, direction by direction. python3 fit_sky.py key name solve.npz port id rounds t,t,...
Each round draws the game at those seconds, compares every 15 degrees of compass and 10 heights with the film (how blue, how bright), and corrects cover and light there.
With a last number `at` it bends the sky of that second (see Weather.pass) instead of the main one.
A day marked `closed` keeps its cover as it is: only the light is fitted.
Fitted on these seconds only: judge it on others."""
import sys, json, subprocess, numpy as np, cv2, film
from pathlib import Path
key, name, src, port, id, rounds, ts = sys.argv[1:8]; at = float(sys.argv[8]) if len(sys.argv) > 8 else None; sys.argv = sys.argv[:4] + ['x', ts]; from compare import scene, f, G
root = Path(__file__).resolve().parents[2]; W = Path(__file__).parent / f'weather/{key}.json'; day = json.loads(W.read_text()); one = day[0] if at is None else next((d for d in day if d.get('at') == at), None) or dict(at=at, clouds=json.loads(json.dumps(day[0]['clouds']))); C = one['clouds']; EL = np.array(C['heights'], float); NA = 24; T_ = [float(t) for t in ts.split(',')]; lin = lambda im: (cv2.resize(im, (160, 90), interpolation=cv2.INTER_AREA).astype(float)[..., ::-1] / 255)**2.2
edge = np.r_[1.5, np.sqrt(EL[1:] * EL[:-1]), 89]; cells = []
for t in T_: o = scene(t); sky = cv2.erode(np.isinf(o['hit']).astype(np.uint8), np.ones((3, 3))) > 0; cells.append(np.where(sky & (o['el'] > 1.5), np.clip(np.searchsorted(edge, o['el']) - 1, 0, len(EL) - 1) * NA + (o['az'] // 15).astype(int), -1))
def table(pics):
    s = np.zeros((len(EL) * NA, 3)); n = np.zeros(len(EL) * NA)
    for p, c in zip(pics, cells): k = c >= 0; q = lin(p); np.add.at(s, c[k], q[k]); np.add.at(n, c[k], 1)
    return s / np.maximum(n, 1)[:, None], n
F, n = table([next(f.frames(t, 1))[1] for t in T_]); ok = n > 40; blue = lambda a: (a[:, 2] - a[:, 0]) / np.maximum(a[:, 2], 1e-3); lum = lambda a: a @ [.21, .72, .07]
cover, light = np.array(C['cover']).ravel(), np.array(C['light']).ravel(); best = None
for r in range(int(rounds) + 1):
    c = dict(C, cover=np.round(cover.reshape(-1, NA), 3).tolist(), light=np.round(light.reshape(-1, NA), 3).tolist()); (root / 'shots/replay/fit.json').write_text(json.dumps({'f': {'clouds': c}}))
    subprocess.run(['bash', 'tools/turn.sh', 'node', 'tools/replay/shots.mjs', port, id, 'fit', ts, 'shots/replay/fit.json'], cwd=root, check=True); A, _ = table([cv2.imread(str(G / f'fit-f_{t:g}.png')) for t in T_])
    e = np.abs(A[ok]**(1 / 2.2) - F[ok]**(1 / 2.2)).mean() * 255; print('round', r, 'sky off by', e.round(1), 'of 255 over', int(ok.sum()), 'directions', flush=True)
    if best is None or e < best[0]: best = (e, c)
    if r == int(rounds): break
    d = np.where(ok, blue(A) - blue(F), 0); q = np.where(ok, lum(F) / np.maximum(lum(A), 1e-3), 1); cover = cover if one.get('closed', day[0].get('closed')) else np.clip(cover + .75 * d, 0, 1); light = np.clip(light * np.clip(q, .5, 2)**(1.1 * np.clip(cover * 1.6, 0, 1)), .01, 1.4)
one['clouds'] = best[1]; day += [] if any(d is one for d in day) else [one]; W.write_text(json.dumps(day)); print('kept', best[0].round(1))
