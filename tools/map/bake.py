# bake.py <mountain> [folder] [part]: the tiles of the fast map (site/map/) out of the game's own maps and the pictures of paint.mjs.
#
#   python3 tools/map/plan.py  <mountain> <folder>              which squares are to be painted
#   node    tools/map/paint.mjs <port> <mountain> <folder>      the game paints them (some 10 minutes)
#   python3 tools/map/bake.py  <mountain> <folder>              a minute or two; writes public/maps/<mountain>/. HELPERS=8 before it: so many tiles at a time (4), the same bytes out
#   python3 tools/map/bake.py  <mountain>                       after a change of the heights or the far land: all anew but the painted pictures, which are taken from the tiles that lie there
#
#   python3 tools/map/bake.py  <mountain> <folder> part     after a small change: only the squares that lie in the folder are taken anew, and all trees and houses. Plan, then paint them by name:
#                                                               node tools/map/paint.mjs <port> <mountain> <folder> i_28_26,i_28_27
#
# A tile is one file: five numbers, the heights, a picture. The heights say only what the next coarser tile did not know: the page takes that tile, makes it twice as fine with a smooth
# curve and adds the rest, in steps a 12th of a cell high. The picture is what lies on the ground as it looks in even light; snow is pure white in it and costs nothing.
# Behind the picture, in tiles of level 7: the trees and houses that stand there (near.py). The pictures of level 8 show the ground without them, all coarser ones have them painted on it.
# Where woods or houses stand and no level 8 is, the tile of level 7 brings that bare ground along as a second picture: the page lays it under them when it comes near.
import json, os, pathlib, shutil, struct, sys, zlib
from concurrent.futures import Future, ThreadPoolExecutor
from io import BytesIO
from itertools import chain
from threading import Lock
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from lib import FINEST, H, Land, M, N, ROOT, span, tiles
from near import near

QUALITY = 60
GAMMA = 2.2
LIGHT = (np.arange(256, dtype="f4") / 255) ** GAMMA  # of every byte of a picture
HELPERS = int(os.environ.get("HELPERS", 4))  # threads, not processes: they share the maps in memory, and the long sums (scipy, zlib, WebP) let the others run
SEA = (0.05, 0.085, 0.12)  # as in src/terrain-view.js


def step(level):
    """How exactly heights are told: a 12th of a cell, never finer than 10 cm."""
    return max(span(level) / H / 12, 0.1)


# --- heights ---------------------------------------------------------------------------------------------------------------------------------
# The curve between four heights (Catmull-Rom), as the page does it: points of the finer tile lie on a height or half way between two.
def finer(coarse, qx, qy):
    """What the page expects of the quarter (qx, qy) of a tile, before it knows better: the same land twice as fine, with M more all round."""
    ox, oy = qx * H // 2, qy * H // 2
    a = coarse[oy : oy + H // 2 + 2 * M + 1, ox : ox + H // 2 + 2 * M + 1].astype("f8")

    def twice(a):  # along the first direction: from -M/2 .. H/2 + M/2 of the coarse to -M .. H + M of the fine
        out = np.empty((H + 2 * M + 1, a.shape[1]))
        k = M // 2
        out[::2] = a[k : k + H // 2 + M + 1]
        out[1::2] = (9 * (a[k : k + H // 2 + M] + a[k + 1 : k + H // 2 + M + 1]) - a[k - 1 : k + H // 2 + M - 1] - a[k + 2 : k + H // 2 + M + 2]) / 16
        return out

    return twice(twice(a).T).T


def squeeze(rest):
    """Whole numbers, most of them small, as bytes: one a number, and 128 for a large one whose true value stands behind all the others."""
    flat = rest.ravel()
    large = np.abs(flat) > 127
    small = np.where(large, -128, flat).astype("i1").tobytes()
    c = zlib.compressobj(9, zlib.DEFLATED, -15, 9)
    return c.compress(small + flat[large].astype("<i2").tobytes()) + c.flush(), int(large.sum())


def heights(land, have):
    out, whole = {}, {}
    for level in range(FINEST + 1):
        cell, q = span(level) / H, step(level)

        def tile(at):
            x, y = at
            xs = -ROOT / 2 + x * span(level) + (np.arange(-M, H + M + 1)) * cell
            zs = -ROOT / 2 + y * span(level) + (np.arange(-M, H + M + 1)) * cell
            true = land.height(xs, zs, cell)
            guess = finer(whole[(x >> 1, y >> 1)], x & 1, y & 1) if level else np.zeros_like(true)
            r = (true - guess) / q
            rest = np.sign(r) * np.floor(np.abs(r) + 0.42)  # a little lazier than rounding: calm snow stays calm
            told = (guess + rest * q).astype("f4")
            data, large = squeeze(rest.astype(int))
            inner = told[M:-M, M:-M]
            return told, (data, large, q, float(inner.min()), float(inner.max()))

        now = {}
        with ThreadPoolExecutor(HELPERS) as ex:
            for (x, y), (told, packed) in zip(sorted(have[level]), ex.map(tile, sorted(have[level]))):
                now[x, y], out[level, x, y] = told, packed
        whole = now
        print("heights", level, len(now), sum(len(v[0]) for k, v in out.items() if k[0] == level) // max(len(now), 1), "bytes a tile", flush=True)
    return out


# --- colours ---------------------------------------------------------------------------------------------------------------------------------
class Paint:
    """The painted squares of one size, seen exactly from above."""

    def __init__(self, land, work, letter, plan):
        self.land, self.work = land, work
        self.squares = {tuple(map(int, s["name"].split("_")[1:])): s for s in plan if s["name"][0] == letter}
        self.size = next(iter(self.squares.values()))["size"]
        self.kept, self.lock = {}, Lock()

    def square(self, key):
        with self.lock:  # whoever comes first reads it, the others wait for that one
            first = key not in self.kept
            if first:
                if len(self.kept) > max(6, HELPERS):
                    self.kept.pop(next(iter(self.kept)))
                self.kept[key] = Future()
            one = self.kept[key]
        if first:
            try:
                one.set_result(self.read(self.squares[key]))
            except BaseException as e:
                one.set_exception(e)
        return one.result()

    def read(self, s):
        a, b = [LIGHT[np.asarray(Image.open(self.work / f"{s['name']}_{k}.png").convert("RGB"))] for k in "ab"]
        snow = np.clip(a - b, 0, None) @ np.array([0.3, 0.5, 0.2], "f4")
        free = snow[np.maximum(np.maximum(b[..., 0], b[..., 1]), b[..., 2]) < 0.004]
        full = np.percentile(free, 80) if len(free) > 5000 else 0.255
        snow = np.clip((snow / full - 0.04) / 0.6, 0, 1)
        other = b * 2.2
        return np.dstack([snow, other])

    def at(self, xs, zs):
        """Snow share and other colours on the grid of columns xs and rows zs. The eye is not infinitely high: what stands higher is drawn further out, and is put back."""
        out = np.zeros((len(zs), len(xs), 4), "f4")
        kx, kz = np.floor((xs + ROOT / 2) / self.size).astype(int), np.floor((zs + ROOT / 2) / self.size).astype(int)
        for i in np.unique(kx):
            for j in np.unique(kz):
                if (i, j) not in self.squares:
                    return None
                s, pic = self.squares[i, j], self.square((i, j))
                a, b = np.where(kx == i)[0], np.where(kz == j)[0]
                x, z = xs[a], zs[b]
                h = self.land.height(x, z, max(x[1] - x[0], 2))
                n = pic.shape[0]
                k = n / (s["size"] * 1.5) * s["up"] / (s["y"] + s["up"] - h)
                u, v = n / 2 - 0.5 + (x[None] - s["x"]) * k, n / 2 - 0.5 + (z[:, None] - s["z"]) * k
                at = np.stack([v, u])
                out[b[0] : b[-1] + 1, a[0] : a[-1] + 1] = np.dstack([nd.map_coordinates(pic[..., c], at, order=1, mode="nearest") for c in range(4)])
        return out


def afar(land, xs, zs):
    """The land more than 33 km away, which the game does not paint for us: snow, rock where it is steep, and woods where the mountain knows them. The numbers are those of its own pictures nearer by (they agree on nine points of ten)."""
    cell = xs[1] - xs[0]
    down, across = np.gradient(land.height(xs, zs, cell), cell)
    k = np.clip((np.degrees(np.arctan(np.hypot(down, across))) - 41) / 14, 0, 1)[..., None]
    k = k * k * (3 - 2 * k)
    c = 1 - k + k * np.array([0.084, 0.075, 0.075])
    if land.about["maps"].get("woods"):  # by the sums of src/terrain-view.js (WOOD, LEAVES), without their grain
        seen, needles = land.woods(xs, zs, cell)
        c = c + (needles - c) * seen[..., None]
    if land.about.get("sea"):
        c[land.height(xs, zs, cell) < 0.6] = SEA
    return c.astype("f4")


def pictures(b):
    """The one or two pictures of a tile, without the trees and houses that lie behind them."""
    out = []
    while b[:4] == b"RIFF":
        end = 8 + struct.unpack("<I", b[4:8])[0]
        out.append(b[:end])
        b = b[end:]
    return out


def colours(land, work, have, standing, old):
    """The colour of every tile. The finest painted size that covers it is taken; coarser tiles are made of the finer ones, so nothing changes its colour as one comes nearer.
    old: the tiles that lie there. With them only what is painted in the folder is made anew, and what is made of it."""
    plan = json.loads((work / "plan.json").read_text()) if work else []
    if old:
        plan = [s for s in plan if (work / f"{s['name']}_b.png").exists()]
    paints = {l: Paint(land, work, n, plan) for l, n in ((5, "m"), (7, "i"), (8, "n")) if any(s["name"][0] == n for s in plan)}
    bare = {7: Paint(land, work, "j", plan)} if any(s["name"][0] == "j" for s in plan) else {}
    run = np.fromfile(land.maps / "control_4m.rgba", "u1").reshape(land.meta["height"] // 2, land.meta["width"] // 2, 4)[..., 0].astype("f4") / 255
    w, n, _, _ = land.box

    def painted(level, x, y, paints=paints):
        cell = span(level) / N
        xs, zs = -ROOT / 2 + x * span(level) + (np.arange(N) + 0.5) * cell, -ROOT / 2 + y * span(level) + (np.arange(N) + 0.5) * cell
        for l in sorted(paints):
            if l >= level and (got := paints[l].at(xs, zs)) is not None:
                break
        else:
            for l in sorted(paints, reverse=True):
                if (got := paints[l].at(xs, zs)) is not None:
                    break
            else:
                return afar(land, xs, zs)
        snow, other = got[..., :1], got[..., 1:]
        groomed = nd.map_coordinates(run, np.meshgrid((zs - n) / 4 - 0.5, (xs - w) / 4 - 0.5, indexing="ij"), order=1, mode="constant")[..., None]
        return snow * (1 - 0.055 * groomed) + other

    def picture(c):
        f = BytesIO()
        Image.fromarray((np.clip(c, 0, 1) ** (1 / GAMMA) * 255 + 0.5).astype("u1")).save(f, "WEBP", quality=QUALITY, method=6)
        return f.getvalue()

    def lies(level, x, y, paint):
        return paint and tuple(int((k + 0.5) * span(level) // paint.size) for k in (x, y)) in paint.squares

    def unpacked(b):
        return LIGHT[np.asarray(Image.open(BytesIO(b)).convert("RGB"))]

    def half(c):
        return c.reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3)).astype("f2")

    out, small, anew = {}, {}, set()
    for level in range(FINEST, -1, -1):

        def tile(at):
            """Its file's pictures, itself half as fine for the next coarser tile (if that needs it), and whether it is new."""
            x, y = at
            finest = level > 6 or (2 * x, 2 * y) not in have[level + 1]
            new = False
            if old and (level > 4 or (level == 4 and not finest)):  # painted already
                was = pictures(old[level, x, y])
                if level == 7 and len(was) > 1 and lies(level, x, y, bare.get(7)):
                    was[1] = picture(painted(level, x, y, bare))
                new = any(lies(level, x, y, paints.get(l)) for l in ((level,) if level > 6 else (5, 7))) if finest else any((level + 1, 2 * x + i, 2 * y + j) in anew for i in (0, 1) for j in (0, 1))
                if not new:
                    return b"".join(was), half(unpacked(was[0])) if work or level == 4 else None, False
            four = [small.get((2 * x + i, 2 * y + j)) for j in (0, 1) for i in (0, 1)]
            c = np.vstack([np.hstack(four[:2]), np.hstack(four[2:])]) if four[0] is not None and level < 7 else painted(level, x, y)
            told = picture(c)
            if old and level == 7:
                told += b"".join(was[1:])
            elif level == 7 and bare and (x, y) in standing and (2 * x, 2 * y) not in have[8]:
                told += picture(painted(level, x, y, bare))
            return told, half(c), new

        # one helper takes the four tiles that lie on one painted square: four helpers would wait for the same one
        now, fours = {}, {}
        for x, y in sorted(have[level], key=lambda t: (t[1] >> 1, t[0])):
            fours.setdefault((x >> 1, y >> 1), []).append((x, y))
        with ThreadPoolExecutor(HELPERS) as ex:
            for (x, y), (told, less, new) in chain.from_iterable(ex.map(lambda four: [(at, tile(at)) for at in four], fours.values())):
                out[level, x, y] = told
                if less is not None:
                    now[x, y] = less
                if new:
                    anew.add((level, x, y))
        small = now
        print("colours", level, len(now), sum(len(v) for k, v in out.items() if k[0] == level) // max(len(now), 1), "bytes a tile", flush=True)
    return out


def main():
    id, work, part = sys.argv[1], pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None, sys.argv[3:] == ["part"]
    to = pathlib.Path(__file__).resolve().parents[2] / "public" / "maps" / id
    land = Land(id).heights()
    have = tiles(land)
    low = heights(land, have)
    old = {} if work and not part else {(l, x, y): (b := (to / "t" / str(l) / f"{x}_{y}.bin").read_bytes())[16 + struct.unpack("<I", b[:4])[0] :] for l in have for x, y in have[l]}
    standing = near(land)
    seen = colours(land, work, have, standing, old)
    index = {}
    shutil.rmtree(to / "t", ignore_errors=True)  # with its mark: from now on these are new pieces (tiles.mjs)
    for level, x, y in low:
        data, large, q, lo, hi = low[level, x, y]
        d = to / "t" / str(level)
        d.mkdir(parents=True, exist_ok=True)
        (d / f"{x}_{y}.bin").write_bytes(struct.pack("<IIff", len(data), large, q, lo) + data + seen[level, x, y] + (standing.get((x, y), b"") if level == 7 else b""))
        index.setdefault(level, []).append([x, y, int(np.floor(lo)), int(np.ceil(hi))])
    (to / "tiles.json").write_text(json.dumps(index, separators=(",", ":")))
    print("all", sum(f.stat().st_size for f in (to / "t").rglob("*.bin")) / 1e6, "MB")


if __name__ == "__main__":
    main()
