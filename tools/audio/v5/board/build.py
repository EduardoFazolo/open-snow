"""Run here. Edit the unprocessed stereo sessions, reuse the v3 Opus pipeline."""

import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.stats import kurtosis

sys.dont_write_bytecode = True
sys.path.insert(0, "../../v3/board")
import build as b

b.out = Path("../../../../public/audio/v5/board")
S = b.S
N = 44 * S


def pool(file, band, seconds, percentiles):
    x, sr = sf.read(file)
    assert sr == S
    x = b.filt(x, band)
    # Select intact pieces of similar pressure. No envelope or phase processing.
    n = round(seconds * S)
    a = x[: len(x) // n * n].reshape(-1, n, 2)
    rms = np.sqrt(np.mean(a * a, axis=(1, 2)))
    lo, hi = np.percentile(rms, percentiles)
    good = (rms >= lo) & (rms <= hi) & (abs(a).max((1, 2)) < 5 * rms)
    return a[good] / np.median(rms[good])


def layer(rng, bank, rate, speed):
    y = np.zeros((N, 2))
    n = bank.shape[1]
    grid = np.arange(n)
    # Scatter over a circle. Each pass through the pool uses a new permutation.
    count = round(rate * N / S)
    order = np.concatenate(
        [rng.permutation(len(bank)) for _ in range(count // len(bank) + 1)]
    )
    for i, j in enumerate(order[:count]):
        x = bank[j]
        t = np.arange(0, n - 1, rng.uniform(*speed))
        z = np.stack([np.interp(t, grid, c) for c in x.T], 1)
        z *= np.hanning(len(t))[:, None]
        start = int((i + rng.uniform(-0.5, 1.5)) * N / count)
        y[(start + np.arange(len(t))) % N] += z
    return y / b.mono(y).std()


def grain(x):
    m = b.filt(b.mono(x), [1000, 6000])
    e = np.sqrt((m.reshape(-1, 240) ** 2).mean(1))
    return np.round([kurtosis(v, fisher=False) for v in (m, e)], 3).tolist()


def report(k, x):
    print(k, grain(x), b.stats(x), flush=True)


def make():
    low = pool("../../v4/board/raw/slide_powder.wav", [80, 1140], 0.028, (36, 62))
    fine = np.concatenate(
        [pool(f"raw/source{i}.wav", [530, 5650], 0.014, (45, 85)) for i in (0, 1)]
    )
    print(len(low), len(fine))
    for glide, k in enumerate(("carve_calm", "glide_calm")):
        rng = np.random.default_rng(731 + glide)
        bed = layer(rng, low, 810, (0.83, 1.15))

        # Blend a low shelf into the cushion, carrying filter history across the join.
        def lowpass(hz, order):
            return b.filt(np.vstack((bed[-S:], bed)), hz, "low", order=order)[S:]

        bed = lowpass(890 if glide else 1420, 3) + 1.35 * lowpass(230, 1)
        bed /= bed.mean(1).std()
        dust = layer(rng, fine, 13 if glide else 64, (0.72, 1.09))
        bed += (0.093 if glide else 0.355) * layer(rng, fine, 410, (0.58, 0.98))
        y = bed + dust * (0.076 if glide else 0.305)
        y = 0.74 * y + 0.26 * y.mean(1, keepdims=True)
        # Trim isolated outliers only above 9 dB relative to one second RMS.
        e = np.mean(y.reshape(-1, 96, 2) ** 2, (1, 2))
        ref = b.nd.uniform_filter1d(e, 501, mode="wrap")
        g = np.minimum(1, b.amp(9) * np.sqrt(ref / e))
        g = b.nd.minimum_filter1d(g, 3, mode="wrap")
        y *= np.interp(np.arange(N) / 96, np.arange(len(g)) + 0.5, g, period=len(g))[
            :, None
        ]
        y *= b.amp(-23 - b.meter.integrated_loudness(y))
        z = b.encode(k, y, 144)
        lu = b.meter.integrated_loudness(z)
        if abs(lu + 23) > 0.004:
            z = b.encode(k, y * b.amp(-23 - lu), 144)
        lu = round(float(b.meter.integrated_loudness(z)), 2)
        tp = b.peak(z)
        print(lu, tp)
        report(k, z)
        assert tp < -3 and abs(lu + 23) < 0.05
        b.update(
            k,
            "textures",
            dict(file=k + ".opus", seconds=N / S, lufs=lu),
            dict(peak=tp, lufs=lu, kurtosis=grain(z), **b.stats(z)),
        )


if __name__ == "__main__":
    if "--verify" in sys.argv:
        report("Gaussian", np.random.default_rng(51).normal(size=(N, 2)))
        report("v3", sf.read(b.out.parents[1] / "v3/board/carve_piste_soft.opus")[0])
        for f in sorted(b.out.glob("*.opus")):
            x, s = sf.read(f)
            assert s == S and x.shape == (N, 2)
            report(f.name, x)
            tp, lu = b.peak(x), b.meter.integrated_loudness(x)
            assert tp < -3 and abs(lu + 23) < 0.05
            w = b.mod(b.env(x))
            ac = b.sig.correlate(w, w, mode="full")[len(w) - 1 :]
            print(
                tp,
                lu,
                "max modulation correlation after 1 s",
                max(abs(ac[100:])) / ac[0],
            )
            print(
                "strongest sinusoid dB", 2 * max(abs(np.fft.rfft(w))[66:529]) / len(w)
            )
        assert sum(f.stat().st_size for f in b.out.iterdir()) < 2000000
    else:
        make()
