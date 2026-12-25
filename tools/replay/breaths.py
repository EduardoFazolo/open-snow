"""The rider's breaths in a film: when, how long, how loud. No sample audio.

A breath through the face mask rings at the same places every time: 1.4, 1.7, 3.5 and 4.6 kHz. A moment counts when two or more of these rise
together above the gaps between them. Turned against each other in time, the same four lines agree by chance about one time in ten."""
import subprocess
import numpy as np
import scipy.signal as sg

RATE, HOP = 24000, 240
LINES = [(1405, 75), (1715, 60), (3480, 110), (4600, 150)]
GAPS = [((1130, 60), (1570, 40)), ((1570, 40), (2000, 100)), ((3080, 120), (3950, 130)), ((4100, 120), (5200, 150))]


def spectrum(path):
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'])
    f, t, z = sg.stft(np.frombuffer(raw, '<f4').astype(float), RATE, nperseg=1024, noverlap=1024 - HOP)
    return f, np.abs(z) ** 2


def agree(rise):
    a, _, c, d = np.clip(rise, 0, 12)
    return np.sqrt(a * c) * .5 + np.sqrt(c * d) * .3 + np.sqrt(a * d) * .2


def rises(f, p):
    band = lambda c, w: 10 * np.log10(p[(f > c - w) & (f < c + w)].mean(0) + 1e-13)
    r = np.array([np.convolve(band(*o) - (band(*a) + band(*b)) / 2, np.ones(9) / 9, 'same') for o, (a, b) in zip(LINES, GAPS)])
    return r - np.median(r, 1)[:, None]


def spans(score, high=4.5, low=1.2, least=14):
    d = np.flatnonzero(np.diff(np.r_[0, (score > low).astype(int), 0])).reshape(-1, 2)
    return [(a, b) for a, b in d if b - a >= least and score[a:b].max() > high]


def level(f, p, a, b, lo, hi):
    """what the breath adds to its surroundings, dBFS"""
    q = p[(f >= lo) & (f <= hi)].sum(0)
    return 10 * np.log10(max(q[a:b].mean() - (q[max(a - 45, 0):max(a - 10, 1)].mean() + q[b + 10:b + 45].mean()) / 2, 1e-9))


def breaths(path):
    f, p = spectrum(path)
    out = []
    for a, b in spans(agree(rises(f, p))):
        if b + 45 > p.shape[1]:
            continue
        high, deep = level(f, p, a, b, 3300, 3680), level(f, p, a, b, 1300, 1450)
        if high > -80:
            out.append(dict(time=a * HOP / RATE, length=(b - a) * HOP / RATE, high=high, low=float(np.clip(deep, high - 6, high + 14))))
    return out


if __name__ == '__main__':
    import sys
    f, p = spectrum(sys.argv[1])
    r, rng = rises(f, p), np.random.default_rng(3)
    chance = [len(spans(agree(np.array([np.roll(q, rng.integers(3000, 60000)) for q in r])))) for _ in range(5)]
    print('breaths', len(spans(agree(r))), 'by chance', np.mean(chance))
