"""Compare snow tones in our renders with the measured targets in docs/REFERENCE.md."""
import sys, numpy as np
from PIL import Image
for f in sys.argv[1:]:
    a = np.asarray(Image.open(f).convert("RGB")).astype(float); h = a.shape[0]; g = a[int(h * .45):int(h * .80)].reshape(-1, 3); y = g @ [.2126, .7152, .0722]
    snow = g[(g.max(1) - g.min(1) < 110) & (y > 45)]; ys = snow @ [.2126, .7152, .0722]; lo, hi = np.percentile(ys, [12, 88]); lin = lambda c: ((c / 255 + .055) / 1.055) ** 2.4
    d, b = snow[ys <= lo].mean(0), snow[ys >= hi].mean(0); print(f"{f.split('/')[-1]:22} bright {b.round().astype(int)} dark {d.round().astype(int)} ratio {(lin(b) @ [.2126,.7152,.0722]) / (lin(d) @ [.2126,.7152,.0722]):.1f} clipped {(a.min(2) > 250).mean():.1%}")
