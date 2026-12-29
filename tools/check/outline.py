"""Near ridges: the game's outline (tools/check/outline.mjs) against the laser. python3 tools/check/outline.py <raw> <out.json> [<point folder>... [--shift 0.5]]
Truth per picture column = the higher of laser rock and winter surface, seen through the same lens. Metres are at the distance of the ridge.
With point folders the rock is the laser points themselves (ground, and unclassified ones lying on it) wherever they were fetched, the 1 m map only elsewhere.
--shift moves the points north, for a ground that is itself half a metre too far north."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
SHIFT = 0.
if "--shift" in sys.argv: i = sys.argv.index("--shift"); SHIFT = float(sys.argv[i + 1]); del sys.argv[i:i + 2]
FILES = [f for d in sys.argv[3:] for f in sorted(Path(d).glob("*.npz"))]; EDGE = {}
for f in FILES: d = np.load(f); EDGE[f] = (d["x"].min(), d["z"].min(), d["x"].max(), d["z"].max()) if len(d["x"]) else (9e9,) * 4
def cloud(cx, cz):
    out = []
    for f, b in EDGE.items():
        if b[0] > cx + N or b[2] < cx - N or b[1] > cz + N or b[3] < cz - N: continue
        d = np.load(f); k = ((d["c"] == 2) | (d["c"] == 1)) & (np.hypot(d["x"] - cx, d["z"] - SHIFT - cz) < N - 4); out.append(np.stack([d["x"][k], d["y"][k], d["z"][k] - SHIFT, d["c"][k]], 1).astype(np.float64))
    if not out: return np.zeros((0, 3))
    a = np.concatenate(out); g, o = a[a[:, 3] == 2, :3], a[a[:, 3] == 1, :3]
    if len(o) and len(g): o = o[cKDTree(g).query(o, distance_upper_bound=.7)[0] < .7]
    return np.concatenate([g, o])
RAW, R = Path(sys.argv[1]), json.load(open(sys.argv[2])); T = json.loads(Path("data/baked/terrain.json").read_text()); H2 = np.memmap("data/baked/height_2m.f32", "<f4", "r", shape=(T["height"], T["width"]))
PK = np.memmap("data/baked/peak_10m.u16", "<u2", "r", shape=(4000, 4000)); K = np.array([1, 4, 1]) / 6; N = 600; FY = 1 / np.tan(np.radians(27.5)); tot = {k: [] for k in ("blocks", "laser", "flat", "added")}; teeth = {k: [] for k in ("blocks", "laser", "truth")}
def box(cx, cz):
    x0, z0 = int(cx) - N, int(cz) - N; g = np.full((2 * N, 2 * N), np.nan, np.float32)
    for X in range(here.WEST, here.X1 - here.OX, 2000):
        for Y in range(here.NORTH, here.OY - here.Y0, 2000): # Y: world z of the tile's north edge
            a, b, c, d = max(X, x0), min(X + 2000, x0 + 2 * N), max(Y, z0), min(Y + 2000, z0 + 2 * N)
            if a < b and c < d: t = np.memmap(RAW/"mnt"/f"{here.OX + X}_{here.OY - Y - 2000}.bil", "<f4", "r", shape=(2000, 2000)); g[c - z0:d - z0, a - x0:b - x0] = t[c - Y:d - Y, a - X:b - X]
    u = np.clip((np.arange(2 * N) + x0 + .5 - T["west"]) / 2 - .5, 1, T["width"] - 3); v = np.clip((np.arange(2 * N) + z0 + .5 - T["north"]) / 2 - .5, 1, T["height"] - 3); i, j = max(int(u[0]) - 3, 0), max(int(v[0]) - 3, 0)
    A = np.asarray(H2[j:int(v[-1]) + 5, i:int(u[-1]) + 5]); V, U = np.meshgrid(v - j, u - i, indexing="ij"); s = nd.map_coordinates(A, [V, U], order=3, prefilter=False, mode="nearest"); return x0, z0, np.where((g > 300) & (g < 4500), np.fmax(g, s), s), s
print("place   ridge    game against laser    without blocks   without walls   blocks move the line   roughness: laser / game (m, 2 to 10 m wide teeth)")
for n, r in R.items():
    wide = 52 if r["pitch"] < 15 else 90 if r["pitch"] < 30 else 180 # a lens tilted up sees far round to the sides
    x0, z0, top, snow = box(r["x"], r["z"]); a, e = np.radians(r["head"]), np.radians(r["pitch"]); az = a + np.radians(np.arange(-wide, wide, .04)); d = 3 * 1.012 ** np.arange(0, 440); d = d[d < N - 4]; D, Z = np.meshgrid(d, az)
    X, Y = r["x"] + np.sin(Z) * D, r["z"] - np.cos(Z) * D; h = nd.map_coordinates(top, [Y - z0 - .5, X - x0 - .5], order=1) - D * D / 14.8e6 - r["y"]
    f = D * np.cos(Z - a); s = D * np.sin(Z - a); fw = f * np.cos(e) + h * np.sin(e); up = h * np.cos(e) - f * np.sin(e); ok = fw > 1; px = (s / fw * FY / (16 / 9) + 1) * 400; py = (1 - up / fw * FY) * 450; best = np.full(800, 900.); dist = np.zeros(800); m = ok & (px >= 0) & (px < 800); c = px[m].astype(int); o = np.argsort(-py[m]); best[c[o]] = py[m][o]; dist[c[o]] = np.hypot(D, h)[m][o]
    if len(P := cloud(r["x"], r["z"])): # the points: each one a spot of 20 cm; the map counts only where none were fetched
        ix, iz = (P[:, 0] - x0).astype(int), (P[:, 2] - z0).astype(int); have = np.zeros(top.shape, bool); have[iz, ix] = True; have = nd.binary_closing(have, iterations=3)
        h = nd.map_coordinates(np.where(have, snow, top), [Y - z0 - .5, X - x0 - .5], order=1) - D * D / 14.8e6 - r["y"]; fw = f * np.cos(e) + h * np.sin(e); up = h * np.cos(e) - f * np.sin(e); ok = fw > 1; px = (s / fw * FY / (16 / 9) + 1) * 400; py = (1 - up / fw * FY) * 450
        m = ok & (px >= 0) & (px < 800); c = px[m].astype(int); o = np.argsort(-py[m]); best[:] = 900.; best[c[o]] = py[m][o]; dist[c[o]] = np.hypot(D, h)[m][o]
        dx, dz = P[:, 0] - r["x"], P[:, 2] - r["z"]; dd = np.hypot(dx, dz); h1 = P[:, 1] - dd * dd / 14.8e6 - r["y"]; f1, s1 = dx * np.sin(a) - dz * np.cos(a), dx * np.cos(a) + dz * np.sin(a); w1 = f1 * np.cos(e) + h1 * np.sin(e); u1 = h1 * np.cos(e) - f1 * np.sin(e); k = w1 > 3; w1, u1, s1, dd, h1 = w1[k], u1[k], s1[k], dd[k], h1[k]
        x1 = (s1 / w1 * FY / (16 / 9) + 1) * 400; y1 = (1 - u1 / w1 * FY) * 450; wid = .1 * 450 * FY / w1 / 2; k = (x1 + wid >= 0) & (x1 - wid < 800); x1, y1, wid, d1 = x1[k], y1[k], wid[k], np.hypot(dd, h1)[k]
        for i in np.argsort(-y1):
            p, q = max(int(x1[i] - wid[i]), 0), min(int(x1[i] + wid[i]) + 1, 800); w = slice(p, q); t = best[w] > y1[i]; best[w] = np.where(t, y1[i], best[w]); dist[w] = np.where(t, d1[i], dist[w])
    # whatever stands beyond the 1 m square, up to 19 km: where that is the outline, it is not a near ridge and does not count here
    d2 = (N - 4) * 1.006 ** np.arange(0, 580); az2 = a + np.radians(np.arange(-wide, wide, .08)); D2, Z2 = np.meshgrid(d2, az2); X2, Y2 = r["x"] + np.sin(Z2) * D2, r["z"] - np.cos(Z2) * D2; i2, j2 = ((X2 + 20000) / 10).astype(int).clip(1, 3998), ((Y2 + 20000) / 10).astype(int).clip(1, 3998)
    h2 = sum(K[p] * K[q] * PK[j2 + p - 1, i2 + q - 1] for p in range(3) for q in range(3)) * here.WIDE1 + here.WIDE0 - D2 * D2 / 14.8e6 - r["y"]; h2[(abs(X2) > 19900) | (abs(Y2) > 19900)] = -9e3
    f2, s2 = D2 * np.cos(Z2 - a), D2 * np.sin(Z2 - a); w2 = f2 * np.cos(e) + h2 * np.sin(e); u2 = h2 * np.cos(e) - f2 * np.sin(e); x2 = (s2 / np.maximum(w2, 1) * FY / (16 / 9) + 1) * 400; y2 = (1 - u2 / np.maximum(w2, 1) * FY) * 450; m2 = (w2 > 1) & (x2 >= 0) & (x2 < 800); back = np.full(800, 900.); c2 = x2[m2].astype(int); o2 = np.argsort(-y2[m2]); back[c2[o2]] = y2[m2][o2]; back = nd.minimum_filter1d(back, 5)
    G = {k: np.array(r[k], float) for k in ("blocks", "laser", "flat")}; use = (best > 3) & (best < 890) & (dist > 8) & (dist < N - 60) & (back > best + 6) & (G["laser"] > 2) & (G["blocks"] > 2)
    if use.sum() < 80: print(f"{n:7s} no near ridge against the sky"); continue
    M = dist / (450 * FY); err = {k: ((best - G[k]) * M)[use] for k in G}; add = ((G["laser"] - G["blocks"]) * M)[use]
    def rough(line): q = np.where(use, line, np.nan); w = nd.generic_filter1d(q, lambda i, o: o.__setitem__(slice(None), [np.nanmean(i[k:k + 31]) if np.isfinite(i[k:k + 31]).any() else np.nan for k in range(len(o))]), 31); return np.nanstd((q - w) * M)
    t = {"truth": rough(best), "blocks": rough(G["blocks"]), "laser": rough(G["laser"])}; q = lambda v: f"{np.median(np.abs(v)):.2f} / {np.percentile(np.abs(v), 90):.2f}"
    for k in err: tot[k] += list(np.abs(err[k]))
    tot["added"] += list(np.abs(add)); [teeth[k].append(t[k]) for k in teeth]
    print(f"{n:7s} {np.median(dist[use]):4.0f} m   {q(err['blocks'])} m      {q(err['laser'])} m     {q(err['flat'])} m      {q(add)} m        {t['truth']:.2f} / {t['blocks']:.2f}")
print("ALL, middle / worst tenth: " + ", ".join(f"{k} {np.median(v):.2f} / {np.percentile(v, 90):.2f} m" for k, v in tot.items())); print("roughness, middle: " + ", ".join(f"{k} {np.median(v):.2f} m" for k, v in teeth.items()))
