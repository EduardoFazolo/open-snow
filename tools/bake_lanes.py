"""For every spot near a run: signed metres from its centreline, and metres along it. 8 m grid, float32 pairs.
Corduroy follows the first number, old tracks weave along the second."""
import json, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
out = Path(sys.argv[1]); meta = json.loads((out/"terrain.json").read_text()); W, H = meta["width"] // 4, meta["height"] // 4
P, D, S = [], [], []; base = 0.0
for p in json.loads((out/"resort.json").read_text())["pistes"]:
    if p["kind"] not in ("downhill", "connection", "snow_park", "sled") or p["level"] == "freeride" or len(p["pts"]) < 2: continue
    q = np.array(p["pts"], float); seg = np.diff(q, axis=0); L = np.hypot(*seg.T); keep = L > 0.1; q0, seg, L = q[:-1][keep], seg[keep], L[keep]
    if not len(L): continue
    cum = np.r_[0, np.cumsum(L)]; t = np.arange(0, cum[-1], 3.0); i = np.clip(np.searchsorted(cum, t, "right") - 1, 0, len(L) - 1); u = seg / L[:, None]; pos = q0[i] + u[i] * (t - cum[i])[:, None]
    # Smooth the drawn corners so grooming bends like a machine would drive it.
    k = np.hanning(15); k /= k.sum()
    if len(pos) > 20: pad = np.pad(pos, ((7, 7), (0, 0)), mode="edge"); pos = np.stack([np.convolve(pad[:, c], k, "valid") for c in (0, 1)], 1)
    d = np.gradient(pos, axis=0) if len(pos) > 1 else u[i]; d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; P.append(pos); D.append(d); S.append(base + t); base += cum[-1] + 137.0
P, D, S = map(np.concatenate, (P, D, S)); tree = cKDTree(P); res = np.zeros((H, W, 2), "<f4"); res[..., 0] = 999
x = meta["west"] + (np.arange(W) + .5) * 8; z = meta["north"] + (np.arange(H) + .5) * 8; X, Z = np.meshgrid(x, z); g = np.stack([X.ravel(), Z.ravel()], 1)
d, i = tree.query(g, distance_upper_bound=60, workers=6); ok = np.isfinite(d); r = g[ok] - P[i[ok]]; u = D[i[ok]]
res.reshape(-1, 2)[ok] = np.stack([-u[:, 1] * r[:, 0] + u[:, 0] * r[:, 1], S[i[ok]] + (r * u).sum(1)], 1); res.tofile(out/"lanes_8m.f32"); print("lanes", W, H, "covered", f"{ok.mean():.2%}", "km", round(base / 1000))
