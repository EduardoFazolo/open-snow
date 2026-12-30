"""The mountains of a photograph against the height data. Called by skyline.mjs; also useful alone:
python3 tools/check/skyline.py solve <photo.jpg> <out prefix> '{"east":..,"north":..,"up":2,"look":[east,north],"f35":28,"free":30}'
python3 tools/check/skyline.py lay   <photo.jpg> <out prefix>      after the game picture <out prefix>_game.png exists
solve: finds the edge between sky and mountain, then the direction, roll, lens (and place, within `free` metres) whose computed skyline fits it best.
Same surfaces, same joins and same curvature as the game (src/terrain-view.js). Errors are distances from the curve, not only up and down."""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy import ndimage as nd
from scipy.optimize import least_squares
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
BAKED, WIDE = here.MAPS, 2400
smooth = lambda t: (lambda q: q * q * (3 - 2 * q))(np.clip(t, 0, 1))


class Land:  # heights as the game draws them: B-spline values at the grid points, straight lines between
    def __init__(self):
        k = np.array([1, 4, 1], np.float32) / 6
        f = lambda a: nd.convolve1d(nd.convolve1d(a, k, 0, mode="nearest"), k, 1, mode="nearest")
        u = lambda name, unit, low: np.fromfile(BAKED / name, "<u2").reshape(4000, 4000).astype(np.float32) * unit + low
        self.near = f(np.fromfile(BAKED / "height_2m.f32", "<f4").reshape(here.H, here.W))
        self.peak, self.far = f(u("peak_10m.u16", here.WIDE1, here.WIDE0)), f(u("far_25m.u16", here.FAR1, here.FAR0))

    @staticmethod
    def read(a, u, v):
        u, v = np.clip(u - 0.5, 0, a.shape[1] - 1.01), np.clip(v - 0.5, 0, a.shape[0] - 1.01)
        i, j = u.astype(np.int32), v.astype(np.int32)
        s, t, p = (u - i).astype(np.float32), (v - j).astype(np.float32), j * a.shape[1] + i
        a, w = a.ravel(), a.shape[1]
        return (a[p] * (1 - s) + a[p + 1] * s) * (1 - t) + (a[p + w] * (1 - s) + a[p + w + 1] * s) * t

    def __call__(self, x, z):
        k = smooth((np.minimum(np.minimum(x - here.WEST, here.X1 - here.OX - x), np.minimum(z - here.NORTH, here.OY - here.Y0 - z)) - 20) / 580)
        m = 1 - smooth((np.maximum(abs(x), abs(z)) - 18800) / 1000)
        h = np.zeros(x.shape, np.float32)
        for w, a, half, cell in ((m * (1 - k), self.peak, 20000, 10), ((1 - m) * (1 - k), self.far, 50000, 25)):
            q = w > 0
            h[q] += w[q] * self.read(a, (x[q] + half) / cell, (z[q] + half) / cell)
        q = k > 0
        h[q] += k[q] * self.read(self.near, (x[q] - here.WEST) / 2, (z[q] - here.NORTH) / 2)
        return h

    def skyline(self, x, y, z, az, start=25.0, reach=62000.0):  # highest angle in each direction, and how far away it is
        n = int(math.log(reach / start) / 0.0022)
        d = (start * np.exp(np.arange(n) * 0.0022)).astype(np.float32)
        d = np.unique(np.concatenate([np.arange(start, 1500, 4, np.float32), d[d > 1500]]))
        best, at = np.full(az.size, -9.0), np.zeros(az.size)
        for c in range(0, d.size, 160):
            q = d[c:c + 160][None]
            h = self(x + np.sin(az)[:, None] * q, z - np.cos(az)[:, None] * q) - q * q / 14.8e6
            a = (h - y) / q
            j = a.argmax(1)
            v = a[np.arange(az.size), j]
            up = v > best
            best[up], at[up] = v[up], q[0, j[up]]
        q = np.maximum(at, start)[:, None] * (1 + np.linspace(-0.0024, 0.0024, 17, dtype=np.float32)[None])  # crests are sharper than the steps: look again closely
        a = (self(x + np.sin(az)[:, None] * q, z - np.cos(az)[:, None] * q) - q * q / 14.8e6 - y) / q
        j = a.argmax(1)
        return np.maximum(best, a[np.arange(az.size), j]), q[np.arange(az.size), j]


def lambert(lat, lon):
    if here.CRS != 2154:
        from pyproj import Transformer
        return Transformer.from_crs(4326, here.CRS, always_xy=True).transform(lon, lat)
    e, n, c, xs, ys = 0.0818191910428158, 0.7256077650532670, 11754255.4260960, 700000.0, 12655612.0498760
    p, l = math.radians(lat), math.radians(lon)
    iso = math.log(math.tan(math.pi / 4 + p / 2) * ((1 - e * math.sin(p)) / (1 + e * math.sin(p))) ** (e / 2))
    r, g = c * math.exp(-n * iso), n * (l - math.radians(3))
    return xs + r * math.sin(g), ys - r * math.cos(g)


def edge(im, clean=0):  # row of the sky's lower edge in every column, and how clear it is
    a = np.asarray(im.convert("RGB"), np.float32) / 255
    h, w, _ = a.shape
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    yy, xx = yy / h, xx / w - 0.5
    form = lambda q: np.stack([np.ones_like(xx[q]), yy[q], yy[q] ** 2, xx[q], xx[q] ** 2, xx[q] * yy[q]], -1)
    sky, low = np.zeros((h, w), bool), None
    sky[: max(int(h * 0.05), 12)] = True
    for _ in range(9):  # learn the sky's colour from the top, let it grow downwards
        s = np.flatnonzero(sky)[:: max(1, sky.sum() // 40000)]
        c = np.linalg.lstsq(form(np.unravel_index(s, (h, w))), a.reshape(-1, 3)[s], rcond=None)[0]
        miss = a - (form(np.s_[:, :]) @ c)
        chroma = miss - miss.mean(-1, keepdims=True)
        off = np.sqrt((chroma ** 2).sum(-1) * 9 + miss.mean(-1) ** 2)
        noise = max(np.median(off[sky]) * 5, 0.05)
        run = np.cumsum(0.5 - np.clip(off / noise, 0, 1) ** 2, 0)
        low = run.argmax(0) + 1
        new = yy * h < (low[None] - 3)
        if (new ^ sky).mean() < 1e-4:
            break
        sky = new
    g = nd.gaussian_filter(a, (1.2, 0.6, 0)).mean(-1), nd.gaussian_filter(a[..., 2] - a[..., 0], (1.2, 0.6))
    step = sum(abs(np.gradient(q, axis=0)) for q in g)
    row, sure = np.zeros(w), np.zeros(w)
    if abs(low - nd.median_filter(low, 9)).mean() > 3 or not (step[np.clip(low, 1, h - 2), np.arange(w)] > 0.02).mean() > 0.4:
        calm = step[: int(h * 0.3)]  # the sky's own colour runs too steeply: take the first real step from the top instead
        hit = nd.uniform_filter1d(step, 3, axis=1) > max(calm.mean() + 6 * calm.std(), 0.03)
        low = np.where(hit.any(0), hit.argmax(0) + 1, 0)
    for i in range(w):  # sharpen to the strongest step close by
        lo, hi = max(low[i] - 5, 1), min(low[i] + 6, h - 1)
        k = lo + step[lo:hi, i].argmax()
        q = step[k - 1:k + 2, i]
        row[i] = k + (0.5 * (q[0] - q[2]) / max(q[0] - 2 * q[1] + q[2], -1e9) if q[1] > q[0] and q[1] > q[2] else 0) + 0.5
        sure[i] = q.max()
    ok = (low > 8) & (low < h - 8) & (sure > 0.02)
    ok &= abs(row - nd.median_filter(row, 9)) < 6  # cables, masts, birds
    return row, ok


def rays(p, u, v, w, h):  # pixel to direction; p: yaw, pitch, roll, focal in widths, bend of the lens
    x, y = (u - w / 2) / (p[3] * w), (h / 2 - v) / (p[3] * w)
    r = 1 + p[4] * (x * x + y * y)
    x, y = x * r, y * r
    x, y = x * math.cos(p[2]) - y * math.sin(p[2]), x * math.sin(p[2]) + y * math.cos(p[2])
    f, up = math.cos(p[1]) - y * math.sin(p[1]), math.sin(p[1]) + y * math.cos(p[1])
    return p[0] + np.arctan2(x, f), up / np.hypot(x, f)


def solve(photo, out, spec):
    im = ImageOps.exif_transpose(Image.open(photo)).convert("RGB")
    full = im.width
    im = im.resize((WIDE, round(im.height * WIDE / im.width)), Image.LANCZOS)
    w, h = im.size
    row, ok = edge(im)
    for a, b in spec.get("skip", []):
        ok[int(a * w):int(b * w)] = False
    u = np.flatnonzero(ok) + 0.5
    v = row[ok]
    land = Land()
    if "lat" in spec:
        spec["east"], spec["north"] = lambert(spec["lat"], spec["lon"])
    x0, z0 = spec["east"] - here.OX, here.OY - spec["north"]
    look = math.atan2(spec["look"][0] - spec["east"], spec["look"][1] - spec["north"])
    free, up = spec.get("free", 30), spec.get("up", 2)
    f0 = spec["f35"] / 36 if spec["f35"] else 0.8
    pad = math.atan(0.5 / f0) + 0.25
    start = spec.get("start", 25)
    grid = np.arange(look - pad, look + pad, 0.0004)
    cache = {}

    def horizon(x, y, z, fine=False):
        key = (round(x, 2), round(y, 2), round(z, 2), fine)
        if key not in cache:
            g = grid if fine else grid[::3]
            cache[key] = (g, *land.skyline(x, y, z, g, start))
        return cache[key]

    height = lambda x, z: float(land(np.array([x]), np.array([z]))[0])

    def miss(p, place, step=1, fine=False):
        g, e, d = horizon(*place, fine)
        az, el = rays(p, u[::step], v[::step], w, h)
        az = look + (az - look + math.pi) % (2 * math.pi) - math.pi
        r = el - np.interp(az, g, e)
        lean = np.interp(az, g, np.gradient(nd.gaussian_filter1d(e, 2 if fine else 1), g))
        return r / np.sqrt(1 + lean ** 2) * p[3] * w, az, np.interp(az, g, d)

    if spec.get("search"):  # standpoint only roughly known: try many, judged by the mountains beyond 2.5 km
        reach, gap = spec["search"], spec.get("gap", 150)
        spots = [(x0 + a, z0 + b) for a in np.arange(-reach, reach + 1, gap) for b in np.arange(-reach, reach + 1, gap)]
        us, vs, tries = u[::12], v[::12], []
        for x, z in spots:
            t = math.atan2(spec["look"][0] - here.OX - x, z - here.OY + spec["look"][1])
            gg = np.arange(t - pad, t + pad, 0.0015 if f0 < 2 else 0.0006)
            ee, _ = land.skyline(x, height(x, z) + up, z, gg, 2500.0)
            for size in (0.97, 1, 1.03):
                for yaw in np.arange(t - 0.3 / f0, t + 0.3 / f0, 0.004 / f0):
                    az, el = rays([yaw, 0, 0, f0 * size, 0], us, vs, w, h)
                    r = el - np.interp(az, gg, ee)
                    r = r - np.median(r)
                    r -= (us - w / 2) * (r @ (us - w / 2)) / ((us - w / 2) @ (us - w / 2))
                    tries.append((float(np.minimum(abs(r) * f0 * w, 40).mean()), x, z))
        tries.sort()
        print("standpoints, pixels:", [(round(a, 1), round(b), round(c)) for a, b, c in tries[:1] + [q for q in tries if math.hypot(q[1] - tries[0][1], q[2] - tries[0][2]) > 2.5 * gap][:3]], file=sys.stderr)
        _, x0, z0 = tries[0]
        look = math.atan2(spec["look"][0] - here.OX - x0, z0 - here.OY + spec["look"][1])
        grid = np.arange(look - pad, look + pad, 0.0004)
        free = max(free, gap)
    y0 = height(x0, z0) + up
    if ok.sum() < w * 0.15:
        raise SystemExit(f"no clear edge between sky and mountain: {ok.sum()} of {w} columns")
    g, e, _ = horizon(x0, y0, z0)  # rough direction: slide the photo's profile along the whole computed horizon
    best = []
    for size in (0.94, 1, 1.06):
        for yaw in np.arange(look - pad + 0.02, look + pad - 0.02, max(0.0004, 0.5 / f0 / 700)):
            az, el = rays([yaw, 0, 0, f0 * size, 0], u[::6], v[::6], w, h)
            r = el - np.interp(az, g, e)
            r -= np.median(r)
            best.append((np.minimum(abs(r) * f0 * w, 40).mean(), yaw, size, np.median(el - np.interp(az, g, e))))
    best.sort()
    print("rough fits, pixels:", [(round(b[0], 1), round(math.degrees(b[1]) % 360, 1)) for b in best[:1] + [b for b in best if abs(b[1] - best[0][1]) > 0.3 / f0][:1]], file=sys.stderr)
    starts = [np.array([b[1], -b[3], 0, f0 * b[2], 0]) for b in best[:1]]
    p = starts[0]
    look, cache = p[0], {}  # from here on only the piece of horizon in the picture, as fine as its pixels
    half = math.atan(0.5 / p[3]) * 1.12 + 0.01
    grid = np.arange(look - half, look + half, min(0.0004, 1.4 / (p[3] * w)))

    def everything(q, step=4, fine=False):
        c, s = q[:5], (x0 + q[5], y0 + q[7], z0 + q[6])
        s = (s[0], height(s[0], s[2]) + up + q[7], s[2])
        r = miss(c, s, step, fine)[0]
        n = math.sqrt(len(r))
        keep = [q[5] / free * n * 0.25, q[6] / free * n * 0.25, q[7] / spec.get("lift", 2) * n * 0.25, q[4] / 0.03 * n * 0.1, (q[3] / f0 - 1) / 0.04 * n * 0.25, q[2] / 0.04 * n * 0.25]
        return np.concatenate([r, keep])

    steps = np.array([1e-4, 1e-4, 1e-4, 1e-3, 1e-3, 2.0, 2.0, 0.3])

    def slopes(q, step):
        return np.stack([(everything(q + d, step) - everything(q - d, step)) / (2 * d.sum()) for d in np.diag(steps)], -1)

    q = np.array([*p, 0, 0, 0])
    for scale in (8, 2.5, 1.5):  # far-off columns (trees, lifts, cloud) count less and less
        q = least_squares(everything, q, loss="soft_l1", f_scale=scale, x_scale=[0.002, 0.002, 0.002, 0.005, 0.01, 5, 5, 0.5], jac=slopes, max_nfev=14, kwargs=dict(step=4)).x
    place = (x0 + q[5], height(x0 + q[5], z0 + q[6]) + up + q[7], z0 + q[6])
    r, az, d = miss(q[:5], place, 1, True)
    good = abs(r) < 25
    metres = r / (q[3] * w) * d
    # where along the picture it does not fit: 40 pieces, middle value of each
    parts = [(int(a), round(float(np.median(r[m])), 2), round(float(np.median(metres[m])), 1), round(float(np.median(d[m]))), round(float(np.degrees(np.median(az[m])) % 360), 2)) for a in range(0, w, w // 40) if (m := (u >= a) & (u < a + w // 40)).sum() > 15]
    g, e, dist = horizon(*place, True)
    line = np.full(w, np.nan)  # the computed skyline drawn back into the photo
    vv = np.arange(0, h, 1.0)
    for i in range(0, w, 2):
        a, el = rays(q[:5], np.full(vv.size, i + 0.5), vv, w, h)
        s = el - np.interp(look + (a - look + math.pi) % (2 * math.pi) - math.pi, g, e)
        k = np.flatnonzero((s[:-1] > 0) & (s[1:] <= 0))
        if k.size:
            line[i:i + 2] = vv[k[0]] + s[k[0]] / (s[k[0]] - s[k[0] + 1])
    res = dict(photo=str(photo), size=[w, h], original_width=full, camera=dict(x=place[0], y=place[1], z=place[2], heading=math.degrees(q[0]) % 360, pitch=math.degrees(q[1]), roll=math.degrees(q[2]), fov=2 * math.degrees(math.atan(h / w / 2 / q[3])), f35=36 * q[3], bend=q[4]),
               moved=[round(float(t), 1) for t in q[5:]], columns=int(ok.sum()), outside=round(float(1 - good.mean()), 3),
               pixels=dict(middle=round(float(np.median(r)), 2), typical=round(float(np.median(abs(r))), 2), p90=round(float(np.percentile(abs(r[good]), 90)), 2)),
               metres=dict(typical=round(float(np.median(abs(metres))), 1), p90=round(float(np.percentile(abs(metres[good]), 90)), 1)), parts=parts)
    Path(out + ".json").write_text(json.dumps(res, indent=1))
    np.savez(out + ".npz", row=row, ok=ok, line=line)
    im.save(out + "_photo.jpg", quality=92)
    print(json.dumps({k: res[k] for k in ("camera", "moved", "columns", "outside", "pixels", "metres")}))


def lay(photo, out):
    res, k = json.loads(Path(out + ".json").read_text()), np.load(out + ".npz")
    im = Image.open(out + "_photo.jpg").convert("RGB")
    w, h = im.size
    q = res["camera"]
    pen, game = ImageDraw.Draw(im), None

    def draw(d, y, colour, width=2):
        last = None
        for i in range(0, w, 2):
            at = None if not np.isfinite(y[i]) else (i, y[i])
            if at and last and abs(at[1] - last[1]) < 60:
                d.line([last, at], fill=colour, width=width)
            last = at
    line = k["line"]
    seen = np.where(k["ok"], k["row"], np.nan)
    if Path(out + "_game.png").exists():
        g = Image.open(out + "_game.png").convert("RGB").resize((w, h), Image.LANCZOS)
        row, ok = edge(g)
        # the game's lens is perfectly straight; put its edge through the photo's lens before comparing
        f, m = q["f35"] / 36, np.where(ok, row, np.nan)
        x, y = (np.arange(w) + 0.5 - w / 2) / (f * w), (h / 2 - m) / (f * w)
        r2 = x * x + y * y
        s = 1 - q["bend"] * r2 + 3 * q["bend"] ** 2 * r2 ** 2
        game = np.interp(np.arange(w) + 0.5, (x * s * f * w + w / 2)[ok], (h / 2 - y * s * f * w)[ok], left=np.nan, right=np.nan) if ok.sum() > 100 else None
        if game is not None:
            game[~ok] = np.nan
            both = np.isfinite(game) & np.isfinite(line)
            slope = np.gradient(nd.gaussian_filter1d(np.where(np.isfinite(line), line, 0), 2))
            e = (game - line)[both] / np.sqrt(1 + slope[both] ** 2)
            f_ = lambda a: dict(middle=round(float(np.median(a)), 2), typical=round(float(np.median(abs(a))), 2), p90=round(float(np.percentile(abs(a), 90)), 2))
            res["game_against_heights_pixels"] = f_(e)
            t = np.isfinite(game) & np.isfinite(seen)
            res["game_against_photo_pixels"] = f_((game - seen)[t] / np.sqrt(1 + slope[t] ** 2))
            draw(pen, game, (0, 230, 255))
    draw(pen, line, (255, 225, 0))
    draw(pen, seen, (255, 40, 40))
    pen.rectangle([0, 0, 760, 26], fill=(0, 0, 0))
    pen.text((8, 7), f"red: photo   yellow: height data   blue: game     error {res['pixels']['typical']} px = {res['metres']['typical']} m typical   (picture {w} px wide)", fill=(255, 255, 255))
    im.save(out + "_lines.jpg", quality=92)
    Path(out + ".json").write_text(json.dumps(res, indent=1))
    print(json.dumps({k: res.get(k) for k in ("pixels", "metres", "game_against_heights_pixels", "game_against_photo_pixels")}))


if sys.argv[1] == "solve":
    solve(sys.argv[2], sys.argv[3], json.loads(sys.argv[4]))
else:
    lay(sys.argv[2], sys.argv[3])
