"""The one rule for light on snow (src/snowlight/rule.js, its shapes from src/snow/chop.js) in the same numbers as the tracer, and `before`: what the game did until 26 December."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
W = np.array([.3, .5, .2]); BLUE = np.array([.58, .92, 1.4]); UP = np.array([0, 0, 1.])


class Light:
    def __init__(self, L):
        turn = lambda v: np.array([v[0], -v[2], v[1]])  # east, north, up
        self.sun, self.amb, self.s, self.sd = np.array(L['sunColor']), np.array(L['ambient']), turn(L['sun']), turn(L['skyDir'])
        self.lean, self.back = L['lean'], L['glowBack']; self.warm = mix(self.sun, BLUE * (self.sun @ W), .94)

    def sky(self, N, own):
        u = N[..., 2]
        full = self.warm * self.back * (1.25 - .5 * u)[..., None] + self.amb * (u * .5 + .5)[..., None] * np.maximum((N @ self.sd) * self.lean * 1.5 - .35 * self.lean + 1, .62)[..., None]
        grey = (full @ np.array([.3, .52, .18]))[..., None] * np.array([.93, 1, 1.1]); return mix(grey, full, .60 + .40 * own)

    def bounce(self, N, lit): return self.warm * .1 * (1 - (N[..., 2] * .5 + .5) + .12)[..., None] * (lit * .8 + .2)[..., None]


def shapes(h, cell, s, wide=.006, much=.75, edge=.006, far=.009):
    """What chop.js hands to the rule: slope and shadow, read a good centimetre wide. `h` may lie below the ground."""
    H = gaussian_filter(h, wide / cell, mode='wrap'); own = np.maximum(H, 0); shown = ss(-.004, .005, H) * much
    gy, gx = shown * (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / 2 / cell, shown * (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2 / cell
    f = np.hypot(s[0], s[1]); wx, wy, rise = s[0] / f, s[1] / f, s[2] / f; j, i = np.mgrid[:h.shape[0], :h.shape[1]].astype(float); dark = np.zeros_like(h)
    for k in range(5):
        d = .010 * 2 ** (k * .9); o = map_coordinates(gaussian_filter(h, 1.2 * 2 ** (k * .3) * .005 / cell, mode='wrap'), [j + wy * d / cell, i + wx * d / cell], order=1, mode='wrap')
        dark = np.maximum(dark, ss(-edge, far, np.maximum(o, 0) - own - rise * d))
    none = ss(-edge, far, -rise * .010)
    return unit(np.dstack([-gx, -gy, np.ones_like(h)])), np.maximum(dark - none, 0) / (1 - none)


def rule(n, dark, L, wrap=1.5, leak=.12, own=1.):
    """n: slope of the form, dark: 0..1 how much of the sun other snow hides. Light over a level sheet in the sun."""
    level = L.s[2]; nl = n @ L.s; D = lambda v: np.sqrt(v * v + wrap * wrap) + v
    d = np.where(nl > level, nl, D(nl) / D(level) * level); lit = 1 - (1 - leak) * dark; d0 = np.full((1, 1), level); one = np.ones((1, 1)); up = UP[None, None]
    f = lambda d, lit, N, sh: L.sun * (d * lit)[..., None] + L.sky(N, own * sh[..., None]) + L.bounce(N, lit)
    return f(d, lit, n, np.maximum(dark, ss(level, -.2, nl))) / f(d0, one, up, one * 0)


def ours(h, cell, light, new=None):
    L = Light(light)
    return before(h, cell, L) if new is None else rule(*shapes(h, cell, L.s, **{k: v for k, v in new.items() if k in ('wide', 'much', 'edge', 'far')}), L, **{k: v for k, v in new.items() if k in ('wrap', 'leak', 'own')})


def before(h, cell, L):
    f = np.hypot(L.s[0], L.s[1]); wx, wy, rise = L.s[0] / f, L.s[1] / f, L.s[2] / f; j, i = np.mgrid[:h.shape[0], :h.shape[1]].astype(float); dark = np.zeros_like(h); h = np.maximum(h, 0)
    for k in range(5):
        d = .008 * 2 ** (k * .9); dark = np.maximum(dark, ss(0, .004 + .16 * d, map_coordinates(h, [j + wy * d / cell, i + wx * d / cell], order=1, mode='wrap') - h - rise * d))

    def lit(n, shadow):
        level = L.s[2]; less = np.maximum(level - n @ L.s, 0); k = mix(.30, .16, ss(.10, .45, level)) * ss(.02, .40, less)
        N = unit(mix(n, UP, k[..., None])); nl = N @ L.s; wrap = np.array([.075, .065, .06]); diff = np.maximum((nl[..., None] + wrap) / (1 + wrap), 0)
        relief = 1 + np.clip(((N - UP) @ L.sd) * (1.15 + ss(.3, 0, shadow) * .5) * (1 - .75 * shadow), -.3, .3)[..., None] * np.array([1.4, 1, .6])
        a = L.sun * shadow[..., None] * diff + L.sky(N, 0.) * relief + L.bounce(N, shadow)
        w = (1 - ss(-.04, .42, nl)) * ss(-.04, .16, level) * (.59 + .41 * ss(.08, .66, .4)) * .62 * .91
        return mix(a, np.array([1.13, 1.01, .87]) * (a @ np.array([.22, .7, .08]))[..., None], w[..., None])
    gy, gx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 / cell, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / cell
    return lit(unit(np.dstack([-gx * .7, -gy * .7, np.ones_like(h)])), 1 - .42 * dark) / lit(UP[None, None], np.ones((1, 1)))[0, 0]
