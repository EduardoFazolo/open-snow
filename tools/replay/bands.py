"""Loudness of a film's sound in four bands, 30 times a second (dB). python3 bands.py key name  or  python3 bands.py file.wav out.npy
Only these numbers are kept, never the sound."""
import sys, subprocess, numpy as np
from pathlib import Path
BANDS = ((60, 300), (300, 1000), (1000, 3000), (3000, 9000)); SR = 24000
def loud(src):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src), '-map', '0:a:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, '<f4'); w = np.hanning(2048); f = np.fft.rfftfreq(2048, 1 / SR); o = []
    for i in range(0, len(x) - 2048, SR // 30): s = np.abs(np.fft.rfft(x[i:i + 2048] * w))**2; o.append([s[(f >= a) & (f < b)].sum() for a, b in BANDS])
    return (10 * np.log10(np.array(o) + 1e-9)).astype('f4')
if __name__ == '__main__':
    if sys.argv[1].endswith('.wav'): np.save(sys.argv[2], loud(sys.argv[1]))
    else: import film; key, name = sys.argv[1:3]; np.save(film.WORK / f'{key}_bands.npy', loud(next(p for p in (film.FILMS / f'{name}.LRF', film.FILMS / f'{name}.MP4') if p.exists())))
