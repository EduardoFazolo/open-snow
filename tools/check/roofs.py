"""Do the roofs stand where the laser saw them? python tools/check/roofs.py <raw> <laser cache> <baked> [<baked to compare with>] [xmin,zmin,xmax,zmax]
Of every house a grid of points half a metre apart, a third of a metre inside its walls: height of the drawn roof without its snow against the laser. Wrong: more than half its roof is over 0.5 m off."""
import json, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Point
sys.path.insert(0, str(Path(__file__).parents[1]/"resort"))
import roofs
from measure import footprints, points
raw, laser = sys.argv[1:3]; dirs = [a for a in sys.argv[3:] if "," not in a and a != "--json"]; box = [float(v) for v in next((a for a in sys.argv[3:] if "," in a), "-6700,-2000,-5400,900").split(",")]
F = [f for f in footprints(raw) if box[0] < f[1].centroid.x < box[2] and box[1] < f[1].centroid.y < box[3]]; Q = []
for key, P, pr in F:
    x0, z0, x1, z1 = P.buffer(1).bounds; p = points(laser, (x0, z0, x1, z1))
    if p is None: continue
    m = p[3] == 6; q = roofs.cells(P, [v[m] for v in p[:3]]); 
    if q is not None and len(q) * .25 > .5 * P.area: Q.append((key, P, q))
print("houses the laser saw", len(Q), "of", len(F))
for d in dirs:
    V = np.fromfile(Path(d)/"buildings.v.f32", "<f4").reshape(-1, 10); I = np.fromfile(Path(d)/"buildings.i.u32", "<u4").reshape(-1, 3); T = I[(V[I[:, 0], 8] == 1) & (V[I[:, 0], 4] > .3)]; A = V[T][:, :, :3].astype(float); snow = np.where(V[T[:, 0], 4] > .9999, .4, .55); lo, hi = A[:, :, [0, 2]].min(1), A[:, :, [0, 2]].max(1); R = []
    for key, P, q in Q:
        x0, z0, x1, z1 = P.bounds; h = np.full(len(q), -np.inf)
        for i in np.flatnonzero((lo[:, 0] < x1) & (hi[:, 0] > x0) & (lo[:, 1] < z1) & (hi[:, 1] > z0)):
            a, b, c = A[i]; D = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
            if abs(D) < 1e-6: continue
            u = ((b[2] - c[2]) * (q[:, 0] - c[0]) + (c[0] - b[0]) * (q[:, 1] - c[2])) / D; v = ((c[2] - a[2]) * (q[:, 0] - c[0]) + (a[0] - c[0]) * (q[:, 1] - c[2])) / D; m = (u > -1e-3) & (v > -1e-3) & (u + v < 1.001); h[m] = np.maximum(h[m], (u * a[1] + v * b[1] + (1 - u - v) * c[1])[m] - snow[i])
        r = abs(h - q[:, 2]); n = np.isfinite(r); R.append((float(np.median(r)) if n.mean() > .5 else 99., float((r < .3).mean()), float((r < .5).mean()), key, round(P.centroid.x), round(P.centroid.y), round(P.area), float(np.median(np.where(n, h - q[:, 2], 0)))))
    a = np.array([r[:3] for r in R]); print(f"{d}: middle error under 0.3 m at {(a[:, 0] < .3).mean():.0%}, wrong roof at {(a[:, 2] < .5).sum()} of {len(a)}; share of a roof within 0.3 m, median house {np.median(a[:, 1]):.0%}")
    if "--json" in sys.argv: Path("shots/roofs.json").write_text(json.dumps([(r[3], r[6], r[2], r[7]) for r in R]))
    for r in sorted(R, key=lambda r: r[2])[:20]: print("  ", r[4], r[5], f"{r[6]} m2, {r[2]:.0%} within 0.5 m, middle {r[7]:+.1f} m", r[3])
