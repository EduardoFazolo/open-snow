# What the sound of a clip does around chosen moments: python3 tools/feel/listen.py clip.mp4 [seconds...]   levels in dB, by band
import subprocess, sys, numpy as np
R = 48000
x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
B = [(30, 150), (150, 1000), (1000, 4000), (4000, 12000)]
def bands(a, b):
    s = x[int(max(a, 0) * R):int(b * R)]
    if len(s) < 2000: return [-99] * 5
    p = np.abs(np.fft.rfft(s * np.hanning(len(s)))) ** 2 / (len(s) ** 2 * .375)
    f = np.fft.rfftfreq(len(s), 1 / R)
    return [10 * np.log10(2 * p.sum() + 1e-12)] + [10 * np.log10(2 * p[(f >= l) & (f < h)].sum() + 1e-12) for l, h in B]
line = lambda n, v: print(n.ljust(26), ' '.join(f'{q:7.1f}' for q in v))
print(' ' * 26, '    all  30-150  150-1k    1-4k   4-12k')
if len(sys.argv) > 2:
    for t in map(float, sys.argv[2:]):
        a, b = bands(t - .5, t - .06), bands(t, t + .3)
        line(f'{t:.1f} s before', a); line('   the hit', b); line('   change', np.subtract(b, a)); line('   1 s later', bands(t + .8, t + 1.4))
else:
    for t in np.arange(0, len(x) / R - .5, 1): line(f'{t:.0f} s', bands(t, t + 1))
