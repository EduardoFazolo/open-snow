"""Where the feet are, beside the head, for a whole film. python3 feet.py ride.firn feet_<key>.json [lean.npz]      then: node tools/replay/feet.mjs <id>
With the sun behind him the shadow says it (lean.py). Without a shadow: a rule fitted on the shadow seconds of film r9, from the bend of the path, the tilt of
the head, the slope, and the side the camera looks to. On stretches it was not fitted on it is 6.1 degrees off, a body always upright 8.3."""
import sys, json
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter1d as G
from scipy.spatial.transform import Rotation as R
import lean, relief
RULE, HZ, MOST = (.6, -.9, .14, .08), 10, .5  # bend, tilt of the head, slope, side of the camera; samples a second; largest slope sideways (tangent)


def rule(r):
    """Slope of the body from head to feet in the flat map (x, z), ten times a second."""
    P = r['headPosition'][1].reshape(-1, 3); q = R.from_quat(r['headOrientation'][1].reshape(-1, 4)); n = len(P); a = np.gradient(G(np.gradient(G(P, 20, axis=0), 1 / 60, axis=0), 15, axis=0), 1 / 60, axis=0)[:, [0, 2]] / 9.81
    right = q.apply([1, 0, 0])[:n]; tilt = np.tan(np.arcsin(np.clip(-right[:, 1], -.9, .9)))[:, None]; flat = right[:, [0, 2]] / np.linalg.norm(right[:, [0, 2]], axis=1)[:, None]; x, z = P[:, 0], P[:, 2]
    slope = np.stack([relief.ground(x + 1, z) - relief.ground(x - 1, z), relief.ground(x, z + 1) - relief.ground(x, z - 1)], 1) / 2
    return (-RULE[0] * a + RULE[1] * tilt * flat + RULE[2] * slope + RULE[3] * flat)[::60 // HZ]


def seen(path):
    d = np.load(path); t, p, ok = d['t'], d['phi'], d['ok'] & (abs(d['phi']) < np.radians(35)); mid = np.array([np.median(p[ok & (abs(t - a) < 1.3)]) if (ok & (abs(t - a) < 1.3)).sum() > 2 else np.nan for a in t]); ok &= abs(p - mid) < np.radians(9); return t[ok], np.tan(p[ok])


if __name__ == '__main__':
    r = lean.ride(sys.argv[1]); s = rule(r); t = np.arange(len(s)) / HZ
    if len(sys.argv) > 3:
        T, p = seen(sys.argv[3]); T = T - r['start']; side = np.array([lean.frame(r, a + r['start'])[2][[0, 2]] for a in T]); cosel = np.array([-lean.frame(r, a + r['start'])[0][1] for a in T]); cosel = np.sqrt(1 - cosel**2); si = np.stack([np.interp(t, T, side[:, k]) for k in (0, 1)], 1)
        miss = p * cosel - (np.stack([np.interp(T, t, s[:, k]) for k in (0, 1)], 1) * side).sum(1)
        w = np.exp(-.5 * ((t[:, None] - T) / .45)**2) + 1e-4 * np.exp(-abs(t[:, None] - T) / 1.5); fix = (w * miss).sum(1) / np.maximum(w.sum(1), 1e-12); near = np.exp(-np.maximum(np.min(abs(t[:, None] - T), 1) - 1, 0) / 1.5); s = s + (fix * near)[:, None] * si
    st = np.round(np.interp(t, np.arange(len(r['stance'][1])) / r['stance'][0], (r['stance'][1] == 1).astype(float))); s = G(s, 2, axis=0) * np.clip(G(st, 5) * 2 - 1, 0, 1)[:, None]; m = np.linalg.norm(s, axis=1); s *= (np.tanh(m / MOST) * MOST / np.maximum(m, 1e-9))[:, None]
    Path(sys.argv[2]).write_text(json.dumps(dict(about='slope of the body from head to feet, x and z, by feet.py', hz=HZ, slope=s.round(3).tolist())).replace('], [', '],[')); on = st > 0; print('lean while riding, degrees: median', np.degrees(np.arctan(np.median(m[on]))).round(1), 'most', np.degrees(np.arctan(np.linalg.norm(s, axis=1).max())).round(1), '| fastest sideways step of the feet against the head', (np.linalg.norm(np.diff(s, axis=0), axis=1).max() * HZ * 1.7).round(2), 'm/s')
    if len(sys.argv) > 3: q = (np.stack([np.interp(T, t, s[:, k]) for k in (0, 1)], 1) * side).sum(1) / cosel; print('shadow against film, degrees off: now', np.degrees(np.sqrt(np.mean((np.arctan(q) - np.arctan(p))**2))).round(1), 'upright', np.degrees(np.sqrt(np.mean(np.arctan(p)**2))).round(1))
