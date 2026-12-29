"""Laser points along every lift, straight from IGN LiDAR HD. Only the strips along the lines are fetched, not whole tiles.
usage: lidar.py <resort.json> <cache folder> [x,z,half ...extra squares] [houses=<batiment.json>]      needs: laspy[lazrs] numpy requests
Writes one <tile>.npz per square kilometre: x, z (map axes), y (altitude), c (class: 1 none, 2 ground, 3-5 plants, 6 building, 64 lasting structure)."""
import io, json, math, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, requests, laspy
from laspy import copc
sys.path.insert(0, str(Path(__file__).parents[1]/"mountain")); from here import CRS, LAYERS, OX, OY, WFS
HALF = 20
src, out = Path(sys.argv[1]), Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
lifts = [l for l in json.loads(src.read_text())["lifts"] if l["kind"] not in ("funicular", "magic_carpet")]
want = {}  # tile -> little squares along the lines
def add(x, z, h):
    X, Y = x + OX, OY - z
    for tx in range(int((X - h) // 1000), int((X + h) // 1000) + 1):
        for ty in range(int((Y - h) // 1000), int((Y + h) // 1000) + 1): want.setdefault((tx, ty + 1), set()).add((round(X), round(Y), h))
for l in lifts:
    for a, b in zip(l["pts"], l["pts"][1:]):
        n = max(1, math.ceil(math.dist(a[::2], b[::2]) / 20))
        for i in range(n + 1): add(a[0] + (b[0] - a[0]) * i / n, a[2] + (b[2] - a[2]) * i / n, HALF)
for a in [a for a in sys.argv[3:] if a.startswith("houses=")]:  # instead of the lifts: a square round every house of the survey (batiment.json), the village first
    want = {}
    for f in json.loads(Path(a[7:]).read_text()):
        g = f["geometry"]; rings = [r[0] for r in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])]
        for r in rings: x, y = [q[0] for q in r], [q[1] for q in r]; add((min(x) + max(x)) / 2 - OX, OY - (min(y) + max(y)) / 2, math.ceil(max(max(x) - min(x), max(y) - min(y)) / 2 + 4))
for a in [a for a in sys.argv[3:] if not a.startswith("houses=")]: add(*map(float, a.split(",")))
# The server allows few requests per second and answers 429 beyond that: one calm queue for everybody, neighbouring pieces joined into one request.
gate, last, PAUSE = threading.Lock(), [0.0], 1.05
def get(u, **k):
    for again in range(9):
        with gate:
            time.sleep(max(0, last[0] + PAUSE - time.time())); last[0] = time.time()
        r = requests.get(u, timeout=90, **k)
        if r.status_code != 429 and r.status_code < 500: r.raise_for_status(); return r
        rest = min(60, float(r.headers.get("Retry-After") or 3 * 2 ** again))
        with gate: last[0] = max(last[0], time.time() + rest)
    raise OSError(f"server busy {r.status_code}")
class Far(io.RawIOBase):
    """A remote file that reads from pieces already fetched and gets 64 KB more when something is missing."""
    def __init__(s, u): s.u, s.at, s.have = u, 0, []; s.fetch(0, 65536)
    def fetch(s, a, n): s.have.append((a, get(s.u, headers={"Range": f"bytes={a}-{a+n-1}"}).content))
    def seek(s, o, w=0): s.at = o if w == 0 else s.at + o; assert w < 2; return s.at
    def tell(s): return s.at
    def readable(s): return True
    def seekable(s): return True
    def read(s, n=-1):
        assert n >= 0
        for go in range(2):
            for a, b in s.have:
                if a <= s.at and s.at + n <= a + len(b): d = b[s.at - a:s.at - a + n]; s.at += n; return d
            s.fetch(s.at, max(n, 65536))
        raise EOFError
    def readinto(s, b): d = s.read(len(b)); b[:len(d)] = d; return len(d)
    def plan(s, parts, gap=1500000):
        runs = []
        for a, n in sorted(parts):
            if runs and a - runs[-1][1] < gap and a + n - runs[-1][0] < 24e6: runs[-1][1] = max(runs[-1][1], a + n)
            else: runs.append([a, a + n])
        for a, b in runs: s.fetch(a, b - a)
        return len(runs), sum(b - a for a, b in runs) / 1e6
def url(tx, ty):
    q = dict(SERVICE="WFS", VERSION="2.0.0", REQUEST="GetFeature", TYPENAMES=LAYERS["laser"], OUTPUTFORMAT="application/json", SRSNAME=f"EPSG:{CRS}", COUNT=4,
             BBOX=f"{tx*1000+400},{ty*1000-600},{tx*1000+600},{ty*1000-400},EPSG:{CRS}")
    for f in get(WFS, params=q).json()["features"]:
        p = f["properties"]
        if p["coordonnees_nw"] == f"{tx:04d}-{ty:04d}": return p["url_npl"], p["date_debut_acquisition"]
    return None, None
def tile(k):
    tx, ty = k; f = out / f"{tx}_{ty}.npz"; box = np.array(sorted(want[k]))
    if f.exists() and len(old := np.load(f)["box"]) == len(box) and np.array_equal(old, box): return f"{f.name} kept"
    for again in range(2):
        try:
            u, day = url(tx, ty)
            if not u: return f"{tx}_{ty} not published"
            with laspy.CopcReader(far := Far(u)) as r:
                nodes = {}
                for x, y, h in box:
                    for n in copc.load_octree_for_query(r.source, r.copc_info, r.root_page, copc.Bounds(np.array([x - h, y - h]), np.array([x + h, y + h])).ensure_3d(r.header.mins, r.header.maxs)): nodes[(n.key.level, n.key.x, n.key.y, n.key.z)] = n
                runs, mb = far.plan([(n.offset, n.byte_size) for n in nodes.values()])
                p = r._fetch_and_decompress_points_of_nodes(list(nodes.values())); x, y, z, c = (np.asarray(v) for v in (p.x, p.y, p.z, p.classification))
            cell = np.zeros((1000, 1000), bool)  # which square metres are wanted
            for bx, by, h in box: cell[max(0, int(by - h - (ty - 1) * 1000)):max(0, int(by + h - (ty - 1) * 1000)), max(0, int(bx - h - tx * 1000)):max(0, int(bx + h - tx * 1000))] = True
            ok = cell[np.clip((y - (ty - 1) * 1000).astype(int), 0, 999), np.clip((x - tx * 1000).astype(int), 0, 999)] & (c != 7) & (c != 18)
            x, y, z, c = x[ok], y[ok], z[ok], c[ok]; np.savez(f, x=(x - OX).astype("f4"), z=(OY - y).astype("f4"), y=z.astype("f4"), c=c.astype("u1"), box=box, day=day)
            return f"{f.name} {len(c)} points, class 64: {(c == 64).sum()}, class 6: {(c == 6).sum()}, flown {day}, {mb:.0f} MB in {runs} requests"
        except Exception as e: err = e
    return f"{tx}_{ty} FAILED {type(err).__name__} {err}"
print(len(want), "tiles", flush=True)
with ThreadPoolExecutor(3) as ex:
    for m in ex.map(tile, sorted(want, key=lambda k: math.dist(k, (946, 6440)))): print(m, flush=True)
