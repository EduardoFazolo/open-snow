"""python3 tools/audio/v6/compare.py reference.wav game.wav [riding_end_seconds]
Uses local, aligned 48 kHz clips. Prints numbers only.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, sosfilt
from scipy.stats import kurtosis

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'replay'))
from bands import loud


def measure(path, seconds):
    sr, x = wavfile.read(path)
    assert sr == 48000
    if x.ndim > 1:
        x = x.mean(1)
    bright = loud(path)[:, 3]
    y = sosfilt(butter(4, [3000, 9000], fs=sr, btype='band', output='sos'), x[:seconds * sr])
    envelope = np.sqrt(np.mean(y.reshape(-1, 96)**2, axis=1))
    swing = np.ptp(np.percentile(gaussian_filter1d(bright[:seconds * 30], 5), [5, 95]))
    print(Path(path).name, 'swing dB, excess kurtosis pooled / median second',
          np.round([swing, kurtosis(envelope), np.median(kurtosis(envelope.reshape(-1, 500), axis=1))], 2))
    return bright


if __name__ == '__main__':
    seconds = int(sys.argv[3]) if len(sys.argv) > 3 else 60
    film, game = [measure(p, seconds) for p in sys.argv[1:3]]
    error = game - film
    d = np.abs([error[i:i+30].mean() for i in range(0, len(error), 30)])
    print('bright dB, per-second absolute error mean / max / worst second', d.mean(), d.max(), d.argmax())
