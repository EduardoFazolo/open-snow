"""One film: its motion record, lens and frames. World axes as in the game: x east, y up, z south.

The camera writes its true orientation (djmd 2.9, gravity aligned, body axes x ahead, y right, z down) and, about 59.45 frames later in the
debug stream, the pair the stabiliser used: 11.7.4 what it felt, 11.7.3 what it showed. The picture is therefore q * felt^-1 * shown.
Lens and timing were fitted on three separate stretches of film 0009 (0.3 px at 1280 wide, focal length equal within 0.2 percent).
"""
import json, os, subprocess
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp

FILMS = Path(os.environ.get('FIRN_FILMS', Path('films')))  # read only; not needed when the stills are there
WORK = Path(os.environ.get('FIRN_WORK', Path(__file__).resolve().parents[2] / 'shots/replay/raw'))
WORKERS = int(os.environ.get('FIRN_WORKERS', 4))
FPS = 60000 / 1001
W, H = 1280, 720
LENS = dict(F=530.6, k1=-.1793, k2=.0425, cx=640 - 4.2, cy=360 - 2.8)
MOUNT = R.from_matrix([[0, 0, 1.], [1, 0, 0], [0, 1, 0]]) * R.from_rotvec([.0036, .0050, .0036])  # picture axes (right, down, ahead) to body
LAG, DT = 59.45, .42  # frames


def rays(p, L=LENS):
    """Pixels at 1280x720 to unit directions in picture axes (right, down, ahead)."""
    p = np.asarray(p, float); x = (p[..., 0] - L['cx']) / L['F']; y = (p[..., 1] - L['cy']) / L['F']; r = np.hypot(x, y)
    th = r * (1 + L['k1'] * r**2 + L['k2'] * r**4); s = np.where(r > 1e-9, np.sin(th) / np.maximum(r, 1e-9), 1)
    return np.stack([x * s, y * s, np.cos(th)], -1)


_r = np.linspace(0, 1.75, 4000); _th = _r * (1 + LENS['k1'] * _r**2 + LENS['k2'] * _r**4)
_n = int(np.argmax(np.diff(_th) <= 0)) or len(_th); _r, _th = _r[:_n], _th[:_n]


def pixels(d):
    """Directions in picture axes to pixels. Behind the lens or far outside: nan."""
    d = np.asarray(d, float); h = np.hypot(d[..., 0], d[..., 1]); th = np.arctan2(h, d[..., 2]); r = np.interp(th, _th, _r, right=np.nan)
    k = np.where(h > 1e-12, r / np.maximum(h, 1e-12), 0) * LENS['F']
    return np.stack([LENS['cx'] + d[..., 0] * k, LENS['cy'] + d[..., 1] * k], -1)


def world(yaw):
    """From the record's frame (z down, unknown compass) to the game's axes. yaw in degrees, clockwise."""
    c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
    return R.from_matrix([[s, c, 0], [0, 0, -1], [-c, s, 0]])


class Film:
    def __init__(self, key, name):
        self.key, self.name = key, name
        m = np.load(WORK / f'{key}.npz'); d = np.load(WORK / f'{key}d.npz'); self.m, self.d = m, d
        f = lambda q: R.from_quat(np.where(np.linalg.norm(q, axis=1, keepdims=True) < .5, [1, 0, 0, 0], q)[:, [1, 2, 3, 0]])
        q, felt, shown = f(m['q']), f(d['q4']), f(d['q3']); self.n = len(q); T = np.arange(self.n)
        self._q, self._a, self._b = (Slerp(T, s) for s in (q, felt, shown)); self.acc = m['a']

    def picture(self, i):
        """Rotation from picture axes to the record's frame for (fractional) 60 fps frame i."""
        i = np.clip(np.asarray(i, float) + DT, 0, self.n - 1); j = np.clip(i + LAG, 0, self.n - 1)
        return self._q(i) * self._a(j).inv() * self._b(j) * MOUNT

    def head(self, i):
        return self._q(np.clip(np.asarray(i, float) + DT, 0, self.n - 1)) * MOUNT

    def frames(self, t0, n, step=1, gray=False, big=False):
        """n small frames from second t0, every step-th of 29.97; yields (60 fps index, picture)."""
        k0 = int(round(t0 * FPS / 2)); w, h = W, H; c = 1 if gray else 3; still = WORK / f'cache/{self.key}_{t0:.2f}c.jpg'
        if n == 1 and still.exists():  # saved by stills.py: no film needed
            import cv2
            yield 2 * k0, cv2.imread(str(still), 0 if gray else 1); return
        vf = [] if step == 1 else ['-vf', f'select=not(mod(n\\,{step}))']
        p = subprocess.Popen(['ffmpeg', '-v', 'error', '-threads', '3', '-ss', f'{(k0 - .5) * 2 / FPS:.6f}', '-i', str(FILMS / f'{self.name}.LRF'), '-map', '0:0', *vf, '-frames:v', str(n),
                              '-fps_mode', 'passthrough', '-pix_fmt', 'gray' if gray else 'bgr24', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
        for a in range(n):
            s = p.stdout.read(w * h * c)
            if len(s) < w * h * c: break
            yield 2 * (k0 + a * step), np.frombuffer(s, np.uint8).reshape((h, w) if gray else (h, w, 3))
        p.kill()
        p.wait()


def sun(when):
    """Azimuth from GRID north (Lambert-93 at Les 2 Alpes is turned 2.27 degrees) and refracted elevation. when: UTC datetime."""
    import math
    jd = when.timestamp() / 86400 + 2440587.5; n = jd - 2451545; L = math.radians((280.460 + .9856474 * n) % 360); g = math.radians((357.528 + .9856003 * n) % 360)
    lam = L + math.radians(1.915 * math.sin(g) + .020 * math.sin(2 * g)); e = math.radians(23.439 - 4e-7 * n)
    ra = math.atan2(math.cos(e) * math.sin(lam), math.cos(lam)); de = math.asin(math.sin(e) * math.sin(lam))
    lat, lon = math.radians(45.005), 6.085; gm = (18.697374558 + 24.06570982441908 * n) % 24; ha = math.radians(gm * 15 + lon) - ra
    el = math.asin(math.sin(lat) * math.sin(de) + math.cos(lat) * math.cos(de) * math.cos(ha))
    az = math.atan2(-math.sin(ha) * math.cos(de), math.sin(de) * math.cos(lat) - math.cos(de) * math.sin(lat) * math.cos(ha))
    d = math.degrees(el); refr = 1.02 / math.tan(math.radians(d + 10.3 / (d + 5.11))) / 60 * .78 if d > 0 else 0
    return (math.degrees(az) - math.sin(math.radians(46.5)) * (lon - 3)) % 360, d + refr


F9 = lambda: Film('r9', 'r9')
