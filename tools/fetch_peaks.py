"""Finer real ground for the 40 km around the resort: laser heights (5 m) and tree cover (10 m). Resumable.
IGN LiDAR HD, holes filled from RGE ALTI (Licence Ouverte / Etalab 2.0). python3 tools/fetch_peaks.py data/raw"""
import subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import LAYERS as L, PICTURE, WIDE
raw = Path(sys.argv[1])/"peaks"; raw.mkdir(parents=True, exist_ok=True)
WMS = PICTURE + "&FORMAT=image/x-bil;bits=32"
LAYERS = {"ground": (L["ground"], 1000), "plain": (L["plain"], 1000), "wood": (L["canopy"], 500)}
def one(j):
    kind, x, y = j; layer, n = LAYERS[kind]; f = raw/f"{kind}_{x}_{y}.bil"
    if f.exists(): return "skip"
    for k in range(5):
        r = subprocess.run(["curl", "-sS", "--fail", "-g", "-m", "120", "-A", "Mozilla/5.0", f"{WMS}&LAYERS={layer}&BBOX={x},{y},{x+5000},{y+5000}&WIDTH={n}&HEIGHT={n}"], capture_output=True)
        if r.returncode == 0 and len(r.stdout) == n * n * 4: t = f.with_suffix(".part"); t.write_bytes(r.stdout); t.rename(f); return "ok"
        time.sleep(2 * 2 ** k)
    return f"FAILED {f.name} {r.stderr[:120]} {r.stdout[:160]}"
jobs = [(k, x, y) for k in LAYERS for x in range(WIDE[0], WIDE[2], 5000) for y in range(WIDE[1], WIDE[3], 5000)]; t0 = time.time()
with ThreadPoolExecutor(6) as ex: res = list(ex.map(one, jobs))
bad = [r for r in res if r.startswith("FAILED")]; print(len(jobs), "files,", len(bad), "failed", f"{time.time()-t0:.0f}s", *bad[:6], sep="\n")
