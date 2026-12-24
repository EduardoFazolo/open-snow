"""Winter on the surveyed ground. The survey is the bare summer mountain; this lays the season's snow on it without
blurring its shape, then does what the groomers do: finds the shelf each run follows and builds it out with snow into a
wide, nearly level platform with a firm outer bank."""
import json
import numpy as np
from scipy import ndimage as nd
HALF = dict(novice=13, easy=13, intermediate=14, advanced=12, expert=10); U = np.arange(-36, 37); DEEP = 4.0  # how much snow a groomer will push out over the edge; judged from the reference film

def lay(ground, slope):
    """A metre of settled snow. Wind fills small hollows and thins the crests, by a bounded amount: shape survives."""
    hold = np.clip((56 - slope) / 18, 0, 1); near = nd.gaussian_filter(ground, 1.5) - ground; wide = nd.gaussian_filter(ground, 7.0) - ground
    return ground + hold * (1.05 + np.clip(0.55 * near, -0.35, 0.8) + np.clip(0.22 * wide, -0.5, 1.3))

def sections(pts, step, smooth):
    p = np.asarray(pts, float); keep = np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .05]; p = p[keep]
    if len(p) < 2: return None
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    if L[-1] < 12: return None
    s = np.linspace(0, L[-1], max(int(L[-1] / step), 4) + 1); q = np.stack([np.interp(s, L, p[:, i]) for i in (0, 1)], 1); e = q[[0, -1]].copy(); q = nd.gaussian_filter1d(q, smooth / step, axis=0, mode="nearest"); q[[0, -1]] = e
    d = np.gradient(q, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; return q, np.stack([-d[:, 1], d[:, 0]], 1)

def snap(sample, pts, reach):
    """Map lines wander off the real track by 10 m or more. Slide each section sideways to the most level shelf nearby, smoothly."""
    a = sections(pts, 4, 6)
    if a is None or len(a[0]) < 6: return pts, 0
    q, n = a; o = np.arange(-reach, reach + 1); u = np.arange(-reach - 4, reach + 5); g = sample(q[:, None] + n[:, None] * u[None, :, None]); g = nd.gaussian_filter1d(g, 1.5, axis=0)
    k = np.arange(-4, 5); tilt = np.abs(sum(g[:, 4 + i:4 + i + len(o)] * i for i in k) / (k * k).sum()); cost = np.minimum(tilt, .5) ** 2 * 14 + (o / 14.0) ** 2 * .22
    jump = (o[:, None] - o[None]) ** 2 * .045; best = cost[0].copy(); back = np.zeros((len(q), len(o)), int)
    for i in range(1, len(q)): t = best[None] + jump; back[i] = t.argmin(1); best = t[np.arange(len(o)), back[i]] + cost[i]
    j = [int(best.argmin())]
    for i in range(len(q) - 1, 0, -1): j.append(back[i][j[-1]])
    off = nd.gaussian_filter1d(o[np.array(j[::-1])].astype(float), 2.0, mode="nearest"); out = q + n * off[:, None]; return out.round(1).tolist(), float(np.abs(off).mean())

def trace(slope, pts, west, north, step=2, reach=84, bite=4.0, pull=.3):
    """Map lines cut corners. A groomed track is a shelf: gentle ground through steep. Walk the easiest way down along the map line,
    between points where the line and the ground agree, and let the ground decide where the track really goes, hairpins included."""
    from skimage.graph import MCP_Geometric
    a = sections(pts, 2, 4)
    if a is None or len(a[0]) < 30: return pts
    q = a[0]; lo = np.floor((q.min(0) - 60 - [west, north]) / step).astype(int).clip(0); hi = np.ceil((q.max(0) + 60 - [west, north]) / step).astype(int); S = slope[lo[1]:hi[1], lo[0]:hi[0]]; H, W = S.shape
    ij = ((q - [west, north]) / step - lo).astype(int)[:, ::-1].clip(0, [H - 1, W - 1]); line = np.ones((H, W), bool); line[ij[:, 0], ij[:, 1]] = False; d = nd.distance_transform_edt(line) * step
    cost = 1 + np.minimum((np.maximum(S - 8, 0) / bite) ** 2, 18) + pull * np.minimum(d / 25, 2.4); cost[d > reach] = -1
    # anchors: roughly every 260 m, where the map line itself runs over the easiest ground
    c = nd.gaussian_filter1d(cost[ij[:, 0], ij[:, 1]], 4); marks = [0]; n = max(int(round(len(q) * 2 / 260)), 1)
    for k in range(1, n): m = int(len(q) * k / n); w = range(max(m - 30, marks[-1] + 25), min(m + 31, len(q) - 25)); marks += [min(w, key=lambda i: c[i])] if len(w) else []
    marks.append(len(q) - 1); way = []
    def settle(i): y, x = ij[i]; y0, x0 = max(y - 5, 0), max(x - 5, 0); b = cost[y0:y + 6, x0:x + 6].copy(); b[b < 0] = 1e9; r = np.unravel_index(b.argmin(), b.shape); return (y0 + r[0], x0 + r[1])
    spots = [settle(i) if 0 < i < len(q) - 1 else tuple(ij[i]) for i in marks]
    for (i, j), s, e in zip(zip(marks, marks[1:]), spots, spots[1:]):
        m = MCP_Geometric(cost); m.find_costs([s], [e]); path = np.array(m.traceback(e))[:, ::-1]; world = (path + lo + .5) * step + [west, north]; long = np.hypot(*np.diff(world, axis=0).T).sum()
        way += (world if long > .8 * (j - i) * 2 else q[i:j]).tolist()  # never shortcut a bend the map does know
    p = np.array(way); p = p[np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .5]]; b = sections(p, 4, 7)
    # Leave the map only on strong evidence. Graded on 140 runs against IGN's surveyed dirt tracks: 23 closer, 6 further off.
    def hard(w): return np.mean(np.minimum((np.maximum(nd.map_coordinates(S, [((w[:, 1] - north) / step - lo[1]) - .5, ((w[:, 0] - west) / step - lo[0]) - .5], order=1, mode="nearest") - 8, 0) / bite) ** 2, 18))
    return b[0].round(1).tolist() if b and hard(q) > 1.5 and hard(b[0]) * 1.5 < hard(q) else pts

def skied(deck, slope, canopy, step=2):
    """Nobody stays on a 26 m strip. All gentle open ground beside a run gets ridden, thinning out with distance."""
    free = (nd.gaussian_filter(slope, 2) < 22) & (canopy < 2); near = deck > .5; out = deck.copy()
    for reach, much in ((14, 1.0), (14, .85), (14, .6), (12, .35)): near = nd.binary_dilation(near, np.ones((3, 3), bool) if reach == 12 else None, iterations=reach, mask=free | near); out = np.maximum(out, near * much)
    return nd.gaussian_filter(out, 2.5)

def groom(ground, off, runs, west, north, step=2, slope=None):
    H, W = ground.shape; N = H * W; num = np.zeros(N); den = np.zeros(N); flat = np.zeros(N); lines = {}; moved = []
    # Samples fall anywhere inside a 2 m cell. Each is measured against the snow at its own spot: averaging plain heights put a comb of 40 cm steps on every steep bank.
    def sample(p, of=ground): return nd.map_coordinates(of, [(p[..., 1] - north) / step - .5, (p[..., 0] - west) / step - .5], order=1, mode="nearest").astype(float)
    for r in runs:
        pts, m = snap(sample, r["pts"] if r["traced"] else trace(slope, r["pts"], west, north), 5) if r["kind"] == "downhill" else (r["pts"], 0); moved.append(m); lines[r["id"]] = pts; a = sections(pts, 1, 5)
        if a is None: continue
        q, n = a; road = r["kind"] == "road"; half = r["wide"] / 2 + 1.5 if road else HALF.get(r["level"], 10) if r["kind"] == "downhill" else 5; X = q[:, None] + n[:, None] * U[None, :, None]; g = nd.gaussian_filter1d(nd.gaussian_filter1d(sample(X), 4, axis=0, mode="nearest"), .8, axis=1); mid = np.abs(U) <= 3; near = np.abs(U) <= 5
        C = nd.gaussian_filter1d(g[:, mid].mean(1), 9, mode="nearest"); t = nd.gaussian_filter1d((g[:, near] * U[near]).sum(1) / (U[near] ** 2).sum(), 7, mode="nearest"); tc = np.clip(t, -.07, .07); P = (C + (.35 if road else 1.1) + (0 if road else .8) * np.clip((np.abs(t) - .07) / .3, 0, 1))[:, None] + tc[:, None] * U
        h = np.empty_like(P); inside = np.zeros(P.shape, bool); fill = P - g
        for sgn in (-1, 1):
            k = np.nonzero(U * sgn >= 0)[0]; k = k[np.argsort(np.abs(U[k]))]; d = np.abs(U[k]).astype(float); stop = (fill[:, k] > DEEP) & (d > (5.5 if r["level"] in ("novice", "easy") else 3.5)) | (d > half); e = np.where(stop.any(1), stop.argmax(1) - 1, half).clip(3, half).astype(float); e = nd.gaussian_filter1d(e, 6, mode="nearest")[:, None]
            edge = np.take_along_axis(fill[:, k], e.astype(int), 1); body = P[:, k] - .75 * np.maximum(d - e, 0) + .3 * np.exp(-((d - e) / 1.3) ** 2) * np.clip(edge - 1.4, 0, 1); body = np.where(d > e, np.minimum(body, P[:, k] + .3), body); h[:, k] = body; inside[:, k] = d <= e + .5
        cover = g + np.where(inside, .2 if road else .35, .9 if road else 1.05); top = np.maximum(h, cover); top = nd.gaussian_filter1d(top, .7, axis=1); deck = inside & (top - P < .7); w = np.where(deck, 1.0, .03) * np.clip(((half + 7 if road else 36) - np.abs(U)) / (4 if road else 8), 0, 1)
        c, rr = ((X[..., 0] - west) / step).astype(int), ((X[..., 1] - north) / step).astype(int); ok = (c >= 0) & (c < W) & (rr >= 0) & (rr < H); f = (rr * W + c)[ok]
        if road: deck = deck & False  # ploughed, not groomed
        uq, inv = np.unique(f, return_inverse=True); num[uq] += np.bincount(inv, ((top - sample(X, off)) * w)[ok]); den[uq] += np.bincount(inv, w[ok]); flat[f[deck[ok]]] = 1  # any pass over a cell counts: the arms of a hairpin overlap
    base = np.where(den > 0, num / np.maximum(den, 1e-9), 0).reshape(H, W); D = den.reshape(H, W); a = nd.gaussian_filter(D, .6); rise = nd.gaussian_filter(base * D, .6) / np.maximum(a, 1e-6); k = np.clip(a / .06, 0, 1)
    print("runs", len(runs), "moved sideways on average", round(float(np.mean(moved)), 1), "m"); return off + rise * k, nd.gaussian_filter(flat.reshape(H, W), .8), lines
