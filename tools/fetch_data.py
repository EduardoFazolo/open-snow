"""Download the real Les 2 Alpes source data. Resumable: finished files are skipped.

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
X0, X1, Y0, Y1, T = 943000, 961000, 6431000, 6447000, 2000
WMS = "https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:2154"
WFS = "https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154"
BIL = "image/x-bil;bits=32"
LIDAR = "IGNF_LIDAR-HD_{}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93"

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
        d = json.loads(get(f"{WFS}&TYPENAMES={layer}&COUNT=5000&STARTINDEX={n}&BBOX={X0},{Y0},{X1},{Y1},EPSG:2154"))
        feats += d["features"]; n += 5000
        if len(d["features"]) < 5000: break
    path.write_text(json.dumps(feats))
    return f"ok {len(feats)}"

jobs = []
for x in range(X0, X1, T):
    for y in range(Y0, Y1, T):
        b, k = (x, y, x + T, y + T), f"{x}_{y}"
        jobs += [(ground, RAW/"mnt"/f"{k}.bil", LIDAR.format("MNT"), b),
                 (grid, RAW/"mnh"/f"{k}.bil", LIDAR.format("MNH"), b, 1000, 1000, BIL),
                 (grid, RAW/"ortho"/f"{k}.jpg", "HR.ORTHOIMAGERY.ORTHOPHOTOS", b, 2000, 2000, "image/jpeg")]
for x in range(902000, 1002000, 25000):
    for y in range(6389000, 6489000, 25000):
        jobs.append((grid, RAW/"far"/f"{x}_{y}.bil", "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES", (x, y, x + 25000, y + 25000), 1000, 1000, BIL))
for n in ("batiment", "troncon_de_route", "zone_de_vegetation", "plan_d_eau", "troncon_hydrographique"):
    jobs.append((vector, RAW/"vector"/f"{n}.json", f"BDTOPO_V3:{n}"))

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
