"""Where snow ends in the film: every far pixel is cast onto the map and sorted by altitude, side and steepness. python3 snowline.py key name solve.npz t,t,t"""
import sys, numpy as np, cv2, film, relief
from scipy.spatial.transform import Rotation as R
key, name, src, ts = sys.argv[1:5]; f = film.Film(key, name); S = np.load(src); T, X = S['t'], S['x']; rows = []
cover = np.memmap(relief.B / 'cover_20m.rgba', 'u1', 'r', shape=(2000, 2000, 4))
for t in map(float, ts.split(',')):
    im = next(f.frames(t, 1))[1]; x = np.array([np.interp(t, T, X[:, c]) for c in range(6)]); eye = np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]); r = film.world(x[3]) * R.from_rotvec([np.radians(x[4]), np.radians(x[5]), 0]) * f.picture(t * film.FPS)
    u, v = np.meshgrid(np.arange(10, 1270, 5), np.arange(10, 500, 3)); d = r.apply(film.rays(np.stack([u.ravel(), v.ravel()], 1))); s = np.concatenate([np.geomspace(30, 25000, 420)]); hit = np.full(len(d), np.nan)
    a = np.arange(len(d))
    for q0, q1 in zip(s[:-1], s[1:]):
        P = eye + d[a] * q1; low = P[:, 1] < relief.height(P[:, 0], P[:, 2]) - q1**2 / 14.8e6 * 0 + 0; hit[a[low]] = (q0 + q1) / 2; a = a[~low]
        if not len(a): break
    ok = hit > 1500; P = eye + d[ok] * hit[ok, None]; c = im[v.ravel()[ok], u.ravel()[ok]].astype(float); e = 40
    gx = (relief.height(P[:, 0] + e, P[:, 2]) - relief.height(P[:, 0] - e, P[:, 2])) / (2 * e); gz = (relief.height(P[:, 0], P[:, 2] + e) - relief.height(P[:, 0], P[:, 2] - e)) / (2 * e); h = relief.height(P[:, 0], P[:, 2])
    i, j = np.clip(((P[:, 2] + 20000) / 20).astype(int), 0, 1999), np.clip(((P[:, 0] + 20000) / 20).astype(int), 0, 1999); w = np.asarray(cover[i, j]) / 255.
    rows.append(np.c_[h, gx, gz, c, w, hit[ok], np.full(ok.sum(), t)])
a = np.concatenate(rows); np.save(film.WORK / f'{key}_line.npy', a); h, gx, gz, b, g, rr = a[:, :6].T; wood, _, rock, _ = a[:, 6:10].T; south = gz / np.sqrt(1 + gx**2 + gz**2); steep = np.degrees(np.arctan(np.hypot(gx, gz)))
warm = (rr - b); L = (rr + g + b) / 3; bare = (L < 105) & (warm > -12)  # brown or grey ground, neither white nor blue shade
# downhill direction: (-gx, -gz); south facing = slopes down to the south (+z), so gz < 0
face = -south; print(len(a), 'points'); np.set_printoptions(precision=2, suppress=True)
for n, m in (('faces south', face > .2), ('level or sideways', abs(face) < .2), ('faces north', face < -.2)):
    print(n)
    for lo in range(900, 3000, 150):
        q = m & (h >= lo) & (h < lo + 150) & (wood < .15) & (rock < .3)
        if q.sum() > 40: print(f'  {lo:5d} m  bare {bare[q].mean():.2f}  colour rgb of bare {np.median(a[q & bare][:, 5:2:-1], 0) if (q & bare).sum() > 9 else "-"}  of the rest {np.median(a[q & ~bare][:, 5:2:-1], 0) if (q & ~bare).sum() > 9 else "-"} n {q.sum()} wooded')
