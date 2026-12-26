"""How bright are lumps in real snow, and how bright are ours?   python tools/snowlight/measure.py <light.json> <out folder> <clear13 | clear9.5 | misty13 | tile> [millimetres between two turns]
Two numbers a place, over level snow in the sun: the truth (snowtrace.py) and the game's formula (ours.py)."""
import sys, json, time, os
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image
from snowtrace import *
from ours import ours
light = json.load(open(sys.argv[1])); out = sys.argv[2]; LUM = np.array([.26, .6, .14]); t0 = time.time()
view = unit(0, math.pi / 2 - .02)


def frame(L):  # the sun comes from the east (+x) for the single lumps
    s = L['sun']; f = math.hypot(s[0], s[2]); return {**L, 'sun': [f, s[1], 0], 'skyDir': [math.hypot(L['skyDir'][0], L['skyDir'][2]), L['skyDir'][1], 0]}


def truth(h, cell, L, xs, ys, paths, free=FREE):
    s = np.array([L['sun'][0], -L['sun'][2], L['sun'][1]]); o = look(h, cell, xs, ys, s, view, free, paths)
    return o[:, :3] * L['sunColor'] + o[:, 3:] * L['ambient']


def level(L, free=FREE): return truth(np.zeros((32, 32)), .002, L, np.zeros(6), np.zeros(6), 6000, free).mean(0)


stops = lambda v: math.log2(max(v, 1e-6))
what = sys.argv[3]
free = float(sys.argv[4]) / 1000 if len(sys.argv) > 4 else FREE
if what != 'tile':
    L = frame(light[what]); base = level(L, free)
    print(f'\n{what}, {free*1000:.1f} mm   (stops under level snow in the sun; blue over red against that snow)')
    for size in (.03, .10, .30):
        h, cell = lump(size); n = len(h); mid = n // 2; r = size / 2
        gx = np.arange(n) - mid; X, Y = np.meshgrid(gx * cell, gx * cell); band = np.abs(Y) < r * .5
        reach = r * .8 / math.tan(math.asin(L['sun'][1]))
        zones = {'sunny side': band & (X > r * .35) & (X < r * .85), 'shaded side': band & (X < -r * .35) & (X > -r * .85), 'its shadow on the snow': band & (X < -r * 1.15) & (X > -max(r * 1.3, reach * .8))}
        me, soft = ours(h, cell, L), ours(h, cell, L, new={})
        for name, z in zones.items():
            j, i = np.nonzero(z); k = np.random.default_rng(1).choice(len(j), min(200, len(j)), False)
            a = truth(h, cell, L, i[k] * cell, j[k] * cell, 120, free).mean(0) / base; b = me[z].mean(0); c = soft[z].mean(0)
            print(f'{size*100:3.0f} cm  {name:24} truth {stops(a@LUM):+.2f}  older {stops(b@LUM):+.2f}  new {stops(c@LUM):+.2f}   blue: truth {a[2]/a[0]:.2f} older {b[2]/b[0]:.2f} new {c[2]/c[0]:.2f}')
else:
    # a square of the tile the game lays on ridden runs, as deep in the ground as at the edge of a run: tile <mm> <hour> <x> <y> <points>
    hour, x0, y0, N = sys.argv[5], int(sys.argv[6]), int(sys.argv[7]), int(sys.argv[8]); C = .005
    tile = np.asarray(Image.open('public/scan/chop.webp').convert('RGB'))[y0:y0 + N, x0:x0 + N, 2] / 255 * .16 - .012
    e = np.clip(np.minimum(np.arange(N), N - 1 - np.arange(N)) / 20., 0, 1); h = (np.maximum(tile, 0) * e * e[:, None])[::-1].copy()
    L = light[hour]; j, i = np.mgrid[:N, :N]; a = (truth(h, C, L, i.ravel() * C, j.ravel() * C, 20, free) / level(L, free)).reshape(N, N, 3)
    np.savez(out + f'/{hour}_{x0}_{y0}.npz', h=tile[::-1], truth=a)
print(round(time.time() - t0), 's')
