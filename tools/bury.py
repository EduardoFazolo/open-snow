"""Winter buries what is small.  usage: python3 tools/bury.py <data/baked> [<folder for the new map>]
The survey sees the bare summer mountain, and with a metre of snow laid evenly on it every summer path, stream bed, bike trail, melt channel of the
glacier and even the arcs of the laser's own scan still showed through as thin zigzag lines in the deep snow. Two metres of settled snow, blown about for
months, hide them. So on open snow everything narrower than some 12 m goes, and everything wider than 24 m stays as it was measured.
It lets go wherever something else was made against the old surface: runs, streets, houses, bare rock, the rock walls, loose stones, and wherever it is
too steep for snow to stay. Last step of the bake, once for each fresh height map (`terrain.json` remembers it); then `bake_tiles.py` and `trim_stones.mjs`."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
CELL = 32  # metres of the grid of stones.bin, src/stone-field.js
WIDE, MOST, STEP, M = 2.2, .9, 1000, 40  # cells of the blur, the most snow it moves (m), rows at a time and the rows they share
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def bury(h, keep):
    """h: heights every 2 m. keep: 1 where the ground must stay as it is, 0 on open snow."""
    broad = nd.gaussian_filter(h, WIDE); broad = 2 * broad - nd.gaussian_filter(broad, WIDE)  # cuts cleaner than one blur: 12 m nearly gone, 24 m nearly whole
    gz, gx = np.gradient(nd.gaussian_filter(h, 2), 2); lies = 1 - ss(38, 52, np.degrees(np.arctan(np.hypot(gx, gz)))); small = h - broad
    return h - (1 - keep) * lies * MOST * np.tanh(small / MOST)

def stands(D, T):
    """Whatever was made against the old surface, one number for every 2 m: 1 there, 0 from some metres beside it."""
    W, H, w, n = T["width"], T["height"], T["west"], T["north"]; hard = np.zeros((H, W), bool); cell = lambda x, z: (np.clip(((z - n) / 2).astype(int), 0, H - 1), np.clip(((x - w) / 2).astype(int), 0, W - 1))
    J = json.loads((D / "walls.json").read_text()) if (D / "walls.json").exists() else dict(square=1, touch=1, starts=[], squares=[]); S, K = J["square"], J["touch"]; files = [np.memmap(D / f"walls{i}.bin", "u1", "r") for i in range(len(J["starts"]))]
    for X, Z, count, o in J["squares"]:
        f = np.searchsorted(J["starts"], o, "right") - 1; o -= J["starts"][f]; a = np.asarray(files[f][o:o + S * S]).reshape(S, S) > 0
        lay = np.frombuffer(files[f][o + S * S:o + S * S + K * K * 2].tobytes(), "<i2").reshape(K, K)[2:-2, 2:-2]; per = (K - 4) // S; a |= (np.abs(lay) > 10).reshape(S, per, S, per).any((1, 3))
        z, x = np.nonzero(a); hard[cell(x + X + .5, z + Z + .5)] = True
    B = np.fromfile(D / "buildings.v.f32", "<f4").reshape(-1, 10); hard[cell(B[:, 0], B[:, 2])] = True
    R = json.loads((D / "resort.json").read_text()); v, u = np.mgrid[-4:5, -4:5]; round_ = np.hypot(u, v) < 4.5
    for p in R["pistes"]:  # every run, also where its piste snow was taken off the map again: 9 m to both sides of its line
        if p.get("area") or p.get("level") == "freeride": continue
        q = np.array([[a[0], a[-1]] for a in p["pts"]], float); far = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; m = np.arange(0, far[-1] + 2, 2.); j, i = cell(np.interp(m, far, q[:, 0]), np.interp(m, far, q[:, 1]))
        hard[np.clip(j[:, None] + v[round_], 0, H - 1), np.clip(i[:, None] + u[round_], 0, W - 1)] = True
    for l in R["lifts"]:
        for x, _, z in (l["pts"][0], l["pts"][-1]): j, i = cell(np.array(x), np.array(z)); hard[max(j - 8, 0):j + 9, max(i - 8, 0):i + 9] = True  # stations and their yards
    if not (D / "stones.bin").exists(): return hard
    b = (D / "stones.bin").read_bytes(); n_, cells = np.frombuffer(b, "<u4", 4)[1:3]; at = np.repeat(np.arange(cells), np.frombuffer(b, "<u2", cells, 16)); s = np.frombuffer(b, "<u2", n_ * 8, 16 + cells * 2).reshape(-1, 8)
    NX = -(-W * 2 // CELL); hard[cell(w + at % NX * CELL + s[:, 0] / 2047, n + at // NX * CELL + s[:, 1] / 2047)] = True
    return hard

if __name__ == "__main__":
    D = Path(sys.argv[1]); out = Path(sys.argv[2] if len(sys.argv) > 2 else D); T = json.loads((D / "terrain.json").read_text()); W, H = T["width"], T["height"]
    if T.get("buried"): sys.exit("this map is buried already: only once for each fresh one")
    old = np.memmap(D / "height_2m.f32", "<f4", "r", shape=(H, W)); ctl = np.memmap(D / "control_4m.rgba", "u1", "r", shape=(H // 2, W // 2, 4)); road = np.memmap(D / "roads_4m.rg8", "u1", "r", shape=(H // 2, W // 2, 2)); hard = stands(D, T)
    new = np.memmap(out / "height_2m.part", "<f4", "w+", shape=(H, W)); moved = []
    for r in range(0, H, STEP):
        a, b = max(r - M, 0), min(r + STEP + M, H); big = lambda q: np.repeat(np.repeat(q, 2, 0), 2, 1); c = np.asarray(ctl[a // 2:b // 2]) / np.float32(255); way = big(np.asarray(road[a // 2:b // 2]).max(-1) > 0)
        near = nd.distance_transform_edt(~(hard[a:b] | way)) * 2; soft = lambda q: nd.gaussian_filter(big(q), 1)
        keep = np.maximum.reduce([1 - ss(3, 11, near), ss(.02, .3, soft(c[..., 0])), ss(.1, .5, soft(c[..., 1]))]); h = np.asarray(old[a:b], np.float64); q = bury(h, keep)
        new[r:min(r + STEP, H)] = q[r - a:r - a + STEP]; d = (q - h)[r - a:r - a + STEP]; moved.append((np.square(d).sum(), (np.abs(d) > .05).mean(), np.abs(d).max(), (keep[r - a:r - a + STEP] < .5).mean()))
    new.flush(); m = np.array(moved); print(f"open snow {m[:, 3].mean() * 100:.0f} % of the map; moved by more than 5 cm {m[:, 1].mean() * 100:.0f} %, at most {m[:, 2].max():.2f} m, middle {np.sqrt(m[:, 0].sum() / W / H) * 100:.0f} cm")
    (out / "height_2m.part").replace(out / "height_2m.f32"); (out / "terrain.json").write_text(json.dumps({**T, "buried": True}))
