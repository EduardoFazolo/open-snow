"""Plain formula against a learned one, on squares of the lump tile neither has seen: learn.py <light.json> <out>   (numpy only, one thread, under a minute)
Both know the same: heights read a good centimetre wide along the sun, and slopes at four sizes. The network has 24-16-16-3 cells and starts from the formula's own answer (it only corrects it) or from nothing."""
import os, sys, json, glob
for k in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'): os.environ[k] = '4'
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from ours import ours, Light
light, out = json.load(open(sys.argv[1])), sys.argv[2]
C, HELD = .005, ['clear13_1000_820', 'clear9.5_620_300', 'clear11_1000_300']
PLAIN = dict(wide=.0045, much=.7, edge=.008, far=.003, wrap=1.5, leak=.14, own=1.6)  # as in the game
FIT = dict(wide=.0052, much=.68, edge=.0085, far=.002, wrap=3.7, leak=.26, own=0)  # smallest error on the first square, whatever it looks like
lg = lambda a: np.log2(np.maximum(a, .02)); rng = np.random.default_rng(1)


def features(h, L):
    s = L.s; f = np.hypot(s[0], s[1]); w = np.array([s[0], s[1]]) / f; j, i = np.mgrid[:h.shape[0], :h.shape[1]].astype(float); F = [np.full(h.shape, s[2] * 3)]
    for m in (.005, .01, .02, .04):
        g = gaussian_filter(h, m / C); gy, gx = np.gradient(g, C); F += [gx * w[0] + gy * w[1], gy * w[0] - gx * w[1], (g - gaussian_filter(h, 2 * m / C)) / m]
    b = gaussian_filter(h, .9)
    for d in (-.02, -.01, .01, .019, .035, .065, .12): F.append((map_coordinates(gaussian_filter(h, max(.9, abs(d) / C * .15)), [j + w[1] * d / C, i + w[0] * d / C], order=1, mode='nearest') - b - s[2] / f * d) / (abs(d) + .005))
    F += [np.maximum(b, 0) / .02, np.minimum(b, 0) / .02]
    return np.dstack(F)


def few(h, L):
    """Only what the shader reads anyway: one slope, one height, five heights towards the sun."""
    s = L.s; f = np.hypot(s[0], s[1]); w = np.array([s[0], s[1]]) / f; j, i = np.mgrid[:h.shape[0], :h.shape[1]].astype(float); g = gaussian_filter(h, .9); gy, gx = np.gradient(g, C)
    F = [np.full(h.shape, s[2] * 3), gx * w[0] + gy * w[1], gy * w[0] - gx * w[1], np.maximum(g, 0) / .02, np.minimum(g, 0) / .02]
    for k in range(5): d = .010 * 2 ** (k * .9); F.append((map_coordinates(gaussian_filter(h, 1.2 * 2 ** (k * .3)), [j + w[1] * d / C, i + w[0] * d / C], order=1, mode='nearest') - np.maximum(g, 0) - s[2] / f * d) / (d + .005))
    return np.dstack(F)


def load(n):
    z = np.load(f'{out}/{n}.npz'); name = n.split('_')[0] if n != 'tile3.0' else 'clear13'; h, t = z['h'], z['truth']; e = 26  # the last 13 cm have no neighbours to look at
    cut = lambda a: a[e:-e, e:-e].reshape(-1, a.shape[-1]); L = light[name]
    return dict(n=n, x=cut(features(h, Light(L))), few=cut(few(h, Light(L))), y=lg(cut(t)), t=t, plain=lg(cut(ours(h, C, L, new=PLAIN))), fit=lg(cut(ours(h, C, L, new=FIT))), old=lg(cut(ours(h, C, L))))


train = [load(n) for n in ('tile3.0', 'clear9.5_200_0', 'misty13_200_0')]; held = [load(n) for n in HELD]
Y = np.vstack([d['y'] for d in train]); P = np.vstack([d['plain'] for d in train])


def net(base, key='x', cells=(24, 16, 16), steps=6000, B=2048):
    X = np.vstack([d[key] for d in train]); mu, sd = X.mean(0), X.std(0) + 1e-6; sizes = [X.shape[1], *cells, 3]; K = len(cells) + 1; W = [rng.normal(0, np.sqrt(2 / a), (a, b)) for a, b in zip(sizes, sizes[1:])]; W[-1] *= .1; b = [np.zeros(k) for k in sizes[1:]]; par = W + b; m = [0 * p for p in par]; v = [0 * p for p in par]; D = Y - P if base else Y; x = (X - mu) / sd
    def go(q):
        a = [q]
        for k in range(K): q = q @ W[k] + b[k]; q = np.maximum(q, .1 * q) if k < K - 1 else q; a.append(q)
        return a
    for s in range(1, steps + 1):
        i = rng.integers(0, len(x), B); a = go(x[i]); g = 2 * (a[-1] - D[i]) / B; G = [None] * 2 * K; lr = 3e-3 * .5 * (1 + np.cos(np.pi * s / steps)) + 1e-5
        for k in range(K - 1, -1, -1): G[k] = a[k].T @ g; G[k + K] = g.sum(0); g = g @ W[k].T; g = g * np.where(a[k] > 0, 1, .1) if k else g
        for k in range(2 * K): m[k] = .9 * m[k] + .1 * G[k]; v[k] = .999 * v[k] + .001 * G[k] ** 2; par[k] -= lr * m[k] / (1 - .9 ** s) / (np.sqrt(v[k] / (1 - .999 ** s)) + 1e-8)
    return lambda d: go((d[key] - mu) / sd)[-1] + (d['plain'] if base else 0)


def curves():
    """The plain formula with a straight line laid through its answer for each colour and for low sun: six numbers a colour."""
    f = lambda d: np.dstack([np.ones(len(d['plain'])), d['plain'] @ [.3, .5, .2], np.maximum(d['plain'] @ [.3, .5, .2], 0), d['few'][:, 0], d['few'][:, 0] * (d['plain'] @ [.3, .5, .2])])[0]
    A = np.linalg.lstsq(np.vstack([f(d) for d in train]), Y, rcond=None)[0]; return lambda d: f(d) @ A


e = lambda a, b: np.sqrt(np.mean((a - b) ** 2)); ways = {'full net': net(False), 'net, few reads': net(False, 'few'), 'small net, few reads': net(False, 'few', (8, 8)), 'formula + lines': curves()}
print(f"{'square':18} noise  before  plain  fitted  " + '  '.join(ways) + '   (stops; in brackets without the noise of the truth)')
for d in held:
    t = d['t']; s = t.shape[0] - 52; img = d['y'].reshape(s, s, 3); k = (img[1:-1, 1:-1] * 4 - img[:-2, 1:-1] - img[2:, 1:-1] - img[1:-1, :-2] - img[1:-1, 2:]) / np.sqrt(20); noise = np.median(np.abs(k)) * 1.48
    v = [e(d[q], d['y']) for q in ('old', 'plain', 'fit')] + [e(f(d), d['y']) for f in ways.values()]
    clean = lambda q: np.sqrt(max(q * q - noise * noise, 0)); print(f"{d['n']:18} {noise:.2f}   " + '   '.join(f'{q:.2f} ({clean(q):.2f})' for q in v))
