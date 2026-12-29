"""Rock map and glacier outlines for the 40 km square. Resumable. python3 tools/fetch_rock.py ~/open-snow-rock/geo
BRGM Bd Charm-50, edition 2019, for the departments under `geology` in mountain.json (data.cquest.org mirror).
Glaciers: GLIMS, `ice` in mountain.json says which outlines (859: seen 2022-08-12 (Sentinel-2, Rabatel and Klee 2023)). Snow patches: IGN BD TOPO."""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import CRS, LAYERS, OUTLINE, S, WIDE
out = Path(sys.argv[1]); BOX = ",".join(map(str, WIDE))
IGN = f"{OUTLINE}&COUNT=5000&BBOX={BOX},EPSG:{CRS}&TYPENAMES={LAYERS['outlines']}:surface_hydrographique"
ICE = f"https://www.glims.org/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=GLIMS:GLIMS_Glacier_Outlines&bbox={",".join(f"{v:.2f}" for v in S["ice"]["box"])},EPSG:4326&count=8000"
jobs = {**{f"z{d}/a.zip": f"http://data.cquest.org/brgm/bd_charm_50/2019/GEO050K_HARM_{d}.zip" for d in S["geology"]}, "hydro.json": IGN, "glims.json": ICE}
def one(j):
    f = out/j[0]; f.parent.mkdir(parents=True, exist_ok=True)
    if f.exists(): return f"{j[0]} there"
    r = subprocess.run(["curl", "-sSL", "--fail", "-g", "-m", "300", "-o", str(f) + ".part", j[1]], capture_output=True, text=True)
    if r.returncode: return f"{j[0]} FAILED {r.stderr[:200]}"
    Path(str(f) + ".part").rename(f); return f"{j[0]} {f.stat().st_size}"
with ThreadPoolExecutor(5) as ex: print(*ex.map(one, jobs.items()), sep="\n")
