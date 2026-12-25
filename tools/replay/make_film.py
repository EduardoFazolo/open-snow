"""A whole solved film becomes a ride the game can play. python3 make_film.py key name all.npz id "Title" "Run" start-iso(UTC) t0 t1
Reads moments_<key>.json: stances by time (judged from the picture) and moments where the board can be seen (pixels of nose and tail).
Eye: solved place plus the measured motion in between. Direction: straight from the camera's own record, 60 a second. Sound follows speed, edge, load and skid."""
import sys, json, subprocess, datetime as D
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d as G
from scipy.spatial.transform import Rotation as R
import film, relief
from attitude import worlds, felt
key, name, src, id, title, run, start = sys.argv[1:8]; t0, t1 = float(sys.argv[8]), float(sys.argv[9]); f = film.Film(key, name); here = Path(__file__).resolve(); M = json.loads((here.parent / f'moments_{key}.json').read_text())
STANCES = ['still', 'ride', 'sit', 'strap', 'rise', 'fall', 'lie', 'walk', 'lift']
S = np.load(src); T, X = S['t'], S['x']; t1 = min(t1, T[-1]); n = int(round((t1 - t0) * 60)) // 2 * 2; t = t0 + np.arange(n + 1) / 60; at = lambda c, u: PchipInterpolator(T, X[:, c])(u)
path = []; edge_ = lambda r, s: G(np.pad(r, 12, mode='reflect', reflect_type='odd'), s)[12:-12]
if np.isfinite(S['acc'] if 'acc' in S else np.nan).all():  # flat light: the quick motion comes from the accelerometer, the places from the solve
    ta, P3 = felt(f, S['acc'], T, X[:, 3:])
    for c, a in ((0, 0), (1, 2)): quick = CubicSpline(ta, P3[:, a]); path.append(quick(t) + CubicSpline(T, edge_(X[:, c] - quick(T), 1.5))(t))
else:
    p_ = film.WORK / f'{key}flow_all.npz'; F = np.load(p_ if p_.exists() else film.WORK / f'{key}flow.npz'); ft, v = F['t'], np.nan_to_num(F['v']) * (1 if p_.exists() else .97);  # flow_all comes from join.py; a film without a lift needs only flow
    w = worlds(*[np.interp(ft, T, X[:, c]) for c in (3, 4, 5)]).apply(v); tt = np.r_[ft, ft[-1] + .1001]
    for c, a in ((0, 0), (1, 2)): P = np.r_[0, np.cumsum(w[:, a] * np.diff(tt))]; quick = CubicSpline(tt, G(P, 1.)); slow = CubicSpline(T, G(X[:, c] - quick(T), 1.5)); path.append(quick(t) + slow(t))
x, z = path; g = relief.ground(x, z)
y = PchipInterpolator(T, relief.ground(X[:, 0], X[:, 1]) + X[:, 2])(t); stand = g + at(2, t)  # hanging: a smooth height of its own; standing: height over the snow
st = np.zeros(n + 1, int)
for a, b, s in M['stances']: st[(t >= a) & (t < b)] = STANCES.index(s)
if M.get('eye'):  # heights measured with a ruler in the picture
    own = at(2, t); k_ = [(q, h if h is not None else float(np.interp(q, t, own))) for q, h in M['eye']]; j_ = (t >= k_[0][0]) & (t <= k_[-1][0]); own[j_] = PchipInterpolator(*zip(*k_))(t[j_]); stand = g + own
lift = st == STANCES.index('lift'); u = np.clip(G(lift.astype(float), 20), 0, 1); eye = np.stack([x, y * u + stand * (1 - u), z], 1)
W = worlds(at(3, t), at(4, t), at(5, t)); q = (W * f.picture(t * film.FPS) * R.from_rotvec([np.pi, 0, 0])).as_quat(); q *= np.where(np.cumprod(np.r_[1, np.sign((q[1:] * q[:-1]).sum(1))]) < 0, -1, 1)[:, None]
vx, vz = G(np.gradient(x, t), 20), G(np.gradient(z, t), 20); sp = np.hypot(vx, vz); moving = sp > .8; way = np.arctan2(vx, -vz); way = np.interp(t, t[moving], np.unwrap(way[moving]))
# still: no measured motion for a while
calm = G((sp < .35).astype(float), 30) > .8; st[(st == 1) & calm] = 0
# the board, where the film shows it: both ends laid on the snow; the rider rides left foot first, so the left end is the nose
turn = np.zeros(n + 1); seen = []
for a, nose, tail in M['board']:
    k = int(np.argmin(abs(t - a))); r = W[k] * f.picture(a * film.FPS); e = []
    for p in (nose, tail): d = r.apply(film.rays(np.array(p, float))); e.append(eye[k] + d * (eye[k, 1] - g[k] - .1) / max(-d[1], .15))
    h = np.arctan2(e[0][0] - e[1][0], -(e[0][2] - e[1][2])); seen.append((a, h, np.hypot(*(e[0] - e[1])[[0, 2]])))
if seen:
    off = np.array([(h - np.interp(a, t, way) + np.pi) % (2 * np.pi) - np.pi for a, h, _ in seen]); ta = np.array([a for a, *_ in seen]); near = np.exp(-.5 * (np.min(abs(t[:, None] - ta), 1) / 1.2)**2); hold = np.isin(st, [3, 2, 5, 6]); near = np.where(hold & (np.min(abs(t[:, None] - ta), 1) < 8), 1, near); turn = np.interp(t, ta, np.unwrap(off)) * G(near, 20)
    print('board seen at', [(a, round(float(np.degrees(o))), round(float(l), 2)) for (a, _, l), o in zip(seen, off)], '(second, degrees off the way of travel, length m; a real one is about 1.5)')
head = way + turn; along = f.acc[np.clip(np.round(t * film.FPS).astype(int), 0, f.n - 1)]; load = np.clip(G(np.linalg.norm(along, axis=1), 6), .2, 2.6); load = np.where(lift, 1, load)
rate = np.gradient(G(way, 12), t); on = (st == 1) & ~lift; edge = np.where(on, np.clip(np.arctan(sp * rate / 9.81), -1., 1.), 0); edge = G(edge, 6); skid = np.where(on, np.clip(abs(sp * np.sin(turn)) / 4, 0, 1), 0); skid = np.maximum(skid, np.where(on, np.clip(-np.gradient(G(sp, 10), t) / 4, 0, .8), 0)); skid = G(skid, 6)
# When the board really scraped, and how hard: from the loudness of the film's own sound (bands.py, numbers only). Louder at 1 to 9 kHz than usual at this speed = the edge is working.
hits = []; bp = film.WORK / f'{key}_bands.npy'
if bp.exists():
    B = np.load(bp); tb = np.arange(len(B)) / 30; hi = G(B[:, 2:].mean(1), 1.); sb = np.interp(tb, t, sp); k_ = np.isin(np.interp(tb, t, st).round(), [1]) & (sb > 1.2); fit = np.polyfit(np.log(sb[k_]), hi[k_], 1); top = np.percentile(hi[k_], 90); bite = np.interp(t + .06, tb, 10**((G(hi, 1.) - top) / 20)) / np.sqrt(np.clip(sp / 3, .25, 2)); near = np.clip(G(((st == 1) | (st == 5)).astype(float), 6) * 2, 0, 1); skid = np.clip(.45 * bite, 0, 1) * near * (~lift)  # as loud as the film, moment by moment, right into the fall
    # Falls as the camera felt them: every blow in its acceleration record. The first is the body, the small ones after it are hands and knees getting up.
    tg, blow = f.m['t'], np.linalg.norm(f.m['a'], axis=1)
    for a_, b_, s_ in M['stances']:
        if s_ != 'fall': continue
        end = next((q for p, q, r_ in M['stances'] if r_ == 'rise' and p >= a_), b_); last = -9
        for i_ in np.nonzero((tg > a_ - .6) & (tg < end))[0]:
            if blow[i_] > 1.65 and tg[i_] - last > .3 and blow[i_] == blow[max(i_ - 9, 0):i_ + 10].max():
                big = blow[i_] > 4; last = tg[i_]; hits.append(dict(time=round(float(last - t0), 3), type='hit', part='hip' if big else 'hand', material='piste', force=round(float(min(55 * blow[i_], 420) if big else min(45 * (blow[i_] - .9), 46)), 1), speed=round(float(np.interp(last - .2, t, sp)), 2)))
    # Sitting, strapping in, getting up: every rustle in the film's own sound, as a moment and a strength (numbers only).
    qu = G(B[:, 2:].mean(1), 1.5)
    for a_, b_, s_ in M['stances']:
        if s_ not in ('sit', 'strap', 'lie', 'rise', 'fall'): continue
        i0, i1 = int((a_ + (.6 if s_ == 'fall' else 0)) * 30), int(b_ * 30); med = np.median(qu[i0:i1]); last = -9
        for i_ in range(max(i0, 4), min(i1, len(qu) - 5)):
            if qu[i_] == qu[i_ - 4:i_ + 5].max() and qu[i_] - qu[max(i_ - 9, 0):i_ + 1].min() > 3 and i_ - last > 5:
                last = i_; up = float(np.clip((qu[i_] - med + 4) / 14, .05, 1)); hits.append(dict(time=round(i_ / 30 - t0, 3), type='rustle', part='glove' if up > .5 else 'jacket', force=round(up, 2)))
    hits.sort(key=lambda h: h['time']); print('rustles', sum(h['type'] == 'rustle' for h in hits))
    print('blows', [(round(h['time'] + t0, 2), h['part'], h['force']) for h in hits if h['type'] == 'hit'])
sp = np.where(np.isin(st, [2, 3, 6]), 0, sp)  # sitting, strapping in, lying: the board is still, whatever the head does
feet = np.stack([x, np.where(lift, eye[:, 1] - .85, g), z], 1); d = .5; gx = (relief.ground(x + d, z) - relief.ground(x - d, z)) / (2 * d); gz = (relief.ground(x, z + d) - relief.ground(x, z - d)) / (2 * d); nn = np.stack([-gx, np.ones_like(gx), -gz], 1); nn[lift] = [0, 1, 0]; nn /= np.linalg.norm(nn, axis=1)[:, None]
crash = np.zeros(n + 1)
for a, b, s in M['stances']:
    if s in ('fall', 'lie'): k = (t >= a) & (t < b); crash[k] = np.maximum(crash[k], b - t[k])
day = D.datetime.fromisoformat(start) + D.timedelta(seconds=t0, hours=1); hour = day.hour + day.minute / 60 + day.second / 3600; L = film.LENS; k = slice(None, None, 2); tr = lambda hz, a: dict(hz=hz, values=np.round(np.asarray(a, float).ravel(), 6).tolist())
clock = np.arange(f.n) / film.FPS; ev = np.log2(f.m['iso'] * f.m['shutter']); sky = here.parent / f'weather/{key}.json'  # what the camera did with the light, and the day's weather
ride = dict(name=title, run=run, date=day.isoformat(), film=True, duration=n / 60, lens={c: L[c] for c in ('F', 'k1', 'k2', 'cx', 'cy')}, source=dict(film=name, from_=t0),
            tracks=dict(position=tr(30, feet[k]), heading=tr(30, head[k]), normal=tr(30, nn[k]), speed=tr(30, sp[k]), edge=tr(30, edge[k]), skid=tr(30, skid[k]), load=tr(30, load[k]), crash=tr(30, crash[k]), stance=tr(30, st[k]), grounded=tr(1, [1]), headPosition=tr(60, eye), headOrientation=tr(60, q), hour=tr(1, hour + np.arange(int(t1 - t0) + 2) / 3600), day=tr(1, [day.timetuple().tm_yday]),
                        stops=tr(15, np.interp(t[::4], clock, G(ev, 2) - np.median(ev))), shutter=tr(15, np.interp(t[::4], clock, f.m['shutter']))), events=hits, weather=json.loads(sky.read_text()) if sky.exists() else [])
if bp.exists():
    # bands.py timestamps the start of an 85 ms window. Its centre is
    # heard about 40 ms later, also the lead of the audio scheduler.
    ride['tracks']['snowBands'] = tr(30, np.stack([np.interp(t[k], tb, B[:, j]) for j in (3, 2, 1)], 1))
root = here.parents[2]; out = root / f'public/films/{id}.firn'; js = "import('%s/src/replay/format.js').then(async m=>{const fs=await import('node:fs');const r=JSON.parse(fs.readFileSync(0));const b=new Uint8Array(m.encodeRide(r));fs.writeFileSync('%s',b);const d=m.decodeRide(b);console.log('reads back:',d.duration.toFixed(1),'s,',Object.keys(d.tracks).length,'tracks')})" % (root.as_uri(), out.as_posix())
subprocess.run(['node', '--input-type=module', '-e', js], input=json.dumps(ride).encode(), check=True, cwd=root)
jump = np.linalg.norm(np.diff(eye, axis=0), axis=1) * 60; print(out.name, out.stat().st_size, 'bytes | ride length m', round(float((sp * (~lift & (st > 0)))[:-1].sum() / 60)), 'top km/h', round(float(sp[~lift].max() * 3.6), 1), '| fastest eye m/s', jump.max().round(1), 'at', t[jump.argmax()].round(1)); print('seconds in each stance', {s: round(float((st == j).sum() / 60), 1) for j, s in enumerate(STANCES) if (st == j).any()})
