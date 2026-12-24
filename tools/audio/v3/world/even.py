"""Even out the helmet wind: its loudness jumped several times a second, which sounds like a machine. Slow swells stay,
because the game makes those itself from speed and gusts. usage, from the project root: python3 tools/audio/v3/world/even.py"""
import json, subprocess
import numpy as np
from scipy import signal
R = 48000; A, B = 'public/audio/v2/world/', 'public/audio/v3/world/'; out = {}
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '2', '-ar', str(R), '-'], capture_output=True, check=True).stdout, '<f4').reshape(-1, 2).astype(float)
def smooth(p, s):  # the recording is a circle, so the ends still meet
    n = int(s * R); k = np.hanning(n); k /= k.sum(); return np.maximum(signal.fftconvolve(np.r_[p[-n:], p, p[:n]], k, 'same')[n:-n], 1e-12)
for name, air in (('rush_slow', 4), ('rush_mid', 6), ('rush_fast', 8)):
    x = load(A + name + '.opus'); y = np.zeros_like(x)
    for lo, hi in ((20, 160), (160, 700), (700, 2600), (2600, 18000)):
        s = signal.butter(2, [lo, hi], 'band', fs=R, output='sos'); n = 4 * R; b = signal.sosfiltfilt(s, np.r_[x[-n:], x, x[:n]], axis=0)[n:-n]; p = (b ** 2).mean(1); g = (smooth(p, 4.0) / smooth(p, 0.16)) ** 0.42; y += b * smooth(g, 0.03)[:, None] * 10 ** ((air if lo >= 700 else air * 0.4 if lo >= 160 else -3) / 20)
    y -= y.mean(0); raw = lambda z: float(json.JSONDecoder().raw_decode((e := subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], input=z.astype('<f4').tobytes(), capture_output=True).stderr.decode())[e.rindex('{'):])[0]['input_i'])
    y *= 10 ** ((-26 - raw(y)) / 20); y *= min(1, .7 / np.abs(y).max()); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libopus', '-b:a', '112k', B + name + '.opus'], input=y.astype('<f4').tobytes(), check=True); out[name] = {'file': name + '.opus', 'seconds': round(len(y) / R, 2), 'lufs': round(raw(y), 2)}
open(B + 'manifest.json', 'w').write(json.dumps({'textures': out, 'takes': {}}, indent=1)); print(out)
