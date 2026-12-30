"""Real buildings, lifts, pistes and trees -> compact files for the game (same axes as bake_terrain.py)."""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, mapbox_earcut as earcut
from pyproj import Transformer
from scipy import ndimage as nd
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import split
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import CRS, FILES, LOW, OX, OY, S, X0, Y0, belt, by_hand
RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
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
# Roofs as the laser saw them (bare ground + height of what stands on it, 2 m). The map's own "hauteur" is often the highest corner, or a guess.
# Where only the trees were guessed from pictures (`canopy`) no roof was seen: a height there is a tree over the house. A house nobody measured and the map gives no height gets the middle height of
# those with as large a footprint (square metres, metres): 34,000 houses round Val d'Isere, Les 3 Vallees and Verbier, which a laser saw nearly all, and by themselves 884 hotels and blocks of flats.
# `solid`: Japan's survey marks the houses of concrete with three floors or more; they stand as high as hotels do, and never lower than three floors.
SEEN = "from" not in S or __import__("sources").measured(S["from"]); guess = lambda area, beds: 5 if "from" not in S else float(np.interp(area, *(([100, 225, 370, 560, 800], [7.3, 10.1, 12.7, 13.8, 14.4]) if beds else ([20, 45, 80, 125, 185, 270, 385, 550], [4.5, 4.8, 5.9, 6.7, 7, 7.5, 8.1, 9.5]))))
if sys.argv[3:] == ["houses"] and SEEN: sys.exit("a laser saw the roofs of this mountain: bake all of it, its raw ground is needed")
TILES = {}
def roof(P):
    """Altitudes of the roof inside a footprint with where they are, or None if nothing stood there in 2021."""
    if not SEEN: return None
    x0, z0, x1, z1 = P.bounds; X, Z = np.meshgrid(np.arange(np.floor(x0 / 2) * 2 + 1, x1 + 1, 2), np.arange(np.floor(z0 / 2) * 2 + 1, z1 + 1, 2)); Q = P.buffer(-.8); m = contains_xy(Q if Q.area > 24 else P, X, Z); X, Z = X[m], Z[m]; A = np.full(len(X), np.nan); up = np.zeros(len(X))
    ex, ey = (X + OX).astype(int), np.floor(OY - Z).astype(int); tx, ty = X0 + (ex - X0) // 2000 * 2000, Y0 + (ey - Y0) // 2000 * 2000
    for k in set(zip(tx.tolist(), ty.tolist())):
        if k not in TILES:
            f = [RAW/n/f"{k[0]}_{k[1]}.bil" for n in ("mnt", "mnh")]; TILES[k] = (np.memmap(f[0], "<f4", "r", shape=(2000, 2000)), np.memmap(f[1], "<f4", "r", shape=(1000, 1000))) if f[0].exists() and f[1].exists() else None
        if TILES[k] is None: continue
        i = (tx == k[0]) & (ty == k[1]); r, c = ((k[1] + 2000 - (OY - Z[i])) / 2).astype(int), ((X[i] + OX - k[0]) / 2).astype(int); up[i] = TILES[k][1][r, c]; A[i] = up[i] + TILES[k][0][r * 2, c * 2]
    ok = np.isfinite(A) & (A > LOW); there = ok & (up > 1.5); return (X[there], Z[there], A[there]) if ok.sum() > 2 and there.sum() > .6 * ok.sum() else None
def steps(P, deep=0):
    """Cut a big footprint where its roof really steps up or down. A pitched roof has no such line and stays whole."""
    q = roof(P) if P.area > 300 or deep else None
    if q is None or P.area < 90 or deep > 2 or len(q[0]) < 20: return [P]
    x, z, a = q; best = (0, None); c = np.array(P.exterior.coords); e = np.diff(c, axis=0); ways = {round(np.degrees(np.arctan2(v[1], v[0])) / 4) % 45 for v in e if np.hypot(*v) > 7}  # along its own walls, slanting wings included
    ways |= {(w + 22.5) % 45 for w in ways}
    for w in ways:
        u = np.array([np.cos(np.radians(w * 4)), np.sin(np.radians(w * 4))]); t = x * u[0] + z * u[1]
        for c in np.arange(t.min() + 3, t.max() - 2.9, 1):
            l, r = a[t < c], a[t >= c]
            if len(l) < 9 or len(r) < 9 or abs(np.median(l) - np.median(r)) < 2.2: continue
            gain = 1 - (l.var() * len(l) + r.var() * len(r)) / (a.var() * len(a))
            if abs(np.median(l) - np.median(r)) > 3: gain += .12  # a big step counts even beside a slanting roof
            if gain > best[0]: best = (gain, (u * c, np.array([-u[1], u[0]])))
    if best[0] < .45: return [P]
    o, n = best[1]; parts = [g for g in split(P, LineString([o - n * 3e4, o + n * 3e4])).geoms if g.area > 12]; return [w for g in parts for w in steps(g, deep + 1)] if len(parts) > 1 and min(g.area for g in parts) > 30 else [P]
seen_looks = by_hand("looks.json", []); great = [w["great"] for w in seen_looks if "great" in w]; rails = [dict(pts=w["rail"], y=w["y"]) for w in seen_looks if "rail" in w]; taken = [p for w in seen_looks for p in w.get("gone", [])]; gone = []; seen_looks = [w for w in seen_looks if "x" in w]; looks = []  # taken: shells built by hand (built.js in the mountain's folder); looks: how a building looks where neither rule nor survey can know
def under(P):
    """The lowest point of a great roof over this footprint, if most of it lies under one: nothing below may stick out through it."""
    for G in great:
        q = np.array(G); A = Polygon(q[:, [0, 2]])
        if P.intersection(A).area > .5 * P.area: a = np.linalg.lstsq(np.c_[q[:, [0, 2]], np.ones(len(q))], q[:, 1], rcond=None)[0]; return min(a[0] * x + a[1] * z + a[2] for x, z in P.exterior.coords)
rng = np.random.default_rng(7); gabled = 0; seen = [0, 0, 0]; off = []; whole = []; turned = 0
for f in json.loads((RAW/"vector"/"batiment.json").read_text()):
    g, pr = f["geometry"], f["properties"]
    for ring in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
        P = Polygon([(q[0] - OX, OY - q[1]) for q in ring[0]]).simplify(0.4)
        if not P.is_valid or P.area < 12 or P.geom_type != "Polygon": continue
        whole.append(np.array(P.minimum_rotated_rectangle.exterior.coords)[:4].mean(0)); parts, first = steps(P), float(rng.random()); seen[1] += len(parts) - 1
        for piece, P in enumerate(parts):
            P = P.simplify(.1)
            c = np.array(P.exterior.coords)[:-1]
            if np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1]) > 0: c = c[::-1] # counter-clockwise seen from above
            base = [ground(x, z) for x, z in c]; lo, floor = min(base) - 1.0, float(np.median(base)); hh = float(np.clip(pr.get("hauteur") or (max(guess(P.area, True), 10.2) if "solid" in pr else guess(P.area, "beds" in pr)), 2.6, 45)); top = floor + hh; s = float(np.float32((first + piece * .381966) % 1)); q = roof(P); pitch = None; across = False
            if not SEEN and max(base) - min(base) > 2 * hh: continue  # mapped as a building, but the ground falls twice its height under it: an open stand beside a ski jump, a stair. Real houses reach 1.6
            R = P.minimum_rotated_rectangle; r = np.array(R.exterior.coords)[:-1]; gable = P.area / R.area > 0.80 and P.area < 900 and hh < 24 and not (floor > 1950 and (pr.get("nature") or "").startswith("Industriel"))
            if q:
                was = top; D = min(np.hypot(*(r[1] - r[0])), np.hypot(*(r[2] - r[1]))); lo_, mid_, hi_ = np.percentile(q[2], [10, 50, 90]); W_ = max(np.hypot(*(r[1] - r[0])), np.hypot(*(r[2] - r[1]))); e_ = (r[1] - r[0]) / np.hypot(*(r[1] - r[0])); c_ = r.mean(0); far_ = [abs((q[0] - c_[0]) * a_ + (q[1] - c_[1]) * b_) for a_, b_ in ((e_[0], e_[1]), (-e_[1], e_[0]))]; fall = [-np.corrcoef(f_, q[2])[0, 1] if len(q[2]) > 11 and f_.std() > 0 and q[2].std() > 0 else 0 for f_ in far_]; first_long = np.hypot(*(r[1] - r[0])) >= np.hypot(*(r[2] - r[1])); down_long, down_short = (fall if first_long else fall[::-1]); across = bool(down_long > .45 and down_long > down_short + .3); D = W_ if across else D; turned += across; gable = gable and hi_ - lo_ > .6; pitch = float(np.clip((hi_ - lo_) * 1.25, .5, .4 * D)) if gable else None
                top = max(float(mid_) + (pitch / 2 if gable else 0), floor + 2.3); cap = under(P)
                if cap: top, gable, pitch = max(min(top, cap - .9), floor + 2.3), False, None
                hh = top - floor; seen[0] += 1; off.append(was - top)
            seen[2] += 1
            def wall(pts, y1s):
                m = len(pts)
                for i in range(m):
                    a, b = pts[i], pts[(i + 1) % m]; L = float(np.hypot(*(b - a)))
                    if L < 0.05: continue
                    face([[a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], y1s, b[1]], [a[0], y1s, a[1]]], 0, s, [(0, lo - floor), (L, lo - floor), (L, y1s - floor), (0, y1s - floor)])
                    t = (b - a) / L; o = np.array([-t[1], t[0]]); mid = (a + b) / 2 + o * 0.5
                    if P.contains(Point(*mid)): o = -o
                    if (floor < 1950 or "from" in S and not (pr.get("nature") or "").startswith("Industriel")) and L > 6.5 and hh > 5.0 and (L > 11 or s > 0.4) and s * 7.13 % 1 < S.get("balconies", 1) ** (.5 if "beds" in pr else 1):
                        for fl in range(1, int((y1s - floor - 1.6) / 2.75) + 1):
                            y = floor + fl * 2.75; slab(a + t * 0.5, b - t * 0.5, o * 1.25, y - 0.16, y + 0.04, 4, s); slab(a + t * 0.5 + o * 1.17, b - t * 0.5 + o * 1.17, o * 0.08, y + 0.04, y + 1.0, 3, s)
            if gable:
                gabled += 1
                if (np.hypot(*(r[1] - r[0])) < np.hypot(*(r[2] - r[1]))) != across: r = np.roll(r, -1, 0)
                if np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]) > 0: r = r[[1, 0, 3, 2]]
                a, b, c2, d = r; L, D = np.hypot(*(b - a)), np.hypot(*(c2 - b)); rise = min(pitch or D * 0.5 * 0.42, hh * 0.45); eave = top - rise; wall(r, eave); u, v = (b - a) / L, (c2 - b) / D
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
            look = next((w["style"] for w in seen_looks if np.hypot(mid[0] - w["x"], mid[1] - w["z"]) < w.get("reach", 1.5)), 7 if floor > 1950 and (pr.get("nature") or "").startswith("Industriel") else None)
            if any(np.hypot(mid[0] - x, mid[1] - z) < 1 for x, z in taken): gone.append(float(np.float32(s)))
            if look is not None: looks.append([round(float(mid[0]), 1), round(float(mid[1]), 1), look, float(np.float32(s))])
            info.append([*mid, float(np.arctan2(e1[1], e1[0])), float(np.hypot(*e1) / 2), float(np.hypot(*e2) / 2), top])
ONLY = sys.argv[3:] == ["houses"]  # bake_resort.py <raw> mountains/<id>/maps houses: only the houses anew, on the ground as it lies there; all other maps stay
ONLY or np.array(whole, "<f4").tofile(OUT/"houses.f32"); np.array(V, "<f4").tofile(OUT/"buildings.v.f32"); np.array(I, "<u4").tofile(OUT/"buildings.i.u32"); np.array(info, "<f4").tofile(OUT/"buildings.box.f32")
print("ridges across the long side", turned, "; buildings with a look of their own", len(looks)); print("roof height from the laser on", seen[0], "of", seen[2], "shells,", seen[1], "extra steps; the map was off by (5, 25, 50, 75, 95 %)", np.percentile(off or [0], [5, 25, 50, 75, 95]).round(1), "m, over 3 m on", int((np.abs(off) > 3).sum()))
print("buildings", len(info), "gabled", gabled, "tris", len(I) // 3)
if ONLY: was = json.loads((OUT/"resort.json").read_text()); (OUT/"resort.json").write_text(json.dumps(was | dict(looks=looks, great=great, rails=rails, gone=gone), ensure_ascii=False)); sys.exit()

to = Transformer.from_crs(4326, CRS, always_xy=True); osm = json.loads((RAW/"vector"/"osm_ski.json").read_text())["elements"]
def line(e): a, b = to.transform([p["lon"] for p in e["geometry"]], [p["lat"] for p in e["geometry"]]); return [[round(x - OX, 1), round(OY - y, 1)] for x, y in zip(a, b)]
# True pylons, rope heights and sag from the laser (tools/resort/pylons.py). What was built after the 2021 flight keeps its map line, on masts of the usual measured height.
laser = by_hand("pylons.json", [])
def usual(*names):
    h = [t["high"] - 2 for r in laser if r.get("heavy") and kinds.get(r["at"]) in names for t in r["towers"] if t["y"]]; return round(float(np.median(h)), 1) if h else 14 if "gondola" in names else 11  # no laser: as high as they usually are
kinds = dict(enumerate(e["tags"].get("aerialway") for e in osm if e["type"] == "way" and e.get("tags", {}) and (e["tags"].get("aerialway") or ("funicular" if e["tags"].get("railway") == "funicular" else None)) not in (None, "station")))
tall = dict(gondola=usual("gondola"), mixed_lift=usual("mixed_lift", "gondola"), chair_lift=usual("chair_lift"), cable_car=28); print("usual masts", tall)
def hang(p, r):
    """Feet, heads, sag of every span and half the distance between the ropes, from one end of a lift to the other."""
    T = r["towers"]; up = [t["y"] - ground(t["x"], t["z"]) for t in T if t["y"]]; usual_ = float(np.median(up)); feet = [p[0]] + [t.get("foot") or [t["x"], t["z"]] for t in T] + [p[-1]]; at = [p[0]] + [[t["x"], t["z"]] for t in T] + [p[-1]]; Y = [None] + [t["y"] for t in T] + [None]; low = 5.0 if r["heavy"] else 3.6
    for k, near in ((0, 1), (-1, -2)): h = Y[near] - ground(*at[near]) if Y[near] else low; Y[k] = r["ends"][k] or ground(*at[k]) + min(max(h, 3.6), low)
    for k, y in enumerate(Y):  # behind trees: the usual height, but never under the straight line between its neighbours
        if y is None: a = max(j for j in range(k) if Y[j] is not None); b = min(j for j in range(k + 1, len(Y)) if Y[j] is not None); f = np.hypot(*np.subtract(at[k], at[a])) / max(np.hypot(*np.subtract(at[b], at[a])), 1); Y[k] = max(ground(*at[k]) + usual_, Y[a] + (Y[b] - Y[a]) * f)
    Y = [max(y, ground(*q) + (4.0 if r["heavy"] else 3.2)) for y, q in zip(Y, at)]  # winter snow lies a metre deep, but nobody lets it bury a station
    D = [float(np.hypot(*np.subtract(b, a))) for a, b in zip(at, at[1:])]; S = [0.0] + [t["s"] for t in T] + [None]; dips = {(c[0], c[1]): c[2] for c in r["spans"]}
    loose = r.get("slack", 1.3e-4); sag = [next((v for (a, b), v in dips.items() if S[k] is not None and abs(a - S[k]) < .2 and abs(b - a - d) < 3), loose * d * d) for k, d in enumerate(D)]
    if not r["heavy"]:  # a drag lift with too few poles on the map runs into the snow: say so and let the game space the poles
        f = np.linspace(0, 1, 21); low = min(float(np.min([Y[k] + (Y[k + 1] - Y[k]) * u - 4 * sag[k] * u * (1 - u) - ground(*(np.array(at[k]) + np.subtract(at[k + 1], at[k]) * u)) for u in f])) for k in range(len(D)))
        if low < 1.5: print(r["name"], "has too few poles on the map: rope", round(low, 1), "m over the snow"); return None
    return feet, [[round(x, 1), round(y, 2), round(z, 1)] for (x, z), y in zip(at, Y)], [round(v, 2) for v in sag]
lines = json.loads((OUT/"run_lines.json").read_text())  # where the runs really go, found by bake_terrain.py
lifts, pistes, peaks = [], [], []
for e in osm:
    t = e.get("tags", {}); k = t.get("aerialway") or ("funicular" if t.get("railway") == "funicular" else None)
    if e["type"] == "way" and k and k != "station":
        p = line(e)
        if ground(*p[0]) > ground(*p[-1]): p = p[::-1]
        r = next((r for r in laser if r["at"] == len(lifts)), {}); extra = {}
        if "towers" in r:
            assert r["name"] == t.get("name", "") and np.hypot(*np.subtract(r["start"], p[0])) < 3, ("pylons.json belongs to another map", r["name"])
            if h := hang(p, r): p, heads, sag = h; extra = dict(heads=heads, sag=sag); extra.update(half=r["half"]) if r["half"] else None
        for key, tag in (("flow", "aerialway:capacity"), ("minutes", "aerialway:duration")):
            try: extra[key] = float(t[tag])
            except (KeyError, ValueError): pass
        lifts.append(dict(name=t.get("name", ""), kind=k, seats=t.get("aerialway:occupancy", ""), pts=[[x, round(ground(x, z), 1), z] for x, z in p], mast=tall.get(k, 6), **extra))
    if e["type"] == "way" and "piste:type" in t: pistes.append(dict(name=t.get("name") or t.get("piste:name") or "", kind=t["piste:type"], level=t.get("piste:difficulty", ""), area=t.get("area") == "yes", pts=lines.get(str(e["id"])) or line(e)))
    if e["type"] == "node" and t.get("natural") in ("peak", "saddle", "volcano") and t.get("name"):
        x, y = to.transform(e["lon"], e["lat"]); peaks.append(dict(name=t["name"], ele=t["ele"].split(";")[0].strip() if "ele" in t else None, x=round(x - OX, 1), z=round(OY - y, 1)))
(OUT/"resort.json").write_text(json.dumps(dict(lifts=lifts, pistes=pistes, peaks=peaks, looks=looks, great=great, rails=rails, gone=gone), ensure_ascii=False)); print("lifts", len(lifts), "pistes", len(pistes), "peaks", len(peaks))

# Trees: one per crown top in the lidar canopy, kept off pistes, roofs, out of buildings and off the ropes of lifts.
def tile(xy):
    x, y = xy; m = np.fromfile(RAW/"mnh"/f"{x}_{y}.bil", "<f4").reshape(1000, 1000); m = np.where((m > 0) & (m < 45), m, 0); s = nd.gaussian_filter(m, 0.7)
    r, c = np.nonzero((s == nd.maximum_filter(s, 3)) & (m > 3.0)); return np.stack([x + (c + .5) * 2 - OX, OY - (y + 2000 - (r + .5) * 2), m[r, c]], 1)
with ThreadPoolExecutor(6) as ex: T = np.concatenate(list(ex.map(tile, FILES)))
# Where no survey measured the crowns, the heights were guessed from pictures and neighbouring crowns run into one: half the tops are missing. So such a wood is filled up, each tree as far from the next
# as trees of its height stand. All of it within 600 m of runs and lifts, less and less up to 1.8 km: from there on nobody counts them.
if not SEEN:
    from scipy.spatial import cKDTree
    ways = cKDTree(np.array([(p[0], p[-1]) for r in pistes + lifts for p in r["pts"]], np.float64))
    def filled(xy):
        x, y = xy; m = np.fromfile(RAW/"mnh"/f"{x}_{y}.bil", "<f4").reshape(1000, 1000); m = np.where((m > 3) & (m < 45), m, 0); g = np.arange(0, 1000, 25) * 2 + 25.; q = np.stack(np.meshgrid(x + g - OX, OY - (y + 2000 - g)), -1)
        some = np.random.default_rng([x, y]); share = np.clip((1800 - nd.zoom(ways.query(q)[0], 25, order=1, mode="nearest", grid_mode=True)) / 1200, 0, 1); free = (m > 0) & (some.random(m.shape) < share); new = []
        old = T[(T[:, 0] >= x - OX) & (T[:, 0] < x + 2000 - OX) & (T[:, 1] > OY - y - 2000) & (T[:, 1] <= OY - y)]; stands = np.zeros(m.shape, bool); stands[np.clip(((old[:, 1] - OY + y + 2000) / 2).astype(int), 0, 999), np.clip(((old[:, 0] + OX - x) / 2).astype(int), 0, 999)] = True
        for _ in range(6):
            ok = free & (nd.distance_transform_edt(~stands) * 2 > 3.5 + .2 * m) if stands.any() else free; u = np.where(ok, some.random(m.shape), 0); r, c = np.nonzero(ok & (u == nd.maximum_filter(u, 5))); stands[r, c] = True
            new.append(np.stack([x + (c + some.random(len(c))) * 2 - OX, OY - (y + 2000 - (r + some.random(len(r))) * 2), m[r, c] * (.8 + .25 * some.random(len(r)))], 1))
        return np.concatenate(new)
    was = len(T)
    with ThreadPoolExecutor(4) as ex: T = np.concatenate([T, *ex.map(filled, FILES)])
    print("trees between the tops that ran together:", len(T) - was, "beside", was)
B = np.array(info); from scipy.spatial import cKDTree
near = cKDTree(B[:, :2]).query(T[:, :2], k=4, distance_upper_bound=40); ok = np.ones(len(T), bool)
for d, i in zip(near[0].T, near[1].T):
    v = i < len(B); b = B[np.where(v, i, 0)]; dx, dz = T[:, 0] - b[:, 0], T[:, 1] - b[:, 1]; c, s = np.cos(b[:, 2]), np.sin(b[:, 2]); ok &= ~(v & (abs(dx * c + dz * s) < b[:, 3] + 1.5) & (abs(-dx * s + dz * c) < b[:, 4] + 1.5))
rope = np.unpackbits(np.fromfile(OUT/"ropes.bits", np.uint8), count=W * H).reshape(H, W); ok &= rope[np.clip(((T[:, 1] - meta["north"]) // 2).astype(int), 0, H - 1), np.clip(((T[:, 0] - meta["west"]) // 2).astype(int), 0, W - 1)] == 0; del rope  # a lift's own ropes (tools/mountain/ropes.py)
gr = ctl[np.clip(((T[:, 1] - meta["north"]) / 4).astype(int), 0, H // 2 - 1), np.clip(((T[:, 0] - meta["west"]) / 4).astype(int), 0, W // 2 - 1), 0]; ok &= gr < 70; T = T[ok]
y = nd.map_coordinates(hgt, [(T[:, 1] - meta["north"]) / 2 - .5, (T[:, 0] - meta["west"]) / 2 - .5], order=1, mode="nearest"); ok = y < belt(2450); T, y = T[ok], y[ok]
NX = -(-W // 100); cell = ((T[:, 1] - meta["north"]) // 200).astype(int) * NX + ((T[:, 0] - meta["west"]) // 200).astype(int); o = np.argsort(cell, kind="stable"); np.stack([T[o, 0], y[o], T[o, 1], T[o, 2]], 1).astype("<f4").tofile(OUT/"trees.f32")
np.searchsorted(cell[o], np.arange(NX * -(-H // 100) + 1)).astype("<u4").tofile(OUT/"trees.cells.u32"); print("trees", len(o), "height p50/p95", np.percentile(T[:, 2], [50, 95]).round(1))
