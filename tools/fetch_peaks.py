"""Finer real ground for the 40 km around the resort: laser heights (5 m) and tree cover (10 m). Resumable.
IGN LiDAR HD, holes filled from RGE ALTI (Licence Ouverte / Etalab 2.0). python3 tools/fetch_peaks.py data/raw"""
import subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
raw = Path(sys.argv[1])/"peaks"; raw.mkdir(parents=True, exist_ok=True)
WMS = "https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:2154&FORMAT=image/x-bil;bits=32"
LAYERS = {"ground": ("IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93", 1000), "plain": ("ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES", 1000), "wood": ("IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93", 500)}
def one(j):
    kind, x, y = j; layer, n = LAYERS[kind]; f = raw/f"{kind}_{x}_{y}.bil"
    if f.exists(): return "skip"
    for k in range(5):
        r = subprocess.run(["curl", "-sS", "--fail", "-g", "-m", "120", "-A", "l2a-freeride-game/0.1", f"{WMS}&LAYERS={layer}&BBOX={x},{y},{x+5000},{y+5000}&WIDTH={n}&HEIGHT={n}"], capture_output=True)
        if r.returncode == 0 and len(r.stdout) == n * n * 4: t = f.with_suffix(".part"); t.write_bytes(r.stdout); t.rename(f); return "ok"
        time.sleep(2 * 2 ** k)
    return f"FAILED {f.name} {r.stderr[:120]} {r.stdout[:160]}"
jobs = [(k, x, y) for k in LAYERS for x in range(932000, 972000, 5000) for y in range(6419000, 6459000, 5000)]; t0 = time.time()
with ThreadPoolExecutor(6) as ex: res = list(ex.map(one, jobs))
bad = [r for r in res if r.startswith("FAILED")]; print(len(jobs), "files,", len(bad), "failed", f"{time.time()-t0:.0f}s", *bad[:6], sep="\n")
