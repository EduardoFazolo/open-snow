"""The mountain as the game stores it, and the outlines (skyline and nearer ridges) it shows from any point. Same three grids, same Earth curve."""
import json
from pathlib import Path
import numpy as np
import sys; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
B = Path(__file__).resolve().parents[2] / here.M['maps']['at'].strip('/')
_m = json.loads((B / 'terrain.json').read_text())
near = np.asarray(np.memmap(B / 'height_2m.f32', '<f4', 'r', shape=(_m['height'], _m['width'])))
peak = np.asarray(np.memmap(B / 'peak_10m.u16', '<u2', 'r', shape=(4000, 4000)))
far = np.asarray(np.memmap(B / 'far_25m.u16', '<u2', 'r', shape=(4000, 4000)))
resort = json.loads((B / 'resort.json').read_text())


def _w(t):
    s = 1 - t; return (s**3 / 6, (3 * t**3 - 6 * t * t + 4) / 6, (3 * s**3 - 6 * s * s + 4) / 6, t**3 / 6)


def spline(a, u, v):
    i, j = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64); wx, wz = _w(u - i), _w(v - j); h, w = a.shape; o = 0
    for r in range(4):
        for c in range(4): o = o + a[np.clip(j - 1 + r, 0, h - 1), np.clip(i - 1 + c, 0, w - 1)] * (wx[c] * wz[r])
    return o


def flat(a, u, v):
    h, w = a.shape; u = np.clip(u, 0, w - 1.001); v = np.clip(v, 0, h - 1.001); i, j = u.astype(np.int64), v.astype(np.int64); f, g = u - i, v - j
    return (a[j, i] * (1 - f) + a[j, i + 1] * f) * (1 - g) + (a[j + 1, i] * (1 - f) + a[j + 1, i + 1] * f) * g


def ground(x, z, grid=None):
    """Height of the ridden surface, exactly as in src/ground.js."""
    x, z = np.asarray(x, float), np.asarray(z, float); return spline(near if grid is None else grid, (x - here.WEST) / 2 - .5, (z - here.NORTH) / 2 - .5)


def height(x, z):
    out = np.empty(np.shape(x)); m = np.maximum(np.maximum(here.WEST + 10 - x, x - here.WEST - here.W * 2 + 10), np.maximum(here.NORTH + 10 - z, z - here.NORTH - here.H * 2 + 10)); a = m < 0; b = ~a & (np.maximum(abs(x), abs(z)) < 19900); c = ~a & ~b
    out[a] = flat(near, (x[a] - here.WEST) / 2 - .5, (z[a] - here.NORTH) / 2 - .5)
    if b.any(): out[b] = flat(peak, (x[b] + 20000) / 10 - .5, (z[b] + 20000) / 10 - .5) * here.WIDE1 + here.WIDE0
    if c.any(): out[c] = flat(far, (x[c] + 50000) / 25 - .5, (z[c] + 50000) / 25 - .5) * here.FAR1 + here.FAR0
    return out


_t = [1.5]
while _t[-1] < 45000: _t.append(_t[-1] * 1.0045 + .25)
_t = np.array(_t)


def outlines(eye, az, jump=.06):
    """For every compass direction (degrees from grid north) the edges where nearer ground hides farther ground, and the skyline.
    Returns rows: az index, elevation (rad), distance, sky (1) or ridge (0)."""
    a = np.radians(az)[:, None]; X = eye[0] + np.sin(a) * _t; Z = eye[2] - np.cos(a) * _t
    e = (height(X, Z) - eye[1] - _t**2 / 14.8e6) / _t; top = np.maximum.accumulate(e, 1); on = e >= top; n = len(_t); rows = []
    last = np.where(on, np.arange(n), 0); last = np.maximum.accumulate(last, 1)  # nearest visible sample so far
    sky = last[:, -1]; k = np.arange(len(az)); rows.append(np.stack([k, np.arctan(e[k, sky]), _t[sky], np.ones(len(k))], 1))
    prev = last[:, :-1]; new = on[:, 1:] & (_t[1:] / _t[prev] > 1 + jump) & (_t[1:] - _t[prev] > 3)
    i, j = np.nonzero(new); p = prev[i, j]; rows.append(np.stack([i, np.arctan(e[i, p]), _t[p], np.zeros(len(i))], 1)); return np.concatenate(rows)


def directions(rows, az):
    a = np.radians(az[rows[:, 0].astype(int)]); c = np.cos(rows[:, 1]); return np.stack([np.sin(a) * c, np.sin(rows[:, 1]), -np.cos(a) * c], 1)


def lift(name, kind='chair_lift'):
    return max((np.array(l['pts'], float) for l in resort['lifts'] if l['name'] == name and l['kind'] == kind), key=lambda p: len(p))
