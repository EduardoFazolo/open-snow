"""Take the crackles out of the main snow stream. Only where a band jumps well above its own surroundings for a few hundredths of
a second is it turned down; the flow in between stays as recorded. usage, from the project root: python3 tools/audio/v3/bed/smooth.py"""
import subprocess
import numpy as np
from scipy import signal
R = 48000; SRC, OUT = 'tools/audio/v3/bed/first.opus', 'public/audio/v3/bed/powder.opus'
x = np.frombuffer(subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', SRC, '-f', 'f32le', '-ac', '2', '-ar', str(R), '-'], capture_output=True, check=True).stdout, '<f4').reshape(-1, 2).astype(float); n = R
def env(p, s): k = np.hanning(int(s * R)); k /= k.sum(); return np.maximum(signal.fftconvolve(np.r_[p[-n:], p, p[:n]], k, 'same')[n:-n], 1e-13)
y = x.copy(); low = 0
for a, b in ((350, 900), (900, 1800), (1800, 3600), (3600, 7500), (7500, 16000)):
    s = signal.butter(2, [a, b], 'band', fs=R, output='sos'); band = signal.sosfiltfilt(s, np.r_[x[-n:], x, x[:n]], axis=0)[n:-n]; p = (band ** 2).mean(1); fast = 10 * np.log10(env(p, .018)); calm = 10 * np.log10(np.exp(env(np.log(p + 1e-13) + 40, .7) - 40) + 1e-13) + 2.5
    over = np.maximum(fast - calm - 2.0, 0); cut = -over * .85; g = 10 ** (env(cut + 60, .016) / 20 - 3); y += band * (g - 1)[:, None]; low = max(low, float((over > 0).mean()))
y *= np.sqrt((x ** 2).mean() / (y ** 2).mean()); y *= min(1, .82 / np.abs(y).max()); subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libopus', '-b:a', '160k', OUT], input=y.astype('<f4').tobytes(), check=True); print('touched at most', round(100 * low), '% of any band')
