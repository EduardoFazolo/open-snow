"""Build synthetic snow takes locally. Only pooled statistics pass from analysis to synthesis."""
from pathlib import Path
import json
import subprocess
import sys
import numpy as np
from scipy import fft, signal, stats
from scipy.ndimage import gaussian_filter1d

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'public/audio/v7'
SR, HZ, SEC = 32000, 500, 22
# Equally spaced on the ERB-rate scale. Raised cosines partition power.
EDGES = np.geomspace(228, 16000 + 228, 32) - 228
MOD = [1, 3, 6, 12, 24, 48, 96, 160, 251]
TRAIN = [(410, 600), (740, 830), (861, 884), (887, 892), (985, 993)]
STATES = ['glide', 'run', 'carve', 'scrape', 'rest']
R = np.random.default_rng(77023)


def windows(seconds):
    for lo, center, hi in zip(EDGES, EDGES[1:], EDGES[2:]):
        k = np.arange(int(lo*seconds)+1, int(hi*seconds)+1)
        w = np.sin(np.interp(k/seconds, [lo, center, hi], [0, np.pi/2, np.pi]))
        # Represent the analytic subband at its own baseband sample rate.
        factor = int(np.ceil(len(k)/(HZ*seconds)))
        yield k, w.astype('f'), factor


def analytic(X, k, w, factor, seconds):
    return fft.ifft(X[..., k]*w, n=seconds*HZ*factor) * (HZ*factor/SR)


def env(y, factor):
    return np.sqrt(np.mean(np.abs(y.reshape(*y.shape[:-1], -1, factor))**2, axis=-1) + 1e-18)


def measure(path, bands):
    groups = {s: [] for s in STATES}
    for a, b in TRAIN:
        cmd = ['ffmpeg', '-v', 'error', '-ss', str(a), '-i', path, '-t', str(b-a),
               '-map', '0:a:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
        x = np.frombuffer(subprocess.check_output(cmd), '<f4').reshape(-1, SR)
        X = fft.rfft(x)
        e = np.stack([env(analytic(X, k, w, f, 1), f) for k, w, f in windows(1)], 1)
        for i, block in enumerate(e):
            mid, bright = np.median(bands[30*(a+i):30*(a+i+1), 2:], axis=0)
            if a >= 887:
                state = 'rest'
            elif bright < 9:
                state = 'glide'
            elif mid > bright + 5:
                state = 'scrape'
            else:
                state = 'carve' if bright > 14 else 'run'
            groups[state].append(block)
    return {name: pool(np.stack(rows)) for name, rows in groups.items()}


def pool(x):
    # No phase, absolute times, waveform, or succession of frames survives.
    flat = x.transpose(1, 0, 2).reshape(30, -1).astype(float)
    log = np.log(np.maximum(x, 1e-9))
    coeff = fft.rfft(log - log.mean(-1, keepdims=True), axis=-1) / np.sqrt(HZ)
    cov = []
    for a, b in zip(MOD, MOD[1:]):
        z = coeff[:, :, a:b].transpose(1, 0, 2).reshape(30, -1)
        cov.append((z @ z.conj().T).real / z.shape[1])
    moments = np.stack([flat.mean(1), flat.var(1), stats.skew(flat, axis=1), stats.kurtosis(flat, axis=1)])
    # Keep within-second fluctuations. Slower changes come from the ride.
    centered = log - log.mean(-1, keepdims=True)
    q = np.linspace(.0002, .9998, 501)
    return dict(moments=moments, correlation=np.corrcoef(flat), modulation=np.stack(cov),
                quantiles=np.quantile(centered, q, axis=(0, 2)).T,
                level=np.median(log.mean(-1), axis=0), count=len(x))


def root(c, power):
    values, axes = np.linalg.eigh(c)
    return (axes * np.maximum(values, 1e-6)**power) @ axes.T


def envelopes(model):
    # Alternate marginal and joint constraints on fresh noise. Each modulation
    # octave has its own inter-band covariance, including fast shared attacks.
    y = R.standard_normal((30, SEC*HZ))
    ranks = np.linspace(0, 500, SEC*HZ)
    dist = np.array([np.interp(ranks, np.arange(501), q) for q in model['quantiles']])
    for _ in range(6):
        Y = fft.rfft(y, axis=1, norm='ortho')
        Y[:, :SEC] = 0
        for a, b, c in zip(MOD, MOD[1:], model['modulation']):
            z = Y[:, a*SEC:b*SEC]
            z[:] = root(c, .5) @ root((z @ z.conj().T).real/z.shape[1], -.5) @ z
        y = fft.irfft(Y, norm='ortho')
        np.put_along_axis(y, np.argsort(y, axis=1), dist, axis=1)
    return np.exp(y + model['level'][:, None]).astype('f')


def synth(model, wind=False):
    desired = envelopes(model)
    X = fft.rfft(R.standard_normal(SEC*SR).astype('f'))
    filters = list(windows(SEC))
    # Project amplitudes onto band-limited carriers, reanalysing after
    # overlap and preserving the new noise phases on each pass.
    for step in range(5):
        out = np.zeros_like(X)
        for i, (k, w, factor) in enumerate(filters):
            y = analytic(X, k, w, factor, SEC)
            gain = desired[i] / env(y, factor)
            if step:
                gain = np.clip(gain, .3, 3)**.7
            if factor > 1:
                gain = np.interp(np.arange(y.size)/factor, np.arange(len(gain)), gain, period=len(gain))
            y *= gain
            out[k] += fft.fft(y)[:len(k)]*w*(SR/(factor*HZ))
        X = out
    f = fft.rfftfreq(SEC*SR, 1/SR)
    crossover = np.clip((f-125)/165, 0, 1)*np.pi/2
    X *= np.cos(crossover) if wind else np.sin(crossover)
    X *= np.clip((f-15)/20, 0, 1)
    x = fft.irfft(X)
    if wind:
        return x
    # A nearly mono helmet perspective opens slightly at high frequencies.
    side = fft.irfft(X * np.exp(2j*np.pi*R.random(len(f))) *
                     np.interp(f, [0, 300, 1500, 5000, 14000], [.01, .05, .1, .17, .27]))
    return np.stack([x+side, x-side], 1)


def save(name, x):
    channels = 1 if x.ndim == 1 else 2
    cmd = ['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(channels),
           '-i', '-', '-c:a', 'libopus', '-b:a', '128k' if channels == 2 else '72k', str(OUT / (name+'.opus'))]
    subprocess.run(cmd, input=x.astype('<f4').tobytes(), check=True)


if __name__ == '__main__':
    models = measure(sys.argv[1], np.load(sys.argv[2]))
    OUT.mkdir(exist_ok=True)
    manifest = {}
    for state in STATES + ['wind']:
        model = models['run' if state == 'wind' else state]
        print(state, model['count'], flush=True)
        manifest[state] = []
        for j in range(3):
            take = synth(model, state == 'wind')
            name = f'{state}{j}'
            save(name, take)
            manifest[state].append(name+'.opus')
    (OUT/'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
