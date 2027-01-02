"""Fetch the real ground, woods, photos, houses, roads, runs and lifts of a mountain whose `survey` names open sources (`from`, see sources.py), and lay them out as the bakes want them
(the table "Elsewhere" in docs/MOUNTAINS.md).   MOUNTAIN=<id> python3 tools/mountain/fetch.py <raw> [map,wide,far,near,photos]     Goes on where it stopped.
Where a fine survey ends (a border), the coarser one behind it is lifted to meet it: their difference is spread out from the seam and fades over a kilometre, so no step is left and the
coarse land keeps its own heights further off."""
import json, re, sys, time, unicodedata
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent)); from here import COUNTRY, CRS, FAR, FILES, HIGH, LOW, S, T, WIDE, X0, X1, Y0, Y1
import sources
RAW = Path(sys.argv[1]); ask = sys.argv[2].split(",") if len(sys.argv) > 2 else ["map", "wide", "far", "near"]; begun = time.time()
FROM = [sources.ALL[n](RAW, CRS) for n in S["from"]]; soft = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1))
for s in FROM: s.whole = [WIDE[0] - 1000, WIDE[1] - 1000, WIDE[2] + 1000, WIDE[3] + 1000] if s.crs == CRS else None
def say(*a): print(f"{time.time() - begun:5.0f} s", *a, flush=True)
def save(f, a): f.parent.mkdir(parents=True, exist_ok=True); t = f.with_suffix(".part"); a.astype("<f4").tofile(t); t.replace(f)

# --- one land out of several surveys -----------------------------------------------------------------------------------------------------------------------
def spread(d, ok):
    """d where ok, and smoothly on from there everywhere else: halved until something is known, then back up."""
    if min(d.shape) < 3 or ok.all(): return np.where(ok, d, 0 if not ok.any() else d[ok].mean())
    h, w = d.shape; H, W = -(-h // 2) * 2, -(-w // 2) * 2; p = np.pad(np.where(ok, d, 0), ((0, H - h), (0, W - w))).reshape(H // 2, 2, W // 2, 2).sum((1, 3)); n = np.pad(ok, ((0, H - h), (0, W - w))).reshape(H // 2, 2, W // 2, 2).sum((1, 3))
    c = spread((p / np.maximum(n, 1)).astype(np.float32), n > 0); out = np.empty((h, w), np.float32)
    for r in range(0, h, 500):  # in bands: the places alone would take a gigabyte
        y, x = np.ogrid[r:min(r + 500, h), :w]; out[r:r + 500] = np.where(ok[r:r + 500], d[r:r + 500], nd.map_coordinates(c, np.broadcast_arrays((y - .5) / 2, (x - .5) / 2), order=1, mode="nearest", output=np.float32))
    return out
def inward(ok):
    """How many cells it is from each cell of ok to the nearest that is not. On a large map in blocks of four, never too far."""
    k = 4 if max(ok.shape) > 3000 and not any(n % 4 for n in ok.shape) else 1
    if k == 1: return nd.distance_transform_edt(ok).astype(np.float32)
    h, w = ok.shape; d = np.maximum(nd.distance_transform_edt(ok.reshape(h // k, k, w // k, k).all((1, 3))).astype(np.float32) - .5, 0) * k; return nd.zoom(d, k, order=1, mode="nearest", grid_mode=True) * ok
def beside(a, b, px):
    """How far b lies beside its place, held against a where both are: metres east and south to move it by. An old grid turned into a new one is easily some metres off."""
    if max(a.shape) > 1500:  # half a dozen squares, well apart, say it as well as all of it
        q = [(y, x) for y in range(0, a.shape[0], 1000) for x in range(0, a.shape[1], 1000) if (np.isfinite(a[y:y + 1000:9, x:x + 1000:9]) & np.isfinite(b[y:y + 1000:9, x:x + 1000:9])).mean() > .3]
        got = [w for y, x in q[::max(len(q) // 6, 1)] if (w := beside(a[y:y + 1000, x:x + 1000], b[y:y + 1000, x:x + 1000], px)).any()]; return np.median(got, 0) if got else np.zeros(2)
    ok = nd.binary_erosion(np.isfinite(a) & np.isfinite(b), iterations=4); way = np.zeros(2)
    if ok.sum() < 4000: return way
    blur = lambda m: nd.gaussian_filter(np.where(np.isfinite(m), m, np.nanmean(m)), 10 / px); A, B = blur(a), blur(b)
    for _ in range(6):
        q = nd.shift(B, way[::-1] / px, order=1, mode="nearest"); gy, gx = np.gradient(q, px); d = A - q; d = d - nd.gaussian_filter(np.where(ok, d, 0), 150 / px) / np.maximum(nd.gaussian_filter(ok.astype(np.float32), 150 / px), 1e-3)  # ice that has gone is no shift
        m = ok & (np.hypot(gx, gy) > .3); w = 1 / (1 + (d[m] / 2) ** 2); G = np.stack([gx[m], gy[m]], 1); way -= np.linalg.solve((G * w[:, None]).T @ G + 1e-6 * np.eye(2), (G * w[:, None]).T @ d[m])
    return np.clip(way, -30, 30)
def over(a, b, px, melt=200, fade=2000):
    """The better survey a over b. b is moved to its place and lifted to a's height; inside its last `melt` metres a goes over into it, and further than `fade` from a it stands as it was measured."""
    ok = np.isfinite(a)
    if ok.all(): return a
    if not ok.any(): return b
    way = beside(a, b, px); say(f"the coarser survey lay {way[0]:.1f} m east and {way[1]:.1f} m south of its place"[:80] if (way != 0).any() else "no common ground to compare")
    if (abs(way) > .1).any(): there = np.isfinite(b); b = np.where(nd.shift(there.astype(np.float32), way[::-1] / px, order=1, mode="nearest") > .99, nd.shift(np.where(there, b, 0), way[::-1] / px, order=1, mode="nearest"), np.nan)
    known = nd.binary_erosion(ok & np.isfinite(b), iterations=2, border_value=1); d = np.where(known, np.nan_to_num(a) - np.nan_to_num(b), 0).astype(np.float32); s = 40 / px
    d = nd.gaussian_filter(spread(nd.gaussian_filter(d, s) / np.maximum(nd.gaussian_filter(known.astype(np.float32), s), 1e-3), known), s / 2); d *= 1 - soft(inward(~ok) * np.float32(px / fade)); c = b + d; del d; w = soft(inward(ok) * np.float32(px / melt))
    return np.where(np.isfinite(c), np.where(ok, np.nan_to_num(a) * w + np.nan_to_num(c) * (1 - w), c), a).astype(np.float32)
def land(box, px):
    all_ = []; best = None
    for s in [s for s in FROM if s.has("ground")]:
        if hasattr(s, "only"): s.only = holes(best, box, px, s.crs) if best is not None else None
        a = s.read("ground", box, px); all_.append(a); best = np.isfinite(a) if best is None else best | np.isfinite(a)
    out = all_.pop()
    while all_: out = over(all_.pop(), out, px)
    if not np.isfinite(out).all(): say(f"no ground on {np.mean(~np.isfinite(out)):.2%}"); out = out[tuple(nd.distance_transform_edt(~np.isfinite(out), return_distances=False, return_indices=True))]
    return out
def holes(known, box, px, crs):
    """For a server that is slow: is an older survey needed in this square of its grid? Within a kilometre of any 500 m where more than a thousandth is still unknown (a stream's width of water is left to the last survey)."""
    from rasterio.warp import transform_bounds; k = 500 // px; h, w = known.shape; gap = nd.binary_dilation(known[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k).mean((1, 3)) < .999, np.ones((5, 5)))
    def needed(q): x0, y0, x1, y1 = transform_bounds(sources.grid(crs), sources.grid(CRS), *q); return bool(gap[max(int((box[3] - y1) // 500), 0):max(int((box[3] - y0) // 500) + 1, 0), max(int((x0 - box[0]) // 500), 0):max(int((x1 - box[0]) // 500) + 1, 0)].any())
    return needed

def wide():
    """The 40 km round the origin: ground at 5 m, woods at 10 m."""
    G = [(RAW/"peaks"/f"{k}_{x}_{y}.bil", x, y) for k in ("ground", "plain") for x in range(WIDE[0], WIDE[2], 5000) for y in range(WIDE[1], WIDE[3], 5000)]
    if not all(f.exists() for f, _, _ in G):
        a = land(WIDE, 5); say(f"wide ground {a.min():.0f} to {a.max():.0f} m")
        for f, x, y in G: r, c = (WIDE[3] - y) // 5, (x - WIDE[0]) // 5; save(f, a[r - 1000:r, c:c + 1000])
    for x in range(WIDE[0], WIDE[2], 5000):
        for y in range(WIDE[1], WIDE[3], 5000):
            f = RAW/"peaks"/f"wood_{x}_{y}.bil"
            if not f.exists(): save(f, first("trees", (x, y, x + 5000, y + 5000), 10, 0))
    say("wide woods")
def first(what, box, px, none):
    """What the best source that knows says, place by place."""
    n = round((box[3] - box[1]) / px), round((box[2] - box[0]) / px); out = np.full((3, *n) if what == "photo" else n, np.nan, np.float32)
    for s in FROM:
        if s.has(what) and not np.isfinite(out).all(): a = s.read(what, box, px); out = np.where(np.isfinite(out), out, a)
    return np.where(np.isfinite(out), out, none)
def far():
    """The 100 km round the origin at 25 m. The best of it lies in the wide map already: here one even survey is enough."""
    s = [s for s in FROM if s.has("ground")][-1]
    for x in range(FAR[0], FAR[2], 25000):
        for y in range(FAR[1], FAR[3], 25000):
            f = RAW/"far"/f"{x}_{y}.bil"
            if not f.exists(): save(f, s.read("ground", (x, y, x + 25000, y + 25000), 25))
    say("far ground")

# --- the near land -----------------------------------------------------------------------------------------------------------------------------------------
M, MELT = 224, 200  # metres each file knows of its neighbours, so that they meet; over so many metres the fine survey goes over into the wide land, where it ends
class Coarse:
    """The wide land read between its points."""
    def __init__(self):
        self.a = np.empty((8000, 8000), np.float32)
        for i in range(8):
            for j in range(8): self.a[(7 - j) * 1000:(8 - j) * 1000, i * 1000:(i + 1) * 1000] = np.fromfile(RAW/"peaks"/f"ground_{WIDE[0] + i * 5000}_{WIDE[1] + j * 5000}.bil", "<f4").reshape(1000, 1000)
    def at(self, box):
        r, c = (WIDE[3] - np.arange(box[3] - .5, box[1], -1)) / 5 - .5, (np.arange(box[0] + .5, box[2]) - WIDE[0]) / 5 - .5; r0, c0 = max(int(r[0]) - 8, 0), max(int(c[0]) - 8, 0)
        s = nd.spline_filter(self.a[r0:int(r[-1]) + 10, c0:int(c[-1]) + 10], 3, output=np.float32); return nd.map_coordinates(s, np.meshgrid(r - r0, c - c0, indexing="ij"), order=3, prefilter=False, mode="nearest")
def near():
    import os; coarse, houses = None, roofs(); many = 0
    for x, y in FILES:
        k = f"{x}_{y}"; g, t = RAW/"mnt"/f"{k}.bil", RAW/"mnh"/f"{k}.bil"; box = (x - M, y - M, x + T + M, y + T + M); a = None
        if not g.exists():
            a = np.full((T + 2 * M,) * 2, np.nan, np.float32)
            for s in FROM:
                if s.has("fine") and not np.isfinite(a).all(): q = s.read("fine", box, 1); a = np.where(np.isfinite(a), a, np.where((q > LOW) & (q < HIGH), q, np.nan))
            if not np.isfinite(a).all(): coarse = coarse or Coarse(); c = coarse.at(box); w = soft(nd.distance_transform_edt(np.isfinite(a)) / MELT); a = (c + (np.nan_to_num(a) - c) * w).astype(np.float32)
            save(g, a[M:-M, M:-M])
        if not t.exists():
            bare = np.pad(np.fromfile(g, "<f4").reshape(T, T), M, mode="edge") if a is None else a; seen = first("trees", box, 1, 0)
            for s in FROM:
                if s.has("up"): up = s.read("up", box, 1); ok = np.isfinite(up); seen = np.where(ok, np.clip(up, 0, 79), seen); break  # from one flight: nothing to be doubted
                if not s.has("top"): continue
                up = s.read("top", box, 1) - bare; ok = np.isfinite(up)
                # The two surveys were flown years apart: on cliffs and glaciers they differ by metres where nothing grows. What stands there must also be seen as a wood from above, or be a house.
                real = nd.maximum_filter(seen, 13) >= 1; real |= houses(box); seen = np.where(ok, np.where(real, np.clip(up, 0, 79), 0), seen); break
            save(t, seen[M:-M, M:-M].reshape(T // 2, 2, T // 2, 2).max((1, 3)))
        many += 1
        if many % 8 == 0: say(f"near {many} of {len(FILES)}")
    say("near land")
def photos():
    """Photos from the air, 2 m a dot. Only the loose stones ask for them (docs/STONES.md): no step of make.mjs does."""
    for x, y in FILES:
        p = RAW/"ortho"/f"{x}_{y}.jpg"
        if not p.exists(): q = first("photo", (x, y, x + T, y + T), 2, 0); p.parent.mkdir(parents=True, exist_ok=True); i = Image.fromarray(np.clip(q, 0, 255).astype(np.uint8).transpose(1, 2, 0)).resize((T, T), Image.BICUBIC); i.save(p.with_suffix(".part"), "JPEG", quality=92); p.with_suffix(".part").replace(p)
    say("photos")
def roofs():
    from PIL import ImageDraw
    B = [np.array(r[0]) for f in json.loads((RAW/"vector"/"batiment.json").read_text()) for r in (f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiPolygon" else [f["geometry"]["coordinates"]])]; mid = np.array([b.mean(0) for b in B]).reshape(-1, 2)
    def drawn(box):
        im = Image.new("1", (round(box[2] - box[0]), round(box[3] - box[1]))); d = ImageDraw.Draw(im)
        for i in np.nonzero((mid[:, 0] > box[0] - 99) & (mid[:, 0] < box[2] + 99) & (mid[:, 1] > box[1] - 99) & (mid[:, 1] < box[3] + 99))[0]: d.polygon([(x - box[0], box[3] - y) for x, y in B[i]], fill=1)
        return nd.binary_dilation(np.asarray(im), iterations=2)
    return drawn

# --- the map: runs, lifts, houses, roads, ice (OpenStreetMap, ODbL) ----------------------------------------------------------------------------------------
def overpass(name, ways, out, box):
    f = RAW/"vector"/f"{name}.json"
    if f.exists(): return json.loads(f.read_text())["elements"]
    import subprocess; from rasterio.warp import transform_bounds
    w, s, e, n = transform_bounds(CRS, 4326, *box, densify_pts=21); q = f"[out:json][timeout:180][bbox:{s:.4f},{w:.4f},{n:.4f},{e:.4f}];({ways});out {out};"; f.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["curl", "-sS", "--fail", "-m", "300", "--retry", "5", "--retry-delay", "20", "--retry-all-errors", "-A", "map-reader/1.0", "-H", "Accept: application/json", "--data-urlencode", "data=" + q, "https://overpass-api.de/api/interpreter"], capture_output=True, check=True)
    d = json.loads(r.stdout); assert "elements" in d and "error" not in str(d.get("remark", "")), d.get("remark"); f.write_text(json.dumps(d)); time.sleep(5); say(name, len(d["elements"])); return d["elements"]
TONGUES = dict(CH=("de", "fr", "it"), FR=("fr",), IT=("it",), AT=("de",), DE=("de",), ES=("es", "ca"), AD=("ca",), US=("en",), CA=("en", "fr"), NZ=("en",), JP=("en",), NO=("no", "nb"), SE=("sv",), CL=("es",), AR=("es",)); read_it = lambda s: bool(s) and all(ord(c) < 0x250 for c in s if c.isalpha())
def called(t, summit=False):
    """One name in letters the game can write: where the map gives several, that of the country's own language, else the first; without what stands in brackets ("Pete'S Bowl" is Pete's), and of a summit without the name of its part."""
    n = t.get("name") or t.get("piste:name") or ""; own = [t.get("name:" + k) for k in TONGUES.get(COUNTRY, ())]
    if not read_it(n): n = next((v for v in [*own, t.get("name:en"), *[v for k, v in t.items() if k.startswith("name:") and k.endswith(("Latn", "_rm"))]] if read_it(v)), "")
    if re.search(r"\s/\s|[^\d\s]/|/[^\d\s]", n): n = next((v for v in own if read_it(v) and "/" not in v), re.split(r"\s*/\s*", n)[0])
    n = re.sub(r"\s*\([^)]*\)?\s*$", "", n) or n; n = re.sub(r"(?<=[a-z]{2})(['’])S\b", r"\1s", n); return re.split(r"\s+[-–]\s+", n)[0].strip() if summit else n.strip()
def summits(nodes):
    """Summits and passes with a name of their own, each once: no points of the survey ("P 3824"), and of several with one name within a kilometre the highest."""
    high = lambda e: float((re.findall(r"\d+(?:\.\d+)?", e["tags"].get("ele", "").replace(",", ".")) or [0])[0]); plain = lambda n: "".join(c for c in unicodedata.normalize("NFD", n.casefold()) if c.isalnum()); kept = []
    for e in sorted(nodes, key=lambda e: (high(e), e["tags"].get("natural") == "volcano"), reverse=True):
        n = called(e["tags"], True); far = lambda o: np.hypot((o["lat"] - e["lat"]) * 111320, (o["lon"] - e["lon"]) * 111320 * np.cos(np.radians(e["lat"])))
        if n and not re.fullmatch(r"(p|pt|pkt|punkt|point|pointe|c[oô]te|quota|q|k|peak|hill)?[.\s]*\d[\d.,'’ ]*\s*m?", n, re.I) and not any(plain(o["tags"]["name"]) == plain(n) and far(o) < 1000 for o in kept): kept.append(dict(e, tags=dict(e["tags"], name=n)))
    # A volcano is marked in the middle of its crater, and every corner of the rim has a name: its own name goes to the highest of them, the others are parts of it.
    for v in [e for e in kept if e["tags"].get("natural") == "volcano"]:
        rim = [e for e in kept if e["tags"].get("natural") == "peak" and np.hypot((v["lat"] - e["lat"]) * 111320, (v["lon"] - e["lon"]) * 111320 * np.cos(np.radians(e["lat"]))) < 1000]; top = max(rim, key=high, default=v)
        if abs(high(top) - high(v)) <= 15: v.update(lat=top["lat"], lon=top["lon"]); kept = [e for e in kept if not any(e is r for r in rim)]
    return kept
def the_map():
    from pyproj import Transformer; near = (X0, Y0, X1, Y1); to = Transformer.from_crs(4326, CRS, always_xy=True); grid = lambda g: [list(p) for p in zip(*to.transform([p["lon"] for p in g], [p["lat"] for p in g]))]
    # Runs and lifts: what leaves the near map ends at its edge, a lift that does is left out.
    got = overpass("osm_ski_all", 'way["piste:type"];way["aerialway"];way["railway"="funicular"];node["natural"~"peak|saddle|volcano"];', "tags geom", near); kept = []; EDGE = 80  # metres
    for e in got:
        if e["type"] == "node": continue
        if any(k in e.get("tags", {}) for k in ("name", "piste:name")): e = dict(e, tags=dict(e["tags"], name=called(e["tags"])))
        P = np.array(grid(e["geometry"])); ok = ((P > [X0 + EDGE, Y0 + EDGE]) & (P < [X1 - EDGE, Y1 - EDGE])).all(1); t = e.get("tags", {})
        if any(k in t for k in ("disused", "abandoned")) or re.search("stillgelegt|dismess|abandon|hors service|de service|désaffect", t.get("name", ""), re.I) or t.get("aerialway") in ("goods", "abandoned", "yes", "pylon"): continue  # nobody rides these
        if ok.all(): kept.append(e); continue
        if "piste:type" not in t or t.get("area") == "yes": continue
        lab, n = nd.label(ok); kept += [dict(e, id=e["id"] if n == 1 else f"{e['id']}-{i}", geometry=[g for g, k in zip(e["geometry"], lab) if k == i]) for i in range(1, n + 1) if (lab == i).sum() > 3]
    kept += summits([e for e in got if e["type"] == "node" and e.get("tags", {}).get("name")]); (RAW/"vector"/"osm_ski.json").write_text(json.dumps(dict(elements=kept))); say("runs, lifts and summits", len(kept), "of", len(got))
    houses = overpass("osm_houses", "".join(f'nwr["{k}"];' for k in ("shop", "amenity", "tourism", "building")), "center geom", near)
    roads = overpass("osm_roads", 'way["highway"];', "tags geom", near); ice = overpass("osm_ice", 'way["natural"="glacier"];relation["natural"="glacier"];', "geom", WIDE)
    def number(v):
        try: return float(str(v).replace(",", ".").split()[0].rstrip("m"))
        except (ValueError, IndexError): return None
    def rings(e, roles=("outer", "")):
        """The outlines of a way or a relation; the pieces of a relation are joined end to end."""
        if e["type"] == "way": g = grid(e["geometry"]) if "" in roles else []; return [g] if len(g) > 3 and g[0] == g[-1] else []
        open_, done = [grid(m["geometry"]) for m in e.get("members", []) if m["type"] == "way" and m.get("role") in roles and m.get("geometry")], []
        while open_:
            r = open_.pop()
            while r[0] != r[-1]:
                i = next((i for i, o in enumerate(open_) if r[-1] in (o[0], o[-1])), None)
                if i is None: break
                o = open_.pop(i); r = r + (o[1:] if o[0] == r[-1] else o[-2::-1])
            if len(r) > 3 and r[0] == r[-1]: done.append(r)
        return done
    B = []; from shapely import STRtree; from shapely.geometry import Point, Polygon
    beds = lambda t: t.get("tourism") in ("hotel", "hostel", "apartment") or t.get("building") in ("hotel", "apartments")  # hotels and flats stand taller than other houses (bake_resort.py); many a hotel is only a point inside its house
    doors = STRtree([Point(to.transform(e["lon"], e["lat"])) for e in houses if e["type"] == "node" and beds(e.get("tags", {}))])
    for e in houses:
        t = e.get("tags", {}); k = t.get("building")
        if not k or k in ("no", "roof", "ruins", "construction") or e["type"] == "node": continue
        up, storeys = number(t.get("height")), number(t.get("building:levels"))
        kind = "Eglise" if k in ("church", "cathedral") else "Chapelle" if k == "chapel" else "Industriel, agricole ou commercial" if k in ("industrial", "warehouse", "commercial", "retail", "supermarket", "hangar", "transportation", "train_station", "parking") or "aerialway" in t else "Indifférenciée"
        use = "Agricole" if k in ("barn", "farm_auxiliary", "stable", "cowshed", "sty") else "Annexe" if k in ("garage", "garages", "shed", "hut", "cabin", "greenhouse", "service") else "Commercial et services" if k in ("hotel", "commercial", "retail", "office", "hospital", "school") else "Résidentiel" if k in ("house", "residential", "apartments", "detached", "chalet", "terrace") else "Indifférencié"
        B += [dict(type="Feature", geometry=dict(type="Polygon", coordinates=[r]), properties=dict(cleabs=f"osm/{e['type']}/{e['id']}" + (f"/{i}" if i else ""), nature=kind, usage_1=use, hauteur=up or (storeys * 2.9 + 1.5 if storeys else None), construction_legere=False) | (dict(beds=True) if beds(t) or len(doors.query(Polygon(r), "contains")) else {})) for i, r in enumerate(rings(e))]
    for own in [s.houses(near) for s in FROM if hasattr(s, "houses")][:1]:  # where nobody has drawn the houses into the map of volunteers, the survey's own map has them: one village had 21 of its 1087
        # Out in the country the survey draws a house up to 15 m beside its place: where the volunteers have half as many within 100 m, the quarter is drawn and theirs are the better ones.
        P = [Polygon(b["geometry"]["coordinates"][0]).buffer(0) for b in B]; known = STRtree(P); were = len(B); mine, theirs = (STRtree([h.centroid for h in H]) for H in ([h for h, _ in own], P))
        for i, (h, solid) in enumerate(own):
            on = [k for k in known.query(h) if P[k].intersection(h).area > .2 * min(h.area, P[k].area)]
            if solid:
                for k in on: B[k]["properties"]["solid"] = True
            if not on and len(theirs.query(h.centroid, "dwithin", 100)) * 2 < len(mine.query(h.centroid, "dwithin", 100)): B.append(dict(type="Feature", geometry=dict(type="Polygon", coordinates=[[list(p) for p in h.exterior.coords]]), properties=dict(cleabs=f"survey/{i}", nature="Indifférenciée", usage_1="Indifférencié", hauteur=None, construction_legere=False) | (dict(solid=True) if solid else {})))
        say("houses only the survey knows", len(B) - were, "beside", were)
    (RAW/"vector"/"batiment.json").write_text(json.dumps(B))
    # Names for the map: what a visitor looks for. That is where hotels, shops and restaurants stand: ten within 500 m, fewer in a village or in a hamlet with an article of its own; the most first, never two within 1.2 km.
    H = []; P = []; kept = []
    for e in houses:
        t = e.get("tags", {}); c = [e] if "lon" in e else [e["center"]] if "center" in e else e.get("geometry") or [p for m in e.get("members", []) for p in m.get("geometry") or []]
        if c and ("shop" in t or t.get("tourism") in ("hotel", "hostel", "apartment", "chalet", "guest_house", "motel") or t.get("amenity") in ("restaurant", "bar", "cafe", "pub", "fast_food", "nightclub")): H.append(np.mean(grid(c), 0))
    H = np.array(H).reshape(-1, 2)
    for e in overpass("osm_places", 'node["place"~"^(city|town|village|hamlet|suburb|neighbourhood)$"]["name"];', "tags geom", near):
        x, y = to.transform(e["lon"], e["lat"]); t = e["tags"]; real = t["place"] in ("city", "town", "village"); P.append((int((np.hypot(*(H - [x, y]).T) < 500).sum()) * (3 if real else 2 if "wikidata" in t or "wikipedia" in t else 1), called(t), x, y, real))
    for n, name, x, y, real in sorted(P, reverse=True):  # a quarter with a number in its name is a block of an address (5-jo 3-chome), nothing anybody looks for
        if n >= 10 and name and (real or not re.search(r"\d", name)) and len(kept) < 9 and all(np.hypot(x - a, y - b) > 1200 for _, a, b in kept) and X0 < x < X1 and Y0 < y < Y1: kept.append((name, x, y))
    (RAW/"vector"/"places.json").write_text(json.dumps([[n, round(x - S["origin"][0]), round(S["origin"][1] - y)] for n, x, y in kept], ensure_ascii=False)); say("places", ", ".join(k[0] for k in kept))
    WIDTH = dict(motorway=14, trunk=8, primary=7, secondary=6.5, tertiary=6, unclassified=5, residential=5, living_street=4.5, service=3.5, pedestrian=5); R = []
    for e in roads:
        t = e["tags"]; k = t["highway"].removesuffix("_link")
        if k not in WIDTH and k not in ("track", "path", "footway", "steps", "cycleway", "bridleway") or t.get("area") == "yes" or len(e.get("geometry", [])) < 2: continue
        level = "-1" if t.get("tunnel") not in (None, "no") else "1" if t.get("bridge") not in (None, "no") else "0"; lanes = number(t.get("lanes"))
        kind = "Rond-point" if t.get("junction") == "roundabout" else "Route à 1 chaussée" if k in WIDTH else "Chemin" if k == "track" else "Escalier" if k == "steps" else "Sentier"
        R.append(dict(type="Feature", geometry=dict(type="LineString", coordinates=grid(e["geometry"])), properties=dict(cleabs=f"osm/way/{e['id']}", nature=kind, largeur_de_chaussee=number(t.get("width")) or (lanes * 3 if lanes else WIDTH.get(k)), position_par_rapport_au_sol=level,
            sens_de_circulation="Sens direct" if t.get("oneway") == "yes" else "Double sens", acces_vehicule_leger="Restreint aux ayants droit" if t.get("motor_vehicle", t.get("access")) in ("no", "private") else "Libre", vitesse_moyenne_vl=30, nom_voie_ban_gauche=t.get("name"))))
    (RAW/"vector"/"troncon_de_route.json").write_text(json.dumps(R)); turned = lambda r, way: r if (sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])) > 0) == way else r[::-1]
    (RAW/"vector"/"ice.json").write_text(json.dumps([q for e in ice for q in [turned(r, True) for r in rings(e)] + [turned(r, False) for r in rings(e, ("inner",))]]))  # an island of rock runs the other way round; say("houses", len(B), "roads", len(R), "glaciers", len(ice))

if "map" in ask: the_map()
if "wide" in ask: wide()
if "far" in ask: far()
if "near" in ask: near()
if "photos" in ask: photos()
