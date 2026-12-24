"""Check actual decoded files. Does not need private raw recordings."""

import json

import numpy as np
import soundfile as sf
from scipy import ndimage as nd
from scipy import signal as sig

from build import S, base, out, targets
from events import slots

manifest = json.loads((out / "manifest.json").read_text())
limits = {
    "branch_brush": (0.30, 0.80),
    "tree_whoosh": (0.35, 0.70),
    "powder_spill": (0.80, 1.80),
}
counts = [12, 12, 10, 12, 12, 6, 12, 5, 6, 8, 24, 10, 5, 12]
assert list(manifest["textures"]) == list(targets)
assert list(manifest["takes"]) == list(slots)
assert [len(v["takes"]) for v in manifest["takes"].values()] == counts
size = sum(p.stat().st_size for p in out.iterdir())
print(size, "bytes,", sum(counts), "events")
assert size < 9_000_000
for group, items in manifest.items():
    for k, v in items.items():
        assert v["file"] == k + ".opus"
        x, sr = sf.read(out / v["file"], always_2d=True)
        assert sr == S and np.isfinite(x).all()
        tp = base.peak(x)
        assert tp < -3
        if group == "textures":
            assert x.shape == (40 * S, 2) and v["seconds"] == 40
            lu = base.meter.integrated_loudness(x)
            assert abs(lu + 23) < 0.2 and round(lu, 2) == v["lufs"]
            w = [base.mod(base.env(a)).std() for a in (x, x[:, [0]], x[:, [1]])]
            rho = np.corrcoef(x.T)[0, 1]
            assert max(w) < 0.75 and 0.25 < rho < 0.9
            y = base.mono(x)[::6]
            corr = sig.correlate(y, y, method="fft")[len(y) - 1 :]
            rep = abs(corr[2400:]).max() / corr[0]
            assert rep < 0.10
            print(k, round(lu, 2), tp, np.round(w, 3), round(rho, 2), round(rep, 3))
            continue
        assert x.shape[1] == 1
        if k == "breath_ride":
            assert sorted(v["kind"]) == ["in"] * 12 + ["out"] * 12
        prev = 0
        levels, times, signatures = [], [], []
        low, high = limits.get(k, (0.20, 4))
        for start, duration in v["takes"]:
            a, n = round(start * S), round(duration * S)
            assert low <= duration <= high and a - prev == 4800
            assert abs(x[prev + 960 : a - 960]).max() < 0.001
            y = x[a : a + n, 0]
            assert len(y) == n and abs(y).max() > 0.01 and abs(y[-48:]).max() < 0.01
            levels.append(base.db((y * y).sum() / S))
            if k.startswith("weight"):
                bass = base.filt(y, [35, 150])
                t = nd.uniform_filter1d(bass**2, 1440).argmax() / S
                assert 0.06 <= t <= 0.24
                times.append(round(t * 1000))
            r = sig.resample_poly(y, 1, 8)
            signatures.append(r / np.linalg.norm(r))
            prev = a + n
        assert len(x) - prev == 4800
        assert np.min(np.diff(levels)) >= -0.05, (k, levels)
        similarity = max(
            abs(sig.correlate(a, b, method="fft")).max()
            for i, a in enumerate(signatures)
            for b in signatures[:i]
        )
        assert similarity < 0.80
        print(
            k,
            len(levels),
            tp,
            round(similarity, 2),
            np.round([levels[0], levels[-1]], 1),
            (min(times), max(times)) if times else "",
        )
