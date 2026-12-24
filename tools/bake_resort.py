"""Real buildings, lifts, pistes and trees -> compact files for the game (same axes as bake_terrain.py)."""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, mapbox_earcut as earcut
from pyproj import Transformer
from scipy import ndimage as nd
from shapely.geometry import Point, Polygon
RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2]); OX, OY = 952000, 6439000; X0, Y1 = 943000, 6447000
meta = json.loads((OUT/"terrain.json").read_text()); W, H = meta["width"], meta["height"]
hgt = np.fromfile(OUT/"height_2m.f32", "<f4").reshape(H, W); ctl = np.fromfile(OUT/"control_4m.rgba", np.uint8).reshape(H // 2, W // 2, 4)
def ground(x, z): return float(nd.map_coordinates(hgt, [[(z - meta["north"]) / 2 - .5], [(x - meta["west"]) / 2 - .5]], order=1, mode="nearest")[0])

# Buildings. Vertex = position, normal, (metres along wall, metres above floor), (kind, seed). kind 0 wall, 1 snowy roof, 2 timber edge.
V, I, info = [], [], []
def quad(p, n, uv, k, s):
    b = len(V); V.extend([*q, *n, *t, k, s] for q, t in zip(p, uv)); I.extend([b, b + 1, b + 2, b, b + 2, b + 3])
def face(p, k, s, uv=None):
    p = np.asarray(p, float); n = np.cross(p[1] - p[0], p[2] - p[0]); n /= max(np.linalg.norm(n), 1e-9); b = len(V)
    V.extend([*q, *n, *(uv[i] if uv else (q[0], q[2])), k, s] for i, q in enumerate(p)); [I.extend([b, b + i, b + i + 1]) for i in range(1, len(p) - 1)]
def slab(a, b, d, y0, y1, k, s): # box from edge a-b, pushed out by d
    c, e = a + d, b + d; w = float(np.hypot(*(b - a))); dep = float(np.hypot(*d)); h = y1 - y0
    for p, q, L in ((c, e, w), (b, a, w), (a, c, dep), (e, b, dep)): face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], k, s, [(0, 0), (L, 0), (L, h), (0, h)])
    face([[a[0], y1, a[1]], [c[0], y1, c[1]], [e[0], y1, e[1]], [b[0], y1, b[1]]], 1 if k == 3 else k, s); face([[a[0], y0, a[1]], [b[0], y0, b[1]], [e[0], y0, e[1]], [c[0], y0, c[1]]], k, s)
rng = np.random.default_rng(7); gabled = 0
for f in json.loads((RAW/"vector"/"batiment.json").read_text()):
    g, pr = f["geometry"], f["properties"]
    for ring in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
        P = Polygon([(q[0] - OX, OY - q[1]) for q in ring[0]]).simplify(0.4)
        if not P.is_valid or P.area < 12 or P.geom_type != "Polygon": continue
        c = np.array(P.exterior.coords)[:-1]
        if np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1]) > 0: c = c[::-1] # counter-clockwise seen from above
        base = [ground(x, z) for x, z in c]; lo, floor = min(base) - 1.0, float(np.median(base)); hh = float(np.clip(pr.get("hauteur") or 5, 2.6, 45)); top = floor + hh; s = float(rng.random())
        R = P.minimum_rotated_rectangle; r = np.array(R.exterior.coords)[:-1]; gable = P.area / R.area > 0.80 and P.area < 900 and hh < 24
        def wall(pts, y1s):
            m = len(pts)
            for i in range(m):
                a, b = pts[i], pts[(i + 1) % m]; L = float(np.hypot(*(b - a)))
                if L < 0.05: continue
                face([[a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], y1s, b[1]], [a[0], y1s, a[1]]], 0, s, [(0, lo - floor), (L, lo - floor), (L, y1s - floor), (0, y1s - floor)])
                t = (b - a) / L; o = np.array([-t[1], t[0]]); mid = (a + b) / 2 + o * 0.5
                if P.contains(Point(*mid)): o = -o
                if floor < 1950 and L > 6.5 and hh > 5.0 and (L > 11 or s > 0.4):
                    for fl in range(1, int((y1s - floor - 1.6) / 2.75) + 1):
                        y = floor + fl * 2.75; slab(a + t * 0.5, b - t * 0.5, o * 1.25, y - 0.16, y + 0.04, 4, s); slab(a + t * 0.5 + o * 1.17, b - t * 0.5 + o * 1.17, o * 0.08, y + 0.04, y + 1.0, 3, s)
        if gable:
            gabled += 1
            if np.hypot(*(r[1] - r[0])) < np.hypot(*(r[2] - r[1])): r = np.roll(r, -1, 0)
            if np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]) > 0: r = r[[1, 0, 3, 2]]
            a, b, c2, d = r; L, D = np.hypot(*(b - a)), np.hypot(*(c2 - b)); rise = min(D * 0.5 * 0.42, hh * 0.45); eave = top - rise; wall(r, eave); u, v = (b - a) / L, (c2 - b) / D
            for p, q in ((b, c2), (d, a)): m = (p + q) / 2; face([[p[0], eave, p[1]], [q[0], eave, q[1]], [m[0], top, m[1]]], 0, s, [(0, eave - floor), (D, eave - floor), (D / 2, hh)])
            o, e, th = 0.9, 0.7, 0.55; m0, m1 = (a + d) / 2 - u * o, (b + c2) / 2 + u * o; drop = rise / (D / 2) * e
            for p, q, w, M0, M1 in ((a - u * o - v * e, b + u * o - v * e, -v, m0, m1), (c2 + u * o + v * e, d - u * o + v * e, v, m1, m0)):
                y0, y1 = eave - drop, top; face([[p[0], y0 + th, p[1]], [q[0], y0 + th, q[1]], [M1[0], y1 + th, M1[1]], [M0[0], y1 + th, M0[1]]], 1, s)
                face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y0 + th, q[1]], [p[0], y0 + th, p[1]]], 1, s); face([[M0[0], y1, M0[1]], [M1[0], y1, M1[1]], [q[0], y0, q[1]], [p[0], y0, p[1]]], 2, s)
                face([[M0[0], y1, M0[1]], [p[0], y0, p[1]], [p[0], y0 + th, p[1]], [M0[0], y1 + th, M0[1]]], 2, s); face([[q[0], y0, q[1]], [M1[0], y1, M1[1]], [M1[0], y1 + th, M1[1]], [q[0], y0 + th, q[1]]], 2, s)
        else:
            wall(c, top + 0.5); t = earcut.triangulate_float64(c, np.array([len(c)], np.uint32)); b = len(V); V.extend([x, top + 0.4, z, 0, 1, 0, x, z, 1, s] for x, z in c)
            for i in range(0, len(t), 3):
                p, q, w = (int(k) for k in t[i:i + 3]); cr = (c[q][0] - c[p][0]) * (c[w][1] - c[p][1]) - (c[q][1] - c[p][1]) * (c[w][0] - c[p][0]); I.extend([b + p, b + w, b + q] if cr > 0 else [b + p, b + q, b + w])
        box = P.minimum_rotated_rectangle; q = np.array(box.exterior.coords); e1 = q[1] - q[0]; e2 = q[2] - q[1]; mid = q[:4].mean(0)
        info.append([*mid, float(np.arctan2(e1[1], e1[0])), float(np.hypot(*e1) / 2), float(np.hypot(*e2) / 2), top])
np.array(V, "<f4").tofile(OUT/"buildings.v.f32"); np.array(I, "<u4").tofile(OUT/"buildings.i.u32"); np.array(info, "<f4").tofile(OUT/"buildings.box.f32")
print("buildings", len(info), "gabled", gabled, "tris", len(I) // 3)

to = Transformer.from_crs(4326, 2154, always_xy=True); osm = json.loads((RAW/"vector"/"osm_ski.json").read_text())["elements"]
def line(e): a, b = to.transform([p["lon"] for p in e["geometry"]], [p["lat"] for p in e["geometry"]]); return [[round(x - OX, 1), round(OY - y, 1)] for x, y in zip(a, b)]
tall = dict(gondola=13, mixed_lift=12, chair_lift=10.5, cable_car=28)
lines = json.loads((OUT/"run_lines.json").read_text())  # where the runs really go, found by bake_terrain.py
lifts, pistes, peaks = [], [], []
for e in osm:
    t = e.get("tags", {}); k = t.get("aerialway") or ("funicular" if t.get("railway") == "funicular" else None)
    if e["type"] == "way" and k and k != "station":
        p = line(e)
        if ground(*p[0]) > ground(*p[-1]): p = p[::-1]
        lifts.append(dict(name=t.get("name", ""), kind=k, seats=t.get("aerialway:occupancy", ""), pts=[[x, round(ground(x, z), 1), z] for x, z in p], mast=tall.get(k, 6)))
    if e["type"] == "way" and "piste:type" in t: pistes.append(dict(name=t.get("name") or t.get("piste:name") or "", kind=t["piste:type"], level=t.get("piste:difficulty", ""), area=t.get("area") == "yes", pts=lines.get(str(e["id"])) or line(e)))
    if e["type"] == "node" and t.get("natural") in ("peak", "saddle") and t.get("name"):
        x, y = to.transform(e["lon"], e["lat"]); peaks.append(dict(name=t["name"], ele=t.get("ele"), x=round(x - OX, 1), z=round(OY - y, 1)))
(OUT/"resort.json").write_text(json.dumps(dict(lifts=lifts, pistes=pistes, peaks=peaks), ensure_ascii=False)); print("lifts", len(lifts), "pistes", len(pistes), "peaks", len(peaks))

# Trees: one per crown top in the lidar canopy, kept off pistes, roofs and out of buildings.
def tile(xy):
    x, y = xy; m = np.fromfile(RAW/"mnh"/f"{x}_{y}.bil", "<f4").reshape(1000, 1000); m = np.where((m > 0) & (m < 45), m, 0); s = nd.gaussian_filter(m, 0.7)
    r, c = np.nonzero((s == nd.maximum_filter(s, 3)) & (m > 3.0)); return np.stack([x + (c + .5) * 2 - OX, OY - (y + 2000 - (r + .5) * 2), m[r, c]], 1)
with ThreadPoolExecutor(6) as ex: T = np.concatenate(list(ex.map(tile, [(x, y) for x in range(943000, 961000, 2000) for y in range(6431000, 6447000, 2000)])))
B = np.array(info); from scipy.spatial import cKDTree
near = cKDTree(B[:, :2]).query(T[:, :2], k=4, distance_upper_bound=40); ok = np.ones(len(T), bool)
for d, i in zip(near[0].T, near[1].T):
    v = i < len(B); b = B[np.where(v, i, 0)]; dx, dz = T[:, 0] - b[:, 0], T[:, 1] - b[:, 1]; c, s = np.cos(b[:, 2]), np.sin(b[:, 2]); ok &= ~(v & (abs(dx * c + dz * s) < b[:, 3] + 1.5) & (abs(-dx * s + dz * c) < b[:, 4] + 1.5))
gr = ctl[np.clip(((T[:, 1] - meta["north"]) / 4).astype(int), 0, H // 2 - 1), np.clip(((T[:, 0] - meta["west"]) / 4).astype(int), 0, W // 2 - 1), 0]; ok &= gr < 70; T = T[ok]
y = nd.map_coordinates(hgt, [(T[:, 1] - meta["north"]) / 2 - .5, (T[:, 0] - meta["west"]) / 2 - .5], order=1, mode="nearest"); ok = y < 2450; T, y = T[ok], y[ok]
cell = ((T[:, 1] - meta["north"]) // 200).astype(int) * 90 + ((T[:, 0] - meta["west"]) // 200).astype(int); o = np.argsort(cell, kind="stable"); np.stack([T[o, 0], y[o], T[o, 1], T[o, 2]], 1).astype("<f4").tofile(OUT/"trees.f32")
np.searchsorted(cell[o], np.arange(90 * 80 + 1)).astype("<u4").tofile(OUT/"trees.cells.u32"); print("trees", len(o), "height p50/p95", np.percentile(T[:, 2], [50, 95]).round(1))
