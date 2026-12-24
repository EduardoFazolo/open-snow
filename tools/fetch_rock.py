"""Rock map and glacier outlines for the 40 km square. Resumable. python3 -I tools/fetch_rock.py ~/open-snow-rock/geo   (a folder outside the repo)
BRGM Bd Charm-50, departments 38, 05, 73, edition 2019 (Licence Ouverte 2.0). InfoTerre, the first home of these files, was closed on 2026-12-24;
  data.cquest.org keeps the same files with the licence beside them.
Glaciers: GLIMS, submission 859, seen 2022-08-12 (Sentinel-2, Rabatel and Klee 2023). Snow patches: IGN BD TOPO (Licence Ouverte 2.0)."""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
out = Path(sys.argv[1]); BOX = "932000,6419000,972000,6459000"
IGN = f"https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154&COUNT=5000&BBOX={BOX},EPSG:2154&TYPENAMES=BDTOPO_V3:surface_hydrographique"
ICE = "https://www.glims.org/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=GLIMS:GLIMS_Glacier_Outlines&bbox=5.95,44.80,6.55,45.25,EPSG:4326&count=8000"
jobs = {**{f"z{d}/a.zip": f"http://data.cquest.org/brgm/bd_charm_50/2019/GEO050K_HARM_{d}.zip" for d in ("038", "005", "073")}, "hydro.json": IGN, "glims.json": ICE}
def one(j):
    f = out/j[0]; f.parent.mkdir(parents=True, exist_ok=True)
    if f.exists(): return f"{j[0]} there"
    r = subprocess.run(["curl", "-sSL", "--fail", "-g", "-m", "300", "-o", str(f) + ".part", j[1]], capture_output=True, text=True)
    if r.returncode: return f"{j[0]} FAILED {r.stderr[:200]}"
    Path(str(f) + ".part").rename(f); return f"{j[0]} {f.stat().st_size}"
with ThreadPoolExecutor(5) as ex: print(*ex.map(one, jobs.items()), sep="\n")
