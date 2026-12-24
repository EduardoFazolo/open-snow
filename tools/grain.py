"""Snow texture strength, measured as in the reviews: green-channel RMS after removing a plane, in 96 x 72 native patches. Target 2-5 on quiet lit snow."""
import sys, numpy as np
from PIL import Image
P = {"pov_piste": (274, 422), "pov_carve": (315, 408), "pov_down": (563, 411), "forest": (300, 418), "ride_carve": (187, 421), "walk_powder": (170, 343)}
yy, xx = np.mgrid[:72, :96]; A = np.c_[xx.ravel(), yy.ravel(), np.ones(72 * 96)]
for n, (cx, cy) in P.items():
    out = []
    for d in sys.argv[1:]:
        a = np.asarray(Image.open(f"{d}/{n}.jpg").convert("RGB")).astype(float); x, y = int(cx * 4.2), int(cy * 1964 / 468); g = a[y-36:y+36, x-48:x+48, 1].ravel(); out.append((g - A @ np.linalg.lstsq(A, g, rcond=None)[0]).std())
    print(f"{n:12}", "  ->  ".join(f"{v:.1f}" for v in out))
