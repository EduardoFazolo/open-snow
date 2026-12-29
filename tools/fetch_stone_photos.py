"""The 0.2 m aerial photo of every boulder candidate, 40 x 40 m each. Resumable.   python3 tools/fetch_stone_photos.py <candidates.npy> <folder>
candidates.npy: x, z in world metres. Source: IGN BD ORTHO."""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import LAYERS, OX, OY, PICTURE
D = Path(sys.argv[2]); D.mkdir(parents=True, exist_ok=True); A = np.load(sys.argv[1])
def get(p):
    x, z = p; f = D/f"{x:.0f}_{z:.0f}.jpg"; e, n = OX + x, OY - z
    if f.exists(): return 1
    u = f"{PICTURE}&LAYERS={LAYERS['photo']}&BBOX={e-20:.2f},{n-20:.2f},{e+20:.2f},{n+20:.2f}&WIDTH=200&HEIGHT=200&FORMAT=image/jpeg"
    r = subprocess.run(["curl", "-sS", "--fail", "-m", "25", "--retry", "3", "-A", "Mozilla/5.0", u], capture_output=True)
    if r.returncode or r.stdout[:2] != b"\xff\xd8": return 0
    t = f.with_suffix(".part"); t.write_bytes(r.stdout); t.rename(f); return 1
with ThreadPoolExecutor(6) as ex: R = list(ex.map(get, A))
print("photos", sum(R), "of", len(R))
