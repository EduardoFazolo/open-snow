"""Three independent wind carriers. Their long swells come from the ride."""
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d

sr = 8000
rng = np.random.default_rng(812)
pairs = []
for lo, hi in [(36, 84), (86, 132), (145, 285)]:
    x = rng.normal(size=sr*45)
    y = signal.sosfilt(signal.butter(5, [lo, hi], fs=sr, btype='band', output='sos'), x)
    # Flatten the carrier's slow surges, keep fast turbulent motion.
    p = gaussian_filter1d((y*y).reshape(-1, 80).mean(1), 6)
    y /= np.sqrt(np.interp(np.arange(len(x))/80, np.arange(len(p))+.5, p))
    pairs.append(y * (.1/y.std()))
wavfile.write(Path(__file__).resolve().parents[3]/'public/audio/v7/gusts.wav', sr,
              (np.stack(pairs, 1)*32767).astype('<i2'))
