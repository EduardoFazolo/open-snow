"""The houses as they are: shells from the measured roofs (measure.py) and what the survey and the map know of each house.
usage: houses.py <raw> <measured.json> <data/baked>     runs after finish.py, in place: whatever the laser did not see, stations with a wheel and houses built by hand keep the shell they have.
Writes buildings.v.f32, buildings.i.u32, buildings.box.f32 and, in resort.json, houses (seed, style, storey), flues, signs. Docs: docs/HOUSES.md"""
import json, sys, unicodedata
from collections import Counter
from pathlib import Path
import numpy as np, mapbox_earcut as earcut
from scipy import ndimage as nd
from shapely import STRtree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box as rect
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
sys.path.insert(0, str(Path(__file__).parent))
import roofs
from signs import seat, short
from measure import footprints
from here import CRS, HERE, OX, OY, S as SURVEY, belt
RAW, OUT = Path(sys.argv[1]), Path(sys.argv[3]); HOUSES = SURVEY.get("houses", {}); INSIDE = HOUSES.get("within", [-1e9, -1e9, 1e9, 1e9]); UNIT = 2.75  # the looks count in storeys of this height, a house's own storey is stretched to it
meta = json.loads((OUT/"terrain.json").read_text(encoding="utf8")); W, H = meta["width"], meta["height"]; hgt = np.memmap(OUT/"height_2m.f32", "<f4", "r", shape=(H, W))
def ground(x, z): return nd.map_coordinates(hgt, [(np.atleast_1d(z) - meta["north"]) / 2 - .5, (np.atleast_1d(x) - meta["west"]) / 2 - .5], order=3, prefilter=False, mode="nearest")
F = footprints(RAW); M = json.loads(Path(sys.argv[2]).read_text(encoding="utf8")); P_ = [P for _, P, _ in F]; tree = STRtree(P_)
R = json.loads((OUT/"resort.json").read_text(encoding="utf8")); V0 = np.fromfile(OUT/"buildings.v.f32", "<f4").reshape(-1, 10); I0 = np.fromfile(OUT/"buildings.i.u32", "<u4").reshape(-1, 3); B0 = np.fromfile(OUT/"buildings.box.f32", "<f4").reshape(-1, 6)
rng = np.random.default_rng(11)

# --- which old shells and boxes stand where a house was measured -------------------------------------------------------------------------------------------
wheels = [Point(p[0], p[2]).buffer(12 if l["kind"] in ("gondola", "cable_car", "mixed_lift") else .5) for l in R["lifts"] if l["mast"] > 7 for p in (l["pts"][0], l["pts"][-1])]
for l in R["lifts"]:  # a rope nobody measured hangs as high as the houses under its first metres ask (halls.js): those stay too
    if l["kind"] in ("gondola", "cable_car", "mixed_lift") and not l.get("heads"):
        for p, q in ((l["pts"][0], l["pts"][1]), (l["pts"][-1], l["pts"][-2])): d = np.array([q[0] - p[0], q[2] - p[2]]); d /= np.hypot(*d); wheels.append(LineString([(p[0], p[2]), (p[0] + d[0] * 55, p[2] + d[1] * 55)]).buffer(7)); looks = json.loads((Path(__file__).parent/"looks.json").read_text(encoding="utf8"))
hand = [Point(*p).buffer(1.5) for w in looks for p in w.get("gone", [])] + [Point(w["x"], w["z"]).buffer(w.get("reach", 1.5)) for w in looks if "x" in w] + [Polygon([(q[0], q[2]) for q in w["great"]]) for w in looks if "great" in w] + [rect(-4030, 770, -3930, 880)]
hand = STRtree(hand); wheel = STRtree(wheels); old = {}
o = np.argsort(V0[:, 9], kind="stable"); cut = np.flatnonzero((np.diff(V0[o, 9]) != 0) | (np.hypot(np.diff(V0[o, 0]), np.diff(V0[o, 2])) > 60)) + 1; shells = np.split(o, cut); foot = []
for s in shells: w = V0[s]; w = w[(w[:, 8] == 0) & (w[:, 7] < 0)][:, [0, 2]]; foot.append(w)
mid = np.array([w.mean(0) if len(w) else (1e6, 1e6) for w in foot]); from scipy.spatial import cKDTree; near = cKDTree(mid); nearbox = cKDTree(B0[:, :2])
def guess(P, pr):
    """A roof for a house the laser never saw: the survey's height, one ridge along the house, flat on big or odd outlines."""
    r = np.array(P.minimum_rotated_rectangle.exterior.coords); e = r[1] - r[0], r[2] - r[1]; w = np.hypot(*e[0]), np.hypot(*e[1]); e, D = (e[1] / w[1], w[1]) if w[0] > w[1] else (e[0] / w[0], w[0]); c = r[:4].mean(0); ring = np.array(P.exterior.coords); g = float(np.median(ground(ring[:, 0], ring[:, 1]))); high = float(np.clip(pr.get("hauteur") or 5, 2.6, 45))
    if P.area > 700 or P.area < .75 * w[0] * w[1] or high < 3: planes, kind = [(0., 0., g + high)], "flat"
    else: k = .42; top = g + high; planes, kind = [(-s * k * e[0], -s * k * e[1], top + s * k * (e @ c)) for s in (1, -1)], "gable"
    ring = ring[::-1] if P.exterior.is_ccw else ring; p = dict(poly=ring[:-1].tolist(), kind=kind, planes=planes, up=high, cost=0); return dict(parts=[p], on=[], walls=[None] * (len(ring) - 1), ring=ring.tolist()), [p]
houses, drop, dropbox, why = [], set(), set(), Counter()
for (key, P, pr) in F:
    m = M.get(key); c = P.centroid
    if not (INSIDE[0] <= c.x <= INSIDE[2] and INSIDE[1] <= c.y <= INSIDE[3]): why["villages down in other valleys"] += 1; continue  # nobody rides there: their old shells stay, the download is dear
    if key not in M: why["laser not asked"] += 1; continue
    if len(wheel.query(P, "intersects")): why["station"] += 1; continue
    if len(hand.query(P, "intersects")): why["by hand"] += 1; continue
    L = [p for p in m["parts"] if p["up"] > 1.7 and p["cost"] < .75] if m else []
    if m and (not L or sum(Polygon(p["poly"]).area for p in L) < .35 * P.area): L = [p for p in m["parts"] if p["up"] > .4 and p["cost"] < .75]  # built into the slope: its roof is hardly above the ground there
    if not L or sum(Polygon(p["poly"]).area for p in L) < .35 * P.area: m, L = guess(P, pr); why["(built after the laser flew: roof guessed)"] += 1
    r = np.hypot(*(np.array(P.exterior.coords) - [c.x, c.y]).T).max() + 1; Q, Q1 = P.buffer(3), P.buffer(.8); mine = [i for i in near.query_ball_point([c.x, c.y], r) if len(foot[i]) and (P.distance(Point(*mid[i])) < 1.2 and np.mean([Q.contains(Point(*q)) for q in foot[i][::2]]) > .5 or np.mean([Q1.contains(Point(*q)) for q in foot[i][::2]]) > .95 or np.hypot(*(np.array(P.minimum_rotated_rectangle.centroid.coords[0]) - mid[i])) < 2 or P.buffer(-.5).contains(Point(*mid[i])) and np.mean([Q1.contains(Point(*q)) for q in foot[i][::2]]) > .25)]  # pitched shells stand on the box round the footprint
    if not mine: why["no old shell"] += 1; continue
    drop.update(mine); dropbox.update(i for i in nearbox.query_ball_point([c.x, c.y], r) if P.buffer(.2).contains(Point(*B0[i, :2]))); houses.append(dict(key=key, P=P, pr=pr, m=m, L=L))
print("houses", len(F), "rebuilt", len(houses), dict(why), "old shells replaced", len(drop), "of", len(shells))

# --- shapes ----------------------------------------------------------------------------------------------------------------------------------------------------
def turned(P):
    c = np.array(P.exterior.coords)[:-1]; return c[::-1] if P.exterior.is_ccw else c
def pieces(g, least=.02):
    return [k for k in getattr(g, "geoms", [g]) if k.geom_type == "Polygon" and k.area > least]
def level(p, x, z): h = [a * x + b * z + c for a, b, c in p["planes"]]; return max(h) if p["kind"] == "valley" else min(h)
def regions(P, planes, valley):
    """Where each plane is the roof."""
    if P.is_empty: return []
    x0, z0, x1, z1 = P.bounds; far = rect(x0 - 1, z0 - 1, x1 + 1, z1 + 1); out = []
    for i, a in enumerate(planes):
        g = P
        for j, b in enumerate(planes):
            if i == j: continue
            d = np.array(a) - b; d = -d if valley else d  # keep where d.(x, z, 1) <= 0
            n = np.hypot(d[0], d[1])
            if n < 1e-7:
                if d[2] > 0 or (d[2] == 0 and j < i): g = Polygon(); break
                continue
            m = d[:2] / n; o = -m * d[2] / n; c = np.array([(x0 + x1) / 2, (z0 + z1) / 2]); t = np.array([-m[1], m[0]]); o = o + t * ((c - o) @ t); g = g.intersection(Polygon([o + t * 300, o - t * 300, o - t * 300 - m * 300, o + t * 300 - m * 300]))
        out += [(k, a) for k in pieces(g)]
    return out
for h in houses:
    for p in h["L"]:
        p["planes"] = [tuple(a) for a in p["planes"]]; p["P"] = Polygon(p["poly"]).buffer(0); c = np.array(p["P"].exterior.coords); slope = max(np.hypot(a[0], a[1]) for a in p["planes"])
        if slope < .035 and p["kind"] in ("shed", "flat"): q = p["P"].centroid; p["kind"] = "flat"; p["planes"] = [(0., 0., level(p, q.x, q.y))]
        z = [level(p, *q) for q in c]; p["low"], p["top"], p["slope"] = min(z), max(z + ([max(level(p, *q) for g, _ in regions(p["P"], p["planes"], p["kind"] == "valley") for q in g.exterior.coords)] if len(p["planes"]) > 1 else [])), slope
    trim = [(p, max(pieces(p["P"].buffer(-.07, join_style=2).buffer(.07, join_style=2)), key=lambda k: k.area, default=None)) for p in h["L"]]  # what is thinner than 14 cm is left over from cutting
    h["L"] = [p for p, g in trim if g] or h["L"]
    for p, g in trim:
        if g and p["P"].area - g.area > .02: p["P"] = g; z = [level(p, *q) for q in np.array(g.exterior.coords)]; p["low"] = min(z)
    h["U"] = unary_union([p["P"].buffer(.01, join_style=2) for p in h["L"]])
top_of = {}
for i, (k, _, _) in enumerate(F): top_of[k] = i
at = {top_of[h["key"]]: h for h in houses}
def roof_at(i, x, z):
    """Height of the roof of house i there, if it was measured."""
    h = at.get(i); 
    if not h: return None
    p = min(h["L"], key=lambda p: p["P"].distance(Point(x, z))); return level(p, x, z) if p["P"].distance(Point(x, z)) < 1.5 else None
def hung(h, r):
    """Did the laser see balconies on this wall?"""
    ring, proof = np.array(h["m"]["ring"]), h["m"]["walls"]; m = Point(*((r["a"] + r["b"]) / 2))
    for j, w in enumerate(proof):
        e = ring[j + 1] - ring[j]
        if w and w[1] > .55 and w[2] > .45 and abs(e @ r["o"]) < .2 * np.hypot(*e) and LineString(ring[j:j + 2]).distance(m) < .5: return 1.25
        if w and len(w) > 5 and w[4] > .3 and w[5] > .6 and abs(e @ r["o"]) < .2 * np.hypot(*e) and LineString(ring[j:j + 2]).distance(m) < .5: return .7  # they lie back in the house: only their rail stands out
    return False
def walls(h):
    """All pieces of wall, each between two points along one edge of one part: with what stands on the other side."""
    out = []; me = top_of[h["key"]]; others = [i for i in tree.query(h["P"].buffer(1.2)) if i != me and P_[i].distance(h["P"]) < 1.0 and at.get(i)]
    for p in h["L"]:
        c = turned(p["P"]); n = len(c)
        for i in range(n):
            a, b = c[i], c[(i + 1) % n]; v = b - a; L = float(np.hypot(*v))
            if L < .08: continue
            t = v / L; o = np.array([-t[1], t[0]]); at_ = lambda s: a + t * s; cuts = {0., L}
            for x in h["L"]:
                if x is p or x["P"].distance(LineString([a, b])) > .06: continue
                for q in np.array(x["P"].exterior.coords):
                    if abs((q - a) @ o) < .08 and .05 < (q - a) @ t < L - .05: cuts.add(float((q - a) @ t))
            for x in [p] + ([] if len(h["L"]) == 1 else h["L"]):  # where one slope gives way to the next
                for j, A in enumerate(x["planes"]):
                    for B in x["planes"][:j]: d = np.array(A) - B; k = d[0] * t[0] + d[1] * t[1]; s = -(d[0] * a[0] + d[1] * a[1] + d[2]) / k if abs(k) > 1e-6 else -1; cuts.add(float(s)) if .1 < s < L - .1 else None
            cuts = sorted(cuts); runs = []
            for s0, s1 in zip(cuts, cuts[1:]):
                if s1 - s0 < .02: continue
                q = Point(*(at_((s0 + s1) / 2) + o * .12)); x = next((x for x in h["L"] if x is not p and x["P"].distance(q) < .02), None); hair = Point(*(at_((s0 + s1) / 2) + o * .004)); x = x or next((x for x in h["L"] if x is not p and x["P"].distance(hair) < .001), None); za, zb = level(p, *at_(s0)), level(p, *at_(s1)); under = None
                if x is not None: under = (level(x, *at_(s0)), level(x, *at_(s1)))
                if runs and runs[-1]["x"] is x: runs[-1]["s"].append(s1); runs[-1]["z"].append(zb); runs[-1]["under"].append(under and under[1])
                else: runs.append(dict(x=x, s=[s0, s1], z=[za, zb], under=[under and under[0], under and under[1]]))
            for r in runs:
                s0, s1 = r["s"][0], r["s"][-1]; pts = [at_(s) for s in np.linspace(s0, s1, max(2, int((s1 - s0) / 1.5) + 1))]; r.update(p=p, h=h, a=at_(s0), b=at_(s1), t=t, o=o, L=s1 - s0, s=[s - s0 for s in r["s"]]); r["g"] = ground(np.array([q[0] + o[0] * .3 for q in pts]), np.array([q[1] + o[1] * .3 for q in pts]))
                r["base"] = float(r["g"].max()); r["low"] = float(r["g"].min()) - 1.
                if r["x"] is not None: r["base"] = max(r["under"]); r["low"] = min(r["under"]) - .3
                else:
                    m = (r["a"] + r["b"]) / 2; z = [roof_at(k, *(m + o * .8)) for k in others if P_[k].distance(Point(*(m + o * .6))) < .5]; z = [k for k in z if k]
                    r["party"] = bool(z); r["base"] = max([r["base"]] + z)
                drop_ = float(np.ptp(r["g"])); k = 1 if r["x"] is not None or r["party"] or L < 6 else min(int(drop_ / 1.15) + 1, int(r["L"] / 3.2))
                if k > 1 and not hung(h, r):  # along a steep street a wall is stepped: every piece has its own ground floor
                    for q in range(k):
                        u0, u1 = r["L"] * q / k, r["L"] * (q + 1) / k; S = [u0] + [v for v in r["s"] if u0 + .05 < v < u1 - .05] + [u1]; g = np.interp(np.linspace(u0, u1, 5), np.linspace(0, r["L"], len(r["g"])), r["g"]); out.append(dict(r, a=r["a"] + t * u0, b=r["a"] + t * u1, L=u1 - u0, s=[v - u0 for v in S], z=[float(np.interp(v, r["s"], r["z"])) for v in S], g=g, base=float(g.max()), low=float(g.min()) - 1.))
                else: out.append(r)
    return out
T = []  # every wall of every house
for h in houses:
    h["walls"] = walls(h); T += h["walls"]; out = [r for r in h["walls"] if r["x"] is None and not r["party"]] or h["walls"]; big = [r for r in out if r["L"] > 3] or out; h["datum"] = min(r["base"] for r in big)
    main = max(h["L"], key=lambda p: p["P"].area * (p["top"] - h["datum"] > 2)); flat = main["kind"] == "flat"; rise = (main["top"] if flat else main["low"]) - h["datum"]; n = max(1, round(rise / 2.78)); known = h["pr"].get("nombre_d_etages")
    if known and flat and 2.45 <= rise / known <= 3.4: n = known
    h["storey"] = float(np.clip(rise / n, 2.45, 3.3)); h["n"] = n; h["main"] = main; h["high"] = max(p["top"] for p in h["L"]) - h["datum"]

# --- what kind of house ----------------------------------------------------------------------------------------------------------------------------------------
osm = json.loads((RAW/"vector"/"osm_houses.json").read_text(encoding="utf8"))["elements"]; from pyproj import Transformer; to = Transformer.from_crs(4326, CRS, always_xy=True); places = []
for e in osm:
    t = e.get("tags", {}); c = e if "lat" in e else e.get("center")
    if not c: continue
    kind = "shop" if t.get("shop") or t.get("amenity") == "ski_rental" else "food" if t.get("amenity") in ("restaurant", "bar", "cafe", "fast_food", "pub", "nightclub") else "service" if t.get("amenity") in ("pharmacy", "bank", "cinema", "post_office", "townhall") else "hotel" if t.get("tourism") in ("hotel", "hostel") else "chapel" if t.get("amenity") == "place_of_worship" or t.get("building") in ("church", "chapel") else None
    if kind: x, y = to.transform(c["lon"], c["lat"]); places.append(dict(kind=kind, sells=1 if t.get("amenity") == "ski_rental" else 4 if kind == "food" else 1 if t.get("shop") in ("sports", "ski", "rental", "outdoor", "bicycle") else 2 if t.get("shop") in ("clothes", "shoes", "fashion", "boutique", "jewelry", "hairdresser", "beauty", "optician") else 3, name=t.get("name"), at=Point(x - OX, OY - y)))
for q in places:
    i = [i for i in tree.query(q["at"].buffer(9)) if i in at]; i = min(i, key=lambda i: P_[i].distance(q["at"]), default=None)
    if i is not None: q["h"] = at[i]; at[i].setdefault("has", []).append(q)
CHALET, PANEL, BANDS, SHUT, TOPWOOD, GREY, HUT, WHITE, STONE = 0, 1, 2, 3, 4, 5, 6, 8, 9
def pick(k, *n): u = (int("".join(c for c in k if c.isdigit())[-7:]) * 7919 % 1009) / 1009; return n[int(u * len(n))]
kinds = Counter()
for h in houses:
    pr, k = h["pr"], h["key"]; wall = (pr.get("materiaux_des_murs") or "00").ljust(2, "0"); a = sum(p["P"].area for p in h["L"]); has = {q["kind"] for q in h.get("has", [])}; pitched = sum(p["P"].area for p in h["L"] if p["kind"] != "flat") > .5 * a; flats = pr.get("nombre_de_logements") or 0; year = int((pr.get("date_d_apparition") or "0")[:4]); alt = h["datum"]; x = h["P"].centroid.x
    old_place = alt < HOUSES.get("old_below", 0)  # the old villages and hamlets down there, not the resort
    if alt > belt(1950) and not flats: kind, s = "hut", HUT
    elif pr.get("nature") in ("Chapelle", "Eglise", "Église") or "chapel" in has and "Religieux" in str(pr.get("usage_1")): kind, s = "chapel", STONE
    elif a < 45 or pr.get("usage_1") == "Annexe" or (pr.get("construction_legere") and a < 90): kind, s = "shed", pick(k, CHALET, PANEL, HUT if alt > 1500 else CHALET)
    elif h["n"] >= 5 or (h["n"] >= 4 and (a > 260 or flats > 9)) or flats > 24:
        kind = "block"; s = PANEL if "6" in wall and not wall.startswith("3") else SHUT if "6" in wall else GREY if year >= 2000 and not pitched else BANDS if wall[0] == "3" and pick(k, 0, 0, 1) == 0 else WHITE if "5" in wall or wall[0] == "3" else pick(k, BANDS, WHITE, SHUT, WHITE)
        if pitched and wall[0] not in "35": s = pick(k, TOPWOOD, SHUT, WHITE)
    elif wall[0] in "12" and (old_place or "6" not in wall): kind, s = "stone house", STONE
    elif old_place: kind, s = "village house", STONE if wall == "00" and pick(k, 0, 0, 1) == 0 else CHALET if "6" in wall else TOPWOOD
    elif wall[0] == "6": kind, s = "wooden chalet", PANEL
    elif "hotel" in has or a > 260: kind, s = "large chalet" if pitched else "low block", (pick(k, CHALET, TOPWOOD, SHUT) if pitched else pick(k, TOPWOOD, WHITE, BANDS))
    else: kind, s = "chalet", (CHALET if pitched else pick(k, WHITE, TOPWOOD, CHALET))
    h["kind"], h["style"] = kind, s; kinds[kind] += 1
    # The colours are drawn from the seed (facade.js): how white the plaster, how light the wood, how high the stone foot. So the seed is chosen for them.
    h["want"] = np.array([.1 if wall[0] in "12" and s != STONE else .95 if s == WHITE else pick(k + "1", .5, .65, .8, .95) if s != CHALET else pick(k + "1", .2, .5, .8, .95), pick(k + "3", .04, .12, .2, .3, .5) if alt > 1500 else pick(k + "3", .06, .2, .4), pick(k + "7", .2, .5, .8)])
free = np.unique(np.float32((np.arange(40000) + .5) / 40000)); taken = {float(s) for i, s in enumerate(V0[[q[0] for i, q in enumerate(shells)], 9])}; free = np.array([s for s in free if float(s) not in taken]); tint = np.stack([(free.astype(float) * k) % 1 for k in (17.3, 53.7, 91.1)], 1); used = np.zeros(len(free), bool)
for h in houses: d = (abs(tint - h["want"]) * [1.2, 1, .5]).sum(1) + used * 9 + (abs(tint[:, 0] - .38) < .03) * .3; i = int(d.argmin()); used[i] = True; h["seed"] = float(free[i])
print("kinds", dict(kinds))

# --- balconies, shops, doors -------------------------------------------------------------------------------------------------------------------------------------
def open_ahead(r, far):
    n = r["L"]; q = Polygon([r["a"] + r["t"] * .3 + r["o"] * .5, r["b"] - r["t"] * .3 + r["o"] * .5, r["b"] - r["t"] * .3 + r["o"] * far, r["a"] + r["t"] * .3 + r["o"] * far]); me = top_of[r["h"]["key"]]
    return not any(P_[i].intersection(q).area > .03 * q.area for i in tree.query(q) if i != me) and r["h"]["U"].intersection(q).area < .05 * q.area
count = Counter()
for h in houses:
    for r in h["walls"]:
        r["balcony"] = 0
        if r["x"] is not None or r["party"] or r["L"] < 3.4 or h["kind"] in ("shed", "chapel", "hut") or min(r["z"]) - r["base"] < 4.4: continue
        if hung(h, r) and open_ahead(r, 3.5): r["balcony"] = hung(h, r); count["walls with balconies"] += 1
signs = []; shops = [q for q in places if "h" in q and q["kind"] in ("shop", "food", "service", "hotel")]
for q in shops:
    best = None
    for r in q["h"]["walls"]:
        if r["x"] is not None or r["party"] or r["L"] < 3 or r["low"] + 1 < r["base"] - 1.6 or min(r["z"]) - r["base"] < 2.5 or not open_ahead(r, 4): continue
        s = float(np.clip((np.array(q["at"].coords[0]) - r["a"]) @ r["t"], 1.4, r["L"] - 1.4)); d = np.hypot(*(np.array(q["at"].coords[0]) - r["a"] - r["t"] * s)); road = 0 if q["kind"] != "hotel" else -.2 * r["L"]
        if best is None or d + road < best[0]: best = (d + road, r, s)
    if best: r, s = best[1:]; r["shop"] = q["kind"] != "hotel" or r.get("shop", False); r.setdefault("signs", []).append((s, q["name"])); r.setdefault("sells", []).append((s, q["sells"])) if q["kind"] != "hotel" else None; count["shop walls"] += 1
for r in T:
    row = sorted((s, n) for s, n in r.get("signs", []) if n); k = len(row)
    for i, (s, n) in enumerate(row):
        room = r["L"] / k; n = short(unicodedata.normalize("NFC", n)); w = min(.27 * len(n) + .3, room - .3, 6.5)
        if w < .9: continue
        s = float(np.clip(s, max(room * i, 0) + w / 2 + .1, room * (i + 1) - w / 2 - .1)); signs.append((n, r, s, w))
print(dict(count), "signs", len(signs))

# --- corners -----------------------------------------------------------------------------------------------------------------------------------------------------
V, I, info = [], [], []
def poly(p, n, uv, k, s, tri=None):
    b = len(V); V.extend([*q, *n, *t, k, s] for q, t in zip(p, uv)); I.extend([b + j for j in t] for t in (tri if tri is not None else [(0, i, i + 1) for i in range(1, len(p) - 1)]))
def face(p, k, s, uv=None, mark=0):
    p = np.asarray(p, float); n = np.cross(p[1] - p[0], p[2] - p[0]); n /= max(np.linalg.norm(n), 1e-9); poly(p, n, uv or [(q[0], q[2]) for q in p], k, s)
    if mark: V[-len(p)][4] = mark
def slab(a, b, d, y0, y1, k, s):
    c, e = a + d, b + d; w = float(np.hypot(*(b - a))); dep = float(np.hypot(*d)); h = y1 - y0
    for p, q, L in ((c, e, w), (b, a, w), (a, c, dep), (e, b, dep)): face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], k, s, [(0, 0), (L, 0), (L, h), (0, h)])
    face([[a[0], y1, a[1]], [c[0], y1, c[1]], [e[0], y1, e[1]], [b[0], y1, b[1]]], 1 if k == 3 else k, s); face([[a[0], y0, a[1]], [b[0], y0, b[1]], [e[0], y0, e[1]], [c[0], y0, c[1]]], k, s)
def sheet(g, pl, lift, k, s, up):
    """A flat piece with holes, lying on a plane."""
    rings = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]; c = np.concatenate(rings); t = np.asarray(earcut.triangulate_float64(c, np.cumsum([len(r) for r in rings]).astype(np.uint32))).reshape(-1, 3); y = pl[0] * c[:, 0] + pl[1] * c[:, 1] + pl[2] + lift; n = np.array([-pl[0], 1., -pl[1]]); n /= np.linalg.norm(n); tri = []
    for i, j, m in t.tolist(): cr = (c[j][0] - c[i][0]) * (c[m][1] - c[i][1]) - (c[j][1] - c[i][1]) * (c[m][0] - c[i][0]); tri.append((i, m, j) if (cr > 0) == up else (i, j, m))
    poly(np.stack([c[:, 0], y, c[:, 1]], 1), n if up else -n, c, k, s, tri)
SNOW, LID = .55, .4; EAVE, WINDOW, PLAIN = 9, 11, 0; SHOP, BLANK, FLAT = 1, 2, 4
flues, table = [], []
SPACING = [3.2, 4.1, 2.85, 3.55, 3.85, 4.55, 2.7, 1.9, 3.4, 3.1]  # as in src/resort/architecture.js
HEADS = [2.17, 2.31, 2.19, 2.24, 2.3, 2.39, 2.05, 2.1, 2.3, 2.12]
def sold(r):
    """What the shops behind this wall sell, one digit to the base of 5 for every three windows: the nearest the map knows."""
    if not r.get("sells"): return 0
    n = max(1, int(r["L"] / SPACING[r["h"]["style"]] + .5)); bay = r["L"] / n; x, z = (float(np.float32(q)) for q in r["a"]); wing = (int(np.floor(x * 13 + z * 29 + .5)) & 127) + 1; code = 0
    for k in range(min(5, (n - 1 + wing) // 3 - wing // 3 + 1)): u = ((wing // 3 + k + .5) * 3 - wing) * bay; code += min(r["sells"], key=lambda q: abs(q[0] - u))[1] * 5 ** k
    return code
def raise_wall(r):
    """One wall: a level piece with its windows, what fills the gable above it, windows up there where they fit."""
    h, p, s, a, t, o = r["h"], r["p"], r["h"]["seed"], r["a"], r["t"], r["o"]; flat = p["kind"] == "flat"; st = h["storey"]; f = UNIT / st; more = .5 if flat else 0.
    if r["x"] is not None and max(z - u for z, u in zip(r["z"], r["under"])) < .15: return
    k = max(0, int(np.ceil((r["base"] - h["datum"] - .45 * st) / st))); y0 = h["datum"] + k * st; trade = r.get("shop") or (r["x"] is None and not r["party"] and r["L"] > 5 and "Commerc" in str(h["pr"].get("usage_1")) + str(h["pr"].get("usage_2"))); y0 = r["base"] - .12 if trade and abs(r["base"] - y0) < 1.7 else y0; blank = r["L"] < 1.8 or h["kind"] == "shed" and r["L"] < 4.5 or (r["x"] is not None or r["party"]) and min(r["z"]) - r["base"] < 2.2
    pt = lambda u, y: [a[0] + t[0] * u, y, a[1] + t[1] * u]; uv = lambda u, y: (u, (y - y0) * f); top = min(r["z"]) + more; low = min(r["low"], y0 - .3)
    fit = int(np.floor(((top - y0) * f + .06 - HEADS[h["style"]]) / UNIT)) + 1  # the first storey that does not fit under the eaves: it belongs to the gable, whole
    if not flat and fit > 0 and max(r["z"]) - top > 1: top = min(top, y0 + fit * st + .02 / f)
    if top < low + .15: low = top - .15
    if top > y0 + .4: face([pt(0, low), pt(r["L"], low), pt(r["L"], top), pt(0, top)], 0, s, [uv(0, low), uv(r["L"], low), uv(r["L"], top), uv(0, top)], (SHOP if r.get("shop") else 0) + (BLANK if blank else 0) + (FLAT if flat else 0) + 8 + (16 if r.get("signs") else 0) + (32 if r["x"] is None and not r["party"] and "Commerc" in str(h["pr"].get("usage_1")) + str(h["pr"].get("usage_2")) else 0) + 64 * sold(r))
    else: face([pt(0, low), pt(r["L"], low), pt(r["L"], top), pt(0, top)], 0, s, [(u + .01, max(v, 0) + .8) for u, v in (uv(0, low), uv(r["L"], low), uv(r["L"], top), uv(0, top))])
    if r["balcony"] and not blank:
        for fl in range(1, 30):
            y = y0 + fl * st
            if y + 1.9 > top - more or y < r["base"] + 1.6: 
                if y + 1.9 > top - more: break
                continue
            A, B = a, r["b"]; deep = r["balcony"]; slab(A + t * .5, B - t * .5, o * deep, y - .16, y + .04, 4, s); slab(A + t * .5 + o * (deep - .08), B - t * .5 + o * (deep - .08), o * .08, y + .04, y + 1., 3, s)
    S, Z = np.array(r["s"]), np.array(r["z"]); bow = np.diff(np.diff(Z) / np.maximum(np.diff(S), .01)) if len(S) > 2 else np.array([0.])
    if flat or Z.max() < top + .05: return
    lid = Polygon([(0, top), (r["L"], top)] + [(u, z) for u, z in zip(S[::-1], Z[::-1]) if z > top + .01]).buffer(0); panes = []
    if not blank and Z.max() - top >= 1.4:
        u = np.arange(0, r["L"], .1); z = np.interp(u, S, Z)
        for lv in range(max(1, fit), 30):
            ok = u[z > y0 + lv * st + 2.45 / f + .15]
            if y0 + lv * st < r["base"] - .4: continue
            if len(ok) < 17: break
            lo, hi = lv * UNIT + .02, lv * UNIT + 2.48; q = rect(ok[0], max(y0 + lo / f, top), ok[-1], y0 + hi / f)
            if ok[-1] - ok[0] > 1.05 * .1 * len(ok) or q.difference(lid).area > .02: continue
            lo = (q.bounds[1] - y0) * f; panes.append(q); face([pt(ok[c], y0 + (lo, hi)[d] / f) for c, d in ((0, 0), (-1, 0), (-1, 1), (0, 1))], WINDOW, s, [((ok[c] - ok[0]), (lo, hi)[d]) for c, d in ((0, 0), (-1, 0), (-1, 1), (0, 1))])
    # the windows lie in the wall, not before it: two surfaces 2 cm apart flicker through each other
    cuts = sorted({top, *(y for q in panes for y in q.bounds[1::2]), Z.max() + 1.})
    for y1, y2 in zip(cuts, cuts[1:]):
        rest = lid.intersection(rect(-1, y1, r["L"] + 1, y2))
        for q in panes: rest = rest.difference(q)
        for g in pieces(rest):
            g = g.simplify(.004)
            if g.area < .02: continue
            q = np.array(orient(g).exterior.coords)[:-1]; tri = None
            if g.convex_hull.area > g.area + .01: tri = earcut.triangulate_float64(q, np.array([len(q)], np.uint32)).reshape(-1, 3); tri = [k if np.linalg.det([q[k[1]] - q[k[0]], q[k[2]] - q[k[0]]]) > 0 else k[::-1] for k in tri]
            poly(np.array([pt(*c) for c in q]), np.array([o[0], 0., o[1]]), [(u + .01, max(v, 0)) for u, v in (uv(*c) for c in q)], PLAIN, s, tri)
def past(p, x, over):
    """Where two parts meet along a line, the overhang of each ends at that line: two slopes that meet in a ridge would cross like an X before the gable."""
    e = p["P"].exterior.intersection(x["P"].buffer(.06, join_style=2)); q = [k for k in getattr(e, "geoms", [e]) if k.geom_type in ("LineString", "LinearRing")]
    if not q: return Polygon()
    if sum(k.length for k in q) < 1.2: return Polygon()
    c = np.concatenate([np.array(k.coords) for k in q]); e = np.concatenate([np.diff(np.array(k.coords), axis=0) for k in q]); t = e[np.hypot(*e.T).argmax()]; t = t / np.hypot(*t); n = np.array([-t[1], t[0]]); m = np.median(c @ n); m = n * m + t * (c @ t).min(); w = float(np.ptp(c @ t)); n = n if x["P"].contains(Point(*(m + t * w / 2 + n * .3))) else -n if x["P"].contains(Point(*(m + t * w / 2 - n * .3))) else None
    if n is None: return Polygon()
    r = 2.6 * over + .2; box_ = lambda u: Polygon([m + t * u[0], m + t * u[1], m + t * u[1] + n * r, m + t * u[0] + n * r])
    return unary_union([box_((-r, 0)), box_((w, w + r))]).difference(p["P"].buffer(.01, join_style=2))
def cover(h):
    """The snow and the timber of the roofs, reaching over the walls as far as measured."""
    s, L = h["seed"], h["L"]; me = top_of[h["key"]]; block = [P_[i] for i in tree.query(h["P"].buffer(2.5)) if i != me and i in at]; proof = [w[0] for w in h["m"]["walls"] if w and w[0] > 0]; ring = h["m"]["walls"]; seen = [w[0] for w in ring if w]; over = float(np.clip(np.median(proof) if len(proof) > .3 * len(seen) else .45, .45, 1.6)); G = []
    if h["kind"] == "shed": over = min(over, .5)
    for p in L:
        if p["kind"] == "flat": g = [(p["P"], p["planes"][0])]
        else:
            g = p["P"].buffer(over, join_style=2, mitre_limit=2.5)
            for x in L:
                if x is not p: g = g.difference(x["P"].buffer(.005, join_style=2))
            for x in L:
                if x is not p: g = g.difference(past(p, x, over))
            for b in block: g = g.difference(b)
            q = pieces(g); g = next((k for k in sorted(q, key=lambda k: -k.area)), p["P"]).simplify(.01); p["edge"] = g; g = regions(g, p["planes"], p["kind"] == "valley")
        G.append(g)
    # a wing's roof runs on into the slope of the house it leans on
    for i, p in enumerate(L):
        if p["kind"] not in ("gable", "hip"): continue
        a = p["planes"][0]; n = np.array(a[:2]) / np.hypot(a[0], a[1]); run = np.array([-n[1], n[0]])
        for j, x in enumerate(L):
            if i == j or x["kind"] == "flat" or x["P"].distance(p["P"]) > .05 or x["top"] < p["top"] - .3: continue
            c = p["P"].centroid; e = x["P"].centroid; way = run if (np.array([e.x - c.x, e.y - c.y]) @ run) > 0 else -run; q = np.array(p["P"].exterior.coords); E = Polygon(np.concatenate([q, q + way * 14])).convex_hull.intersection(x["P"])
            if E.is_empty: continue
            mine, rest = [], []
            for gx, pl in G[j]:
                d = np.array(pl); keep = gx
                if (d[:2] @ way) < .08: rest.append((gx, pl)); continue  # only the slope that comes down towards the wing
                for pw in p["planes"][:2]:
                    for g, _ in regions(E.intersection(gx).buffer(0), p["planes"][:2], False) if not E.intersection(gx).is_empty else []:
                        if _ != pw: continue
                        for k, q_ in regions(g, [pl, pw], True):
                            if q_ == pw: mine.append((k, pw)); keep = keep.difference(k.buffer(.002))
                rest += [(k, pl) for k in pieces(keep)]
            far = [k for k, _ in mine if k.distance(p["P"]) > .1]
            if mine and not far: G[i] += mine; G[j] = rest
    for p, g in zip(L, G):
        if p["kind"] == "flat": [sheet(k, pl, LID, 1, s, True) for k, pl in g]; continue
        inner = h["U"].buffer(-.08).simplify(.1); rim = p["edge"].exterior; th = SNOW if p["slope"] < .8 else .35 if p["slope"] < 1.2 else .18
        for k, pl in g:
            sheet(k, pl, th, 1, s, True); y = lambda q: pl[0] * q[0] + pl[1] * q[1] + pl[2]
            for u in pieces(k.difference(inner).simplify(.04), .08) if h["kind"] != "shed" else []: sheet(u, pl, 0, 2, s, False)
            c = turned(k)
            for a, b in zip(c, np.roll(c, -1, 0)):
                w = float(np.hypot(*(b - a)))
                if w < .05 or rim.distance(Point(*((a + b) / 2))) > .02: continue
                ya, yb = y(a), y(b); m = (a + b) / 2; o_ = np.array([-(b - a)[1], (b - a)[0]]) / w; x = next((x for x in L if x is not p and x["P"].buffer(.02).contains(Point(*(m + o_ * .1)))), None)
                if x is not None and level(x, *m) > (ya + yb) / 2 - .05: continue  # it leans on a higher part
                o = np.array([-(b - a)[1], (b - a)[0]]) / w; eave = -(pl[0] * o[0] + pl[1] * o[1]) > .06 and abs(yb - ya) < .06 * w
                eave = eave and w > .8; g0 = -.02 if eave or w < .5 or x is not None or h["kind"] == "shed" else .2  # along an eave the gutter hides the edge
                if g0 > 0: face([[a[0], ya - .02, a[1]], [b[0], yb - .02, b[1]], [b[0], yb + .2, b[1]], [a[0], ya + .2, a[1]]], 2, s, [(0, 0), (w, 0), (w, .22), (0, .22)])
                face([[a[0], ya + g0, a[1]], [b[0], yb + g0, b[1]], [b[0], yb + th, b[1]], [a[0], ya + th, a[1]]], EAVE if eave else 1, s, [(0, 0), (w, 0), (w, th), (0, th)])
    # what stands on the roof: chimneys, housings of lifts, dormers
    n = 0
    for q in h["m"]["on"]:
        p = next((p for p in L if p["P"].buffer(.05).contains(Point(*q["at"]))), None)
        if not p or h["kind"] in ("shed", "hut") and q["area"] < 4: continue
        e = np.array(q["box"]); y = level(p, *q["at"]); a = np.arctan2(*(e[1] - e[0])[::-1])
        if q["size"][0] < 1.7 and q["size"][1] < 2.6 and .7 < q["up"] < 3.6 and q["area"] >= .5:
            if n < 4 and p["P"].buffer(-.3).contains(Point(*q["at"])): n += 1; flues.append([round(float(v), 2) for v in (q["at"][0], y, q["at"][1], a, q["size"][1] if q["size"][1] > .7 else .8, q["up"])] )
        elif q["fill"] > .55 and q["size"][0] >= 1.6 and .9 < q["up"] < 4.5:
            g = p["P"].buffer(-.15).intersection(Polygon(e))
            if g.geom_type != "Polygon" or g.area < 2.6: continue
            c = turned(g.simplify(.05)); Y = y + q["up"]; zs = [level(p, *v) for v in c]
            for a_, b_, za, zb in zip(c, np.roll(c, -1, 0), zs, np.roll(zs, -1)):
                w = float(np.hypot(*(b_ - a_)))
                if Y - .12 > max(za, zb): face([[a_[0], za, a_[1]], [b_[0], zb, b_[1]], [b_[0], Y, b_[1]], [a_[0], Y, a_[1]]], PLAIN, s, [(.01, 3), (w, 3), (w, 3 + Y - zb), (.01, 3 + Y - za)])
            g = g.buffer(.18, join_style=2)
            sheet(g, (0, 0, Y), .3, 1, s, True); sheet(g, (0, 0, Y), 0, 2, s, False); c = turned(g)
            for a_, b_ in zip(c, np.roll(c, -1, 0)): face([[a_[0], Y, a_[1]], [b_[0], Y, b_[1]], [b_[0], Y + .3, b_[1]], [a_[0], Y + .3, a_[1]]], 1, s)
for h in houses:
    for p in h["L"]:
        for r in h["walls"]: raise_wall(r) if r["p"] is p else None
    cover(h); table.append([h["seed"], h["style"]])
    for p in h["L"]: q = np.array(p["P"].minimum_rotated_rectangle.exterior.coords); e1, e2 = q[1] - q[0], q[2] - q[1]; info.append([*q[:4].mean(0), np.arctan2(e1[1], e1[0]), np.hypot(*e1) / 2, np.hypot(*e2) / 2, p["top"]])

# --- join with what stays -----------------------------------------------------------------------------------------------------------------------------------------
keep = np.ones(len(V0), bool)
for i in drop: keep[shells[i]] = False
to_ = np.cumsum(keep) - 1; I1 = to_[I0[keep[I0].all(1)]]; V = np.array(V, "<f4"); I = np.array(I, np.int64); nb = np.array([i not in dropbox for i in range(len(B0))])
# the old kinds of house get their looks written down too, so that nobody has to count boxes any more
same = lambda s, a, hh: (1 if int(s * 3) == 2 else 0) if a < 190 and hh < 10 else [2, 3, 5][int(s * 3)] if hh > 20 or a > 780 else [0, 4, 1, 3, 2, 5][int(s * 6)]
was = {t[0]: t[1] for t in R.get("houses", []) if len(t) == 2}; special = {float(np.float32(l[3])): l[2] for l in R["looks"]}; rest = []
for i, q in enumerate(shells):
    if i in drop: continue
    w = V0[q]; s = float(w[0, 9]); m = (w[:, 8] == 0) & (w[:, 7] < 0)
    if s in special or not m.any(): continue
    a = w[m][:, [0, 2]]; j = np.flatnonzero(m)[0]; floor = w[j, 1] - w[j, 7]; hh = w[min(j + 2, len(w) - 1), 7]; rest.append([s, HUT if floor > belt(1950) else same(s, MultiPolygon([]).area if len(a) < 6 else float(Polygon(a[::2]).minimum_rotated_rectangle.area), hh), 0])
if R.get("houses"): old_rest = {t[0]: t for t in R["houses"] if len(t) == 3}; rest = [old_rest.get(t[0], t) for t in rest]
# Faces of a balcony nobody sees stay out (4.7 MB): the slab's back at the wall and both ends of the handrail, where the side rail stands. src/resort/details.js counts on it: slab 5 faces, rail 4.
Vs = np.r_[V0[keep], V].astype("<f4"); Is = np.r_[I1, I + keep.sum()]; away = np.zeros(len(Vs), bool); K = Vs[:, 8]; j = 0
while j < len(K) - 47:
    if K[j] == 4 and K[j + 24] == 3: away[j + 4:j + 8] = away[j + 32:j + 40] = True; j += 48
    else: j += 1
to = np.cumsum(~away) - 1; Is = Is[~away[Is].any(1)]; Vs[~away].tofile(OUT/"buildings.v.f32"); to[Is].astype("<u4").tofile(OUT/"buildings.i.u32"); print("hidden corners left out", away.sum())
np.r_[B0[nb], np.array(info, "<f4")].astype("<f4").tofile(OUT/"buildings.box.f32")
R["looks"] = [l for l in R["looks"] if float(np.float32(l[3])) in {float(V0[q[0], 9]) for i, q in enumerate(shells) if i not in drop}]
R["houses"] = table + rest; R["flues"] = flues; R["signs"] = [[n, *(round(float(v), 2) for v in (*(r["a"] + r["t"] * s + r["o"] * .16), )), round(float(max(0, np.ceil((r["base"] - r["h"]["datum"] - .45 * r["h"]["storey"]) / r["h"]["storey"])) * r["h"]["storey"] + r["h"]["datum"] + 2.68 * r["h"]["storey"] / UNIT), 2), *(round(float(v), 4) for v in r["t"]), round(w, 2)] for n, r, s, w in signs]
R["signs"], moved = seat(R["signs"], Vs[~away], to[Is], R["houses"]); print("names put right", moved)  # over their own panes, before rails, beside whatever stands in front
(OUT/"resort.json").write_text(json.dumps(R, ensure_ascii=False), encoding="utf8")
(HERE/"survey"/"houses.json").write_text("[\n" + ",\n".join(json.dumps([h["key"], round(h["P"].centroid.x), round(h["P"].centroid.y), h["kind"], h["style"], h["n"], round(h["storey"], 2), round(h["high"], 1), h["pr"].get("materiaux_des_murs"), [q["name"] for q in h.get("has", []) if q["name"]]], ensure_ascii=False) for h in houses) + "\n]\n", encoding="utf8")
print("corners", len(V0), "->", keep.sum() + len(V), "triangles", len(I0), "->", len(I1) + len(I), "flues", len(flues), "boxes", nb.sum() + len(info))
