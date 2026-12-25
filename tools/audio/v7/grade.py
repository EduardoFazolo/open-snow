"""Local-only comparison. Uses a different filter bank and time scale than the fitter."""
import sys, subprocess
import numpy as np
from scipy import signal

SR = 24000
BANDS = [(60, 300), (300, 1000), (1000, 3000), (3000, 9000), (1000, 9000)]
MOD = [(2, 6), (6, 12), (12, 20), (20, 29), (31, 45), (45, 60), (62, 90), (90, 140)]


def read(path, start, duration):
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(start), '-i', str(path), '-t', str(duration),
           '-map', '0:a:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.check_output(cmd), '<f4')[:duration * SR]


def envelope(x, lo, hi):
    y = signal.sosfilt(signal.butter(4, [lo, hi], fs=SR, btype='band', output='sos'), x)
    return np.log(np.sqrt(np.mean(y.reshape(-1, 48)**2, axis=1)) + 1e-8)


def modulation(x):
    result = []
    for lo, hi in BANDS:
        f, p = signal.welch(envelope(x, lo, hi), 500, nperseg=1000)
        result.append([10*np.log10(p[(f >= a) & (f < b)].mean()) for a, b in MOD])
    return np.array(result)


def features(x):
    """One second. Octave colour, transient crest and spectral flux at 10 ms.
    None of these quantities enters the model or gain controls.
    """
    f, _, z = signal.stft(x, SR, nperseg=480, noverlap=240, boundary=None, padded=False)
    edges = [28, 56, 112, 225, 450, 900, 1800, 3600, 7200, 11600]
    power = np.stack([(np.abs(z[(f >= a) & (f < b)])**2).sum(0) for a,b in zip(edges, edges[1:])])
    colour = 10*np.log10(power.mean(1)/power.sum(0).mean() + 1e-12)
    crest = 10*np.log10(power.max(1)/np.maximum(power.mean(1), 1e-15))
    # Shape change, independent of overall loudness.
    unit = np.abs(z)/np.maximum(np.linalg.norm(z, axis=0), 1e-12)
    flux = np.linalg.norm(np.diff(unit, axis=1), axis=0)
    return np.r_[colour, crest, np.percentile(flux, [10, 50, 95])]


def windows(x):
    return x.reshape(-1, SR)


def controls(x):
    return np.array([np.median(envelope(x, lo, hi))*20/np.log(10) for lo, hi in BANDS[1:4]])


def state(c):
    body, mid, top = c
    if top < -50:
        return 'glide'
    if mid-top > 5:
        return 'scrape'
    return 'carve' if top > -45 else 'run'


def distance(path, files):
    # Independent comparison pool disjoint from both fitting and test clips.
    pool = np.concatenate([windows(read(path, a, b-a)) for a, b in [(642, 665), (679, 734), (897, 940), (1000, 1052)]])
    bank = np.stack([features(x) for x in pool])
    controls0 = np.stack([controls(x) for x in pool])
    states = np.array([state(c) for c in controls0])
    scale = bank.std(0)
    for t, file in zip((612, 952), files):
        target = windows(read(path, t, 20))
        controls1 = np.stack([controls(x) for x in target])
        match = []
        for c in controls1:
            candidates = np.flatnonzero(states == state(c))
            delta = controls0[candidates] - c
            match.append(candidates[np.argmin(np.sum(delta**2, axis=1))])
        ref = np.stack([features(x) for x in target])
        game = np.stack([features(x) for x in windows(read(file, 0, 20))])
        for label, other in [('game', game), ('other film', bank[match])]:
            d = np.abs(other-ref)/scale
            print(t, label, 'standardized absolute distance, total / colour / crest / flux',
                  np.round([d.mean(), d[:, :9].mean(), d[:, 9:18].mean(), d[:, 18:].mean()], 3))


if __name__ == '__main__':
    for t, p in zip((612, 952), sys.argv[2:]):
        ref, test = read(sys.argv[1], t, 20), read(p, 0, 20)
        f, g = modulation(ref), modulation(test)
        print(t, 'film then difference (dB)', MOD, '\n', f.round(1), '\n', (g-f).round(1))
    distance(sys.argv[1], sys.argv[2:])
