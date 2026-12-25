"""Place for a whole ride, with direction already known from attitude.py. python3 whole.py key name att.npz start.npz out.npz t0 t1 "low a-b,a-b" [rounds] [workers]
Unknown every second: place, eye height over the map's snow, and a small slow correction of compass and tilts. Pulled by the map's outlines, the motion over the snow, and the direction solve.
Every score is given next to what the same outlines reach by chance, turned 3 to 6 degrees away.
Reads marks_<key>.json: marks, roofs, weak_motion, slope_seconds. Environment: HOLD='mark name,..' leaves marks out and only reports them, EYE standing eye height (1.6), SLOPE trust in the snow's slope
in degrees during slope_seconds (0: off), NOMARKS=1. A mark may carry y, its altitude: then its height in the picture counts too, and foot and head of one pylon give the distance.
A mark with "free": m is one real point (a roof's tip) whose place on the map is known only to so many metres: its place is solved too, so it ties the seconds it is seen in to one another without claiming a place.
"stand": [[from, to], ..] are seconds in which the rider sits or stands on one spot (told from the picture and a shock or silence in the accelerometer): one place for all of them, so their marks add up.
"accelerometer": m/s^2 in the marks file is for flat light, where the snow shows no motion: seconds without a sure measurement are joined by the accelerometer instead (needs attitude.py's acc), and <key>drift.npz (drift.py) is read before flow.py's file. rounds 'b12,6,4,3': search reach in pixels, b = only the end of blue sky, used for direction."""
import sys, time, json, os
from multiprocessing import Pool
import numpy as np, cv2
from scipy.sparse import coo_matrix, csc_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial.transform import Rotation as R
import film, relief, match, sky
from attitude import worlds, felt
match.AZ = .2; H0 = float(os.environ.get('EYE', 1.6))
key, name, attf, startf, out, t0, t1, low = sys.argv[1:9]; ROUNDS = [(a[0] == 'b', float(a.lstrip('b'))) for a in (sys.argv[9] if len(sys.argv) > 9 else 'b30,b20,b12,b8,7,5,4,3,3').split(',')]; NW = int(sys.argv[10]) if len(sys.argv) > 10 else 6
T = np.arange(float(t0), float(t1)); N = len(T); A = np.load(attf); ATT = np.stack([np.interp(T, A['t'], A['x'][:, c]) for c in range(3)], 1); LOW = [tuple(map(float, a.split('-'))) for a in low.split(',') if '-' in a]
lowk = np.array([any(a - .5 <= t <= b + .5 for a, b in LOW) for t in T])


META = json.loads((film.Path(__file__).parent / f'marks_{key}.json').read_text()) if (film.Path(__file__).parent / f'marks_{key}.json').exists() else {}
ROOFS = META.get('roofs', [])  # seconds in which a building stands against the sky: the bare mountain says nothing there
MARKS = json.loads((film.Path(__file__).parent / f'marks_{key}.json').read_text())['marks'] if (film.Path(__file__).parent / f'marks_{key}.json').exists() and not os.environ.get('NOMARKS') else []
NEAR = float(os.environ.get('NEAR', 1))  # how far to trust the map's own crests within 1200 m, against far mountains and marks
SKIP = set(filter(None, os.environ.get('HOLD', '').split(',')))  # marks to leave out of the fit and only report


def bearing(x, base, p, at):
    """Degrees between where a mark is seen and where the map has it, and its distance."""
    d = (turn(x) * base).apply(film.rays(np.array(p, float))); dx, dz = at[0] - x[0], at[1] - x[1]; return (np.degrees(np.arctan2(d[0], -d[2]) - np.arctan2(dx, -dz)) + 180) % 360 - 180, float(np.hypot(dx, dz))


def rise(x, base, p, at, y):
    """Degrees between how high a mark is seen and how high the map has it."""
    d = (turn(x) * base).apply(film.rays(np.array(p, float))); return float(np.degrees(np.arcsin(d[1]) - np.arctan2(y - relief.ground(x[0], x[1]) - x[2], np.hypot(at[0] - x[0], at[1] - x[1]))))


def pull(f, A, T):
    """What the accelerometer says about P[k+1] - 2 P[k] + P[k-1], for steps of 1 s, in the game's axes."""
    t, P = felt(f, A['acc'], A['t'], A['x']); q = lambda u: np.stack([np.interp(u, t, P[:, c]) for c in range(3)], 1); return q(T + 1) - 2 * q(T) + q(T - 1)
    g = worlds(*[np.interp(t, A['t'], A['x'][:, c]) for c in range(3)]).apply(g); g[:, 1] -= 9.81; P = np.cumsum(np.cumsum(g, 0), 0) * (6 / film.FPS)**2; q = lambda u: np.stack([np.interp(u, t, P[:, c]) for c in range(3)], 1); return q(T + 1) - 2 * q(T) + q(T - 1)


def lie(x, z, r=4.):
    """The map's slope (rise per metre east, south) over the patch of snow in front of the board."""
    o = np.array([(a, b) for a in (-r, 0, r) for b in (-r, 0, r)]); h = np.stack([relief.ground(np.asarray(x) + a, np.asarray(z) + b) for a, b in o], -1); return np.stack([(h * o[:, 0]).sum(-1), (h * o[:, 1]).sum(-1)], -1) / (o[:, 0]**2).sum()


def go(): global f; cv2.setNumThreads(1); f = film.Film(key, name)
def pose(x): return np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]])
def turn(x): return film.world(x[3]) * R.from_rotvec([np.radians(x[4]), np.radians(x[5]), 0])


def picture(k):
    p = film.WORK / f'cache/{key}_{T[k]:.2f}.png'; b = film.WORK / f'cache/{key}_{T[k]:.2f}b.npy'
    if not (p.exists() and b.exists()): p.parent.mkdir(exist_ok=True); im = next(f.frames(T[k], 1))[1]; cv2.imwrite(str(p), cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)); np.save(b, (sky.cloudy if f.sky == 'cloud' else sky.border)(im))
    return cv2.imread(str(p), 0), np.load(b)


def snap(g, q, P, reach, only=False):
    o, w = match.edges(g, P, reach, soft=1.3); blue = np.zeros(len(o), bool)
    if only: w = w * 0
    if len(q) > 40:
        c = np.clip(np.searchsorted(q[:, 0], P['p'][:, 0]), 1, len(q) - 1); c -= abs(q[c - 1, 0] - P['p'][:, 0]) < abs(q[c, 0] - P['p'][:, 0]); hit = P['sky'] & (abs(q[c, 0] - P['p'][:, 0]) < 3); d = (q[c, 1] - P['p'][:, 1]) * P['n'][:, 1]
        good = hit & (abs(d) < (reach * 2 if only else reach * 2 + 4)); o = np.where(good, d, o); w = np.where(good, 2.5, np.where(hit, 0, w)); blue = good
    return o, w, blue


def frame(a):
    k, x, (only, reach), last = a; i = int(round(T[k] * film.FPS / 2)) * 2; g, q = picture(k); base = f.picture(i); P = match.predict(pose(x), turn(x) * base, 64)
    if len(P['p']) < 40: return k, None
    o, w, blue = snap(g, q, P, reach, only); ok = w > 0
    if ok.sum() < 40: return k, None
    far = (P['sky'] | (P['dist'] > 1200)); X, p0, nn = P['X'][ok], P['p'][ok], P['n'][ok]; w = w[ok] * np.where(P['sky'][ok], 1.6, 1.) * np.where(P['dist'][ok] > 300, 1.2, .4) * np.where(P['dist'][ok] < 1200, NEAR, 1.); o = o[ok]; bl = blue[ok]
    def pr(v): return (np.nan_to_num(film.pixels((turn(v) * base).inv().apply(X - pose(v))), nan=-99) * nn).sum(1)
    q0 = pr(x); r = q0 - (p0 * nn).sum(1) - o; J = np.stack([(pr(x + d) - q0) / d.sum() for d in np.diag([.2, .2, .05, .05, .05, .05])], 1); c = max(reach * .25, .9); u = w / (1 + (r / c)**2); nb, no = bl.sum(), (~bl).sum(); u = np.where(bl, u * 200 / max(nb, 150), u * 120 / max(no, 150)); J = J * ([0, 0, 0, 1, 1, 1] if only else [.3, .3, .3, 1, 1, 1])  # the map's own errors stay the same from second to second: outlines say much about direction, little about place
    m = lambda s: (float(np.median(abs(r[s]))), float((abs(r[s]) < 2).mean())) if s.sum() > 15 else (np.nan, np.nan); fr = far[ok]; ch = [np.nan, np.nan]
    if last and far.sum() > 40:
        z = []
        for dy, da in ((3.5, 1.), (-3.5, -1.), (5.5, -1.5), (-5.5, 1.5)):
            v = x.copy(); v[3] += dy; v[4] += da; Q = {n: P[n][far] for n in ('p', 'n', 'sky', 'dist', 'X')}; Q['p'] = film.pixels((turn(v) * base).inv().apply(Q['X'] - pose(x))); s = np.isfinite(Q['p']).all(1); s[s] = (abs(Q['p'][s] - [640, 360]) < [630, 350]).all(1); Q = {n: Q[n][s] for n in Q}
            if s.sum() > 30: oo, ww, _ = snap(g, q, Q, reach); e = abs(oo[ww > 0]); z.append((np.median(e), (e < 2).mean()))
        if z: ch = np.mean(z, 0)
    return k, (J.T * u @ J, J.T * u @ r, [*m(fr), int(ok.sum()), m(~fr & (P['dist'][ok] < 300))[0], *ch, float(np.median(abs(r[bl]))) if bl.sum() > 30 else np.nan, float(np.median(r[bl])) if bl.sum() > 30 else np.nan])


def main():
    film_ = film.Film(key, name); AC = META.get('accelerometer', 0); own = film.WORK / f'{key}drift.npz'; F = np.load(own if AC and own.exists() else film.WORK / f'{key}flow.npz'); ft, v, good = F['t'], F['v'].copy(), F['good'] & np.isfinite(F['v']).all(1)
    for c in range(3): v[:, c] = np.interp(ft, ft[good], v[good, c])
    for a, b in LOW: v[(ft > a) & (ft < b)] *= .5  # flow.py assumes a standing eye; here it is about half as high
    bad = 1 - np.array([good[(ft >= a) & (ft < a + 1)].mean() if ((ft >= a) & (ft < a + 1)).any() else 0 for a in T]); S = np.load(startf); x = np.c_[[np.interp(T, S['t'], S['x'][:, c]) for c in (0, 1)]].T; x = np.c_[x, np.full(N, H0), ATT]; scale = .97; blind = (bad > .6) if AC else np.zeros(N, bool); tt = np.r_[ft, ft[-1] + .1001]
    def moved(at):
        w = worlds(*[np.interp(ft, T, at[:, c]) for c in range(3)]).apply(v); P = np.r_[[[0, 0, 0]], np.cumsum(w, 0) * .1001]; return np.stack([np.diff(np.interp(T, tt, P[:, c])) for c in range(3)], 1)
    # the snow's own tilt as the film shows it (flow.py), one normal a second, record's axes
    qn, sn = F['r'], F['good'] & (F['r'][:, 7] > .6); nn = np.c_[qn[:, 2], qn[:, 3], -np.ones(len(qn))]; nn /= np.linalg.norm(nn, axis=1)[:, None]; NN = np.array([np.median(nn[sn & (abs(ft - t) < 1)], 0) if (sn & (abs(ft - t) < 1)).sum() > 5 and not lowk[k] else [np.nan] * 3 for k, t in enumerate(T)]); SL = float(os.environ.get('SLOPE', 4.))  # degrees; used only in the seconds listed under slope_seconds in the marks file: elsewhere it pulled the path off crests that fit to 5 cm
    for k, t in enumerate(T):
        if not any(a <= t <= b for a, b in META.get('slope_seconds', [])): NN[k] = np.nan
    idx = lambda k, c: k * 6 + c; t_ = time.time(); free = [m for m in MARKS if 'free' in m]; M_ = N * 6 + 2 * len(free); FREE_ = np.zeros((len(free), 2)); place = lambda mk: np.array(mk['at'], float) + (FREE_[free.index(mk)] if 'free' in mk else 0)
    with Pool(NW, go) as pool:
        for n, (only, reach) in enumerate(ROUNDS):
            last = n == len(ROUNDS) - 1; res = pool.map(frame, [(k, x[k], (only, reach), last) for k in range(N) if not lowk[k]], chunksize=4); I, J, V = [], [], []; g = np.zeros(M_); q = np.full((N, 8), np.nan); ii, jj = np.meshgrid(range(6), range(6), indexing='ij')
            for k, r in res:
                if r is None: continue
                B, b, q[k] = r; s = .02 if any(a_ <= T[k] <= b_ for a_, b_ in ROOFS) else .6; I += list(k * 6 + ii.ravel()); J += list(k * 6 + jj.ravel()); V += list((B * s).ravel()); g[k * 6:k * 6 + 6] += b * s
            if AC: PULL = pull(film_, dict(acc=A['acc'], t=T, x=x[:, 3:]), T)  # turned with the tilts of this round: 4 degrees of tilt are .7 m/s^2 sideways
            rows = []; add = lambda cs, r, sig, rob=0: rows.append((cs, r, (1 / sig) / (np.sqrt(1 + (r / sig / rob)**2) if rob else 1))); d = moved(x[:, 3:]); L = np.hypot(d[:, 0], d[:, 2]); m = np.diff(x[:, :2], axis=0)
            s_ = ~blind[:-1]
            if not only: scale = float(((m * d[:, [0, 2]])[s_].sum() + .97 * 4 * N) / ((d[:, [0, 2]]**2)[s_].sum() + 4 * N))
            for k in range(N - 1):
                weak = any(p_ <= T[k] <= q_ for p_, q_ in META.get('weak_motion', []))  # seconds in which the picture hardly shows the motion (smooth snow in shade): let the gap spread evenly instead of jumping
                sg = (.04 + .025 * L[k]) * (1 + 6 * bad[k]) * (12 if weak else 1) * (3 if lowk[k] or lowk[k + 1] else 1)
                if not blind[k]:
                    for c, a in ((0, 0), (1, 2)): add({idx(k + 1, c): 1, idx(k, c): -1}, x[k + 1, c] - x[k, c] - scale * d[k, a], sg, 3)
                still = any(p_ <= T[k] and T[k + 1] <= q_ for p_, q_ in META.get('stand', []))
                if still:
                    for c in (0, 1): add({idx(k + 1, c): 1, idx(k, c): -1}, x[k + 1, c] - x[k, c], .12, 3)
                if AC and k and not still:
                    for c, a in ((0, 0), (1, 2)): add({idx(k + 1, c): 1, idx(k, c): -2, idx(k - 1, c): 1}, x[k + 1, c] - 2 * x[k, c] + x[k - 1, c] - PULL[k, a], AC, 3)
                add({idx(k + 1, 2): 1, idx(k, 2): -1}, x[k + 1, 2] - x[k, 2], .5 if lowk[k] or lowk[k + 1] else .06)
            for k in range(N):
                add({idx(k, 2): 1}, x[k, 2] - (.75 if lowk[k] else H0), .4 if lowk[k] else .12)  # standing height is measured: motion scale x 1.65 m
                for c, sig in ((3, 1.), (4, 1.3), (5, 1.3)): add({idx(k, c): 1}, x[k, c] - ATT[k, c - 3], sig, 1.5 if AC and c > 3 else 0)
            for k in range(1, N - 1):  # accelerometer films: the camera's own sense of level can jump (r3: 5 degrees within 2 s at 251 s), so a jump may stand out
                for c, sig in ((3, .03), (4, .3), (5, .3)): e = x[:, c] - ATT[:, c - 3]; add({idx(k - 1, c): 1, idx(k, c): -2, idx(k + 1, c): 1}, e[k - 1] - 2 * e[k] + e[k + 1], sig, 2 if AC and c > 3 else 0)
            if SL and not only:
                w_ = worlds(x[:, 3], x[:, 4], x[:, 5]).apply(np.nan_to_num(NN, nan=-1.)); seen = np.stack([-w_[:, 0] / w_[:, 1], -w_[:, 2] / w_[:, 1]], 1); here = lie(x[:, 0], x[:, 1]); gx, gz = (lie(x[:, 0] + 1, x[:, 1]) - lie(x[:, 0] - 1, x[:, 1])) / 2, (lie(x[:, 0], x[:, 1] + 1) - lie(x[:, 0], x[:, 1] - 1)) / 2
                for k in np.flatnonzero(np.isfinite(NN[:, 0])):
                    for c in (0, 1): add({idx(k, 0): gx[k, c], idx(k, 1): gz[k, c]}, here[k, c] - seen[k, c], np.radians(SL) * 1.4, 2)
            for mk in MARKS if n >= int(os.environ.get('MARKS_FROM', 0)) else []:
                if 'free' in mk:
                    for c in (0, 1): add({N * 6 + 2 * free.index(mk) + c: 1}, FREE_[free.index(mk), c], mk['free'])
                if mk['name'] in SKIP: continue
                for t, *p in mk['seen']:
                    k = int(round(t - T[0]))
                    if not 0 <= k < N: continue
                    base = film_.picture(int(round(T[k] * film.FPS / 2)) * 2); at_ = place(mk); r0, dist = bearing(x[k], base, p, at_); J_ = {idx(k, c): (bearing(x[k] + np.eye(6)[c] * .1, base, p, at_)[0] - r0) / .1 for c in range(6)}
                    if 'free' in mk: J_.update({N * 6 + 2 * free.index(mk) + c: (bearing(x[k], base, p, at_ + np.eye(2)[c] * .1)[0] - r0) / .1 for c in (0, 1)})
                    add(J_, r0, np.hypot(.5, np.degrees(mk.get('sure', 3.) / max(dist, 5))) * .5, 4)
                    if 'y' in mk: r1 = rise(x[k], base, p, mk['at'], mk['y']); add({idx(k, c): (rise(x[k] + np.eye(6)[c] * .1, base, p, mk['at'], mk['y']) - r1) / .1 for c in range(6)}, r1, np.hypot(.5, np.degrees(mk.get('sure', 3.) / max(dist, 5))) * .5, 4)
            for cs, r, w in rows:
                for a1, v1 in cs.items():
                    g[a1] += v1 * r * w * w
                    for a2, v2 in cs.items(): I.append(a1); J.append(a2); V.append(v1 * v2 * w * w)
            H = csc_matrix(coo_matrix((V, (I, J)), shape=(M_, M_))); dx = -spsolve(H, g); FREE_ += dx[N * 6:].reshape(-1, 2); dx = dx[:N * 6].reshape(N, 6); dx[:, :2] = np.clip(dx[:, :2], -30 if AC else -8, 30 if AC else 8); dx[:, 2] = np.clip(dx[:, 2], -.5, .5); dx[:, 3:] = np.clip(dx[:, 3:], -1, 1); x = x + dx
            print(f'round {n} {"blue only" if only else "all"} reach {reach:.0f} BLUE px {np.nanmedian(q[:, 6]):.2f} sign {np.nanmedian(q[:, 7]):+.2f} far px {np.nanmedian(q[:, 0]):.2f} within 2px {np.nanmean(q[:, 1]):.2f} near px {np.nanmedian(q[:, 3]) if not only else np.nan:.2f} scale {scale:.3f} step {np.median(np.hypot(*dx[:, :2].T)):.2f} m {np.median(abs(dx[:, 3])):.3f} deg {time.time() - t_:.0f}s', flush=True)
    d = moved(x[:, 3:]); e = np.hypot(*(np.diff(x[:, :2], axis=0) - scale * d[:, [0, 2]]).T); e[blind[:-1]] = np.nan; np.savez(out, t=T, x=x, q=q, scale=scale, motion=np.r_[e, 0], blind=blind, acc=A['acc'] if AC else np.nan, held=np.array(sorted(SKIP), str), drop=np.r_[scale * d[:, 1], 0], att=ATT); print('chance: far px', np.nanmedian(q[:, 4]).round(2), 'within 2px', np.nanmean(q[:, 5]).round(2), '| motion disagreement m per s', np.nanmedian(e).round(3), '| seconds without a sure motion', int(blind.sum()))
    for a in range(0, N, 20): s = slice(a, a + 20); print(int(T[a]), x[a, :2].round(1), 'h', np.median(x[s, 2]).round(2), 'turned off direction solve', np.median(x[s, 3:] - ATT[s], 0).round(2), '| blue', np.nanmedian(q[s, 6]).round(2), 'px', np.nanmedian(q[s, 0]).round(2), 'in2', np.nanmean(q[s, 1]).round(2), 'chance', np.nanmedian(q[s, 4]).round(2), np.nanmean(q[s, 5]).round(2), 'near', np.nanmedian(q[s, 3]).round(2), 'motion', np.nansum(e[s]).round(2))
    for mk in MARKS:
        e = [(int(t), *bearing(x[int(round(t - T[0]))], film_.picture(int(round(t * film.FPS / 2)) * 2), p, place(mk))) for t, *p in mk['seen'] if 0 <= round(t - T[0]) < N]
        if 'free' in mk: print(mk['name'], 'place found', place(mk).round(1), 'moved', FREE_[free.index(mk)].round(1))
        if e: print(mk['name'], '(held out)' if mk['name'] in SKIP else '', 'sideways miss m', [f'{t}: {np.radians(a) * d:+.1f} at {d:.0f}' for t, a, d in e])
        if e and 'y' in mk: print('   height miss m', [f"{int(t)}: {np.radians(rise(x[int(round(t - T[0]))], film_.picture(int(round(t * film.FPS / 2)) * 2), p, mk['at'], mk['y'])) * bearing(x[int(round(t - T[0]))], film_.picture(int(round(t * film.FPS / 2)) * 2), p, mk['at'])[1]:+.1f}" for t, *p in mk['seen'] if 0 <= round(t - T[0]) < N])


if __name__ == '__main__': main()
