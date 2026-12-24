"""Village voices must be people, never words. Smears everything between 250 Hz and 6 kHz over a third of a second, as walls and
distance do, and darkens it. usage, from the project root: python3 tools/audio/v3/world/blur.py"""
import json, subprocess
import numpy as np
from scipy import signal
R = 48000; A, B = 'public/audio/v2/world/', 'public/audio/v3/world/'; rng = np.random.default_rng(5); m = json.load(open(B + 'manifest.json'))
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '2', '-ar', str(R), '-'], capture_output=True, check=True).stdout, '<f4').reshape(-1, 2).astype(float)
def loud(z): e = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], input=z.astype('<f4').tobytes(), capture_output=True).stderr.decode(); return float(json.JSONDecoder().raw_decode(e[e.rindex('{'):])[0]['input_i'])
for name in ('village_day', 'village_evening', 'village_night'):
    x = load(A + name + '.opus'); n = int(1.3 * R); t = np.arange(n) / R; low = signal.sosfiltfilt(signal.butter(2, 250, fs=R, output='sos'), x, axis=0); mid = x - low; y = low.copy(); F = np.fft.rfftfreq(len(x), 1 / R); dark = 1 / np.sqrt(1 + (F / 1900) ** 2.6)
    for c in range(2): k = np.zeros(len(x)); k[:n] = rng.standard_normal(n) * np.exp(-t / (.30 if name == 'village_night' else .16)) * (1 - np.exp(-t / .03)); k /= np.sqrt((k ** 2).sum()); y[:, c] += np.fft.irfft(np.fft.rfft(mid[:, c]) * np.fft.rfft(k) * dark, len(x))  # circular, so the loop still closes
    q = (y ** 2).mean(1); ring = lambda p, s: np.maximum(signal.fftconvolve(np.r_[p[-int(s * R):], p, p[:int(s * R)]], np.hanning(int(s * R)) / np.hanning(int(s * R)).sum(), 'same')[int(s * R):-int(s * R)], 1e-12); y *= np.sqrt(ring(q, 24) / ring(q, 1.6))[:, None] ** .75  # the crowd never drops out
    y *= 10 ** ((-26 - loud(y)) / 20); y *= min(1, .7 / np.abs(y).max()); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libopus', '-b:a', '112k', B + name + '.opus'], input=y.astype('<f4').tobytes(), check=True); m['textures'][name] = {'file': name + '.opus', 'seconds': round(len(y) / R, 2), 'lufs': round(loud(y), 2)}
open(B + 'manifest.json', 'w').write(json.dumps(m, indent=1)); print(sorted(m['textures']))
