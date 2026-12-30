"""A survey from the air sees the ropes and cabins of a lift too, and calls them trees: a row of spruces up an open snow face, straight under the cable car.
usage on finished maps: ropes.py <maps of a mountain> (its raw heights are not needed). While a mountain is made, bake_terrain.py asks `seen` and bake_resort.py keeps the same trees away."""
import json, sys
from pathlib import Path
import numpy as np
REACH, BESIDE, PIECE = 14, 34, 40  # metres from the line: where ropes may hang, how far the land beside is looked at, how long a piece of the line is judged at once
# Under these no wood is left standing, for people hang low there. A cable car flies high over woods that nobody cut: only what stands alone under it is a rope.
CUT = dict(cable_car=0, gondola=7, mixed_lift=7, chair_lift=5, drag_lift=3, platter=3, **{"t-bar": 3, "j-bar": 3})

def seen(high, lines, west, north, step=2):
    """high: a grid that is above 0 wherever something stands (rows from the north). lines: [(kind, [[x, z], ...])]. True where that is a lift."""
    out = np.zeros(high.shape, bool)
    for kind, pts in lines:
        if kind not in CUT: continue
        P = np.asarray(pts, float); reach = REACH if CUT[kind] != 3 else 3; long = np.hypot(*np.diff(P, axis=0).T); start = np.r_[0, np.cumsum(long)]; got = []
        for a, b, d, s0 in zip(P, P[1:], long, start):
            if d < .1: continue
            c0, r0 = (np.maximum((np.minimum(a, b) - BESIDE - (west, north)) // step, 0)).astype(int); c1, r1 = (np.maximum((np.maximum(a, b) + BESIDE - (west, north)) // step + 2, 0)).astype(int)
            r, c = np.nonzero(high[r0:r1, c0:c1] > 0); q = np.stack([(c + c0 + .5) * step + west, (r + r0 + .5) * step + north], 1) - a; u = (b - a) / d; t = np.clip(q @ u, 0, d); e = np.hypot(*(q - t[:, None] * u).T); k = e < BESIDE
            got.append(np.stack([r[k] + r0, c[k] + c0, s0 + t[k], e[k]]))
        if not got: continue
        r, c, s, e = np.concatenate(got, 1); at = (s // PIECE).astype(int); n = int(start[-1] // PIECE) + 1; near = lambda k: np.convolve(np.bincount(at[k], minlength=n), [1, 1, 1], "same")
        alone = near(e >= reach) / (BESIDE - reach) < .3 * near(e < reach) / reach; k = (e < CUT[kind]) | ((e < reach) & alone[at]); out[r[k].astype(int), c[k].astype(int)] = True
    return out

if __name__ == "__main__":
    at = Path(sys.argv[1]); meta = json.loads((at/"terrain.json").read_text()); W, H, west, north = (meta[k] for k in ("width", "height", "west", "north")); lines = [(l["kind"], [[p[0], p[2]] for p in l["pts"]]) for l in json.loads((at/"resort.json").read_text())["lifts"]]
    T = np.fromfile(at/"trees.f32", "<f4").reshape(-1, 4); first = np.fromfile(at/"trees.cells.u32", "<u4"); r, c = ((T[:, 2] - north) // 2).astype(int).clip(0, H - 1), ((T[:, 0] - west) // 2).astype(int).clip(0, W - 1)
    g = np.zeros((H, W), np.uint8); g[r, c] = 1; rope = seen(g, lines, west, north)[r, c]
    b = np.fromfile(at/"control_4m.rgba", np.uint8).reshape(H // 2, W // 2, 4); wood = seen(b[..., 2], lines, west, north, 4); b[wood, 2] = 0
    print(f"{rope.sum()} of {len(T)} trees were ropes; {wood.sum()} places painted as wood")
    if rope.any(): T[~rope].tofile(at/"trees.f32"); np.r_[0, np.cumsum(~rope)][first].astype("<u4").tofile(at/"trees.cells.u32")
    if wood.any(): b.tofile(at/"control_4m.rgba")
