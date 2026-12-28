"""A solved film becomes a ride the game can play. python3 make_ride.py key name solve.npz t0 t1 id "Title" "Run" start-iso(UTC)
Eye: solved place plus the measured motion in between; direction: straight from the camera's own record, 60 a second."""
import sys, json, subprocess, datetime as D
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation as R
import film, relief
key, name, src, t0, t1, id, title, run, start = sys.argv[1:10]; t0, t1 = float(t0), float(t1); f = film.Film(key, name)
S = np.load(src); T, X = S['t'], S['x']; n = int(round((t1 - t0) * 60)); t = t0 + np.arange(n + 1) / 60; at = lambda c, u: PchipInterpolator(T, X[:, c])(u)
F = np.load(film.WORK / f'{key}flow.npz'); ft = F['t']; v = np.nan_to_num(F['v']); y = np.radians(np.interp(ft, T, X[:, 3])); e = v[:, 0] * np.sin(y) + v[:, 1] * np.cos(y); s = -(v[:, 0] * np.cos(y) - v[:, 1] * np.sin(y))
path = []
for c, u in ((0, e), (1, s)):
    P = np.r_[0, np.cumsum(u)] * .1001; tt = np.r_[ft, ft[-1] + .1001]; run_ = CubicSpline(tt, gaussian_filter1d(P, 1.0)); slow = CubicSpline(T, gaussian_filter1d(X[:, c] - run_(T), 1.5)); path.append(run_(t) + slow(t))
x, z = path; h = at(2, t); g = relief.ground(x, z); eye = np.stack([x, g + h, z], 1)
i = t * film.FPS; W = R.from_matrix(np.array([(film.world(a) * R.from_rotvec([np.radians(b), np.radians(c), 0])).as_matrix() for a, b, c in zip(at(3, t), at(4, t), at(5, t))]))
q = (W * f.picture(i) * R.from_rotvec([np.pi, 0, 0])).as_quat(); q *= np.where(np.cumprod(np.r_[1, np.sign((q[1:] * q[:-1]).sum(1))]) < 0, -1, 1)[:, None]
k = slice(None, None, 2); vx, vz = np.gradient(x, t), np.gradient(z, t); vx, vz = gaussian_filter1d(vx, 20), gaussian_filter1d(vz, 20); head = np.unwrap(np.arctan2(vx, -vz)); d = .5; gx = (relief.ground(x + d, z) - relief.ground(x - d, z)) / (2 * d); gz = (relief.ground(x, z + d) - relief.ground(x, z - d)) / (2 * d); nn = np.stack([-gx, np.ones_like(gx), -gz], 1); nn /= np.linalg.norm(nn, axis=1)[:, None]
day = D.datetime.fromisoformat(start) + D.timedelta(seconds=t0, hours=1); hour = day.hour + day.minute / 60 + day.second / 3600 + day.microsecond / 3.6e9; L = film.LENS; film_t = np.arange(f.n) / film.FPS
tr = lambda hz, a: dict(hz=hz, values=np.round(np.asarray(a, float).ravel(), 6).tolist())
ride = dict(name=title, run=run, date=day.isoformat(), film=True, duration=(n // 2) / 30, lens={q: L[q] for q in ('F', 'k1', 'k2', 'cx', 'cy')}, source=dict(film=name, from_=t0),
            tracks=dict(position=tr(30, np.stack([x, g, z], 1)[k]), heading=tr(30, head[k]), normal=tr(30, nn[k]), speed=tr(30, np.hypot(vx, vz)[k]), headPosition=tr(60, eye), headOrientation=tr(60, q), stops=tr(15, np.interp(t[::4], film_t, gaussian_filter1d(np.log2(f.m['iso'] * f.m['shutter']), 2)) + 3.34), shutter=tr(15, np.interp(t[::4], film_t, f.m['shutter'])), hour=tr(1, hour + np.arange(int(t1 - t0) + 2) / 3600), day=tr(1, [day.timetuple().tm_yday])), events=[], weather=json.loads((Path(__file__).parent / f'weather/{key}.json').read_text()) if (Path(__file__).parent / f'weather/{key}.json').exists() else [])
out = Path(__file__).resolve().parents[2] / f'public/films/own/{id}.firn'; js = "import('%s/src/replay/format.js').then(async m=>{const fs=await import('node:fs');const r=JSON.parse(fs.readFileSync(0));fs.writeFileSync('%s',new Uint8Array(m.encodeRide(r)))})" % (Path(__file__).resolve().parents[2], out)
subprocess.run(['node', '--input-type=module', '-e', js], input=json.dumps(ride).encode(), check=True, cwd=Path(__file__).resolve().parents[2]); print(out, out.stat().st_size, 'bytes', 'speed', np.hypot(vx, vz).mean().round(2), 'hour', round(hour, 4))
