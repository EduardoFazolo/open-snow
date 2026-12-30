"""Which rock stands where, for a mountain without the detailed French map: tools/bake_rock.py for the rest of the world. MOUNTAIN=<id> python3 tools/mountain/rock.py <raw> <maps>
Writes the same two maps (rock_20m.rgba, rock_layers_20m.rgba, read by tools/bake_stone.py) from Macrostrat (macrostrat.org, CC BY 4.0), which joins the geological maps of all countries,
here at about 1 : 500 000. How the layers lie is in no such map: `trust` is 0 and the game leans them the usual way. Ice comes from the outlines in <raw>/vector/ice.json."""
import json, math, re, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).parent)); from here import CRS, WIDE
from sources import fetch
RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2]); N, K, Z = 2000, 2, 11; S = N * K
KINDS = ["granite", "gneiss", "amphibolite", "schist", "shale", "limestone", "dolomite", "sandstone"]; LOOSE, ICE, WATER = 8, 9, 10
RULES = [(ICE, "glacier|\\bice\\b"), (WATER, "\\bwater\\b|\\blake"), (LOOSE, "alluvi|moraine|\\btill\\b|glacial|colluvi|talus|scree|landslide|unconsolidated|gravel|\\bsand\\b|surficial|peat|diamict|\\bsoil|quaternary|pleistocene|holocene"),
    (2, "amphibol|ophiolit|(?<!ultra)mafic|basalt|gabbro|serpentin|diabase|greenstone|peridotit|ultramafic|andesit|metavolcanic|eclogit"), (3, "schist|phyllit|metasediment|quartzit"), (1, "gneiss|migmatit|metamorphic|mylonit|crystalline"),
    (0, "granit|granodior|tonalit|dior|pluton|intrusive|rhyol|felsic|monzo|syenit|porphyr|dacit|volcanic|igneous"), (6, "dolom|gypsum|evaporit"), (5, "limestone|marble|carbonate|calc|chalk"),
    (7, "sandstone|conglomerat|flysch|molasse|gre?ywacke|arkos|sedimentary"), (4, "shale|slate|marl|clay|mudstone|siltstone|argillit|pelit|coal")]
def kinds(t):
    """The main rock and the second one: in the order the map names them."""
    at = sorted((m.start(), k) for k, r in RULES for m in [re.search(r, t)] if m); got = list(dict.fromkeys(k for _, k in at)); return tuple((got + got)[:2])

def fields(b):
    """The fields of one protocol buffer message: number and value."""
    o = 0
    def num():
        nonlocal o; v = s = 0
        while True:
            c = b[o]; o += 1; v |= (c & 127) << s; s += 7
            if c < 128: return v
    while o < len(b):
        k = num(); t = k & 7
        if t == 0: yield k >> 3, num()
        elif t == 2: n = num(); yield k >> 3, b[o:o + n]; o += n
        else: n = 8 if t == 1 else 4; yield k >> 3, struct.unpack("<d" if t == 1 else "<f", b[o:o + n])[0]; o += n
def ints(b):
    v = s = 0
    for c in b:
        v |= (c & 127) << s; s += 7
        if c < 128: yield v; v = s = 0
def units(b):
    """Every polygon of the layer `units` of a vector tile: its words, its rings in shares of the tile."""
    for k, layer in fields(b):
        if k != 3: continue
        f = list(fields(layer))
        if next(v for n, v in f if n == 1) != b"units": continue
        names = [v.decode() for n, v in f if n == 3]; values = [next((w.decode() if isinstance(w, bytes) else w for _, w in fields(v)), "") for n, v in f if n == 4]; size = next((v for n, v in f if n == 5), 4096)
        for n, v in f:
            if n != 2: continue
            g = dict(fields(v)); t = list(ints(g.get(2, b""))); words = {names[a]: values[c] for a, c in zip(t[::2], t[1::2])}; rings, x, y, q = [], 0, 0, list(ints(g.get(4, b""))); i = 0
            while i < len(q):
                what, many = q[i] & 7, q[i] >> 3; i += 1
                if what == 7: continue
                for _ in range(many):
                    x += (q[i] >> 1) ^ -(q[i] & 1); y += (q[i + 1] >> 1) ^ -(q[i + 1] & 1); i += 2
                    if what == 1: rings.append([])
                    rings[-1].append((x / size, y / size))
            yield words, rings

from pyproj import Transformer
to = Transformer.from_crs(3857, CRS, always_xy=True); back = Transformer.from_crs(CRS, 3857, always_xy=True); R = 20037508.342789244; t = 2 * R / 2 ** Z; px = lambda x, y: [((a - WIDE[0]) / 20 * K - .5, (WIDE[3] - b) / 20 * K - .5) for a, b in zip(x, y)]
main, second, loose = (Image.new("L", (S, S), 255) for _ in range(3)); a, b = back.transform([WIDE[0], WIDE[2], WIDE[0], WIDE[2]], [WIDE[1], WIDE[1], WIDE[3], WIDE[3]]); told = {}
for i in range(int((min(a) + R) // t), int((max(a) + R) // t) + 1):
    for j in range(int((R - max(b)) // t), int((R - min(b)) // t) + 1):
        for w, rings in units(fetch(f"https://tiles.macrostrat.org/carto/{Z}/{i}/{j}.mvt", RAW/"rock"/f"{Z}_{i}_{j}.mvt").read_bytes()):
            text = " ".join(str(w.get(k, "")) for k in ("lith", "name", "descrip", "strat_name")).lower(); k = kinds(text) or kinds(" ".join(str(w.get(k, "")) for k in ("lith_type2", "lith_type1", "lith_class1"))) or (1, 1); told[text[:110]] = k; m = Image.new("1", (S, S)); d = ImageDraw.Draw(m); box = [S, S, 0, 0]
            for r in rings:  # outer rings run one way round, holes the other
                x, y = to.transform([-R + (i + p[0]) * t for p in r], [R - (j + p[1]) * t for p in r]); q = px(x, y); area = sum(p[0] * o[1] - o[0] * p[1] for p, o in zip(r, r[1:] + r[:1]))
                if len(q) > 2: d.polygon(q, fill=1 if area > 0 else 0)
            for im, v in ((main, k[0]), (second, k[1])): im.paste(v, mask=m)
from scipy import ndimage as nd
def solid(im, fall):
    a = np.asarray(im); ok = a < 8; return a[tuple(nd.distance_transform_edt(~ok, return_distances=False, return_indices=True))] if ok.any() else np.full(a.shape, fall)
A, B, first = solid(main, 1), solid(second, 1), np.asarray(main)
B = np.where((np.asarray(second) < 8) & (first < 8), np.asarray(second), A); cells = lambda m: m.reshape(N, K, N, K).mean((1, 3), dtype=np.float32); share = np.stack([cells(A == k) * .7 + cells(B == k) * .3 for k in range(8)]); o = np.argsort(-share, 0, kind="stable")[:2]; wa, wb = np.take_along_axis(share, o, 0); second = np.where(wb > 0, o[1], o[0])
ice = Image.new("L", (S, S)); d = ImageDraw.Draw(ice)
for r in json.loads((RAW/"vector"/"ice.json").read_text()): d.polygon(px(*zip(*r)), fill=255 if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])) > 0 else 0)
icy = cells(np.asarray(ice) > 0); cover = np.fromfile(OUT/"cover_20m.rgba", np.uint8).reshape(N, N, 4)[..., 2] / 255; lies = cells(first == LOOSE) * (1 - icy) * (1 - cover); byte = lambda v: np.clip(v * 255, 0, 255).round().astype(np.uint8)
np.stack([(o[0] * 16 + second).astype(np.uint8), byte(wa / np.maximum(wa + wb, 1e-6)), byte(lies), byte(icy)], -1).tofile(OUT/"rock_20m.rgba"); np.stack([np.full((N, N), v, np.uint8) for v in (128, 128, 0, 160)], -1).tofile(OUT/"rock_layers_20m.rgba")
for w, k in sorted(told.items(), key=lambda x: x[1]): print(" / ".join((KINDS + ["loose", "ice", "water"])[i] for i in dict.fromkeys(k)), "<-", w)
print("rock:", ", ".join(f"{n} {(o[0] == i).mean():.0%}" for i, n in enumerate(KINDS)), f"; ice {icy.mean():.1%}")
