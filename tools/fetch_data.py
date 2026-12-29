"""Download the real source data of a mountain in France (its box: `survey` in mountain.json). Resumable: finished files are skipped.

Terrain, tree heights, aerial photos, buildings: IGN (Licence Ouverte / Etalab 2.0).
Pistes, lifts, peaks: OpenStreetMap contributors (ODbL).
Coordinates are Lambert-93 (EPSG:2154), metres.     python3 tools/fetch_data.py <raw> [mnt,mnh,ortho,far,vector]
The ground is asked for in the survey's own 0.5 m cells and averaged to 1 m here. Asked for 1 m cells, the server answers from a reduced copy that lies
0.5 m too far north (1.5 m at 2 m cells, 0.7 m the other way at 5 m cells); in its own cells it is exact. Measured against laser points, docs/SKYLINE.md.
"""
import json, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import numpy as np

RAW = Path(sys.argv[1])
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import CRS, FAR, FILES, LAYERS, OUTLINE as WFS, PICTURE as WMS, T, X0, X1, Y0, Y1
BIL = "image/x-bil;bits=32"

def get(url):
    # curl verifies against the macOS trust store; Python's own CA bundle rejects this network's certificate.
    for k in range(5):
        r = subprocess.run(["curl", "-sS", "--fail", "-g", "-m", "300", "-A", "Mozilla/5.0", url], capture_output=True)
        if r.returncode == 0: return r.stdout
        print("retry", k + 1, r.stderr.decode()[:160].strip(), flush=True); time.sleep(2 * 2 ** k)
    raise RuntimeError(f"{url[:160]}: {r.stderr.decode()[:200]}")

def grid(path, layer, box, w, h, fmt):
    if path.exists(): return "skip"
    b = get(f"{WMS}&LAYERS={layer}&BBOX={','.join(map(str, box))}&WIDTH={w}&HEIGHT={h}&FORMAT={fmt}")
    if fmt == BIL and len(b) != w * h * 4: raise RuntimeError(f"{path.name}: got {len(b)} bytes: {b[:200]}")
    if fmt != BIL and b[:2] != b"\xff\xd8": raise RuntimeError(f"{path.name}: not a jpeg: {b[:200]}")
    tmp = path.with_suffix(".part"); tmp.write_bytes(b); tmp.rename(path)
    return "ok"

def ground(path, layer, box): # one at a time: 64 MB each
    if path.exists(): return "skip"
    b = get(f"{WMS}&LAYERS={layer}&BBOX={','.join(map(str, box))}&WIDTH=4000&HEIGHT=4000&FORMAT={BIL}")
    if len(b) != 4000 * 4000 * 4: raise RuntimeError(f"{path.name}: got {len(b)} bytes: {b[:200]}")
    a = np.frombuffer(b, "<f4").reshape(2000, 2, 2000, 2).astype(np.float64); ok = (a > -400) & (a < 5000); n = ok.sum((1, 3)); m = np.where(ok, a, 0).sum((1, 3)) / np.maximum(n, 1)
    tmp = path.with_suffix(".part"); np.where(n > 0, m, -9999).astype("<f4").tofile(tmp); tmp.rename(path); time.sleep(1)
    return "ok"

def vector(path, layer):
    if path.exists(): return "skip"
    feats, n = [], 0
    while True:
        d = json.loads(get(f"{WFS}&TYPENAMES={layer}&COUNT=5000&STARTINDEX={n}&BBOX={X0},{Y0},{X1},{Y1},EPSG:{CRS}"))
        feats += d["features"]; n += 5000
        if len(d["features"]) < 5000: break
    path.write_text(json.dumps(feats))
    return f"ok {len(feats)}"

def openmap(path, asks): # runs, lifts and summits, and the shops of the houses, from OpenStreetMap (Overpass)
    if path.exists(): return "skip"
    from pyproj import Transformer
    t = Transformer.from_crs(CRS, 4326, always_xy=True); c = [t.transform(x, y) for x in (X0, X1) for y in (Y0, Y1)]; lon, lat = zip(*c)
    q = f"[out:json][timeout:180][bbox:{min(lat):.4f},{min(lon):.4f},{max(lat):.4f},{max(lon):.4f}];({asks[0]});out {asks[1]};"
    r = subprocess.run(["curl", "-sS", "--fail", "-m", "300", "-A", "map-reader/1.0", "-H", "Accept: application/json", "--data-urlencode", "data=" + q, "https://overpass-api.de/api/interpreter"], capture_output=True, check=True)
    path.write_bytes(r.stdout); return f"ok {len(json.loads(r.stdout)['elements'])}"

jobs = []
for x, y in FILES:
    b, k = (x, y, x + T, y + T), f"{x}_{y}"
    jobs += [(ground, RAW/"mnt"/f"{k}.bil", LAYERS["ground"], b),
             (grid, RAW/"mnh"/f"{k}.bil", LAYERS["canopy"], b, 1000, 1000, BIL),
             (grid, RAW/"ortho"/f"{k}.jpg", LAYERS["photo"], b, 2000, 2000, "image/jpeg")]
for x in range(FAR[0], FAR[2], 25000):
    for y in range(FAR[1], FAR[3], 25000):
        jobs.append((grid, RAW/"far"/f"{x}_{y}.bil", LAYERS["plain"], (x, y, x + 25000, y + 25000), 1000, 1000, BIL))
for n in ("batiment", "troncon_de_route", "zone_de_vegetation", "plan_d_eau", "troncon_hydrographique"):  # houses, roads, woods, lakes, streams
    jobs.append((vector, RAW/"vector"/f"{n}.json", f"{LAYERS['outlines']}:{n}"))

jobs += [(openmap, RAW/"vector"/"osm_ski.json", ('way["piste:type"];way["aerialway"];way["railway"="funicular"];node["natural"~"peak|saddle"];', "tags geom")),
         (openmap, RAW/"vector"/"osm_houses.json", ("".join(f'nwr["{k}"];' for k in ("shop", "amenity", "tourism", "building")), "tags center geom"))]

if len(sys.argv) > 2: jobs = [j for j in jobs if j[1].parent.name in sys.argv[2].split(",")]
for j in jobs: j[1].parent.mkdir(parents=True, exist_ok=True)
fail, t0 = 0, time.time()
with ThreadPoolExecutor(1 if any(j[0] is ground for j in jobs) else 6) as ex:
    fs = {ex.submit(j[0], *j[1:]): j[1] for j in jobs}
    for i, f in enumerate(as_completed(fs), 1):
        try: r = f.result()
        except Exception as e: fail += 1; print("FAILED", fs[f].name, e, flush=True); continue
        if i % 20 == 0 or fs[f].suffix == ".json": print(f"{i}/{len(jobs)} {fs[f].name} {r} {time.time()-t0:.0f}s", flush=True)
print(f"DONE failed={fail} of {len(jobs)} in {time.time()-t0:.0f}s")
sys.exit(bool(fail))
