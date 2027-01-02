"""Open survey data of several countries behind one question: read(what, box, metres a cell) gives the numbers in the grid of the mountain, not a number (nan) where that survey ends.
What there is to ask for: `fine` ground at 1 m or better, `ground` at 2 to 30 m, `top` the ground with woods and houses, `up` how high both stand over it, `trees` the height of woods alone,
`photo` from the air.
`survey.from` in mountain.json names the sources, the best first (docs/MOUNTAINS.md). Files are asked for one after another and kept in <raw>/src/<source>/.

swisstopo    Switzerland: swissALTI3D 0.5 and 2 m, swissSURFACE3D raster 0.5 m, SWISSIMAGE. Free for any use, name "swisstopo"
ign          France: LiDAR HD, ground and what stands on it at 0.5 m, photos. IGN, Licence Ouverte / Etalab 2.0
ignplain     France: RGE ALTI, 1 to 5 m, where the laser has not been yet. The same licence
aosta        Italy, Valle d'Aosta: laser ground of 2005 to 2008 at 2 m. Regione Autonoma Valle d'Aosta, CC BY 4.0; read from the tiles of github.com/lennygr/vda-3d (10 cm steps),
             because the region's own server does not answer everywhere
usgs         United States: 3DEP, laser ground at 1 m on most mountains, NAIP photos. Public domain, name "U.S. Geological Survey"
gsi          Japan: laser ground at 1 m on many mountains (elevation tiles DEM1A), photos, houses (vector tiles). Geospatial Information Authority of Japan, free with its name and a link
gsi5, gsi10  Japan: the older ground at 5 m, where it was flown, and at 10 m everywhere. The same terms
tinitaly     Italy: TINITALY 1.1, 10 m, INGV. CC BY 4.0. Triangles between contour lines, older than many a glacier's end
canopy       the whole earth: height of trees at 1 m, Meta and World Resources Institute, 2024. CC BY 4.0
copernicus   the whole earth: Copernicus DEM GLO-30, 30 m, woods and houses included. Free, name "Copernicus, ESA"
"""
import json, math, os, struct, subprocess, tempfile, time
from pathlib import Path
import numpy as np, rasterio
from rasterio.enums import Resampling as How
from rasterio.transform import from_origin
from rasterio.warp import reproject, transform_bounds

def fetch(url, path, fresh=False):
    """One file, whole or not at all. curl knows the certificates of this computer, waits as long as a server asks for and tries again."""
    if path.exists() and not fresh: return path
    path.parent.mkdir(parents=True, exist_ok=True); part = path.with_name(path.name + ".part"); own = path.parts[path.parts.index("src"):] if "src" in path.parts and not fresh else None
    for raw in path.parents[len(own) - 1].parent.iterdir() if own else ():  # a mountain near by has it already
        if raw.joinpath(*own).is_file(): os.link(raw.joinpath(*own), path); return path
    r = subprocess.run(["curl", "-sSL", "--fail", "-g", "--connect-timeout", "15", "--speed-limit", "2000", "--speed-time", "40", "--retry", "5", "--retry-delay", "4", "--retry-all-errors", "-A", "map-reader/1.0", "-o", str(part), url], capture_output=True, text=True)
    if r.returncode: part.unlink(missing_ok=True); raise RuntimeError(f"{url[:200]}: {r.stderr.strip()[-200:]}")
    part.replace(path); time.sleep(.05); return path

def big(url, path):
    """A file of hundreds of megabytes that never changes. Which machine of a large store answers is luck: one gives 6 MB a second, the next 0.05.
    Below 300 KB a second for 6 seconds the line is dropped and a new one goes on at the same byte; every try waits a second longer, so a line that is always slow gets there too. Goes on where an earlier run stopped, too."""
    if path.exists(): return path
    own = path.parts[path.parts.index("src"):]; path.parent.mkdir(parents=True, exist_ok=True); part = path.with_name(path.name + ".part"); size = lambda: part.stat().st_size if part.exists() else 0
    for raw in path.parents[len(own) - 1].parent.iterdir():
        if raw.joinpath(*own).is_file(): os.link(raw.joinpath(*own), path); return path
    still = tries = 0
    while True:
        had = size(); r = subprocess.run(["curl", "-sSL", "--fail", "-g", "--connect-timeout", "15", "--speed-limit", "300000", "--speed-time", str(min(6 + tries, 60)), "-C", "-", "-A", "map-reader/1.0", "-o", str(part), url], capture_output=True, text=True)
        if not r.returncode: part.replace(path); return path
        tries += 1; still = 0 if size() > had else still + 1
        if still > 5: raise RuntimeError(f"{url[:200]}: {r.stderr.strip()[-200:]}")
        time.sleep(1 + 8 * still)

# Each grid with one fixed step to the globe. Left to choose by itself, the library takes another step beyond some line of latitude: 1.4 m further between the Aosta Valley and Switzerland, 130 m between France and Switzerland.
FIXED = {2056: "+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346 +units=m +no_defs",
    23032: "+proj=utm +zone=32 +ellps=intl +towgs84=-87,-96,-120 +units=m +no_defs"}
grid = lambda n: rasterio.crs.CRS.from_string(FIXED[n]) if n in FIXED else rasterio.crs.CRS.from_epsg(n)

class Source:
    crs = None; native = {}   # what: metres a cell
    def __init__(self, raw, crs): self.at = Path(raw)/"src"/type(self).__name__.lower(); self.to = crs
    def has(self, what): return what in self.native
    def files(self, what, box): raise NotImplementedError  # paths of rasters that cover the box, given in the grid of the source
    def value(self, what, a): return a
    def read(self, what, box, px):
        """box: west, south, east, north in the grid of the mountain. Rows from the north."""
        n = round((box[3] - box[1]) / px), round((box[2] - box[0]) / px); same = self.crs == self.to; own = self.native[what]; per = 1 if self.crs != 4326 else 1 / 111320
        if max(n) > 2000 and min(n) > 1 and max(n) % 2 == 0 and n[0] == n[1]:  # a quarter at a time
            x, y = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2; a, b, c, d = (self.read(what, q, px) for q in ((box[0], y, x, box[3]), (x, y, box[2], box[3]), (box[0], box[1], x, y), (x, box[1], box[2], y))); return np.concatenate([np.concatenate([a, b], -1), np.concatenate([c, d], -1)], -2)
        fine = px * per if same and px >= own and px % own == 0 else own if same and px >= own else max(own * per, own * per * 2 ** math.floor(math.log2(max(px / own / 1.5, 1)))); b = box if same else transform_bounds(grid(self.to), grid(self.crs), *box, densify_pts=41)
        b = list(b) if same and px >= own else [math.floor(b[0] / fine - 32) * fine, math.floor(b[1] / fine - 32) * fine, math.ceil(b[2] / fine + 32) * fine, math.ceil(b[3] / fine + 32) * fine]  # with less room round it the change of grid leaves strips of nothing
        bands = 3 if what == "photo" else 1; m = np.full((bands, round((b[3] - b[1]) / fine), round((b[2] - b[0]) / fine)), np.nan, np.float32); out = np.full((bands, *n), np.nan, np.float32)
        for f in self.files(what, b):
            with rasterio.open(f) as r:
                q = r.bounds; c0, c1 = (max(round((v - b[0]) / fine), 0) for v in (q.left, q.right)); r0, r1 = (max(round((b[3] - v) / fine), 0) for v in (q.top, q.bottom)); c1, r1 = min(c1, m.shape[2]), min(r1, m.shape[1])
                if c1 <= c0 or r1 <= r0: continue
                w = rasterio.windows.from_bounds(b[0] + c0 * fine, b[3] - r1 * fine, b[0] + c1 * fine, b[3] - r0 * fine, r.transform)
                a = r.read(list(range(1, bands + 1)), window=w, out_shape=(bands, r1 - r0, c1 - c0), masked=True, boundless=False, resampling=How.average if fine > 1.01 * abs(r.res[0]) else How.nearest).astype(np.float32).filled(np.nan)
                a = self.value(what, a); s = m[:, r0:r1, c0:c1]; np.copyto(s, a, where=~np.isfinite(s))
        if not np.isfinite(m).any(): return out if bands > 1 else out[0]
        if m.shape[1:] == n and same: out = m
        else: reproject(m, out, src_transform=from_origin(b[0], b[3], fine, fine), src_crs=grid(self.crs), src_nodata=np.nan, dst_transform=from_origin(box[0], box[3], px, px), dst_crs=grid(self.to), dst_nodata=np.nan, resampling=How.average if px >= 2 * own else How.cubic)
        return out if bands > 1 else out[0]

class Swisstopo(Source):
    crs = 2056; native = dict(fine=.5, ground=2, top=.5, photo=2); API = "https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo."
    SETS = dict(fine=("swissalti3d", "_0.5_2056_5728.tif"), ground=("swissalti3d", "_2_2056_5728.tif"), top=("swisssurface3d-raster", "_0.5_2056_5728.tif"), photo=("swissimage-dop10", "_2_2056.tif")); lists = {}
    def squares(self, what, box):
        """The newest file of every square kilometre."""
        name, end = self.SETS[what]; k = "_".join(str(round(v / 1000)) for v in box); f = self.at/f"{name}_{k}.json"
        if (name, k) in self.lists: return self.lists[name, k]
        if not f.exists():
            d, url, new = {}, self.API + f"{name}/items?limit=100&bbox=" + ",".join(f"{v:.5f}" for v in transform_bounds(self.crs, 4326, *box, densify_pts=21)), {}
            while url:
                p = json.loads(fetch(url, self.at/"page.json", True).read_text())
                for i in p["features"]:
                    year, sq = i["id"].split("_")[-2:]
                    if year >= new.get(sq, ""): new[sq] = year; d[sq] = [a["href"] for a in i["assets"].values() if a["href"].endswith(".tif")]
                url = next((l["href"] for l in p.get("links", []) if l["rel"] == "next"), None)
            f.parent.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps(d))
        d = json.loads(f.read_text()); self.lists[name, k] = d; return d
    def files(self, what, box):
        end = self.SETS[what][1]; W, S, E, N = (math.floor(box[0] / 1000), math.floor(box[1] / 1000), math.ceil(box[2] / 1000), math.ceil(box[3] / 1000)); big = getattr(self, "whole", None)
        d = self.squares(what, big if big and big[0] <= box[0] and big[1] <= box[1] and big[2] >= box[2] and big[3] >= box[3] else [W * 1000, S * 1000, E * 1000, N * 1000])
        for x in range(W, E):
            for y in range(S, N):
                u = next((u for u in d.get(f"{x}-{y}", []) if u.endswith(end)), None)
                if u: yield fetch(u, self.at/what/f"{x}_{y}.tif")

class Ign(Source):
    crs = 2154; native = dict(fine=.5, ground=5, up=2, photo=2, trees=10); URL = "https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:2154"
    GROUND, UP = ("IGNF_LIDAR-HD_%s_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93" % k for k in ("MNT", "MNH")); SETS = dict(fine=(GROUND, 1000), ground=(GROUND, 5000), up=(UP, 2000), trees=(UP, 5000), photo=("HR.ORTHOIMAGERY.ORTHOPHOTOS", 2000))
    # The ground is asked for in the survey's own 0.5 m cells: in larger ones the server answers from a reduced copy that lies up to 1.5 m beside it (tools/fetch_data.py). At 5 m that is little.
    def value(self, what, a): return a if what == "photo" else np.where((a > (-1 if what in ("up", "trees") else 1)) & (a < 5000), a, np.nan)
    def files(self, what, box):
        layer, T = self.SETS[what]; px = self.native[what]; n = round(T / px)
        for x in range(math.floor(box[0] / T) * T, math.ceil(box[2] / T) * T, T):
            for y in range(math.floor(box[1] / T) * T, math.ceil(box[3] / T) * T, T):
                f = self.at/what/f"{x}_{y}.{'jpg' if what == 'photo' else 'tif'}"; url = f"{self.URL}&LAYERS={layer}&BBOX={x},{y},{x + T},{y + T}&WIDTH={n}&HEIGHT={n}&FORMAT=" + ("image/jpeg" if what == "photo" else "image/x-bil;bits=32")
                if not f.exists() and what == "photo": fetch(url, f); f.with_suffix(".jgw").write_text(f"{px}\n0\n0\n{-px}\n{x + px / 2}\n{y + T - px / 2}\n")
                elif not f.exists():
                    b = fetch(url, f.with_suffix(".bil"), True); a = np.fromfile(b, "<f4"); b.unlink(); assert a.size == n * n, f"{f.name}: {a.size} numbers"; a = self.value(what, a.reshape(n, n)).astype(np.float32); t = f.with_suffix(".part")
                    with rasterio.open(t, "w", driver="GTiff", width=n, height=n, count=1, dtype="float32", nodata=np.nan, crs=self.crs, transform=from_origin(x, y + T, px, px), compress="lzw", predictor=3, tiled=True) as w: w.write(a, 1)
                    t.replace(f)
                yield f
    def stands(self, box):
        """Every stand of the official map of the woods (BD Foret v2), as tools/trees/species.py reads it."""
        out = []; k = "_".join(str(round(v / 1000)) for v in box)
        while len(out) % 1000 == 0 and (i := len(out)) < 40000:
            got = json.loads(fetch("https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154&TYPENAMES=LANDCOVER.FORESTINVENTORY.V2:formation_vegetale"
                f"&COUNT=1000&STARTINDEX={i}&SORTBY=id&BBOX={','.join(str(v) for v in box)},EPSG:2154", self.at/"stands"/f"{k}_{i}.json").read_text())["features"]
            out += got
            if not got: break
        return out
class IgnPlain(Ign):
    native = dict(fine=1, ground=5); PLAIN = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"; SETS = dict(fine=(PLAIN, 2000), ground=(PLAIN, 5000))

class Aosta(Source):
    crs = 23032; native = dict(ground=2); URL = "https://raw.githubusercontent.com/lennygr/vda-3d/HEAD/"; X, Y, N, LAST = 329116, 5093889, 128, 9; seen = None
    # Squares of 128 points, 16 x 16 of them in a file, from the whole region (level 0) down to 2 m (level 9). Each level holds only the points between those of the level before, as what a smooth curve gets wrong.
    def files(self, what, box):
        t = self.N * 16 * 2; made = json.loads(fetch(self.URL + "manifest.json", self.at/"manifest.json").read_text())["bundles"][str(self.LAST)]
        for i in range(int((box[0] - self.X) // t), int((box[2] - self.X) // t) + 1):
            for j in range(int((self.Y - box[3]) // t), int((self.Y - box[1]) // t) + 1):
                if f"{i}_{j}" not in made: continue
                f = self.at/f"{i}_{j}.tif"
                if not f.exists():
                    a = np.full((2048, 2048), np.nan, np.float32)
                    for y in range(16):
                        for x in range(16):
                            q = self.square(self.LAST, i * 16 + x, j * 16 + y)
                            if q: a[y * 128:y * 128 + 128, x * 128:x * 128 + 128] = np.where(q[1], q[0] / 10, np.nan)[1:129, 1:129]
                    with rasterio.open(f.with_suffix(".part"), "w", driver="GTiff", width=2048, height=2048, count=1, dtype="float32", nodata=np.nan, crs=self.crs, transform=from_origin(self.X + i * t, self.Y - j * t, 2, 2), compress="lzw", tiled=True) as w: w.write(a, 1)
                    f.with_suffix(".part").replace(f)
                yield f
    def records(self, k, i, j):
        """The squares of one file, still packed."""
        from PIL import Image
        self.seen = self.seen or {}; name = "base" if k < 5 else f"{k}/{i // 16}_{j // 16}"
        if name not in self.seen:
            if len(self.seen) > 40: self.seen = {n: v for n, v in self.seen.items() if n == "base"}
            made = json.loads((self.at/"manifest.json").read_text())["bundles"]; got = {}
            if k < 5 or f"{i // 16}_{j // 16}" in made[str(k)]:
                b = np.asarray(Image.open(fetch(f"{self.URL}t/{name}.png", self.at/"t"/f"{name.replace('/', '_')}.png"))).tobytes(); assert b[:4] == b"VDA2"; o = 6
                for _ in range(struct.unpack("<H", b[4:6])[0]):
                    l, x, y, holes, _, _, n = struct.unpack("<BHHBHHI", b[o:o + 14]); o += 14; m = b[o:o + 2146] if holes & 1 else None; o += 2146 if holes & 1 else 0; got[l, x, y] = (m, b[o:o + n]); o += n
            self.seen[name] = got
        return self.seen[name].get((k, i, j))
    def square(self, k, i, j):
        """Heights in decimetres at 131 x 131 points and which of them were measured, or None."""
        self.whole_ = getattr(self, "whole_", {}); key = k, i, j
        if key in self.whole_: return self.whole_[key]
        if len(self.whole_) > 3000: self.whole_.clear()
        r = self.records(k, i, j); up = self.square(k - 1, i >> 1, j >> 1) if k and r else None; out = None
        if r and (up or not k):
            m = np.unpackbits(np.frombuffer(r[0], np.uint8), bitorder="little")[:131 * 131].reshape(131, 131).astype(bool) if r[0] else np.ones((131, 131), bool); v = self.numbers(r[1])
            if not k:
                v = v.reshape(131, 131); f = np.zeros((131, 131), np.int32)
                for y in range(131):  # each point from its left neighbour and the row above
                    for x in range(131): f[y, x] = v[y, x] + ((f[0, x - 1] if x else 0) if not y else f[y - 1, 0] if not x else f[y, x - 1] + ((int(f[y - 1, x + 1]) - int(f[y - 1, x - 1])) >> 1) if x < 130 else f[y, x - 1] + f[y - 1, x] - f[y - 1, x - 1])
            else:
                E = np.zeros((133, 133), np.int32); a, b = (j & 1) * 64, (i & 1) * 64; E[::2, ::2] = up[0][a:a + 67, b:b + 67]; ev, od = np.arange(0, 133, 2), np.arange(1, 132, 2); edge = (od < 3) | (od + 3 > 132)
                def between(R): p, q, s, t = R[:, od - 3 + (od < 3) * 2], R[:, od - 1], R[:, od + 1], R[:, np.minimum(od + 3, 132)]; return np.where(edge[None], (q + s + 1) >> 1, (-p + 9 * q + 9 * s - t + 8) >> 4)
                A, B = between(E[ev]), between(E[:, ev].T).T; A[1:66] += v[:65 * 66].reshape(65, 66); B[:, 1:66] += v[65 * 66:2 * 65 * 66].reshape(66, 65); E[np.ix_(ev, od)] = A; E[np.ix_(od, ev)] = B
                E[np.ix_(od, od)] = ((E[np.ix_(od - 1, od)] + E[np.ix_(od + 1, od)] + E[np.ix_(od, od - 1)] + E[np.ix_(od, od + 1)] + 2) >> 2) + v[2 * 65 * 66:].reshape(66, 66); f = E[1:132, 1:132].copy()
            out = f, m
        self.whole_[key] = out; return out
    @staticmethod
    def numbers(b):
        """Small numbers in one byte, larger ones behind a 254 or 255."""
        b = np.frombuffer(b, np.uint8); z = b.astype(np.int64); keep = np.ones(len(b), bool); past = 0
        for o in np.flatnonzero(b >= 254):
            if o < past: continue
            n = 2 if b[o] == 254 else 3; z[o] = int(b[o + 1]) + (int(b[o + 2]) << 8) + (254 if n == 2 else int(b[o + 3]) << 16); keep[o + 1:o + 1 + n] = False; past = o + 1 + n
        z = z[keep]; return ((z >> 1) ^ -(z & 1)).astype(np.int32)

class Usgs(Source):
    """United States: the best ground there is at each place, laser at 1 m on most mountains; the server turns it into the grid that is asked for (NAD83 / UTM: 26910 to 26919)."""
    native = dict(fine=1, ground=5, photo=2); SETS = dict(fine=2000, ground=10000, photo=2000); GROUND, PHOTO = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation", "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus"
    def __init__(self, raw, crs): super().__init__(raw, crs); self.crs = crs; self.at = self.at/str(crs)
    def value(self, what, a): return a if what == "photo" else np.where((a > -400) & (a < 7000), a, np.nan)
    def files(self, what, box):
        T = self.SETS[what]; n = round(T / self.native[what]); photo = what == "photo"
        for x in range(math.floor(box[0] / T) * T, math.ceil(box[2] / T) * T, T):
            for y in range(math.floor(box[1] / T) * T, math.ceil(box[3] / T) * T, T):
                yield fetch(f"{self.PHOTO if photo else self.GROUND}/ImageServer/exportImage?bbox={x},{y},{x + T},{y + T}&bboxSR={self.crs}&imageSR={self.crs}&size={n},{n}&format=tiff&f=image" + ("" if photo else "&pixelType=F32&interpolation=RSP_BilinearInterpolation"), self.at/what/f"{x}_{y}.tif")

class Tinitaly(Source):
    crs = 32632; native = dict(ground=10); BOX = (312500, 3930000, 1320000, 5222500); T = 10000
    URL = "https://tinitaly.pi.ingv.it/TINItaly_1_1/wcs?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=TINItaly_1_1__tinitaly_dem&format=image/tiff"
    def value(self, what, a): return np.where((a > -100) & (a < 5000), a, np.nan)
    def files(self, what, box):
        T, B = self.T, self.BOX
        for x in range(math.floor(box[0] / T) * T, math.ceil(box[2] / T) * T, T):
            for y in range(math.floor(box[1] / T) * T, math.ceil(box[3] / T) * T, T):
                if x >= B[0] and y >= B[1] and x + T <= B[2] and y + T <= B[3]: yield fetch(f"{self.URL}&subset=E({x},{x + T})&subset=N({y},{y + T})", self.at/f"{x}_{y}.tif")

class Canopy(Source):
    crs = 3857; native = dict(trees=1.2); URL = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/"; Z = 9; R = 20037508.342789244
    def value(self, what, a): return np.where(a < 80, a, 0)
    def files(self, what, box):
        t = 2 * self.R / 2 ** self.Z
        for i in range(int((box[0] + self.R) // t), int((box[2] + self.R) // t) + 1):
            for j in range(int((self.R - box[3]) // t), int((self.R - box[1]) // t) + 1):
                k = "".join(str((i >> b & 1) + 2 * (j >> b & 1)) for b in range(self.Z - 1, -1, -1)); yield big(f"{self.URL}{k}.tif", self.at/f"{k}.tif")

class Gsi(Source):
    """Japan: small square pictures, whose colours are the heights in centimetres. The server takes up to a second for each, so no finer ones are asked for than the maps of the game can show: one step
    coarser is exactly the mean of four finer ones (the 2 m map differs by 4 cm on average, the one of 10 m by 10 cm). Four by four of them are kept as one raster; what the server does not have lies outside the survey."""
    crs = 3857; URL = "https://cyberjapandata.gsi.go.jp/xyz/"; R = Canopy.R; LAYERS = dict(fine=("dem1a_png", 16), ground=("dem1a_png", 14), photo=("seamlessphoto", 16)); K = 4
    only = None  # a question: is this square of the grid needed at all? (`land` in fetch.py asks an older survey only where the newer one has holes)
    def __init__(self, raw, crs): super().__init__(raw, crs); self.native = {k: self.R / 128 / 2 ** z for k, (_, z) in self.LAYERS.items()}
    def files(self, what, box):
        name, z = self.LAYERS[what]; t = self.R * 2 * self.K / 2 ** z; R = self.R; lack = []; all_ = []
        for i in range(int((box[0] + R) // t), int((box[2] + R) // t) + 1):
            for j in range(int((R - box[3]) // t), int((R - box[1]) // t) + 1):
                f = self.at.parent/"gsi"/f"{name}_{self.K}"/f"{z}_{i}_{j}.tif"
                if f.exists(): all_.append(f)
                elif self.only is None or self.only((i * t - R, R - (j + 1) * t, (i + 1) * t - R, R - j * t)): all_.append(f); lack.append((i, j, f))
        for n in range(0, len(lack), 16): self.squares(name, z, lack[n:n + 16], t)
        return all_
    def squares(self, name, z, some, t):
        """One after another over one line."""
        from PIL import Image; photo = name == "seamlessphoto"; end = "jpg" if photo else "png"; K = self.K; some[0][2].parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as d:
            at = [(q, r, c, f"{self.URL}{name}/{z}/{i * K + c}/{j * K + r}.{end}", f"{d}/{q}_{r}_{c}") for q, (i, j, _) in enumerate(some) for r in range(K) for c in range(K)]
            p = subprocess.run(["curl", "-sS", "-K", "-", "--rate", "15/s", "--connect-timeout", "15", "--max-time", "60", "--retry", "5", "--retry-all-errors", "-A", "map-reader/1.0", "-w", "%{http_code}\n"], input="".join(f'url = "{u}"\noutput = "{o}"\n' for *_, u, o in at), capture_output=True, text=True); said = p.stdout.split()
            if len(said) != len(at) or set(said) - {"200", "404"}: raise RuntimeError(f"{self.URL}{name}: {sorted(set(said))} {p.stderr.strip()[-200:]}")
            for q, (i, j, f) in enumerate(some):
                n = K * 256; a = np.full((3, n, n), 0, np.uint8) if photo else np.full((1, n, n), np.nan, np.float32)
                for (k, r, c, _, o), code in zip(at, said):
                    if k != q or code == "404": continue
                    v = np.asarray(Image.open(o).convert("RGB")).astype(np.int32).transpose(2, 0, 1)
                    if not photo: v = v[0] * 65536 + v[1] * 256 + v[2]; v = np.where(v == 1 << 23, np.nan, (v - (v > 1 << 23) * (1 << 24)) / 100)[None]
                    a[:, r * 256:r * 256 + 256, c * 256:c * 256 + 256] = v
                part = f.with_suffix(".part"); how = dict(driver="GTiff", width=n, height=n, count=len(a), dtype=a.dtype, transform=from_origin(i * t - self.R, self.R - j * t, t / n, t / n), tiled=True, blockxsize=256, blockysize=256, compress="deflate", predictor=2 if photo else 3)
                with rasterio.open(part, "w", **how) as w: w.write(a)
                part.replace(f)
    def houses(self, box):
        """Every house of the survey's own map (vector tiles, 80 kB to the square kilometre in a village): outline in the grid of the mountain, and whether it is a solid one, which there means concrete and three
        floors or more. A house on the border of two tiles stands in both, cut 10 m behind it: such pieces are joined."""
        from pyproj import Transformer; from shapely import STRtree, transform, unary_union; from shapely.geometry import Polygon
        name, z = "optimal_bvmap-v1", 16; R = self.R; t = 2 * R / 2 ** z; b = transform_bounds(grid(self.to), 3857, *box); at = [(i, j) for i in range(int((b[0] + R) // t), int((b[2] + R) // t) + 1) for j in range(int((R - b[3]) // t), int((R - b[1]) // t) + 1)]
        d = self.at.parent/"gsi"/name; d.mkdir(parents=True, exist_ok=True); lack = [q for q in at if not (d/f"{q[0]}_{q[1]}.pbf").exists()]; whole, cut = [], {True: [], False: []}
        for n in range(0, len(lack), 60):
            some = lack[n:n + 60]; p = subprocess.run(["curl", "-sS", "--compressed", "-K", "-", "--rate", "15/s", "--connect-timeout", "15", "--max-time", "60", "--retry", "5", "--retry-all-errors", "-A", "map-reader/1.0", "-w", "%{http_code}\n"], input="".join(f'url = "{self.URL}{name}/{z}/{i}/{j}.pbf"\noutput = "{d}/{i}_{j}.part"\n' for i, j in some), capture_output=True, text=True); said = p.stdout.split()
            if len(said) != len(some) or set(said) - {"200", "404"}: raise RuntimeError(f"{self.URL}{name}: {sorted(set(said))} {p.stderr.strip()[-200:]}")
            for (i, j), code in zip(some, said): f = d/f"{i}_{j}.part"; f.write_bytes(f.read_bytes() if code == "200" and f.exists() else b""); f.replace(f.with_suffix(".pbf"))  # 404: nothing stands there
        for i, j in at:
            for kind, r in outlines((d/f"{i}_{j}.pbf").read_bytes(), "BldA"):
                if kind not in (3101, 3102, 3103) or len(r) < 3: continue  # 3111 and 3112 are roofs without walls
                p = Polygon([(i * t - R + x * t / 4096, R - j * t - y * t / 4096) for x, y in r]).buffer(0)
                if any(not 0 < v < 4096 for q in r for v in q): cut[kind > 3101].append(p)
                elif not p.is_empty: whole.append((p, kind > 3101))
        known = STRtree([p for p, _ in whole]); inside = lambda p: any(whole[k][0].intersection(p).area > .5 * p.area for k in known.query(p))  # whole in its own tile, and a piece of it in the next one's margin
        for solid, P in cut.items():
            u = unary_union([p.buffer(-.05, join_style="mitre") for p in P if not inside(p)]).buffer(.05, join_style="mitre").simplify(.1); whole += [(p, solid) for p in getattr(u, "geoms", [u]) if not p.is_empty]
        to = Transformer.from_crs(3857, self.to, always_xy=True); turn = lambda c: np.stack(to.transform(c[:, 0], c[:, 1]), 1)
        return [(q, solid) for p, solid in whole for one in getattr(p, "geoms", [p]) if (q := transform(one, turn)).area > 6]
class Gsi5(Gsi):
    """Where no finer survey was flown: from the air at 5 m, or by laser at 5 m."""
    LAYERS = dict(ground=("dem5a_png", 14))
class Gsi10(Gsi): LAYERS = dict(ground=("dem_png", 14))

class Copernicus(Source):
    crs = 4326; native = dict(ground=30); URL = "https://copernicus-dem-30m.s3.amazonaws.com/"
    def value(self, what, a): return np.where((a > -400) & (a < 9000), a, np.nan)
    def files(self, what, box):
        for lat in range(math.floor(box[1]), math.floor(box[3]) + 1):
            for lon in range(math.floor(box[0]), math.floor(box[2]) + 1):
                k = f"Copernicus_DSM_COG_10_{'NS'[lat < 0]}{abs(lat):02d}_00_{'EW'[lon < 0]}{abs(lon):03d}_00_DEM"; yield fetch(f"{self.URL}{k}/{k}.tif", self.at/f"{k}.tif")

def outlines(b, layer):
    """Outer rings of one layer of a vector tile, each with the code of its kind (vt_code): protocol buffers, read by hand, so that no other library is needed."""
    def fields(b):
        i = 0
        def num():
            nonlocal i; v = s = 0
            while True:
                c = b[i]; i += 1; v |= (c & 127) << s; s += 7
                if c < 128: return v
        while i < len(b):
            k = num(); n = {0: 0, 1: 8, 5: 4}.get(k & 7)
            if n == 0: yield k >> 3, num(); continue
            if n is None: n = num()
            yield k >> 3, b[i:i + n]; i += n
    def nums(b):
        v = s = 0
        for c in b:
            v |= (c & 127) << s; s += 7
            if c < 128: yield v; v = s = 0
    for k, l in fields(b):
        if k != 3: continue
        F = list(fields(l)); named = [v.decode() for a, v in F if a == 3]; worth = [next(fields(v))[1] for a, v in F if a == 4]
        if next(v for a, v in F if a == 1).decode() != layer: continue
        for f in [dict(fields(v)) for a, v in F if a == 2]:
            t = list(nums(f[2])); kind = next((worth[c] for a, c in zip(t[::2], t[1::2]) if named[a] == "vt_code"), None); g = list(nums(f[4])); i = x = y = 0; R = []
            while i < len(g):
                c, n = g[i] & 7, g[i] >> 3; i += 1
                for _ in range(n if c != 7 else 0):
                    x += (g[i] >> 1) ^ -(g[i] & 1); y += (g[i + 1] >> 1) ^ -(g[i + 1] & 1); i += 2
                    if c == 1: R.append([])
                    R[-1].append((x, y))
            for r in R:
                if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(r, r[1:] + r[:1])) > 0: yield kind, r  # the other way round it is a yard inside a house

ALL = dict(ign=Ign, ignplain=IgnPlain, swisstopo=Swisstopo, aosta=Aosta, usgs=Usgs, gsi=Gsi, gsi5=Gsi5, gsi10=Gsi10, tinitaly=Tinitaly, canopy=Canopy, copernicus=Copernicus)
def measured(names):
    """Was the height of trees and houses measured, or only guessed from pictures (`trees`)?"""
    return any({"up", "top"} & set(ALL[n].native) for n in names)
