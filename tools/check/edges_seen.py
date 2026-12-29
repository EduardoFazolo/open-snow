"""Which open edges of rock walls can be seen from a run? python edges_seen.py <data/baked> <folder with walls.json> [how many to print]
Takes the open edges of wall_edges.py and looks at each from every spot on a run within 150 m, at riding height, over the real ground.
Prints the ones that look biggest as places for pictures: name=x:z:up:heading:pitch:hour."""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
import wall_edges as W
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
D, most = Path(sys.argv[1]), int(sys.argv[3]) if len(sys.argv) > 3 else 8
H = np.memmap(D / "height_2m.f32", "<f4", "r").reshape(here.H, here.W)

def high(x, z):
    u, v = (x - here.WEST) / 2 - .5, (z - here.NORTH) / 2 - .5; i, j = np.floor(u).astype(int).clip(0, here.W - 2), np.floor(v).astype(int).clip(0, here.H - 2); a, b = u - i, v - j
    return (H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b

if __name__ == "__main__":
    run = []
    for p in json.loads((D / "resort.json").read_text())["pistes"]:
        q = np.array(p["pts"], float)[:, :2]; l = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; t = np.arange(0, l[-1], 4); run.append(np.c_[np.interp(t, l, q[:, 0]), np.interp(t, l, q[:, 1])])
    run = np.concatenate(run); tree = cKDTree(run)
    todo = [s for s in W.SQS if tree.query([s[0] + W.SQ / 2, s[1] + W.SQ / 2])[0] < 200]
    with ProcessPoolExecutor(4) as pool: R = list(pool.map(W.look, todo, chunksize=2))
    b = np.concatenate([r[3] for r in R]); print(f"{len(todo)} squares near runs, {len(b) * .2:.0f} m of open edge")
    c, i, n = np.unique(np.floor(b[:, :3] / 4).astype(int), axis=0, return_inverse=True, return_counts=True); i = i.ravel(); seen = []
    for k in np.nonzero(n >= 3)[0]: # at least 60 cm of edge within 4 m
        q = b[i == k][:, :3].mean(0); at = run[tree.query_ball_point(q[[0, 2]], 150)]
        if not len(at): continue
        y = high(at[:, 0], at[:, 1]) + 1.7; d = np.sqrt((at[:, 0] - q[0]) ** 2 + (y - q[1]) ** 2 + (at[:, 1] - q[2]) ** 2); t = np.linspace(.02, .97, 60)[:, None]
        free = (y + (q[1] - y) * t > high(at[:, 0] + (q[0] - at[:, 0]) * t, at[:, 1] + (q[2] - at[:, 1]) * t) - .3).all(0); size = np.where(free, n[k] * .2 / np.maximum(d, 2), 0); j = size.argmax()
        if size[j] > 0: seen.append((size[j], n[k] * .2, d[j], at[j], y[j], q))
    seen.sort(key=lambda s: -s[0]); print(f"{len(seen)} of {(n >= 3).sum()} edges are open to view from a run; {sum(s[0] > .02 for s in seen)} of them wider than 1 degree")
    for r, (s, l, d, a, y, q) in enumerate(seen[:most]): print(f"e{r}={a[0]:.0f}:{a[1]:.0f}:1.7:{np.degrees(np.arctan2(q[0] - a[0], a[1] - q[2])) % 360:.0f}:{np.degrees(np.arctan2(q[1] - y, np.hypot(q[0] - a[0], q[2] - a[1]))):.0f}:12.5   {l:.1f} m of edge, {d:.0f} m away")
