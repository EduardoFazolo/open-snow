# What the steps of the fast map share: where the maps of a mountain lie, its heights at any size, and how the land is cut into tiles.
# The land is a square of 131 km round the middle of the mountain. Level 0 is all of it in one tile, every level halves the tiles.
# A tile has 512 x 512 points of colour and 256 x 256 cells of height: level 8 has 1 m of colour and 2 m of height, as fine as the game's own maps.
import json, pathlib
import numpy as np
from scipy import ndimage as nd

ROOT = 131072
N = 512  # points of colour across a tile
H = 256  # cells of height across a tile
M = 4  # heights kept beyond the edge on every side: the next finer tile needs them to begin with
FINEST = 8
REPO = pathlib.Path(__file__).resolve().parents[2]


def span(level):
    return ROOT / 2**level


class Land:
    """The maps of one mountain in the game's own formats (docs/MOUNTAINS.md)."""

    def __init__(self, id):
        self.id = id
        self.about = json.loads((REPO / "mountains" / id / "mountain.json").read_text())
        maps = self.about["maps"]
        self.home, self.maps = REPO / "mountains" / id, REPO / maps.get("at", f"mountains/{id}/maps").strip("/")
        self.meta = m = json.loads((self.maps / "terrain.json").read_text())
        self.box = (m["west"], m["north"], m["west"] + m["width"] * m["step"], m["north"] + m["height"] * m["step"])
        self.resort = json.loads((self.maps / "resort.json").read_text())

    def heights(self):
        """Three nested maps, each as true heights at several sizes: [(west, north, cell, array)], the finest map last."""
        maps, m = self.about["maps"], self.meta
        smooth = lambda c: nd.convolve1d(nd.convolve1d(c, [1 / 6, 4 / 6, 1 / 6], axis=0, mode="nearest"), [1 / 6, 4 / 6, 1 / 6], axis=1, mode="nearest")  # the maps hold the coefficients of a curve
        far = np.fromfile(self.maps / "far_25m.u16", "<u2").astype("f4") * maps["far"][1] + maps["far"][0]
        peak = np.fromfile(self.maps / "peak_10m.u16", "<u2").astype("f4") * maps["wide"][1] + maps["wide"][0]
        near = np.fromfile(self.maps / "height_2m.f32", "<f4").reshape(m["height"], m["width"])
        n, k = int(len(far) ** 0.5), int(len(peak) ** 0.5)
        self.low = float(np.percentile(far, 2))
        self.layers = [
            pyramid(smooth(far.reshape(n, n)), -50000, -50000, 100000 / n),
            pyramid(smooth(peak.reshape(k, k)), -20000, -20000, 40000 / k),
            pyramid(smooth(near), m["west"], m["north"], m["step"]),
        ]
        return self

    def height(self, x, z, cell):
        """Heights on the grid of the columns x and the rows z, smoothed to this cell. Where a finer map ends it fades into the coarser one."""
        out = None
        for levels, fade in zip(self.layers, (0, 900, 260)):
            west, north, c, a = next((l for l in reversed(levels) if l[2] <= cell * 1.01), levels[0])
            h, w = a.shape
            u, v = (x - west) / c - 0.5, (z - north) / c - 0.5
            if out is not None and (u[-1] < 0 or v[-1] < 0 or u[0] > w or v[0] > h):
                continue
            got = nd.map_coordinates(a, np.meshgrid(v, u, indexing="ij"), order=1, mode="nearest", prefilter=False)
            if out is None:  # 50 km out the survey ends: the land sinks into the mist of the valleys there, instead of running on in stripes
                side = lambda p: np.clip((50000 - np.abs(p)) / 7000, 0, 1)
                k = np.minimum(side(z)[:, None], side(x)[None])
                out = self.low + (got - self.low) * k * k * (3 - 2 * k)
                continue
            edge = lambda p, n: np.clip(np.minimum(p, n - 1 - p) * c / fade, 0, 1)
            k = np.minimum(edge(v, h)[:, None], edge(u, w)[None])
            k = k * k * (3 - 2 * k)
            out = out + (got - out) * k
        return out


    def woods(self, x, z, cell):
        """The woods beyond the wide map (tools/mountain/beyond.py) as the game paints them: how much of the ground they hide, and their colour. They end where the land sinks into the mist."""
        if not hasattr(self, "beyond"):
            a = np.fromfile(self.maps / "cover_20m.rgba", "u1").reshape(-1, 4)[:, 3].astype("f4") / 255
            n = int(len(a) ** 0.5)
            self.beyond = pyramid(a.reshape(n, n), -50000, -50000, 100000 / n)
        west, north, c, a = next((l for l in reversed(self.beyond) if l[2] <= cell * 1.01), self.beyond[0])
        there = nd.map_coordinates(a, np.meshgrid((z - north) / c - 0.5, (x - west) / c - 0.5, indexing="ij"), order=1, mode="constant", prefilter=False)
        ramp = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
        up, high = self.height(x, z, cell), self.about.get("treeline", 2000) - 2000
        c = np.array([0.019, 0.025, 0.020]) + np.array([0.086, 0.090, 0.102]) * (0.55 * 0.8 * ramp(1300 + high, 2200 + high, up))[..., None]
        if of := self.about.get("woods"):  # bare broad-leaved ones among them
            low, top = of["low"][3], of["high"][3]
            c = c + (np.array([0.30, 0.285, 0.275]) - c) * (0.9 * (low + (top - low) * ramp(1300 + high, 2000 + high, up)))[..., None]
        k = np.minimum(ramp(50000, 43000, np.abs(z))[:, None], ramp(50000, 43000, np.abs(x))[None])
        return 0.95 * k * ramp(0.10, 0.62, 1 - (1 - np.clip(there, 0, 1)) ** 2.4), c


def pyramid(a, west, north, cell):
    out = [(west, north, cell, a)]
    while min(a.shape) > 300 and cell < 600:
        a = a[: a.shape[0] // 2 * 2, : a.shape[1] // 2 * 2]
        a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
        cell *= 2
        out.append((west, north, cell, a))
    return out


def tiles(land):
    """Which tiles there are: {level: set of (x, y)}. A tile has all four finer ones or none."""
    w, n, e, s = land.box
    touch = lambda l, x, y, b, by=0: not (
        -ROOT / 2 + (x + 1) * span(l) <= b[0] - by or -ROOT / 2 + x * span(l) >= b[2] + by or -ROOT / 2 + (y + 1) * span(l) <= b[1] - by or -ROOT / 2 + y * span(l) >= b[3] + by
    )
    lines = [np.array(p["pts"], "f4") for p in land.resort["pistes"]] + [np.array(l["pts"], "f4")[:, [0, 2]] for l in land.resort["lifts"]]
    used = set()
    for p in lines:
        for dx in (-150, 0, 150):
            for dz in (-150, 0, 150):
                used.update(map(tuple, np.floor((p + [dx, dz] + ROOT / 2) / span(7)).astype(int)))
    split = {
        **{l: lambda x, y: True for l in range(4)},
        4: lambda x, y: touch(4, x, y, (-32768, -32768, 32768, 32768)),
        5: lambda x, y: touch(5, x, y, (w, n, e, s)),
        6: lambda x, y: touch(6, x, y, (w, n, e, s)),
        7: lambda x, y: (x, y) in used,
    }
    out = {0: {(0, 0)}}
    for l in range(FINEST):
        out[l + 1] = {(2 * x + i, 2 * y + j) for x, y in out[l] if split[l](x, y) for i in (0, 1) for j in (0, 1)}
    return out
