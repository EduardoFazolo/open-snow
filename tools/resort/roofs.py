"""The true shape of a roof from laser points: a footprint is cut along its own walls into parts, each part gets the simplest roof that explains the points
(flat, one slope, two slopes, hips, half hips). Numbers only; tools/resort/houses.py builds the shells from it.
A plane is (a, b, c): height = a x + b z + c. A part: dict(poly, planes, valley, kind, ...): its roof is the lowest of its planes (the highest where it is a valley)."""
import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Polygon
from shapely.ops import split
CELL = .5
def cells(P, pts, shrink=.35):
    """The top of what the laser saw in every half metre of the footprint: x, z, height."""
    Q = P.buffer(-shrink); Q = Q if Q.area > .4 * P.area else P
    x, z, y = pts; x0, z0, x1, z1 = P.bounds; m = (x > x0) & (x < x1) & (z > z0) & (z < z1); x, z, y = x[m], z[m], y[m]
    if len(x) < 12: return None
    m = contains_xy(Q, x, z); x, z, y = x[m], z[m], y[m]
    if len(x) < 12: return None
    k = np.floor((x - x0) / CELL).astype(int) * 100000 + np.floor((z - z0) / CELL).astype(int); o = np.lexsort((-y, k)); first = np.r_[True, np.diff(k[o]) != 0]; i = o[first]
    return np.stack([x[i], z[i], y[i]], 1)
def ways(P):
    """Directions of its walls, the longest first (radians, 0 to 90 degrees)."""
    c = np.array(P.exterior.coords); e = np.diff(c, axis=0); L = np.hypot(e[:, 0], e[:, 1]); a = np.arctan2(e[:, 1], e[:, 0]) % (np.pi / 2); out = []
    while L.sum() > 0 and len(out) < 2:
        d = abs((a[:, None] - a[None] + np.pi / 4) % (np.pi / 2) - np.pi / 4) < .09; s = (d * L[None]).sum(1); j = s.argmax()
        if out and s[j] < .22 * whole: break
        whole = L.sum() if not out else whole; w = np.where(d[j], L, 0); rel = (a - a[j] + np.pi / 4) % (np.pi / 2) - np.pi / 4; out.append(float(a[j] + (rel * w).sum() / w.sum())); L = np.where(d[j], 0, L)
    return out
def solve(A, y, n=5):
    w = np.ones(len(y))
    for _ in range(n):
        B = A * w[:, None]
        try: p = np.linalg.solve(B.T @ A + 1e-6 * np.eye(A.shape[1]), B.T @ y)
        except np.linalg.LinAlgError: return None
        r = y - A @ p; w = 1 / (1 + (r / .15) ** 2)
    return p
CUT = .8
loss = lambda r: np.minimum(abs(r), CUT).mean()
PRICE = dict(flat=0, shed=.012, gable=.02, valley=.05, hip=.035)
def fit(q, turn, P=None, fast=False):
    """The best simple roof over these cells; turn: direction of the walls. (cost, kind, planes)"""
    x, z, y = q.T; x0, z0, y0 = x.mean(), z.mean(), y.mean(); X, Z, Y = x - x0, z - z0, y - y0; n = len(x); best = None; it = 3 if fast else 6
    def take(cost, kind, planes):
        nonlocal best
        if best is None or cost + PRICE[kind] < best[0]: best = (cost + PRICE[kind], kind, [(a, b, c + y0 - a * x0 - b * z0) for a, b, c in planes])
    start = np.median(Y); r = Y - start; m = abs(r) < 1; h = np.median(Y[m]) if m.any() else start
    for s in (h, np.percentile(Y, 30), np.percentile(Y, 70)):
        near = abs(Y - s) < .5
        s = np.median(Y[near]) if near.sum() > 5 else s; take(loss(Y - s), "flat", [(0, 0, s)])
    p = solve(np.stack([X, Z, np.ones(n)], 1), Y, it)
    if p is not None and .03 < np.hypot(*p[:2]) < 1.8: take(loss(Y - (p[0] * X + p[1] * Z + p[2])), "shed", [tuple(p)])
    for k in (0, 1):
        c, s = np.cos(turn + k * np.pi / 2), np.sin(turn + k * np.pi / 2); w = -X * s + Z * c; u = X * c + Z * s; lo, hi = np.percentile(w, [1, 99]); D = hi - lo
        if D < 3: continue
        at = np.linspace(lo + .16 * D, hi - .16 * D, 6 if fast else max(8, min(int(D / .7), 22))); found = None
        def ridge(t):
            nonlocal found
            A = np.stack([np.ones(n), np.maximum(t - w, 0), np.maximum(w - t, 0)], 1); p = solve(A, Y, it)
            if p is None: return
            up = p[1] < -.08 and p[2] < -.08; down = p[1] > .1 and p[2] > .1
            if not (up or down) or max(abs(p[1:])) > 2: return
            j = loss(Y - A @ p) + PRICE["gable" if up else "valley"]
            if found is None or j < found[0]: found = (j, t, p, up)
        for t in at: ridge(t)
        if found and not fast:
            for step in (.3, .12):
                for t in (found[1] - step, found[1] + step): ridge(t)
        if not found: continue
        j, t, p, up = found; P2 = [(p[1] * s, -p[1] * c, p[0] + p[1] * t), (-p[2] * s, p[2] * c, p[0] - p[2] * t)]  # below and above the ridge
        kind = "gable" if up else "valley"; take(j - PRICE[kind], kind, P2)
        if fast or not up or len(u) < 60: continue
        model = np.min([a * X + b * Z + c_ for a, b, c_ in P2], 0); ends = []; u0, u1 = np.percentile(u, [.5, 99.5]); s0 = -(p[1] + p[2]) / 2
        for sign, end in ((1, u1), (-1, u0)):
            v = sign * (end - u); near = v < min(D * .8, (u1 - u0) * .5); base = np.minimum(abs(Y - model)[near], CUT).sum(); top = None
            for e in np.linspace(.12, .75, 9) * D:
                for g in (.6 * s0, s0, 1.35 * s0, 1.8 * s0):
                    if g > 2: continue
                    pl = p[0] - g * np.maximum(e - v, 0)
                    J = np.minimum(abs(Y - np.minimum(model, pl))[near], CUT).sum()
                    if J < base * .8 and (top is None or J < top[0]): top = (J, e, g)
            if top: J, e, g = top; ends.append((-sign * g * c, -sign * g * s, p[0] - g * e + g * sign * end))
        if ends:
            full = np.minimum(model, np.min([a * X + b * Z + c_ for a, b, c_ in ends], 0)); take(loss(Y - full), "hip", P2 + ends)
    return best
def height(part, x, z):
    h = [a * np.asarray(x) + b * np.asarray(z) + c for a, b, c in part["planes"]]; return (np.max if part["kind"] == "valley" else np.min)(h, 0)
def halves(P, u, t, tidy=8):
    """Cut by the line where u.x = t."""
    n = np.array([-u[1], u[0]]); o = np.array(u) * t; mid = np.array(P.centroid.coords[0]); o = o + n * (mid @ n - o @ n)
    g = [g for g in split(P, LineString([o - n * 400, o + n * 400])).geoms if g.area > .05]
    if len(g) < 2: return None
    a, b = [[k for k in g if (np.array(k.centroid.coords[0]) @ u < t) == side] for side in (True, False)]
    return a + b if min(min(k.area for k in a), min(k.area for k in b)) > tidy else None if a and b else None
def slim(P):
    r = np.array(P.minimum_rotated_rectangle.exterior.coords); return min(np.hypot(*(r[1] - r[0])), np.hypot(*(r[2] - r[1])))
RENT = 2.2  # square metres times metres: what one part more must save
def parts(P, q, deep=0, own=None):
    """Cut the footprint until every part has a roof that fits: [dict(poly, kind, planes, cost)]"""
    W = ways(P) or [0.]; own = own or min((fit(q, w) for w in W), key=lambda f: f[0]); here = dict(poly=P, kind=own[1], planes=own[2], cost=own[0], turn=W[0])
    J = own[0] * P.area
    if deep > 5 or P.area < 36 or J < 2 * RENT + .05 * P.area: return [here]
    few = q if len(q) < 260 else q[np.random.default_rng(1).choice(len(q), 260, replace=False)]; corners = np.array(P.exterior.coords); tried = []
    for w in W:
        for k in (0, 1):
            u = np.array([np.cos(w + k * np.pi / 2), np.sin(w + k * np.pi / 2)]); t = few[:, :2] @ u; lo, hi = t.min(), t.max(); C = np.unique(np.round(corners @ u, 1)); C = C[(C > lo + 1.7) & (C < hi - 1.7)]
            grid = np.linspace(lo + 2, hi - 2, max(2, min(int((hi - lo) / 1.2), 24))) if hi - lo > 5 else []
            for c, corner in [(c, 1) for c in C] + [(g, 0) for g in grid if not len(C) or min(abs(C - g)) > .5]:
                a, b = few[t < c], few[t >= c]
                if len(a) < 8 or len(b) < 8: continue
                j = sum(min(np.minimum(abs(s[:, 2] - np.median(s[:, 2])), CUT).mean(), fit(s, w, fast=True)[0]) * len(s) for s in (a, b)) / len(few) * P.area; tried.append((j - (.6 if corner else 0), c, tuple(u)))
    tried.sort(key=lambda v: v[0]); best = None
    for _, c, u in tried[:4]:
        for shift in (0, -.5, .5):
            g = halves(P, np.array(u), c + shift)
            if not g or len(g) > 4 or min(slim(k) for k in g) < 1.8: continue
            sub = []
            for k in g:
                s = q[contains_xy(k, q[:, 0], q[:, 1])]
                if len(s) < 10: break
                sub.append((k, s, min((fit(s, w) for w in (ways(k) or W)[:1]), key=lambda f: f[0])))
            else:
                j = sum(f[0] * k.area for k, _, f in sub) + RENT * (len(g) - 1) + (0 if shift else -.5)
                if best is None or j < best[0]: best = (j, sub)
    # one level further is worth a look even where this cut alone gains little: a house of three wings
    if best is None or best[0] > J - (0 if J > .2 * P.area else RENT * .5): return [here]
    return [r for k, s, f in best[1] for r in parts(k, s, deep + 1, f)]
def prune(L, q):
    """Join neighbours again that one roof explains as well."""
    changed = True
    while changed and len(L) > 1:
        changed = False
        for i in range(len(L)):
            for j in range(i + 1, len(L)):
                U = L[i]["poly"].union(L[j]["poly"].buffer(1e-4, join_style=2))
                if U.geom_type != "Polygon" or L[i]["poly"].buffer(.01).intersection(L[j]["poly"]).area < .02: continue
                U = Polygon(U.exterior).simplify(.02); s = q[contains_xy(U, q[:, 0], q[:, 1])]
                if len(s) < 10: continue
                f = min((fit(s, w) for w in (ways(U) or [0.])), key=lambda f: f[0]); was = sum(L[k]["cost"] * L[k]["poly"].area for k in (i, j))
                if f[0] * U.area < was + RENT: L[i] = dict(poly=U, kind=f[1], planes=f[2], cost=f[0], turn=(ways(U) or [0.])[0]); del L[j]; changed = True; break
            if changed: break
    return L
