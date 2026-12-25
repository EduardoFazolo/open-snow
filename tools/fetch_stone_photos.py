"""The 0.2 m aerial photo of every boulder candidate, 40 x 40 m each. Resumable.   python3 -I tools/fetch_stone_photos.py <candidates.npy> <folder>
candidates.npy: x, z in world metres. Source: IGN BD ORTHO (Licence Ouverte / Etalab 2.0). Never in git."""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
D = Path(sys.argv[2]); D.mkdir(parents=True, exist_ok=True); A = np.load(sys.argv[1], allow_pickle=False)
def get(p):
    x, z = p; f = D/f"{x:.0f}_{z:.0f}.jpg"; e, n = 952000 + x, 6439000 - z
    if f.exists(): return 1
    u = f"https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:2154&LAYERS=HR.ORTHOIMAGERY.ORTHOPHOTOS&BBOX={e-20:.2f},{n-20:.2f},{e+20:.2f},{n+20:.2f}&WIDTH=200&HEIGHT=200&FORMAT=image/jpeg"
    r = subprocess.run(["curl", "-sS", "--fail", "-m", "25", "--retry", "3", "-A", "l2a-freeride-game/0.1", u], capture_output=True)
    if r.returncode or r.stdout[:2] != b"\xff\xd8": return 0
    t = f.with_suffix(".part"); t.write_bytes(r.stdout); t.rename(f); return 1
with ThreadPoolExecutor(6) as ex: R = list(ex.map(get, A))
print("photos", sum(R), "of", len(R))
