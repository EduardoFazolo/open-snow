"""25 m heights for the 100 km of mountains around the resort (the skyline)."""
import sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import FAR, FAR0
raw, out = Path(sys.argv[1])/"far", Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
a = np.full((4000, 4000), np.nan, np.float32)
for i, x in enumerate(range(FAR[0], FAR[2], 25000)):
    for j, y in enumerate(range(FAR[1], FAR[3], 25000)):
        r = (3 - j) * 1000
        a[r:r + 1000, i * 1000:(i + 1) * 1000] = np.fromfile(raw/f"{x}_{y}.bil", "<f4").reshape(1000, 1000)
bad = ~((a > (FAR0 if FAR0 < 0 else 50)) & (a < 4900)); print(f"no data {bad.mean():.3%}")
if bad.any(): a = a[tuple(nd.distance_transform_edt(bad, return_distances=False, return_indices=True))]
a = nd.gaussian_filter(a, 0.8) # the 25 m source is terraced; this removes the steps
a.astype("<f4").tofile(out/"far_25m.f32"); print("far range", a.min(), a.max())
