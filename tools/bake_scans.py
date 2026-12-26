"""Turns three CC0 photo scans from polyhaven.com into slope maps for the terrain shader.
Red, green: height slope along u and v (v runs down the image), 0.5 = flat. Blue: brightness relative to the scan's own average, 0.5 = average.
Broad shapes are removed, so nothing recognisable repeats. usage: bake_scans.py <folder with the 2k jpg files> [only these outputs, as grain,crumb,rock]"""
import sys, pathlib, numpy as np
from PIL import Image
from clean_scan import clean
SRC = pathlib.Path(sys.argv[1]); OUT = pathlib.Path(__file__).resolve().parent.parent / "public/scan"; OUT.mkdir(parents=True, exist_ok=True)
def blur(a, s):  # periodic Gaussian, so tiles still meet
    f = np.fft.fftfreq(a.shape[0]); g = np.exp(-2 * (np.pi * s) ** 2 * (f[:, None] ** 2 + f[None] ** 2)); return np.fft.ifft2(np.fft.fft2(a) * g).real
ONLY = sys.argv[2].split(",") if len(sys.argv) > 2 else None
for name, out, keep in (("snow_02", "grain", 45), ("snow_03", "crumb", 90), ("marble_cliff_02", "rock", 420)):
    if ONLY and out not in ONLY: continue
    n = np.asarray(Image.open(SRC / f"{name}_n.jpg").convert("RGB")).astype(float) / 127.5 - 1; z = np.maximum(n[..., 2], 0.2); sx, sy = -n[..., 0] / z, n[..., 1] / z
    lum = np.asarray(Image.open(SRC / f"{name}_d.jpg").convert("L")).astype(float); sx, sy = sx - blur(sx, keep), sy - blur(sy, keep); lum = lum / np.maximum(blur(lum, keep * 2), 1)
    k = np.sqrt((sx ** 2 + sy ** 2).mean() / 2); sx, sy = sx / k, sy / k  # one unit = the scan's own typical slope
    img = np.stack([0.5 + sx / 8, 0.5 + sy / 8, lum / 2], -1); img = clean(np.clip(img, 0, 1).astype(np.float32)) if out == "grain" else img; Image.fromarray((np.clip(img, 0, 1) * 255).round().astype(np.uint8)).save(OUT / f"{out}.webp", quality=93, method=5)
    print(out, "typical slope", round(float(k), 3), "brightness spread", round(float(lum.std()), 3), (OUT / f"{out}.webp").stat().st_size // 1024, "KB")
