"""Winter on the surveyed ground. The survey is the bare summer mountain; this lays the season's snow on it without
blurring its shape, then does what the groomers do: finds the shelf each run follows and builds it out with snow into a
wide, nearly level platform with a firm outer bank."""
import json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
HALF = dict(novice=13, easy=13, intermediate=14, advanced=12, expert=10); U = np.arange(-36, 37); DEEP = 1.5  # how much snow a groomer pushes out over the edge. 4 m made banks of 45 degrees the survey does not have; 1.3 to 1.8 fits the slope under the board in the reference film best (646 seconds, mean error 3.2 degrees against 4.1)

def bands(H, halo, rows=1000):
    """A wide mountain a strip at a time, bit for bit the same as whole: what to write, what to read for it, and where the one lies in the other. `halo` is how far a filter reaches."""
    for a in range(0, H, rows): b = min(a + rows, H); c, d = max(a - halo, 0), min(b + halo, H); yield slice(a, b), slice(c, d), slice(a - c, b - c)

def lay(ground, slope):
    """A metre of settled snow. Wind fills small hollows and thins the crests, by a bounded amount: shape survives."""
    out = np.empty_like(ground)
    for to, of, at in bands(len(ground), 32):
        g = ground[of]; hold = np.clip((56 - slope[of]) / 18, 0, 1); near = nd.gaussian_filter(g, 1.5) - g; wide = nd.gaussian_filter(g, 7.0) - g
        out[to] = (g + hold * (1.05 + np.clip(0.55 * near, -0.35, 0.8) + np.clip(0.22 * wide, -0.5, 1.3)))[at]
    return out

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

def faults(ground, height, lines, west, north, step=2):
    """What the groomer may never do again: added snow steeper than the ground round it (invented banks), or hung out over a cliff (60 m thick once). Hectares near runs and roads; both must be 0.0."""
    H, W = ground.shape; line = np.zeros((H, W), bool); tilt = lambda m: np.hypot(*np.gradient(m, step))
    for p in lines.values():
        a = sections(p, step, 1)
        if a is not None: c, r = ((a[0] - [west, north]) / step).astype(int).T; k = (c >= 0) & (c < W) & (r >= 0) & (r < H); line[r[k], c[k]] = True
    near = nd.binary_dilation(line, iterations=18); ha = step * step / 1e4; found = np.zeros(3, int)
    for to, of, at in bands(H, 6):
        g, h, n = ground[of], height[of], near[to]
        found += [(n & m[at]).sum() for m in (tilt(h) > nd.maximum_filter(tilt(g), 5) + .18, nd.maximum_filter(h - g, 3) > 4.5, h < g - .3)]
    return {k: round(float(v * ha), 2) for k, v in zip(("banks", "hanging", "dug"), found)}

def skied(deck, slope, canopy, step=2):
    """Nobody stays on a 26 m strip. All gentle open ground beside a run gets ridden, thinning out with distance."""
    free = (nd.gaussian_filter(slope, 2) < 22) & (canopy < 2); near = deck > .5; out = deck.copy()
    for reach, much in ((14, 1.0), (14, .85), (14, .6), (12, .35)): near = nd.binary_dilation(near, np.ones((3, 3), bool) if reach == 12 else None, iterations=reach, mask=free | near); np.maximum(out, much, out=out, where=near)
    return nd.gaussian_filter(out, 2.5)

def in_town(groomed, runs, streets, houses, west, north, step):
    """`skied` lets the open ground beside a run be ridden far out, and it knew nothing of streets and houses: piste snow lay 50 m deep into the village, over a street, its parking bays and its footpath.
    Nobody skis across a ploughed street or between houses: there, and in whatever is cut off from the runs by them, only what the map calls a run is one. Twice gives the same as once.
    runs, streets: [(points in metres, half the width, whether it is an area)], houses: [(x, z, angle, half width, half depth)]."""
    H, W = groomed.shape
    def drawn(shapes, more):
        im = Image.new("L", (W, H), 0); d = ImageDraw.Draw(im)
        for pts, half, area in shapes:
            q = [((x - west) / step - .5, (z - north) / step - .5) for x, z in pts]
            if area: d.polygon(q, fill=1)
            elif len(q) > 1: d.line(q, fill=1, width=max(1, round(2 * half / step)))
        near = np.asarray(im, bool); return near if not more else nd.distance_transform_edt(~near) * step <= more
    run = drawn(runs, 4); c = [(np.cos(a), np.sin(a)) for _, _, a, _, _ in houses]
    box = [([(x + u * w * k - v * h * n, z + u * w * n + v * h * k) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0, True) for (x, z, _, w, h), (k, n) in zip(houses, c)]
    shut = (drawn(streets, 14) | drawn(box, 9)) & ~run; open_ = (groomed > .06) & ~shut
    lab, n = nd.label(open_ | run); real = np.zeros(n + 1, bool); real[np.unique(lab[run])] = True; real[0] = False
    left = np.maximum(nd.gaussian_filter((real[lab] & ~shut).astype(np.float32), 4 / step), run); return np.where(shut | (nd.distance_transform_edt(~shut) * step < 16), np.minimum(groomed, left), np.where(real[lab], groomed, 0))

def fill_in(m, along=3, across=2):
    """Straight lines between the samples: rows a third of a metre apart, half a metre across."""
    k = np.arange((m.shape[0] - 1) * along + 1) / along; i = np.minimum(k.astype(int), m.shape[0] - 2); t = (k - i)[:, None]; m = m[i] * (1 - t) + m[i + 1] * t
    k = np.arange((m.shape[1] - 1) * across + 1) / across; i = np.minimum(k.astype(int), m.shape[1] - 2); t = k - i; return m[:, i] * (1 - t) + m[:, i + 1] * t

def groom(ground, off, runs, west, north, step=2, slope=None):
    H, W = ground.shape; N = H * W; num = np.zeros(N); den = np.zeros(N); flat = np.zeros(N, np.uint8); lines = {}; moved = []
    # Samples fall anywhere inside a 2 m cell. Each is measured against the snow at its own spot: averaging plain heights put a comb of 40 cm steps on every steep bank.
    def sample(p, of=ground): return nd.map_coordinates(of, [(p[..., 1] - north) / step - .5, (p[..., 0] - west) / step - .5], order=1, mode="nearest").astype(float)
    for r in runs:
        pts, m = snap(sample, r["pts"] if r["traced"] else trace(slope, r["pts"], west, north), 5) if r["kind"] == "downhill" else (r["pts"], 0); moved.append(m); lines[r["id"]] = pts; a = sections(pts, 1, 5)
        if a is None: continue
        q, n = a; road = r["kind"] == "road"; half = r["wide"] / 2 + 1.5 if road else HALF.get(r["level"], 10) if r["kind"] == "downhill" else 5; X = q[:, None] + n[:, None] * U[None, :, None]; g = nd.gaussian_filter1d(nd.gaussian_filter1d(sample(X), 4, axis=0, mode="nearest"), .8, axis=1); mid = np.abs(U) <= 3; near = np.abs(U) <= 5
        C = nd.gaussian_filter1d(g[:, mid].mean(1), 9, mode="nearest"); t = nd.gaussian_filter1d((g[:, near] * U[near]).sum(1) / (U[near] ** 2).sum(), 7, mode="nearest"); tc = np.clip(t, -.07, .07); even = np.zeros(len(q))
        if not road:
            # A groomer levels a run only where it follows a shelf or has to cut one. On ground that already falls evenly to one side the machine follows it: levelled, two runs
            # side by side became terraces with a bank of 2.4 m between them, where the reference film (0.5 s) and the bare survey both show one even slope.
            # A middle clearly flatter than the hillside is a track somebody cut: that one stays level.
            far = np.abs(U) <= 20; T = (g[:, far] * U[far]).sum(1) / (U[far] ** 2).sum(); rough = np.sqrt(((g[:, far] - g[:, far].mean(1)[:, None] - T[:, None] * U[far]) ** 2).mean(1))
            even = nd.gaussian_filter1d(np.clip((.80 - rough) / .45, 0, 1) * np.clip((.34 - np.abs(T)) / .10, 0, 1) * np.clip((.13 - np.abs(T - t)) / .08, 0, 1), 9, mode="nearest"); tc = tc * (1 - even) + nd.gaussian_filter1d(T, 9, mode="nearest") * even; lim = np.abs(t) + .008; tc = np.clip(tc, -lim, lim)  # but never more than half a degree steeper across than the ground under the run itself: a real shelf 3 to 7 degrees flatter than its hillside was lost at 458 places
            # A track cut into the hillside is ridden nearly level: on 126 s of them the reference film tilts 4 % sideways where the survey's middle has 7. Only its own width is levelled.
            shelf = nd.gaussian_filter1d(np.clip((np.abs(T) - .10) / .08, 0, 1) * np.clip((.75 * np.abs(T) - np.abs(t)) / .06, 0, 1), 6, mode="nearest"); tc = tc * (1 - .6 * shelf)
        P = (C + (.35 if road else 1.1))[:, None] + tc[:, None] * U
        h = np.empty_like(P); inside = np.zeros(P.shape, bool); fill = P - g
        for sgn in (-1, 1):
            k = np.nonzero(U * sgn >= 0)[0]; k = k[np.argsort(np.abs(U[k]))]; d = np.abs(U[k]).astype(float); stop = (fill[:, k] > DEEP) & (d > (5.5 if r["level"] in ("novice", "easy") else 3.5)) | (d > half); e = np.where(stop.any(1), stop.argmax(1) - 1, half).clip(3, half).astype(float); e = nd.gaussian_filter1d(e, 6, mode="nearest")[:, None]
            edge = np.take_along_axis(fill[:, k], e.astype(int), 1); body = P[:, k] - .75 * np.maximum(d - e, 0) + .3 * np.exp(-((d - e) / 1.3) ** 2) * np.clip(edge - 1.4, 0, 1); body = np.where(d > e, np.minimum(body, P[:, k] + .3), body); h[:, k] = body; inside[:, k] = d <= e + .5
        cover = g + np.where(inside, .2 if road else .35, .9 if road else 1.05); top = np.maximum(h, cover); top = nd.gaussian_filter1d(top, .7, axis=1); deck = inside & (top - P < .7); w = np.where(deck, 1.0, .03) * np.clip(((half + 7 if road else 36) - np.abs(U)) / (4 if road else 8), 0, 1)
        if road: deck = deck & False  # ploughed, not groomed
        # Every sample is shared between the four cells round it, by nearness, and the rows are filled in to a third of a metre first. Dropped whole into the cell they fell in, the few samples
        # of a cell were seldom centred on it: half a metre beside a cut bank is 40 cm of height, and every run got a ladder of steps across it, every bend a fan of ribs.
        for i in range(0, len(q) - 1, 400):
            cut = slice(i, min(i + 401, len(q))); x_, z_, up, w_, d_ = (fill_in(m[cut]) for m in (X[..., 0], X[..., 1], top - sample(X, off), w, deck.astype(float))); w_ = w_ / 6
            fx, fz = (x_ - west) / step - .5, (z_ - north) / step - .5; c, rr = np.floor(fx).astype(int), np.floor(fz).astype(int); fx -= c; fz -= rr; f = rr * W + c
            for dr, dc, near_ in ((0, 0, (1 - fz) * (1 - fx)), (0, 1, (1 - fz) * fx), (1, 0, fz * (1 - fx)), (1, 1, fz * fx)):
                ok = (c + dc >= 0) & (c + dc < W) & (rr + dr >= 0) & (rr + dr < H); uq, inv = np.unique((f + dr * W + dc)[ok], return_inverse=True); v = (w_ * near_)[ok]
                num[uq] += np.bincount(inv, up[ok] * v); den[uq] += np.bincount(inv, v)
            ok = (d_ > .5) & (x_ > west) & (z_ > north) & (x_ < west + W * step) & (z_ < north + H * step); flat[(((z_[ok] - north) / step).astype(int)) * W + ((x_[ok] - west) / step).astype(int)] = 1  # any pass over a cell counts: the arms of a hairpin overlap
    print("runs", len(runs), "moved sideways on average", round(float(np.mean(moved)), 1), "m"); tilt = lambda m: np.hypot(*np.gradient(m, step))
    num = num.reshape(H, W); den = den.reshape(H, W); most = np.empty((H, W), ground.dtype); worked = np.empty((H, W), bool); full = np.empty((H, W))  # `full`: the snow with what the groomers did
    for to, of, at in bands(H, 8):
        D = den[of]; base = np.where(D > 0, num[of] / np.maximum(D, 1e-9), 0); a = nd.gaussian_filter(D, .6); rise = nd.gaussian_filter(base * D, .6) / np.maximum(a, 1e-6); k = np.clip(a / .06, 0, 1)
        full[to] = np.minimum(rise * k, np.maximum(off[of], ground[of] + 2.6) - off[of])[at]; most[to] = (nd.maximum_filter(tilt(ground[of]), 5) + .10)[at]; worked[to] = nd.binary_dilation(k > 0, iterations=3)[at]
    del den; rise, spare = full, num; del full, num
    for _ in range(14):  # where two arms of a run meet, their snow may leave a seam. No snow is ever steeper than the ground round it: soften what we added until that holds
        seams = 0
        for to, of, at in bands(H, 10, 250):
            r = rise[of]; bad = worked[of] & (tilt(off[of] + r) > most[of])
            if bad.any(): soft = np.clip(nd.gaussian_filter(nd.binary_dilation(bad).astype(float), 1.5) * 1.6, 0, 1); r = r * (1 - soft) + nd.gaussian_filter(r, 2) * soft; seams += 1
            spare[to] = r[at]
        rise, spare = spare, rise
        if not seams: break
    del spare
    for to, _, _ in bands(H, 0): o = off[to]; rise[to] = o + np.maximum(rise[to], np.minimum(o, ground[to] + .15) - o)  # and a machine never digs into the bare ground
    return rise, nd.gaussian_filter(flat.reshape(H, W), .8, output=float), lines
