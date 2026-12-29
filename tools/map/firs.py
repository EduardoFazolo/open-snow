# firs.py <folder> [out]: makes the two sheets of trees (site/map/firs_a.webp, firs_b.webp) out of what firs.mjs has taken from the game.
# Round every tree its colours are carried on softly: drawn small, the rim of a tree reads a little of what lies beside it.
import pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

W, H = 64, 128
work = pathlib.Path(sys.argv[1])
to = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path(__file__).resolve().parents[2] / "site" / "map"
a, b, m = [np.asarray(Image.open(work / f"firs_{k}.png").convert("RGB")).astype("f4") for k in "abm"]
mask = m[..., 0] / 255
for name, sheet in (("firs_a", a), ("firs_b", b)):
    out = np.empty_like(sheet)
    for y in range(0, sheet.shape[0], H):
        for x in range(0, sheet.shape[1], W):
            at = np.s_[y : y + H, x : x + W]
            w, c = np.where(mask[at] > 0.25, mask[at], 0), sheet[at]
            got, have = c * (w > 0)[..., None], (w > 0).astype("f4")
            for s in (0.7, 1.5, 3, 7, 20, 60):
                k = nd.gaussian_filter(w, s)
                soft = np.dstack([nd.gaussian_filter(c[..., i] * w, s) for i in range(3)]) / np.maximum(k, 1e-9)[..., None]
                share = np.clip(k * 25, 0, 1) * (1 - have)
                got += soft * share[..., None]
                have += share
            out[at] = got / np.maximum(have, 1e-6)[..., None]
    pic = np.dstack([out, mask * 255] if name == "firs_a" else [out])
    Image.fromarray((pic + 0.5).clip(0, 255).astype("u1")).save(to / f"{name}.webp", "WEBP", quality=60, method=6, exact=True, alpha_quality=70)
    print(name, (to / f"{name}.webp").stat().st_size, "bytes")
