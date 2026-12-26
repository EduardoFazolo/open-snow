"""Light in real snow, traced: python tools/snowlight/measure.py          (numpy and numba, below 0.5 GB, 6 threads, about a minute)
Snow is a cloud of grains. Light goes on straight for some 5.5 mm before it has forgotten its way (packed snow, 300 kg/m3, grains of 0.3 mm), wanders on, comes out,
crosses the air, enters the next lump. Every path starts at the eye and is followed backwards; at every turn the sun is asked for through whatever snow lies between.
The ground is a height field that repeats. Sun and sky are the game's own numbers (sunColor, ambient: light on a level sheet is sun * height of the sun + sky)."""
import numpy as np, math
from numba import njit, prange, set_num_threads
set_num_threads(6)
FREE = 0.0055   # metres between two turns
LOSS = np.array([1.6e-4, 0.8e-4, 0.5e-4])  # share lost at each turn, red green blue: a flat sheet returns some 0.97 0.98 0.985


@njit(fastmath=True)
def height(h, cell, x, y):
    n = h.shape[0]
    u, v = x / cell, y / cell
    i, j = math.floor(u), math.floor(v)
    a, b = u - i, v - j
    i0, j0, i1, j1 = i % n, j % n, (i + 1) % n, (j + 1) % n
    return (h[j0, i0] * (1 - a) + h[j0, i1] * a) * (1 - b) + (h[j1, i0] * (1 - a) + h[j1, i1] * a) * b


@njit(fastmath=True)
def through(h, cell, top, x, y, z, s, free):
    """Share of the sun that reaches a place, in the snow or over it."""
    deep, t, step = 0.0, 0.0, min(free * 0.35, cell)
    while True:
        px, py, pz = x + s[0] * t, y + s[1] * t, z + s[2] * t
        if pz > top: return math.exp(-deep / free)
        gap = pz - height(h, cell, px, py)
        if gap < 0:
            deep += step
            if deep > 7 * free: return 0.0
            t += step
        else: t += max(step, min(gap * 0.6, 4 * cell))


@njit(fastmath=True)
def path(h, cell, top, x, y, dx, dy, dz, s, free, deepest, out):
    """out[0..2]: sun, out[3..5]: sky, both red green blue, for one path from the eye."""
    z = top + 1e-4
    turns = 0
    inside = False
    while turns < 6000:
        go = -math.log(1 - np.random.random()) * free
        # on to the next turn: air costs nothing
        while True:
            gap = z - height(h, cell, x, y)
            if gap >= 0:
                if z > top and dz > 0:
                    w = 1.0
                    for c in range(3): out[3 + c] += w * math.exp(-turns * LOSS[c])
                    return
                step = max(cell * 0.25, 0.4 * gap)
                x += dx * step; y += dy * step; z += dz * step
            else:
                step = min(cell * 0.5, go)
                x += dx * step; y += dy * step; z += dz * step
                go -= step
                if go <= 1e-9: break
            if z < deepest: return
        if z - height(h, cell, x, y) >= 0: continue
        turns += 1
        lit = through(h, cell, top, x, y, z, s, free)
        if lit > 0:
            for c in range(3): out[c] += lit * 0.25 * math.exp(-turns * LOSS[c]) # pi * sun / (4 pi): a white sheet in the sun gives the sun's own number
        dz = 2 * np.random.random() - 1
        a = 6.2831853 * np.random.random(); r = math.sqrt(1 - dz * dz)
        dx, dy = r * math.cos(a), r * math.sin(a)


@njit(parallel=True, fastmath=True)
def look(h, cell, xs, ys, s, v, free, paths):
    """What an eye in direction v sees at each place (xs, ys on the ground): sun and sky parts."""
    top, out = h.max() + 1e-6, np.zeros((len(xs), 6))
    deepest = h.min() - 0.35
    for i in prange(len(xs)):
        z = height(h, cell, xs[i], ys[i])
        for _ in range(paths):
            t = (top + 1e-4 - z) / v[2]
            path(h, cell, top, xs[i] + v[0] * t, ys[i] + v[1] * t, -v[0], -v[1], -v[2], s, free, deepest, out[i])
        out[i] /= paths
    return out


def unit(az, el): return np.array([math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)])


def lump(size, cell_share=1 / 40, span=6):
    """One lump as the bake makes them: a flattened half ball of `size` across."""
    cell = size * cell_share; n = int(span / cell_share)
    g = (np.arange(n) - n / 2) * cell; x, y = np.meshgrid(g, g); r = size / 2
    d = 1 - (x * x + (y * 1.25) ** 2) / r ** 2
    return np.maximum(d, 0) ** 0.575 * r * 0.8, cell
