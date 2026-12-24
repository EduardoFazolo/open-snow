"""Run from this directory. Share v3's spectral shaping, metering and Opus writer."""

import sys
from contextlib import chdir
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import numpy as np

here = Path(__file__).resolve().parent
v3 = here.parents[1] / "v3/board"
module = spec_from_file_location("board_v3", v3 / "build.py")
base = module_from_spec(module)
module.loader.exec_module(base)
board3 = here.parents[3] / "public/audio/v3/board"
out = base.out = here.parents[3] / "public/audio/v4/board"
raw = base.raw = here / "raw"
S = base.S

# Relative mono power from 30–150 Hz up to 8 kHz and above. Wider gap
# between the two slides than speed changes on the same surface in v3.
targets = base.targets = {
    "deep_powder": [-3.6, -4.3, -7.7, -16, -28, -36],
    "slide_powder": [-6.5, -4.4, -5.1, -11, -19, -26],
    "slide_piste": [-9.5, -6.1, -4.4, -6.9, -12, -17.8],
    "flight": [-4.3, -5.6, -6.8, -10, -16.5, -23],
}


def even(x):
    # Reduce sparse ticking in deep snow and thin pitched streaks in air.
    # Follow each local spectrum over 140 ms, keeping broad colour changes.
    sig, nd = base.sig, base.nd
    kw = {"fs": S, "nperseg": 2048, "noverlap": 1536}
    f, _, z = sig.stft(x.astype("f"), **kw)
    p = nd.gaussian_filter1d(abs(z) ** 2, 6, axis=1)
    local = base.db(p)
    smooth = nd.gaussian_filter1d(local, 9, axis=0)
    strength = np.interp(f, [0, 180, 600, 1400], [0, 0.12, 0.63, 0.82])
    gain = (smooth - local) * strength[:, None]
    # Limit outlying highs before the cut and overlap.
    high = nd.gaussian_filter1d(local, 4, axis=0)
    gain -= np.maximum(0, high - np.median(high, axis=1)[:, None] - 2) * 0.65
    z *= base.amp(np.clip(gain, -16, 5))
    return sig.istft(z, **kw)[1][: len(x)]


def prepare(k):
    candidates = [base.assess(k, i, k) for i in (0, 1)]
    for i, row in enumerate(candidates):
        row["start"] = 48 * i + 2
    candidates.sort(key=lambda r: r["score"])
    # The second perspective supplies stereo difference. Give it the
    # same stability and timbre checks as the centre, even on mono sources.
    layers = []
    for row in candidates:
        x = base.get(k, (row["start"] - 2) // 48)
        with chdir(v3):
            mode = "glide_powder" if k == "deep_powder" else k
            y = base.shape(x, targets[k], mode)
        layers.append(even(base.mono(y)))
    mid, side = layers
    side = base.filt(side, 145, "high")
    side *= (0.50 if k in ("deep_powder", "flight") else 0.38) * mid.std() / side.std()
    x = np.stack([mid + side, mid - side], 1)
    # Four-second equal-power join, then gentle control of residual wobble.
    n = 4 * S
    t = np.linspace(0, np.pi / 2, n)[:, None]
    y = x[n:].copy()
    y[-n:] = x[-n:] * np.cos(t) + x[:n] * np.sin(t)
    e = base.env(y)
    gain = -0.76 * (base.nd.gaussian_filter1d(e, 3) - np.median(e))
    y *= base.amp(
        np.interp(
            np.arange(len(y)) / 480, np.arange(len(e)) + 0.5, np.clip(gain, -18, 18)
        )
    )[:, None]
    y *= base.amp(-23 - base.meter.integrated_loudness(y))
    mx = base.nd.maximum_filter1d(abs(y).max(1), 1441, mode="wrap")
    y *= base.nd.uniform_filter1d(
        np.minimum(1, 0.54 / np.maximum(mx, 0.001)), 961, mode="wrap"
    )[:, None]
    j = np.argmin(base.nd.uniform_filter1d((y * y).mean(1), 240, mode="wrap"))
    y = np.roll(y, -j, axis=0)
    y[:80] *= np.linspace(0, 1, 80)[:, None]
    y[-80:] *= np.linspace(1, 0, 80)[:, None]
    y *= base.amp(-23 - base.meter.integrated_loudness(y))
    z = base.encode(k, y, 144)
    lu = round(float(base.meter.integrated_loudness(z)), 2)
    record = dict(
        perspectives=candidates,
        peak=base.peak(z),
        lufs=lu,
        seam=round(float(base.db(abs(z[0] - z[-1]).max() ** 2)), 1),
        **base.stats(z),
    )
    base.update(
        k, "textures", {"file": k + ".opus", "seconds": len(z) / S, "lufs": lu}, record
    )
    print(k, record, flush=True)


if __name__ == "__main__":
    for key in sys.argv[1:] or targets:
        prepare(key)
