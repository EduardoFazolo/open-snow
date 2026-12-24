"""A day of skiing pressed into one repeating patch of piste: 6 m across, 12 m along, about 6 mm a pixel.
Red, green: slope across and along, 0.5 = flat. Blue: height. Modelled on helmet footage of Petites Crêtes (watched only, nothing copied)."""
import pathlib, numpy as np
from PIL import Image
W, H, LX, LY = 1024, 2048, 6.0, 12.0; R = np.random.default_rng(2026); OUT = pathlib.Path(__file__).resolve().parent.parent / "public/scan/tracks.webp"
def noise(sx, sy):  # periodic, unit spread; sizes in metres
    fx, fy = np.fft.fftfreq(W, LX / W), np.fft.fftfreq(H, LY / H); g = np.exp(-2 * np.pi ** 2 * ((fx[None] * sx) ** 2 + (fy[:, None] * sy) ** 2)); n = np.fft.ifft2(np.fft.fft2(R.standard_normal((H, W))) * g).real; return n / n.std()
x, y = (np.arange(W) + .5) * LX / W, (np.arange(H) + .5) * LY / H
h = 0.010 * noise(.16, .22) + 0.004 * noise(.05, .06)
for i in range(120):
    board = R.random() < .3; slant = R.choice([-1, 0, 0, 0, 1]); k = R.integers(1, 3); amp = R.uniform(.05, .9) / k; ph = R.uniform(0, 6.283); x0 = R.uniform(0, LX); path = x0 + slant * LX * y / LY + amp * np.sin(2 * np.pi * k * y / LY + ph); lean = amp * k * np.sin(2 * np.pi * k * y / LY + ph)
    fade = np.clip(np.convolve(np.r_[R.standard_normal(H)], np.hanning(420), 'same') / 9 + .55, 0, 1); gap = R.uniform(.11, .30)
    for off in ((0,) if board else (-gap / 2, gap / 2)):
        w = R.uniform(.05, .13) if board else R.uniform(.022, .045); deep = R.uniform(.006, .022) * (1.2 if board else 1); d = (x[None] - path[:, None] - off + LX / 2) % LX - LX / 2; cut = np.exp(-(d / w) ** 4) * fade[:, None]; side = np.sign(lean)[:, None]
        rim = np.exp(-((d - side * w * 1.7) / (w * .7)) ** 2) * fade[:, None]; h = h * (1 - .75 * cut) - deep * cut + deep * .55 * rim * (.6 + .4 * np.clip(noise(.03, .05), -1, 1.5) if i % 12 == 0 else .8)
h += 0.0022 * noise(.014, .016) * (h > 0)
sx, sy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * LX / W), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * LY / H); k = np.sqrt((sx ** 2 + sy ** 2).mean() / 2)
Image.fromarray((np.clip(np.stack([.5 + sx / k / 8, .5 + sy / k / 8, .5 + h / .08], -1), 0, 1) * 255).round().astype(np.uint8)).save(OUT, quality=92, method=5); print("typical slope", round(float(k), 3), "height spread mm", round(float(h.std() * 1000), 1), OUT.stat().st_size // 1024, "KB")
