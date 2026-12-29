"""Which rock stands where, 40 x 40 km, 20 m cells, row 0 = north, the same grid as cover_20m.rgba.
python3 tools/bake_rock.py ~/open-snow-rock/geo data/baked      (sources: tools/fetch_rock.py, meaning and numbers: docs/ROCK.md)
rock_20m.rgba         R main rock * 16 + second rock (KINDS below), G share of the main rock, B loose stones or soil on top, A glacier ice.
                      B and A both high: ice under stones. Below loose stones and ice R still says which rock it is.
rock_layers_20m.rgba  R, G upward normal of the layers, east and south part, (v - 128) / 127; dip = asin(length). B how far to trust it. A of the loose part: 0 scree .. 1 moraine, soil"""
import json, math, re, struct, sys, unicodedata, zipfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import S as SURVEY, WIDE
src, out = Path(sys.argv[1]), Path(sys.argv[2]); X0, Y1, N, K = WIDE[0], WIDE[3], 2000, 4; S = N * K; BOX = (WIDE[0] - 2000, WIDE[1] - 2000, WIDE[2] + 2000, WIDE[3] + 2000)
KINDS = ["granite", "gneiss", "amphibolite", "schist", "shale", "limestone", "dolomite", "sandstone"]; SCREE, MORAINE, ICE, WATER = 8, 9, 10, 11
RULES = [(ICE, "glaciers et neves"), (WATER, "reseau hydro"), (MORAINE, "glaciers? rocheux|glacier rocheux|moraine|glaciaire|alluvion|cones? torrentiel|dejection stabil|tourb|palustre|depots de versants|tufs, travertins"),
    (SCREE, "eboulis|ecroulement|coulees de materiel|terrains glisses|formations glissees|cones mixtes"),
    (2, "enclaves|^$"), (2, "spilite|amphibol|dolerit|basalt|basique|diabase|vaugnerite|volcanoclast"), (3, "chlorit|micaschiste|schistes? cristallin|cristallin mylon|schistes graphit|mylonitiques \\(a cata"),
    (1, "gneiss|migmatit|leptynit|anatexi|cristallophyll|cortical|cipolin|mylonit"), (0, "granit|granodior|aplit|rhyol|dacit|porphyr|filons? de quartz|grauwack"),
    (6, "dolomi|cargneul|gyps|quartzit|tri[a]s"), (7, "flysch|nummulit|gres bruns|conglomerats? (tres )?polygen|conglomerats clairs"),
    (4, "houiller|anthracit|charbon|schistes noirs a plantes|serie livide|permien"), (5, "^calcaire|^\"?lias calcaire|^\"calcaire|^complexe des calc|^breches? calc|^breches polyg|^olistolit|^calcschist|^lias inf|^marno-calcaires sabl"),
    (4, "schist|marne|argilit|terres noires|marno|lias|bathon|bajoc|pelite")]
FIX = {("038", "355"): 3, ("038", "305"): 2, ("038", "328"): 2, ("038", "304"): 1, ("038", "315"): 2, ("038", "231"): 2, ("038", "302"): 3, ("038", "303"): 3, ("038", "306"): 3, ("038", "298"): 3, ("038", "299"): 3, ("038", "301"): 2,
    ("038", "360"): 2, ("038", "321"): 1, ("038", "376"): 1, ("005", "290"): 2, ("005", "299"): 1, ("005", "302"): 1, ("005", "313"): 7, ("073", "332"): 7, ("005", "87"): 7, ("073", "207"): 1, ("038", "287"): 0, ("038", "286"): 0, ("038", "276"): 1,
    ("038", "368"): 1, ("073", "206"): 1, ("038", "329"): 0, ("005", "296"): 0, ("038", "293"): 0, ("005", "308"): 3, ("038", "282"): 0, ("038", "386"): 2, ("038", "358"): 2, ("073", "424"): 6, ("073", "423"): 6, ("005", "414"): 6,
    ("005", "222"): 5, ("073", "261"): 5, ("038", "290"): 0, ("038", "352"): 1, ("038", "361"): 1, ("038", "220"): 5}
def kind(d, a):
    t = "".join(c for c in unicodedata.normalize("NFD", a["DESCR"].lower()) if unicodedata.category(c) != "Mn"); f = FIX.get((d, a["CODE"].split(".")[0]))
    return f if f is not None else next((k for k, r in RULES if re.search(r, t)), 1)
def layer(d, name): # a shapefile read as plain numbers
    z = zipfile.ZipFile(src/f"z{d}"/"a.zip"); n = {x[-3:]: x for x in z.namelist() if f"_{name}_2154." in x}; b = z.read(n["dbf"]); n0, hl, rl = struct.unpack("<IHH", b[4:12]); f, o = [], 32
    while b[o] != 13: f.append((b[o:o + 11].split(b"\0")[0].decode(), b[o + 16])); o += 32
    rows = []
    for i in range(n0):
        p, r = hl + i * rl + 1, {}
        for k, l in f: q = b[p:p + l]; p += l; r[k] = q.decode("utf8" if re.search(rb"\xc3[\x80-\xbf]", q) else "latin1", "replace").strip()
        rows.append(r)
    b = z.read(n["shp"]); o = 100; i = 0
    while o < len(b):
        c, ln = o + 8, struct.unpack(">I", b[o + 4:o + 8])[0] * 2; t = struct.unpack("<i", b[c:c + 4])[0]
        if t % 10 == 5:
            x0, y0, x1, y1 = struct.unpack("<4d", b[c + 4:c + 36])
            if x1 > BOX[0] and x0 < BOX[2] and y1 > BOX[1] and y0 < BOX[3]:
                m, k = struct.unpack("<2i", b[c + 36:c + 44]); at = [*struct.unpack(f"<{m}i", b[c + 44:c + 44 + 4 * m]), k]; p = np.frombuffer(b, "<f8", 2 * k, c + 44 + 4 * m).reshape(k, 2); yield rows[i], [p[at[j]:at[j + 1]] for j in range(m)]
        elif t % 10 == 1:
            x, y = struct.unpack("<2d", b[c + 4:c + 20])
            if BOX[0] < x < BOX[2] and BOX[1] < y < BOX[3]: yield rows[i], (x, y)
        o = c + ln; i += 1
area = lambda p: ((p[:-1, 0] - X0) * (p[1:, 1] - Y1) - (p[1:, 0] - X0) * (p[:-1, 1] - Y1)).sum() / 2
px = lambda p: [tuple(q) for q in np.column_stack([(p[:, 0] - X0) / 20 * K - 0.5, (Y1 - p[:, 1]) / 20 * K - 0.5])]
def lambert(lon, lat): # WGS84 to Lambert-93
    e, n, c, xs, ys = 0.0818191910428158, 0.7256077650532670, 11754255.4260960, 700000.0, 12655612.0498760; p, l = np.radians(lat), np.radians(lon)
    iso = np.log(np.tan(np.pi / 4 + p / 2) * ((1 - e * np.sin(p)) / (1 + e * np.sin(p))) ** (e / 2)); r = c * np.exp(-n * iso); g = n * (l - math.radians(3)); return np.column_stack([xs + r * np.sin(g), ys - r * np.cos(g)])
share = lambda m: m.reshape(N, K, N, K).mean((1, 3), dtype=np.float32)
# 1. the map, every unit drawn large to small so that islands stay on top
units, rings, dips = [], [], []
for d in SURVEY["geology"]:
    for a, rs in layer(d, "S_FGEOL"):
        key = (d, a["CODE"].split(".")[0]); k = next((i for i, u in enumerate(units) if u[0] == key), None)
        if k is None: k = len(units); units.append([key, kind(d, a), a["NOTATION"], a["DESCR"]])
        rings += [(-area(r), k, r) for r in rs if area(r) < 0]
    dips += [(int(a["CODE"]), float(a["AZIMUT"] or 0), float(a["PENDAGE"] or 999), *g) for a, g in layer(d, "P_STRUCT")]
im = Image.new("I", (S, S), -1); pen = ImageDraw.Draw(im)
for _, k, r in sorted(rings, key=lambda r: -r[0]): pen.polygon(px(r), fill=k)
unit = np.asarray(im).copy(); print(f"{len(units)} units, map covers {(unit >= 0).mean():.3%}")
if (unit < 0).any(): unit = unit[tuple(nd.distance_transform_edt(unit < 0, return_distances=False, return_indices=True))]
table = np.array([u[1] for u in units], np.uint8); full = table[unit]; size = np.bincount(unit.ravel(), minlength=len(units)) * (20 / K) ** 2 / 1e6
if len(sys.argv) > 3: Path(sys.argv[3]).with_suffix(".idx").write_text("\n".join(f"{u[0][0]} {u[0][1]} {u[2]} {u[3][:160]}" for u in units))
if len(sys.argv) > 3: Path(sys.argv[3]).write_text("\n".join(f"{(KINDS + ['SCREE', 'MORAINE', 'ICE', 'WATER'])[u[1]]:11} {size[i]:7.2f} {u[0][0]} {u[0][1]:>4} {u[2]:8} {u[3][:230]}" for i, u in sorted(enumerate(units), key=lambda x: (x[1][1], -size[x[0]]))))
# 2. the ice of August 2022
ice = Image.new("L", (S, S)); under = Image.new("L", (S, S)); snow = Image.new("L", (S, S))
for f in json.loads((src/"glims.json").read_text())["features"]:
    q = f["properties"]
    if q["subm_id"] != SURVEY["ice"]["outlines"]: continue
    g = f["geometry"]; polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]; pen = ImageDraw.Draw(ice if q["line_type"] == "glac_bound" else under)
    for poly in polys:
        for i, r in enumerate(poly): c = np.array(r)[:, :2]; pen.polygon(px(lambert(c[:, 0], c[:, 1])), fill=0 if i else 255)
for f in json.loads((src/"hydro.json").read_text())["features"]:
    if f["properties"]["nature"] != "Glacier, névé": continue
    g = f["geometry"]; pen = ImageDraw.Draw(snow)
    for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
        for i, r in enumerate(poly): pen.polygon(px(np.array(r)[:, :2]), fill=0 if i else 255)
ice, under, snow = (np.asarray(m) > 0 for m in (ice, under, snow)); print("km2: ice 2022 %.1f, of it under stones %.1f, IGN ice and lasting snow %.1f, ice on the rock map %.1f; 2022 ice also in IGN %.1f%%" % (*(m.sum() * 25e-6 for m in (ice, ice & under, snow, full == ICE)), (ice & snow).sum() / ice.sum() * 100))
# 3. what lies under the loose stones: the rock uphill of them, else the nearest
cover = np.fromfile(out/"cover_20m.rgba", np.uint8).reshape(N, N, 4)[..., 2].astype(np.float32) / 255; h = np.fromfile(out/"peak_10m.u16", "<u2").reshape(2 * N, 2 * N).reshape(N, 2, N, 2).mean((1, 3))
bed = np.stack([share(full == k) for k in range(8)]); solid = bed.sum(0); own = bed.argmax(0); firm = solid > 0.2
near = own[tuple(nd.distance_transform_edt(~firm, return_distances=False, return_indices=True))]
pad = np.pad(h, 1, constant_values=-1); nb = np.stack([pad[1 + j:N + 1 + j, 1 + i:N + 1 + i] for j in (-1, 0, 1) for i in (-1, 0, 1)]); best = nb.argmax(0); jj, ii = np.mgrid[:N, :N]
up = ((jj + best // 3 - 1) * N + ii + best % 3 - 1).ravel(); up = np.where(firm.ravel(), np.arange(N * N), up)
for _ in range(12): up = up[up]
above = np.where(firm.ravel()[up], own.ravel()[up], near.ravel()).reshape(N, N); far = share(full == ICE) > 0.3; parent = np.where(far, near, above)
w = bed + (1 - solid)[None] * (parent[None] == np.arange(8)[:, None, None]); order = np.argsort(-w, 0, kind="stable"); a, b = order[0], order[1]; wa, wb = np.take_along_axis(w, order[:2], 0); b = np.where(wb > 0, b, a)
scree, moraine, water = (share(full == k) for k in (SCREE, MORAINE, WATER)); mapped = share(full == ICE); icy = share(ice); stones = share(ice & under)
bare = np.clip(mapped - icy, 0, 1) * (1 - share(snow)) # ground the ice has left since the map was drawn: fresh moraine
loose = scree + moraine + water + bare; fine = (moraine + water + bare) / np.maximum(loose, 1e-3); loose = np.clip(np.where(icy > 0.02, np.maximum(loose * (1 - icy), stones), loose), 0, 1) * (1 - cover) # stones do not lie on cliffs
# 4. how the layers lie: bedding for sediments, foliation for crystalline rock, averaged as planes
def planes(codes):
    p = []
    for c, az, dip, x, y in dips:
        if c not in codes: continue
        sure = 1.0; dip = {2: 0, 3: 90, 7: 90}.get(c, dip)
        if dip > 90: dip, sure = 60, 0.4 # direction measured, steepness not
        t, s = math.radians(az), math.radians(dip); p.append((x, y, math.sin(s) * math.sin(t), -math.sin(s) * math.cos(t), math.cos(s), sure))
    p = np.array(p); M = 100; X = X0 + 200 + 400 * np.arange(M); Y = Y1 - 200 - 400 * np.arange(M); T = np.zeros((M, M, 3, 3)); W = np.zeros((M, M)); near = np.full((M, M), 1e9)
    for x, y, *v, s in p: r2 = (X[None] - x) ** 2 + (Y[:, None] - y) ** 2; g = s / (r2 + 350 ** 2) ** 1.5; T += g[..., None, None] * np.outer(v, v); W += g; near = np.minimum(near, r2)
    val, vec = np.linalg.eigh(T / W[..., None, None]); v = vec[..., -1]; v = v * np.where(v[..., 2:] < 0, -1, 1); trust = np.clip((val[..., -1] - 0.4) / 0.5, 0, 1) * np.exp(-near / 3500 ** 2)
    z = [nd.zoom(q.astype(np.float32), N / M, order=1, mode="nearest", grid_mode=True) for q in (v[..., 0], v[..., 1], trust)]; print(len(p), "planes, trusted over", f"{(z[2] > 0.3).mean():.0%}"); return z
bedding, grain = planes((1, 2, 3, 4)), planes((5, 7)); hard = a <= 3; nx, nz, trust = (np.where(hard, g, s) for s, g in zip(bedding, grain))
if len(sys.argv) > 3: np.save(Path(sys.argv[3]).with_suffix(".solid.npy"), (solid * 255).astype(np.uint8)); np.save(Path(sys.argv[3]).with_suffix(".unit.npy"), unit[2::4, 2::4].astype(np.uint16)) # for colour measuring: rock seen by the mappers, not guessed
byte = lambda v: np.clip(v * 255, 0, 255).round().astype(np.uint8); signed = lambda v: np.clip(v * 127 + 128, 1, 255).round().astype(np.uint8)
np.stack([(a * 16 + b).astype(np.uint8), byte(wa / np.maximum(wa + wb, 1e-6)), byte(loose), byte(icy)], -1).tofile(out/"rock_20m.rgba")
np.stack([signed(nx), signed(nz), byte(trust), byte(fine)], -1).tofile(out/"rock_layers_20m.rgba")
print("rock below everything:", ", ".join(f"{n} {(a == i).mean():.1%}" for i, n in enumerate(KINDS))); print("bare cliffs (cover B > 0.5):", ", ".join(f"{n} {(a[cover > 0.5] == i).mean():.1%}" for i, n in enumerate(KINDS)))
