"""How far the rider leans, read from the shadow. python3 lean.py key name ride.firn from to step out.npz [picture.jpg t,t,...]
The shadow of the camera lies exactly opposite the sun, and the shadow of the body runs from there to the feet. Camera, sun and feet are in one plane with it,
so the direction of the shadow in the picture gives the lean across the sunlight (not the lean towards or away from the sun: that only makes it longer).
Angle 0 is a body plumb under the head. Saved: t, angle in the picture plane round the shadow of the head (radians), how clear the shadow is."""
import sys, json, subprocess, datetime as D
from pathlib import Path
from multiprocessing import Pool
import numpy as np, cv2
from scipy.spatial.transform import Rotation as R, Slerp
import film
ROOT = Path(__file__).resolve().parents[2]
JS = "import{readFileSync}from'node:fs';import{decodeRide}from'%s/src/replay/format.js';const r=decodeRide(new Uint8Array(readFileSync(process.argv[1])));const o={from:r.source.from_??0,date:r.date};for(const k of['position','headPosition','headOrientation','stance'])o[k]={hz:r.tracks[k].hz,v:Array.from(r.tracks[k].values)};console.log(JSON.stringify(o))" % ROOT
RHO, PHI, SIDE = np.arange(4, 34, .5), np.radians(np.arange(-60, 60.1, 1)), np.arange(-16, 16.1, .5)  # degrees along the shadow, its direction, degrees across it


def ride(p):
    o = json.loads(subprocess.run(['node', '--input-type=module', '-e', JS, str(p)], capture_output=True, text=True, check=True).stdout); w = {k: (o[k]['hz'], np.array(o[k]['v'])) for k in ('position', 'headPosition', 'headOrientation', 'stance')}
    return dict(start=o['from'], date=D.datetime.fromisoformat(o['date']), **w)


def frame(r, t):
    """Shadow of the head, and two directions across it (towards the ground under him, and sideways), in the game's axes; camera turn."""
    s = t - r['start']; hz, q = r['headOrientation']; q = q.reshape(-1, 4); q = R.from_quat(q[min(int(round(s * hz)), len(q) - 1)])
    az, el = np.radians(film.sun(r['date'].replace(tzinfo=D.timezone.utc) - D.timedelta(hours=1) + D.timedelta(seconds=s))); a = -np.array([np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)])
    down = np.array([0, -1., 0]) - a * -a[1]; down /= np.linalg.norm(down); return a, down, np.cross(a, down), q


def look(q, d): c = q.inv().apply(d.reshape(-1, 3)).reshape(d.shape); return film.pixels(c * [1, -1, -1]).astype(np.float32)


def strip(im, a, down, side, q, phi):
    """The snow along direction phi from the head's shadow: rows along it, columns across it."""
    u = np.cos(phi) * down + np.sin(phi) * side; v = -np.sin(phi) * down + np.cos(phi) * side; r, s = np.meshgrid(np.radians(RHO), np.radians(SIDE), indexing='ij')
    d = a + np.tan(r)[..., None] * u + np.tan(s)[..., None] * v; p = look(q, d / np.linalg.norm(d, axis=-1, keepdims=True)); return cv2.remap(im, p, None, cv2.INTER_LINEAR, borderValue=float('nan'))


def shape(im, r, t):
    a, down, side, q = frame(r, t); out = np.zeros(len(PHI)); mid = abs(SIDE) <= 2.5; far = (abs(SIDE) >= 9) & (abs(SIDE) <= 15)
    for i, phi in enumerate(PHI):
        s = strip(im, a, down, side, q, phi); ok = np.isfinite(s[:, mid]).all(1) & (np.isfinite(s[:, far]).mean(1) > .6)
        if ok.sum() < 14: continue
        out[i] = np.mean(np.nanmedian(s[ok][:, far], 1) - np.mean(s[ok][:, mid], 1))  # stops darker than the snow on both sides
    return out


def middle(im, r, t, phi):
    """Straight line through the middle of the dark shape, legs and arms included: better direction, starting from the rough one. Slope in the flat picture round the head's shadow."""
    a, down, side, q = frame(r, t); x, y = np.tan(np.radians(RHO)), np.tan(np.radians(np.arange(-20, 20.1, .5)))
    for _ in range(4):
        u = np.cos(phi) * down + np.sin(phi) * side; v = -np.sin(phi) * down + np.cos(phi) * side; X, Y = np.meshgrid(x, y, indexing='ij'); d = a + X[..., None] * u + Y[..., None] * v
        s = cv2.remap(im, look(q, d / np.linalg.norm(d, axis=-1, keepdims=True)), None, cv2.INTER_LINEAR, borderValue=float('nan')); half = .07 + .3 * x; w, c, xs = [], [], []
        for i in range(len(x)):
            near = abs(y) < half[i]; row = s[i]
            if not np.isfinite(row[near]).all() or np.isfinite(row[~near]).sum() < 20: continue
            snow, dark = np.nanmedian(row[~near]), np.percentile(row[near], 12)
            if snow - dark < .5: continue
            m = np.clip((snow - row[near]) / (snow - dark) * 1.6 - .5, 0, 1); w.append(1.); xs.append(x[i]); c.append((m * y[near]).sum() / m.sum())
        if len(xs) < 10: return phi, 0
        # the camera sits on the helmet, not in the axis of the body: a small offset is allowed, 1.5 degrees
        A = np.c_[np.ones(len(xs)), xs]; P = np.diag([(.02 / .026)**2 / 1, 1e-6]); o, k = np.linalg.solve(A.T @ A + P, A.T @ np.array(c)); phi = float(np.clip(phi + np.arctan(k), -1.2, 1.2))
    return phi, len(xs)


def go(key, name, p): global f, r; cv2.setNumThreads(1); f = film.Film(key, name); r = ride(p)
def one(t):
    try: _, im = next(f.frames(t, 1))
    except StopIteration: return 0, 0, 0
    g = cv2.GaussianBlur(np.log2((im[..., 1].astype(np.float32) / 255)**2.2 + .003), (0, 0), 2); s = shape(g, r, t); return s.max(), *middle(g, r, t, PHI[s.argmax()])


if __name__ == '__main__':
    key, name, p, a, b, d, out = sys.argv[1:8]; T = np.arange(float(a), float(b), float(d))
    if len(sys.argv) > 9: T = np.array([float(x) for x in sys.argv[9].split(',')])
    with Pool(film.WORKERS, go, (key, name, p)) as pool: S = np.array(pool.map(one, T, chunksize=4))
    ok = (S[:, 0] > .5) & (S[:, 2] >= 10); np.savez(out, t=T, phi=S[:, 1], clear=S[:, 0], rows=S[:, 2], ok=ok); print('clear shadow in', int(ok.sum()), 'of', len(T), 'pictures')
    if len(sys.argv) > 9:
        go(key, name, p); rows = []
        for t, (cl, ph, n) in zip(T, S):
            im = next(f.frames(t, 1))[1].copy(); a_, down, side, q = frame(r, t)
            for phi, c in ((0, (0, 200, 255)), (ph, (60, 60, 255))):
                u = np.cos(phi) * down + np.sin(phi) * side; l = look(q, a_ + np.tan(np.radians(np.arange(0, 40, 1)))[:, None] * u)
                for m in l[np.isfinite(l).all(1)]: cv2.circle(im, tuple(int(x) for x in m), 3, c, -1)
            print(t, 'lean angle', np.degrees(ph).round(1), 'clear', cl.round(2), 'rows', int(n)); rows.append(im)
        cv2.imwrite(sys.argv[8], cv2.resize(np.vstack([np.hstack(rows[j:j + 2]) for j in range(0, len(rows) - 1, 2)]), None, fx=.7, fy=.7), [1, 90])
