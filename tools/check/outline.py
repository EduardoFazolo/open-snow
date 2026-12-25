"""Near ridges: the game's outline (tools/check/outline.mjs) against the raw 1 m laser. python3 tools/check/outline.py <raw> <out.json>
Truth per picture column = the higher of laser rock and winter surface, seen through the same lens. Metres are at the distance of the ridge."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
RAW, R = Path(sys.argv[1]), json.load(open(sys.argv[2])); T = json.loads(Path("data/baked/terrain.json").read_text()); H2 = np.memmap("data/baked/height_2m.f32", "<f4", "r", shape=(T["height"], T["width"]))
PK = np.memmap("data/baked/peak_10m.u16", "<u2", "r", shape=(4000, 4000)); K = np.array([1, 4, 1]) / 6; N = 600; FY = 1 / np.tan(np.radians(27.5)); tot = {k: [] for k in ("blocks", "laser", "added")}; teeth = {k: [] for k in ("blocks", "laser", "truth")}
def box(cx, cz):
    x0, z0 = int(cx) - N, int(cz) - N; g = np.full((2 * N, 2 * N), np.nan, np.float32)
    for X in range(-9000, 9000, 2000):
        for Y in range(-8000, 8000, 2000): # Y: world z of the tile's north edge
            a, b, c, d = max(X, x0), min(X + 2000, x0 + 2 * N), max(Y, z0), min(Y + 2000, z0 + 2 * N)
            if a < b and c < d: t = np.memmap(RAW/"mnt"/f"{952000 + X}_{6439000 - Y - 2000}.bil", "<f4", "r", shape=(2000, 2000)); g[c - z0:d - z0, a - x0:b - x0] = t[c - Y:d - Y, a - X:b - X]
    u = np.clip((np.arange(2 * N) + x0 + .5 - T["west"]) / 2 - .5, 1, T["width"] - 3); v = np.clip((np.arange(2 * N) + z0 + .5 - T["north"]) / 2 - .5, 1, T["height"] - 3); i, j = max(int(u[0]) - 3, 0), max(int(v[0]) - 3, 0)
    A = np.asarray(H2[j:int(v[-1]) + 5, i:int(u[-1]) + 5]); V, U = np.meshgrid(v - j, u - i, indexing="ij"); s = nd.map_coordinates(A, [V, U], order=3, prefilter=False, mode="nearest"); return x0, z0, np.where((g > 300) & (g < 4500), np.fmax(g, s), s), s
print("place   ridge    game against laser    without blocks   blocks move the line   roughness: laser / game (m, 2 to 10 m wide teeth)")
for n, r in R.items():
    wide = 52 if r["pitch"] < 15 else 90 if r["pitch"] < 30 else 180 # a lens tilted up sees far round to the sides
    x0, z0, top, snow = box(r["x"], r["z"]); a, e = np.radians(r["head"]), np.radians(r["pitch"]); az = a + np.radians(np.arange(-wide, wide, .04)); d = 3 * 1.012 ** np.arange(0, 440); d = d[d < N - 4]; D, Z = np.meshgrid(d, az)
    X, Y = r["x"] + np.sin(Z) * D, r["z"] - np.cos(Z) * D; h = nd.map_coordinates(top, [Y - z0 - .5, X - x0 - .5], order=1) - D * D / 14.8e6 - r["y"]
    f = D * np.cos(Z - a); s = D * np.sin(Z - a); fw = f * np.cos(e) + h * np.sin(e); up = h * np.cos(e) - f * np.sin(e); ok = fw > 1; px = (s / fw * FY / (16 / 9) + 1) * 400; py = (1 - up / fw * FY) * 450; best = np.full(800, 900.); dist = np.zeros(800); m = ok & (px >= 0) & (px < 800); c = px[m].astype(int); o = np.argsort(-py[m]); best[c[o]] = py[m][o]; dist[c[o]] = np.hypot(D, h)[m][o]
    # whatever stands beyond the 1 m square, up to 19 km: where that is the outline, it is not a near ridge and does not count here
    d2 = (N - 4) * 1.006 ** np.arange(0, 580); az2 = a + np.radians(np.arange(-wide, wide, .08)); D2, Z2 = np.meshgrid(d2, az2); X2, Y2 = r["x"] + np.sin(Z2) * D2, r["z"] - np.cos(Z2) * D2; i2, j2 = ((X2 + 20000) / 10).astype(int).clip(1, 3998), ((Y2 + 20000) / 10).astype(int).clip(1, 3998)
    h2 = sum(K[p] * K[q] * PK[j2 + p - 1, i2 + q - 1] for p in range(3) for q in range(3)) * .06 + 600 - D2 * D2 / 14.8e6 - r["y"]; h2[(abs(X2) > 19900) | (abs(Y2) > 19900)] = -9e3
    f2, s2 = D2 * np.cos(Z2 - a), D2 * np.sin(Z2 - a); w2 = f2 * np.cos(e) + h2 * np.sin(e); u2 = h2 * np.cos(e) - f2 * np.sin(e); x2 = (s2 / np.maximum(w2, 1) * FY / (16 / 9) + 1) * 400; y2 = (1 - u2 / np.maximum(w2, 1) * FY) * 450; m2 = (w2 > 1) & (x2 >= 0) & (x2 < 800); back = np.full(800, 900.); c2 = x2[m2].astype(int); o2 = np.argsort(-y2[m2]); back[c2[o2]] = y2[m2][o2]; back = nd.minimum_filter1d(back, 5)
    G = {k: np.array(r[k], float) for k in ("blocks", "laser")}; use = (best > 3) & (best < 890) & (dist > 8) & (dist < N - 60) & (back > best + 6) & (G["laser"] > 2) & (G["blocks"] > 2)
    if use.sum() < 80: print(f"{n:7s} no near ridge against the sky"); continue
    M = dist / (450 * FY); err = {k: ((best - G[k]) * M)[use] for k in G}; add = ((G["laser"] - G["blocks"]) * M)[use]
    def rough(line): q = np.where(use, line, np.nan); w = nd.generic_filter1d(q, lambda i, o: o.__setitem__(slice(None), [np.nanmean(i[k:k + 31]) if np.isfinite(i[k:k + 31]).any() else np.nan for k in range(len(o))]), 31); return np.nanstd((q - w) * M)
    t = {"truth": rough(best), "blocks": rough(G["blocks"]), "laser": rough(G["laser"])}; q = lambda v: f"{np.median(np.abs(v)):.2f} / {np.percentile(np.abs(v), 90):.2f}"
    for k in err: tot[k] += list(np.abs(err[k]))
    tot["added"] += list(np.abs(add)); [teeth[k].append(t[k]) for k in teeth]
    print(f"{n:7s} {np.median(dist[use]):4.0f} m   {q(err['blocks'])} m      {q(err['laser'])} m     {q(add)} m        {t['truth']:.2f} / {t['blocks']:.2f}")
print("ALL, middle / worst tenth: " + ", ".join(f"{k} {np.median(v):.2f} / {np.percentile(v, 90):.2f} m" for k, v in tot.items())); print("roughness, middle: " + ", ".join(f"{k} {np.median(v):.2f} m" for k, v in teeth.items()))
