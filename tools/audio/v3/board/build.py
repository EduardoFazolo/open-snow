"""Run here. All processing operates on Sound recordings."""

import json, sys, subprocess
from pathlib import Path
import numpy as np, soundfile as sf, pyloudnorm as loud
from scipy import signal as sig, ndimage as nd

S = 48000
out = Path("../../../../public/audio/v3/board")
raw = Path("raw")
meter = loud.Meter(S)
edges = [30, 150, 400, 1200, 3500, 8000, 24001]
goal = np.array([-6.7, -5, -5, -9, -17, -22])


def db(p):
    return 10 * np.log10(np.maximum(p, 1e-20))


def amp(d):
    return 10 ** (d / 20)


def mono(x):
    return x.mean(1)


def bands(x):
    f, p = sig.welch(mono(x), S, nperseg=8192)
    return db(
        np.array([p[(f >= l) & (f < h)].sum() for l, h in zip(edges, edges[1:])])
        / p.sum()
    )


def filt(x, cut, kind="bandpass", order=3, fs=S):
    return sig.sosfilt(sig.butter(order, cut, kind, fs=fs, output="sos"), x, axis=0)


def env(x):
    y = filt(mono(x), [150, 3000])
    return db((y[: len(y) // 480 * 480].reshape(-1, 480) ** 2).mean(1))


def mod(e):
    return sig.sosfiltfilt(
        sig.butter(4, [1.5, 12], fs=100, btype="bandpass", output="sos"),
        e - nd.median_filter(e, 101),
    )


def stats(x):
    e = env(x)
    w = mod(e)
    b = bands(x)
    return dict(
        bands=b.round(2).tolist(),
        wobble=round(float(w.std()), 3),
        swing=round(float(np.diff(np.percentile(e, [10, 90]))[0]), 2),
        correlation=round(float(np.corrcoef(x.T)[0, 1]), 3),
    )


def peak(x):
    return round(float(db(np.max(np.abs(sig.resample_poly(x, 4, 1, axis=0))) ** 2)), 2)


def encode(k, x, rate):
    p = raw / (k + ".opus")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "f32le",
            "-ar",
            "48000",
            "-ac",
            str(x.shape[1]),
            "-i",
            "-",
            "-c:a",
            "libopus",
            "-b:a",
            str(rate) + "k",
            "-threads",
            "1",
            "-vbr",
            "constrained",
            "-f",
            "opus",
            str(p),
        ],
        input=x.astype("<f4").tobytes(),
        check=True,
    )
    y, s = sf.read(p, always_2d=True)
    assert s == S and len(y) == len(x)
    p.replace(out / p.name)
    return y


def update(k, group, item, record):
    for path in [Path("measurements.json"), out / "manifest.json"]:
        data = (
            json.loads(path.read_text())
            if path.exists()
            else dict(textures={}, takes={})
        )
        data[group][k] = item if path.parent == out else record
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2) + "\n")
        tmp.replace(path)


def reference():
    x, s = sf.read("/tmp/ref-old/old_ride.wav")
    assert s == S
    for y in [x, x[23 * S : 27 * S], x[31 * S : 34 * S]]:
        print(stats(y))
    f, p = sig.welch(mono(x), S, nperseg=4096)
    np.savetxt("reference.txt", nd.gaussian_filter1d(db(p), 3), fmt="%.3f")


if __name__ == "__main__" and "ref" in sys.argv:
    reference()
families = {
    "powder": ["glide_powder_" + v for v in ["slow", "mid", "fast"]],
    "piste": ["glide_piste_" + v for v in ["slow", "mid", "fast"]],
    "hard": ["glide_hard_mid", "glide_hard_fast"],
    "carvepiste": ["carve_piste_soft", "carve_piste_hard"],
    "carvepowder": ["carve_powder_soft", "carve_powder_hard"],
    "skid": ["skid_piste_soft", "skid_piste_hard", "skid_powder"],
    "detail": ["slide_scrape", "spray_fall"],
}
# Individual offsets from the ride spectrum. Increasing speed exposes finer grain.
colors = [
    [1.2, 1, -0.6, -2, -4, -4],
    [1, 0.7, -0.4, -1.5, -3, -3],
    [0.7, 0.4, 0, -1, -2, -1],
    [-0.5, 0.6, 0.3, -0.3, -0.7, -1],
    [0, 0, 0, 0, 0, 0],
    [0.4, -0.6, -0.4, 0.9, 1.1, 1.4],
    [-2, -1, 0, 1.7, 2, 2],
    [-1.4, -1.4, -0.4, 2, 3, 3],
    [-1, -0.6, 0, 1, 1.7, 1],
    [0.7, 0, -1, 1.4, 2, 2],
    [1.6, 0.6, -1, -1.4, -1, 0],
    [2, 0.3, -1.4, -1, 0.6, 1],
    [-0.8, 0, 0, 1, 2, 2],
    [0.3, -0.4, -0.5, 1.7, 3, 3],
    [1, 0.7, -0.5, -0.6, 0, 1],
    [-2, -0.5, 0.4, 0.7, 1, 1],
    [-6, -3, 0, 3, 5, 6],
]
targets = dict(zip(sum(families.values(), []), goal + colors))


def get(n, i):
    x, s = sf.read(
        raw / (n + ".wav"),
        start=(48 * i + 2) * S,
        frames=44 * S,
        always_2d=True,
        dtype="float32",
    )
    assert s == S and len(x) == 44 * S
    return x


def assess(n, i, k):
    x = get(n, i)
    e = env(x)
    w = mod(e)
    b = bands(x)
    f, p = sig.welch(mono(x), S, nperseg=4096)
    tone = (db(p) - nd.median_filter(db(p), 25))[7:1000].max()
    a = mono(x)[::6]
    c = sig.correlate(a, a, method="fft")[len(a) - 1 :]
    rep = abs(c[2400:]).max() / max(c[0], 1e-18)
    score = (
        w.std() * 2
        + np.std(e) * 0.7
        + abs(b - targets[k]).mean() * 0.19
        + max(0, tone - 6)
        + max(0, rep - 0.04) * 90
        + max(0, np.median(e) - np.percentile(e, 1) - 12) * 0.5
    )
    return dict(
        source=n,
        score=round(float(score), 3),
        wobble=round(float(w.std()), 2),
        tone=round(float(tone), 2),
        repeat=round(float(rep), 3),
        bands=b.astype(float).round(1).tolist(),
    )


def shape(x, target, k):
    # Track the power in overlapping frequency regions, preserving local grain.
    ref = np.loadtxt("reference.txt")
    f = np.arange(len(ref)) * S / 4096
    centers = np.r_[
        0,
        45,
        80,
        125,
        200,
        320,
        500,
        800,
        1250,
        2000,
        3150,
        5000,
        8000,
        12500,
        17000,
        24000,
    ]
    W = np.stack([np.interp(f, centers, row) for row in np.eye(len(centers))]).astype(
        "f"
    )
    W /= W.sum(1, keepdims=True)
    kw = dict(nperseg=4096, noverlap=3072, fs=S)
    _, t, z = sig.stft(x.T, **kw)
    power = abs(z.mean(0)) ** 2
    p = W @ power
    track = db(nd.gaussian_filter1d(p, 1.7, axis=1))
    avg = np.median(track, axis=1, keepdims=True)
    curve = db(W @ amp(ref) ** 2)[:, None]
    curve -= curve[5] - avg[5]
    gain = 0.77 * (curve - avg) - 0.83 * (track - avg)
    gain = np.clip(gain, -42, 42)
    # Suppress isolated resonant lines within each region.
    line = db(power.mean(1))
    correction = np.clip(nd.median_filter(line, 25) - line, -15, 0)
    g = np.stack([np.interp(f, centers, row) for row in gain.T]).T
    z *= amp(g + 0.8 * correction[:, None]).astype("f")
    # Limit narrow bursts of energy such as individual hard clacks.
    ratio = power / np.maximum(nd.gaussian_filter1d(power, 12, axis=1), 1e-20)
    z *= np.minimum(1, (4 / np.maximum(ratio, 0.01)) ** 0.45)
    y = sig.istft(z, **kw)[1].T[: len(x)]
    # Disperse sharp transients across adjacent grains with a phase-only
    # filter. Keep the stereo image coherent and avoid adding any noise.
    blur = (
        0.19
        if "powder" in k
        else 0.065
        if k.startswith("skid") or k == "spray_fall"
        else 0.105
    )
    y = filt(y, 32, "high")
    from scipy import fft

    bins = fft.rfftfreq(len(y), 1 / S)
    phase = (
        2
        * np.pi
        * blur
        * (
            1.5 * np.sin(bins / 3.7)
            + 2.7 * np.sin(bins / 7.83)
            + 6.1 * np.sin(bins / 14.42)
            + 0.6 * np.sin(bins / 2.11)
        )
    )
    wet = fft.irfft(fft.rfft(y, axis=0) * np.exp(1j * phase)[:, None], axis=0)
    # Let the original fine spray through without bringing bass knocks back.
    direct = (
        0
        if k.startswith("glide_powder")
        else 0.15
        if "powder" in k
        else 0.95
        if k.startswith(("carve", "skid")) or k == "spray_fall"
        else 0.75
    )
    y = wet + direct * filt(y, 1300, "high")

    for _ in range(4):
        diff = target - bands(y)
        diff -= diff.mean()
        if abs(diff).max() < 0.22:
            break
        h = sig.firwin2(
            2049,
            [0, 115, 190, 340, 470, 1020, 1400, 3000, 4050, 7000, 9100, 24000],
            amp(np.repeat(np.clip(diff, -15, 15), 2)),
            fs=S,
        )
        y = sig.oaconvolve(y, h[:, None], axes=0, mode="same")
    return y


def render(family, i, k, force=None):
    previous = Path("measurements.json")
    saved = (
        json.loads(previous.read_text())["textures"].get(k, {})
        if previous.exists()
        else {}
    )
    options = saved.get("candidates") or [
        assess(family + str(j), i, k)
        for j in range(3)
        if (raw / (family + str(j) + ".wav")).exists()
    ]
    n = force or min(options, key=lambda v: v["score"])["source"]
    x = shape(get(n, i), targets[k], k)
    m = mono(x)
    s = (x[:, 0] - x[:, 1]) / 2
    side_source = n
    if s.std() < 0.08 * m.std():
        side_source = next(
            o["source"]
            for o in sorted(options, key=lambda v: v["score"])
            if o["source"] != n
        )
        s = filt(mono(get(side_source, i)), 180, "high")
        s *= amp(
            np.interp(
                np.arange(len(m)) / 480,
                np.arange(len(m) // 480),
                -nd.gaussian_filter1d(env(s[:, None]), 5),
            )
        )
    width = 0.48 if "powder" in k else 0.34
    s *= width * m.std() / max(s.std(), 1e-12)
    x = np.stack([m + s, m - s], 1)
    l = S * 4
    t = np.linspace(0, np.pi / 2, l)[:, None]
    y = x[l:].copy()
    y[-l:] = x[-l:] * np.cos(t) + x[:l] * np.sin(t)
    e = env(y)
    w = mod(e)
    gain = -0.72 * (nd.gaussian_filter1d(e, 3) - np.median(e))
    gain += nd.gaussian_filter1d(w, 1) * (0.63 / max(w.std(), 0.1) - 1) * 0.55
    y *= amp(
        np.interp(
            np.arange(len(y)) / 480, np.arange(len(e)) + 0.5, np.clip(gain, -18, 18)
        )
    )[:, None]
    y *= amp(-23 - meter.integrated_loudness(y))
    mx = nd.maximum_filter1d(abs(y).max(1), 1441, mode="wrap")
    y *= nd.uniform_filter1d(
        np.minimum(1, 0.54 / np.maximum(mx, 0.001)), 961, mode="wrap"
    )[:, None]
    y *= amp(-23 - meter.integrated_loudness(y))
    j = np.argmin(nd.uniform_filter1d((y * y).mean(1), 240, mode="wrap"))
    y = np.roll(y, -j, axis=0)
    y[:80] *= np.linspace(0, 1, 80)[:, None]
    y[-80:] *= np.linspace(1, 0, 80)[:, None]
    z = encode(k, y, 124)
    tp = peak(z)
    if tp > -3:
        z = encode(k, y * amp(-3.6 - tp), 124)
        tp = peak(z)
    lu = round(float(meter.integrated_loudness(z)), 2)
    r = dict(
        source=n,
        side=side_source,
        candidates=options,
        peak=tp,
        lufs=lu,
        seam=round(float(db(abs(z[0] - z[-1]).max() ** 2)), 1),
        **stats(z),
    )
    update(k, "textures", dict(file=k + ".opus", seconds=len(z) / S, lufs=lu), r)
    print(k, n, r["bands"], r["wobble"], lu, tp, flush=True)


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        if arg in families:
            for i, k in enumerate(families[arg]):
                render(arg, i, k)
