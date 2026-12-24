"""How far the game is from the film, thing by thing. python3 compare.py key name solve.npz prefix t,t,t [sheet.jpg]
The solved camera says what every pixel shows, so sky is compared with sky at the same height and far snow with far snow at the same altitude."""
import sys, numpy as np, cv2, film, relief, datetime as D
from pathlib import Path
from scipy.spatial.transform import Rotation as R
key, name, src, pre, ts = sys.argv[1:6]; f = film.Film(key, name); S = np.load(src); T, X = S['t'], S['x']; G = Path(__file__).resolve().parents[2] / 'shots/replay/game'
def scene(t):
    p = film.WORK / f'cache/{key}_{t:g}_scene.npz'
    if p.exists(): return dict(np.load(p))
    x = np.array([np.interp(t, T, X[:, c]) for c in range(6)]); eye = np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]); r = film.world(x[3]) * R.from_rotvec([np.radians(x[4]), np.radians(x[5]), 0]) * f.picture(t * film.FPS); u, v = np.meshgrid(np.arange(4, 1280, 8), np.arange(4, 720, 8)); d = r.apply(film.rays(np.stack([u.ravel(), v.ravel()], 1))); hit = np.full(len(d), np.inf); a = np.arange(len(d)); s = np.geomspace(.6, 30000, 520)
    for q in s:
        P = eye + d[a] * q; low = P[:, 1] < relief.height(P[:, 0], P[:, 2]); hit[a[low]] = q; a = a[~low]
    q = np.where(np.isfinite(hit), hit, 0); P = eye + d * q[:, None]; o = dict(hit=hit.reshape(u.shape), h=P[:, 1].reshape(u.shape), el=np.degrees(np.arcsin(d[:, 1])).reshape(u.shape), az=(np.degrees(np.arctan2(d[:, 0], -d[:, 2])) % 360).reshape(u.shape)); p.parent.mkdir(exist_ok=True); np.savez_compressed(p, **o); return o
def bands(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); b = [g] + [cv2.GaussianBlur(g, (0, 0), s) for s in (1.2, 4, 13)]; return [b[k] - b[k + 1] for k in range(3)]
def stats(im, o):
    small = cv2.resize(im, (160, 90), interpolation=cv2.INTER_AREA).astype(float)[..., ::-1]; L = small @ [.2126, .7152, .0722]; hit, h, el, az = o['hit'], o['h'], o['el'], o['az']; sky = np.isinf(hit); far = (hit > 1500) & ~sky; near = hit < 14; out = {}
    m = lambda s: np.round(np.median(small[s], 0)).astype(int) if s.sum() > 12 else None
    for n, a, b in (('open sky north-east', 0, 60), ('sky north', 325, 360), ('sky north-west', 290, 325), ('sky west', 255, 290)):
        for lo, hi in ((3, 9), (9, 16), (16, 26)): out[f'{n} {lo}-{hi} deg'] = m(sky & (az >= a) & (az < b) & (el >= lo) & (el < hi))
    for lo, hi in ((1200, 1500), (1500, 1800), (1800, 2200), (2200, 3500)):
        s = far & (h > lo) & (h < hi); out[f'far {lo}-{hi} m'] = m(s); out[f'  dark share {lo}-{hi} m'] = np.round((L[s] < 105).mean() * 100) if s.sum() > 20 else None
    s = near; q = L[s]; out['near snow'] = m(s); out['near bright 95%'] = np.round(np.percentile(q, 95)); out['near dark 5%'] = np.round(np.percentile(q, 5))
    M = cv2.resize(s.astype(np.uint8), (1280, 720), interpolation=cv2.INTER_NEAREST) > 0; out['near relief fine, middle, coarse'] = np.round([b[M].std() for b in bands(im)], 1)
    s = (hit > 20) & (hit < 150); M = cv2.resize(s.astype(np.uint8), (1280, 720), interpolation=cv2.INTER_NEAREST) > 0; out['piste 20-150 m'] = m(s); out['its relief'] = np.round([b[M].std() for b in bands(im)], 1) if M.sum() > 999 else None
    return out
if __name__ == '__main__':
    ts = [float(a) for a in ts.split(',')]; A, B, rows = [], [], []
    for t in ts:
        a = next(f.frames(t, 1))[1].copy(); b = cv2.imread(str(G / f'{pre}_{t:g}.png')); o = scene(t); A.append(stats(a, o)); B.append(stats(b, o)); rows.append(np.hstack([a, b]))
    tot = []
    for k in A[0]:
        u = [(p[k], q[k]) for p, q in zip(A, B) if p[k] is not None and q[k] is not None]
        if not u: continue
        p, q = np.mean([a for a, _ in u], 0), np.mean([b for _, b in u], 0); print(f'{k:36} film {np.round(p, 1)}  game {np.round(q, 1)}')
        if np.size(p) == 3 and 'relief' not in k: tot.append(np.abs(p - q).mean())
    print(f'colour, mean difference over all regions: {np.mean(tot):.1f} of 255')
    if len(sys.argv) > 6: cv2.imwrite(sys.argv[6], np.vstack(rows), [1, 90])
