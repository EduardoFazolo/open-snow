"""Does the map's ground have the right shape? python3 crests.py key name ride.npz out.npz [eye height]
Where a nearby crest (6 to 250 m) stands against blue sky, the film shows its true height. The eye is put at its measured height over the snow (motion scale x 1.65 m) and the miss, turned into metres at the
crest, is how much higher (+) or lower (-) the real crest stands above the rider's own ground than the map says. A layer of snow of the same depth everywhere cancels out and cannot be seen this way."""
import sys
import numpy as np, cv2
from multiprocessing import Pool
import film, relief, match
from shade import turn
key, name, src, out = sys.argv[1:5]; S = np.load(src); T, X = S['t'], S['x']; EYE = float(sys.argv[5]) if len(sys.argv) > 5 else 1.65 * float(S['scale']); match.AZ = .2


def go(): global f; cv2.setNumThreads(1); f = film.Film(key, name)


def one(k):
    p = film.WORK / f'cache/{key}_{T[k]:.2f}b.npy'; q = np.load(p) if p.exists() else []
    if len(q) < 40: return []
    x = X[k].copy(); x[2] = EYE; i = int(round(T[k] * film.FPS / 2)) * 2; e = np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]); base = f.picture(i); P = match.predict(e, turn(x) * base, 64); s = P['sky'] & (P['dist'] > 6); far = P['sky'] & (P['dist'] > 1500); rows = []
    c = np.clip(np.searchsorted(q[:, 0], P['p'][:, 0]), 1, len(q) - 1); c -= abs(q[c - 1, 0] - P['p'][:, 0]) < abs(q[c, 0] - P['p'][:, 0]); hit = abs(q[c, 0] - P['p'][:, 0]) < 3; r = -(q[c, 1] - P['p'][:, 1]) * abs(P['n'][:, 1])  # + film edge is higher
    fr = r[far & hit]; ref = np.median(fr) if len(fr) > 25 and np.median(abs(fr)) < 6 else np.nan  # far sky edge: what is left of the direction error
    for a in np.flatnonzero(s & hit & (P['dist'] < 250) & (abs(r) < 60)): rows.append([T[k], P['X'][a, 0], P['X'][a, 2], P['dist'][a], r[a] / film.LENS['F'] * P['dist'][a], ref, r[a]])
    return rows


if __name__ == '__main__':
    with Pool(film.WORKERS, go) as p: r = np.array([a for b in p.map(one, range(len(T)), chunksize=6) for a in b])
    np.savez(out, r=r, eye=EYE); ok = np.isfinite(r[:, 5]) & (abs(r[:, 5]) < 2.5); print('eye', round(EYE, 2), 'crest points', len(r), 'with a good far edge in the same frame', ok.sum())
    for a, b in ((6, 20), (20, 40), (40, 80), (80, 150), (150, 250)):
        m = ok & (r[:, 3] >= a) & (r[:, 3] < b)
        if m.sum() > 30: v = [np.median(r[m & (r[:, 0] == t), 4]) for t in np.unique(r[m, 0])]; print(f'{a}-{b} m: frames {len(v)}, crest stands higher than the map by median {np.median(v):+.2f} m, middle half {np.percentile(v, 25):+.2f} to {np.percentile(v, 75):+.2f}')
    print('by place (20 s):')
    for a in range(int(T[0]), int(T[-1]), 20):
        m = (r[:, 0] >= a) & (r[:, 0] < a + 20) & ok
        if m.sum() > 60: v = r[m]; print(a, 'crest near', np.median(v[:, 1:3], 0).round(), 'at', np.median(v[:, 3]).round(), 'm:', np.median(v[:, 4]).round(2), 'm, spread', np.percentile(v[:, 4], [20, 80]).round(2), 'frames', len(np.unique(v[:, 0])))
