"""Measure every house of the survey from the laser: the parts of its roof, how far the roof reaches over the walls, what stands on it, on which walls there are balconies.
usage: measure.py <raw> <laser cache of lidar.py> <out.json>    (4 processes, about 20 minutes for the whole map; finished squares are kept beside <out.json>)"""
import json, sys, time
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from shapely import contains_xy
from shapely.geometry import MultiPoint, Point, Polygon
sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]/"mountain")); import roofs
from here import OX, OY
HELD = {}
def footprints(raw):
    out = []
    for f in json.loads((Path(raw)/"vector"/"batiment.json").read_text(encoding="utf8")):
        g = f["geometry"]
        for i, ring in enumerate(g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            P = Polygon([(q[0] - OX, OY - q[1]) for q in ring[0]]).simplify(.4)
            if P.is_valid and P.area >= 12 and P.geom_type == "Polygon": out.append((f["properties"]["cleabs"] + (f"/{i}" if i else ""), P, f["properties"]))
    return out
def points(laser, box):
    """Building, ground and unnamed points in a box, by their class."""
    x0, z0, x1, z1 = box; got = []
    for i in range(int((x0 + OX) // 1000), int((x1 + OX) // 1000) + 1):
        for j in range(int((OY - z1) // 1000) + 1, int((OY - z0) // 1000) + 2):
            k = f"{i}_{j}"
            if k not in HELD:
                if len(HELD) > 1: HELD.pop(next(iter(HELD)))
                f = Path(laser)/f"{k}.npz"
                if f.exists(): d = np.load(f); c = d["c"]; m = np.isin(c, (1, 2, 6, 64)); o = np.argsort(d["x"][m]); HELD[k] = [d[n][m][o] for n in "xzyc"]
                else: HELD[k] = None
            if HELD[k]: a, b = np.searchsorted(HELD[k][0], [x0, x1]); s = [v[a:b] for v in HELD[k]]; m = (s[1] > z0) & (s[1] < z1); got.append([v[m] for v in s])
    return [np.concatenate(v) for v in zip(*got)] if got else None
def measure(job):
    laser, key, ring, near = job; P = Polygon(ring); x0, z0, x1, z1 = P.buffer(3).bounds; p = points(laser, (x0, z0, x1, z1))
    if p is None or len(p[0]) < 30: return key, None
    x, z, y, c = p; built, earth = c == 6, c == 2; seen = roofs.cells(P, (x[built], z[built], y[built]))
    if seen is None or len(seen) * .25 < .3 * P.area: return key, None
    low = float(np.percentile(y[earth], 20)) if earth.sum() > 5 else float(y[built].min()); both = built | earth
    q = roofs.cells(P, (x[both], z[both], y[both])); L = roofs.prune(roofs.parts(P, q), q); out = []; tree = None
    if earth.sum() > 5: from scipy.spatial import cKDTree; tree = cKDTree(np.stack([x[earth], z[earth]], 1)); ey = y[earth]
    floor = lambda a, b: float(np.median(ey[tree.query([a, b], k=min(5, len(ey)))[1]])) if tree else low
    rest = []
    for l in L:
        k = contains_xy(l["poly"].buffer(.01), q[:, 0], q[:, 1]); s = q[k]; h = roofs.height(l, s[:, 0], s[:, 1]); m = l["poly"].representative_point(); up = float(np.median(h)) - floor(m.x, m.y) if len(h) else 0
        r = s[:, 2] - h; rest.append(np.c_[s[:, :2], r, np.full(len(r), len(out))]); out.append(dict(poly=np.round(np.array(l["poly"].exterior.coords)[:-1], 3).tolist(), kind=l["kind"], planes=[list(map(float, a)) for a in l["planes"]], cost=float(l["cost"]), up=up))
    r = np.concatenate(rest); fit = [float(np.median(abs(r[:, 2]))), float((abs(r[:, 2]) < .3).mean())]
    # what stands on the roof: close groups of cells well above it
    ix, iz = np.floor((r[:, 0] - x0) / .5).astype(int), np.floor((r[:, 1] - z0) / .5).astype(int); G = np.zeros((ix.max() + 2, iz.max() + 2)); G[ix, iz] = np.where((r[:, 2] > .55) & (r[:, 2] < 6), r[:, 2], 0)
    lab, n = nd.label(nd.binary_closing(np.pad(G > 0, 2), np.ones((2, 2)))[2:-2, 2:-2], np.ones((3, 3))); on = []
    for i in range(1, n + 1):
        m = (lab[ix, iz] == i) & (r[:, 2] > .55)
        if m.sum() < 2: continue
        s = r[m]; H = float(np.percentile(s[:, 2], 80)); a = len(s) * .25; part = int(np.median(s[:, 3])); R = MultiPoint(s[:, :2]).buffer(.25).minimum_rotated_rectangle
        e = np.array(R.exterior.coords); w = sorted((np.hypot(*(e[1] - e[0])), np.hypot(*(e[2] - e[1])))); on.append(dict(at=np.round(s[:, :2].mean(0), 2).tolist(), box=np.round(e[:4], 2).tolist(), size=[round(float(v), 2) for v in w], up=round(H, 2), area=a, fill=round(a / max(R.area, .1), 2), part=part))
    # how far the roof reaches over each wall, and what hangs on the wall below it
    ring = np.array(P.exterior.coords); ring = ring[::-1] if P.exterior.is_ccw else ring; walls = []; X = np.stack([x, z], 1)
    lid = np.full(len(x), np.inf)  # the lowest roof over each point: what lies well below it is seen under the roof, through an open front
    for l in L: k = contains_xy(l["poly"].buffer(.6), x, z); lid[k] = np.minimum(lid[k], roofs.height(l, x[k], z[k]))
    lid[np.isinf(lid)] = -1e9
    for a, b in zip(ring, ring[1:]):
        v = b - a; W = float(np.hypot(*v))
        if W < 1.5: walls.append(None); continue
        t = v / W; o = np.array([-t[1], t[0]]); mid = (a + b) / 2
        if P.contains(Point(*(mid + o * .1))): o = -o
        u, d = (X - a) @ t, (X - a) @ o; m = (u > .3) & (u < W - .3) & (d > -.2) & (d < 2.6); pp = L[min(range(len(L)), key=lambda i: L[i]["poly"].distance(Point(*(mid - o * .2))))]; h = roofs.height(pp, x[m], z[m]) - y[m]; du = u[m]; dd = d[m]; cc = c[m]
        over = 0.
        for k in range(8):
            s = (dd > k * .25) & (dd < k * .25 + .25) & (abs(h) < .4) & (cc == 6)
            if len(np.unique((du[s] / .5).astype(int))) < .5 * W / .5: break
            over = k * .25 + .25
        g = floor(*(mid + o * 1.5)); u, d = (X - a) @ t, (X - a) @ o; high = float(roofs.height(pp, *mid)) - g
        s = (u > .3) & (u < W - .3) & (d < -.6) & (d > -2.2) & (y < lid - 1.5) & (y > g + 2.2) & (c != 2); loggia = [round(float(s.sum()) / (W * max(1, high - 3.5)), 3), round(len(np.unique((u[s] / 1.5).astype(int))) / max(1, W / 1.5), 2)]  # balconies that lie back in the house
        s = (dd > .35) & (dd < 2.2) & (h > 1.1) & (y[m] - g > 2.1) & (cc != 2); walls.append([round(over, 2), round(float(s.sum()) / (W * max(1, -g + float(roofs.height(pp, *mid)) - 3)), 3), round(float(np.median(dd[s])), 2) if s.sum() > 4 else 0, round(g, 2), *loggia])
    return key, dict(parts=out, fit=fit, on=on, walls=walls, low=low, ring=np.round(ring, 3).tolist())
if __name__ == "__main__":
    raw, laser, out = sys.argv[1], sys.argv[2], Path(sys.argv[3]); F = footprints(raw); keep = out.parent/"measured"; keep.mkdir(exist_ok=True); by = {}
    for key, P, _ in F: c = P.centroid; by.setdefault((int((c.x + OX) // 1000), int((OY - c.y) // 1000) + 1), []).append((laser, key, list(P.exterior.coords), None))
    R = {}
    with Pool(4) as pool:
        for k in sorted(by, key=lambda k: np.hypot(k[0] - 946, k[1] - 6440)):
            f = keep/f"{k[0]}_{k[1]}.json"
            if f.exists(): R.update(json.loads(f.read_text(encoding="utf8"))); continue
            if not (Path(laser)/f"{k[0]}_{k[1]}.npz").exists(): print(k, "no laser", flush=True); continue
            t = time.time(); r = dict(pool.imap_unordered(measure, sorted(by[k], key=lambda j: -Polygon(j[2]).area), chunksize=1)); f.write_text(json.dumps(r)); R.update(r); v = [m["fit"][1] for m in r.values() if m]; print(k, len(r), "houses,", len(v), "seen, within 0.3 m (median house)", round(float(np.median(v)), 2) if v else "-", f"{time.time() - t:.0f} s", flush=True)
    out.write_text(json.dumps(R)); print(len(R))
