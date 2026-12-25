# How far the camera's direction in a ride is off, read from the far ridges: the small turn that lays the game's mountains on the film's.
#   python3 -I tools/replay/ridge.py read  <film.MP4> <folder of ridge.mjs> <lens F,k1,k2,cx,cy> <out.json>
#   FIRN_WORK=... python3 tools/replay/ridge.py record <key> <film name> <ride.json: {"times": [...], "q": [...]}> <record.npz>
#   python3 -I tools/replay/ridge.py curve <out.json> <ride.json> <record.npz> <turns.json> [first second] [last second]
# read: only the direction of edges counts, not which side is brighter, so light and haze do not matter. One degree is about 9 pixels.
# curve: compass and two tilts of the camera's own record drift slowly, so a slow curve through the readings replaces what the solve had there;
#        the gyroscope carries everything quicker. Prints the error in the middle of gaps of 1, 3 and 5 s. turns.json: degrees to turn the ride in the world, per second.
import sys, json, glob, os, subprocess
import numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor

W, H, S, T = 1280, 720, 60, 80  # picture, search range and tile width in pixels


def grab(film, t):
    r = subprocess.run(['nice', 'ffmpeg', '-v', 'error', '-threads', '2', *(['-hwaccel', 'videotoolbox'] if sys.platform == 'darwin' else []),
                        '-ss', str(t), '-i', film, '-frames:v', '1', '-vf', 'scale=1280:720', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(r, np.uint8).reshape(H, W, 3) if len(r) == W * H * 3 else None


def edges(im):
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_RGB2GRAY), (0, 0), 1.5)
    g = cv2.createCLAHE(3, (8, 8)).apply(g).astype(np.float32)
    x, y = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    n = np.hypot(x, y)
    k = 1 / (n * (n + 30) + 1e-6)
    return np.dstack([(x * x - y * y) * k, 2 * x * y * k]).astype(np.float32)  # twice the angle: light above dark is the same as dark above light


def lens(F, k1, k2, cx, cy):
    r = np.linspace(0, 1.7, 4000)
    a = r * (1 + k1 * r**2 + k2 * r**4)
    n = np.argmax(np.diff(a) <= 0) or len(a)
    r, a = r[:n], a[:n]

    def ray(x, y):
        u, v = (x - cx) / F, -(y - cy) / F
        h = np.hypot(u, v)
        an = np.interp(h, r, a)
        s = np.sin(an) / np.maximum(h, 1e-9)
        return np.stack([u * s, v * s, -np.cos(an)], -1)

    def pix(d):
        h = np.hypot(d[..., 0], d[..., 1])
        k = np.interp(np.arctan2(h, -d[..., 2]), a, r) * F / np.maximum(h, 1e-9)
        return np.stack([cx + d[..., 0] * k, cy - d[..., 1] * k], -1)

    return ray, pix


def read(film, folder, L, out):
    ray, pix = lens(*map(float, L.split(',')))
    far = json.load(open(folder + '/far.json'))
    yaw, pitch, roll = [np.radians(np.arange(-a, a + 1e-6, s)) for a, s in ((4, 0.1), (4, 0.1), (2.4, 0.3))]
    G = np.stack(np.meshgrid(yaw, pitch, roll, indexing='ij'), -1).reshape(-1, 3)

    def one(t):
        im = grab(film, t)
        p = f'{folder}/{t}.jpg'
        if im is None or not os.path.exists(p):
            return None
        game = cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB)
        free = np.array([int(c) for c in far[t]], np.uint8).reshape(45, 80)
        # directions far up are sky; what is left is far ground and the sky just over it
        yy, xx = np.mgrid[0:45, 0:80] * 16.0 + 8
        free = cv2.erode(cv2.resize(free, (W, H), interpolation=cv2.INTER_NEAREST), np.ones((9, 9), np.uint8))
        A = cv2.copyMakeBorder(edges(im), S, S, S, S, cv2.BORDER_CONSTANT)
        B = edges(game)
        # the game's sky is flat enough: its edges end at the ridge, so cells without any are not used
        rows, maps = [], []
        for x0 in range(0, W, T):
            m = free[:, x0:x0 + T]
            strong = (np.hypot(*np.moveaxis(B[:, x0:x0 + T], 2, 0)) > 0.45) & (m > 0)
            if strong.sum() < 250:
                continue
            ys = np.nonzero(strong.any(1))[0]
            y0, y1 = max(ys[0] - 2, 0), min(ys[-1] + 3, H)
            tpl = B[y0:y1, x0:x0 + T] * strong[y0:y1, :, None]
            c = cv2.matchTemplate(A[y0:y1 + 2 * S, x0:x0 + T + 2 * S], tpl, cv2.TM_CCORR)
            c = (c - np.median(c)) / np.sqrt((tpl**2).sum())
            rows.append((x0 + T / 2, float(np.average(np.arange(y0, y1), weights=strong[y0:y1].sum(1)))))
            maps.append(cv2.GaussianBlur(c, (0, 0), 1.2))
        if len(rows) < 3:
            return dict(t=float(t), ok=0)
        c = np.array(rows)
        d = ray(c[:, 0], c[:, 1])
        score = np.zeros(len(G))
        for i in range(len(rows)):
            # turning the camera by w moves a far point by -w x d in its picture
            q = pix(d[i] - np.cross(np.stack([G[:, 1], G[:, 0], G[:, 2]], -1), d[i])) - c[i]
            u, v = np.rint(q[:, 0]).astype(int) + S, np.rint(q[:, 1]).astype(int) + S
            good = (u >= 0) & (v >= 0) & (u <= 2 * S) & (v <= 2 * S)
            score[good] += maps[i][v[good], u[good]]
        k = int(score.argmax())
        other = np.abs(G - G[k])
        next_ = score[(other[:, 0] > 0.012) | (other[:, 1] > 0.012)].max()
        b = G[k]
        return dict(t=float(t), ok=1, turn=[float(b[1]), float(b[0]), float(b[2])], score=float(score[k]), next=float(next_), tiles=len(rows))

    with ThreadPoolExecutor(3) as ex:
        R = [r for r in ex.map(one, sorted(far, key=float)) if r]
    json.dump(R, open(out, 'w'))
    for r in R:
        if r['ok']:
            print(f"{r['t']:6.0f} up {np.degrees(r['turn'][0]):5.1f} left {np.degrees(r['turn'][1]):5.1f} roll {np.degrees(r['turn'][2]):5.1f}  sure {r['score'] / r['next']:.2f} tiles {r['tiles']}")


def record(key, name, ride, out):
    """What the solve adds to the camera's own record: a turn in the world, 10 times a second. Needs the film's record, see film.py."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import film
    from scipy.spatial.transform import Rotation as R
    f, d = film.Film(key, name), json.load(open(ride))
    t = np.array(d['times'])
    W = R.from_quat(np.array(d['q']).reshape(-1, 4)) * R.from_rotvec([np.pi, 0, 0]) * f.picture(t * film.FPS).inv()
    np.savez(out, t=t, W=W.as_quat())


def curve(readings, ride, rec, out, first='0', last='1e9', pull='0.02'):
    from scipy.linalg import solveh_banded
    from scipy.sparse import csr_matrix, diags
    from scipy.spatial.transform import Rotation as R
    first, last, pull = float(first), float(last), float(pull)
    d, z = json.load(open(ride)), np.load(rec)
    q = dict(zip([round(v, 1) for v in d['times']], np.array(d['q']).reshape(-1, 4)))
    A = [r for r in json.load(open(readings)) if r['ok'] and r['score'] / r['next'] > 1.12 and first <= r['t'] <= last]
    t = np.array([r['t'] for r in A])
    sure = np.array([r['score'] / r['next'] for r in A])
    E = R.from_rotvec([R.from_quat(q[round(r['t'], 1)]).apply(r['turn']) for r in A])
    # a very slow middle line through the solve; everything is measured from it
    knots = np.arange(max(np.floor(z['t'][0]), first - 20), min(z['t'][-1], last + 20) + 1e-6, 1.0)
    W = lambda u: R.from_quat(z['W'][np.clip(np.searchsorted(z['t'], np.asarray(u) - 0.01), 0, len(z['t']) - 1)])
    wide = np.arange(knots[0], knots[-1] + 1e-6, 20.0)
    from scipy.spatial.transform import Slerp
    key = [W(np.clip(np.arange(w - 15, w + 16), knots[0], knots[-1])).mean() for w in wide]
    if wide[-1] < knots[-1]:
        wide, key = np.append(wide, knots[-1]), key + [W(knots[-15:]).mean()]
    mid = Slerp(wide, R.concatenate(key))
    n = len(knots)
    bases = {'record': (np.degrees((E * W(t) * mid(t).inv()).as_rotvec()), np.degrees((W(knots) * mid(knots).inv()).as_rotvec())),
             'solve': (np.degrees(E.as_rotvec()), np.zeros((n, 3)))}
    D, L = diags([1.0, -2.0, 1.0], [0, 1, 2], (n - 2, n)), diags([-1.0, 1.0], [0, 1], (n - 1, n))
    say = np.clip((sure - 1.1) / 0.3, 0.1, 1)
    # a reading nobody next to it (3 s) agrees with is a slip, one of a row is the truth, however quick it changes
    e = np.degrees(E.as_rotvec())
    far = np.linalg.norm(e[:, None] - e[None], axis=2)
    gap_ = np.abs(t[:, None] - t[None])
    alone = np.where((gap_ > 0) & (gap_ < 3.5), far - 0.7 * gap_, np.inf).min(1) > 0.3
    say[alone] = 0.02

    def fit(k, stiff, base):
        y, old = bases[base]
        i = np.clip((t[k] - knots[0]).astype(int), 0, n - 2)
        f = t[k] - knots[0] - i
        A = csr_matrix((np.r_[1 - f, f], (np.r_[np.arange(len(i)), np.arange(len(i))], np.r_[i, i + 1])), (len(i), n))
        S_ = stiff * D.T @ D + 0.05 * L.T @ L
        w = say[k].copy()
        o = np.where((knots < first) | (knots > last), 5.0, pull)  # outside the stretch the solve is kept, inside it has a small say
        h = o.copy()
        for _ in range(15):
            M = (A.T @ A.multiply(w[:, None]) + diags(h) + S_).todia()
            x = solveh_banded(np.stack([np.r_[M.diagonal(c), np.zeros(c)] for c in range(3)]), A.T @ (y[k] * w[:, None]) + old * h[:, None], lower=True)
            w = say[k] / (1 + (np.linalg.norm(A @ x - y[k], axis=1) / 1.0) ** 2) ** 2
            h = o / (1 + (np.linalg.norm(x - old, axis=1) / 0.35) ** 2) ** 2
            h[(knots < first) | (knots > last)] = 5.0
        return x

    at = lambda x, u: np.stack([np.interp(u, knots, x[:, c]) for c in range(3)], 1)
    clear = (sure > 1.25) & ~alone
    print(f'{alone.sum()} of {len(t)} readings stand alone and hardly count')
    b = np.linalg.norm(bases['solve'][0], axis=1)
    show = lambda n_, v: print(f'{n_}: median {np.median(v):.2f}, 90 of 100 within {np.percentile(v, 90):.2f}, over 1 degree {100 * np.mean(v > 1):.0f} of 100')

    def without(gap, stiff, base):
        # the middle of a gap of so many seconds, everything else known
        e = np.zeros(len(t))
        for c in range(gap):
            m = np.round(t).astype(int) % (3 * gap)
            for o_ in range(3):
                lost = (m - c - gap * o_) % (3 * gap) < gap
                middle = (m - c - gap * o_) % (3 * gap) == gap // 2
                if not middle.any():
                    continue
                x = fit(~lost, stiff, base)
                e[middle] = np.linalg.norm(at(x, t[middle]) - bases[base][0][middle], axis=1)
        return e

    show(f'before, {clear.sum()} clear readings', b[clear])
    best = None
    for base in bases:
        for stiff in (0.02, 0.1, 0.5, 2):
            v = without(1, stiff, base)[clear]
            c = v.clip(0, 2).mean()
            print(f'{base} stiff {stiff}: one second left out, median {np.median(v):.2f}, 90 of 100 within {np.percentile(v, 90):.2f}')
            if best is None or c < best[0]:
                best = (c, stiff, base)
    _, stiff, base = best
    print('taken:', base, stiff)
    for gap in (1, 3, 5):
        e = without(gap, stiff, base)
        show(f'left out, middle of {gap} s', e[clear])
        if gap == 1:
            mid_gap = e
    x = fit(np.ones(len(t), bool), stiff, base)
    turn = x if base == 'solve' else (R.from_rotvec(np.radians(x)) * mid(knots) * W(knots).inv()).as_rotvec(degrees=True)
    e = mid_gap
    json.dump({f'{k:g}': [round(float(v), 3) for v in r] for k, r in zip(knots, turn)}, open(out, 'w'))
    for a in range(int(t[0]) // 20 * 20, int(t[-1]) + 1, 20):
        m = (t >= a) & (t < a + 20) & clear
        if m.any():
            print(f'{a:5}: before {np.median(b[m]):.2f} worst {b[m].max():.2f} | left out {np.median(e[m]):.2f} worst {e[m].max():.2f} ({m.sum()})')


globals()[sys.argv[1]](*sys.argv[2:])
