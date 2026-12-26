"""The ground's own light formula (src/terrain-view.js, src/snow/chop.js, src/snow/glow.js, snowBounce in src/snowday.js) in numbers, for ridden ground without other marks."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
W = np.array([.3, .5, .2]); BLUE = np.array([.58, .92, 1.4])
AMOUNT = (.62, .64)  # day.x, tracked snow at 13 h; the rest does not count here


def shade_of(h, cell, s):
    """lumps.w: five looks along the sun."""
    flat = np.hypot(s[0], s[1]); wx, wy, rise = s[0] / flat, s[1] / flat, s[2] / flat
    j, i = np.mgrid[:h.shape[0], :h.shape[1]].astype(float); dark = np.zeros_like(h)
    for k in range(5):
        d = .008 * 2 ** (k * .9)
        o = map_coordinates(h, [j + wy * d / cell, i + wx * d / cell], order=1, mode='wrap')
        dark = np.maximum(dark, ss(0, .004 + .16 * d, o - np.maximum(h, 0) - rise * d))
    return 1 - .42 * dark


def soft(h, cell, s, wide=.0075, much=1.1, wrap=1.5, deep=.85, edge=.006, far=.009, fine=.45):
    """What src/snow/chop.js does with ?light=new: light spreads a centimetre or two in snow, so slopes and shadows are read that wide. `h` may lie below the ground (then nothing is there)."""
    H = gaussian_filter(h, wide / cell, mode='wrap'); own = np.maximum(H, 0)
    gy, gx = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / 2 / cell, (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2 / cell
    shown = ss(-.005, .005, H) * much; gx, gy = gx * shown, gy * shown
    sharp = ss(0, .003, h) * .7 * fine; gx, gy = gx * (1 - fine) + sharp * (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / cell, gy * (1 - fine) + sharp * (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 / cell
    f = np.hypot(s[0], s[1]); wx, wy, rise = s[0] / f, s[1] / f, s[2] / f
    # the side turned away gets what comes through and round: the slope along the sun is made as steep as the game's own rule needs for that light
    c = gx * wx + gy * wy; size = np.sqrt(1 + gx * gx + gy * gy); nl = (rise - c) / size * f; D = lambda v: np.sqrt(v * v + wrap * wrap) * .5 + v * .5
    want = np.where(nl > s[2], nl, D(nl) / D(s[2]) * (s[2] + .067) - .067); c2 = rise - want * size / f
    gx, gy = gx + wx * (c2 - c), gy + wy * (c2 - c)
    j, i = np.mgrid[:h.shape[0], :h.shape[1]].astype(float); dark = np.zeros_like(h)
    for k in range(5):
        d = .010 * 2 ** (k * .9); o = map_coordinates(gaussian_filter(h, 1.2 * 2 ** (k * .3) * .005 / cell, mode='wrap'), [j + wy * d / cell, i + wx * d / cell], order=1, mode='wrap')
        dark = np.maximum(dark, ss(-edge, far, np.maximum(o, 0) - own - rise * d))
    none = ss(-edge, far, -rise * .010)
    return unit(np.dstack([-gx, -gy, np.ones_like(h)])), 1 - deep * np.maximum(dark - none, 0) / (1 - none), 1.


def ours(h, cell, light, groomed=.4, new=None):
    """East, north, up. Returns the light over a level sheet in the sun."""
    s = np.array([light['sun'][0], -light['sun'][2], light['sun'][1]]); sun, amb = np.array(light['sunColor']), np.array(light['ambient'])
    sd = np.array([light['skyDir'][0], -light['skyDir'][2], light['skyDir'][1]]); lean, back = light['lean'], light['glowBack']

    def lit(n, shadow, up=np.array([0, 0, 1.]), blue=0.):
        nl0 = n @ s; less = np.maximum(up @ s - nl0, 0)
        k = mix(.30, .16, ss(.10, .45, up @ s)) * ss(.02, .40, less)
        N = unit(mix(n, up, k[..., None])); nl = N @ s; wrap = np.array([.075, .065, .06])
        diff = np.maximum((nl[..., None] + wrap) / (1 + wrap), 0); u = N[..., 2]
        full = mix(sun, BLUE * (sun @ W), .94) * back * (1.25 - .5 * u)[..., None] + amb * (u * .5 + .5)[..., None] * np.maximum((N @ sd) * lean * 1.5 - .35 * lean + 1, .62)[..., None]
        grey = (full @ np.array([.3, .52, .18]))[..., None] * np.array([.93, 1, 1.1]); sky = mix(grey, full, .60)
        relief = 1 + np.clip((((N - up) @ sd) * (.55 + .6 + ss(.3, 0, shadow) * .5) * (1 - .75 * shadow)), -.3, .3)[..., None] * np.array([1.4, 1, .6])
        bounce = mix(sun, BLUE * (sun @ W), .94) * .1 * (1 - (u * .5 + .5) + .12)[..., None] * (shadow * .8 + .2)[..., None]
        all_ = sun * shadow[..., None] * diff + sky * relief + bounce
        w = (1 - ss(-.04, .42, nl)) * ss(-.04, .16, up @ s) * (.59 + .41 * ss(.08, .66, groomed)) * AMOUNT[0] * .91 * (1 - blue)
        return mix(all_, np.array([1.13, 1.01, .87]) * (all_ @ np.array([.22, .7, .08]))[..., None], w[..., None])

    gy, gx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 / cell, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / cell
    if new is not None:
        n, vis, blue = soft(h, cell, s, *new)
        return lit(n, vis, blue=blue) / lit(np.array([[[0, 0, 1.]]]), np.ones((1, 1)))[0, 0]
    n = unit(np.dstack([-gx * .7, -gy * .7, np.ones_like(h)]))
    return lit(n, shade_of(h, cell, s)) / lit(np.array([[[0, 0, 1.]]]), np.ones((1, 1)))[0, 0]
