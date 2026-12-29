"""Ploughed roads from IGN BD TOPO, and street lamps along the village ones. 4 m grid: road amount, warm light at night."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import OX, OY
RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2]); m = json.loads((OUT/"terrain.json").read_text()); W, H = m["width"], m["height"]
hgt = np.fromfile(OUT/"height_2m.f32", "<f4").reshape(H, W); mask = Image.new("L", (W, H), 0); d = ImageDraw.Draw(mask); houses = np.fromfile(OUT/"houses.f32", "<f4").reshape(-1, 2)  # whole houses, not the parts their roofs are cut into
from scipy.spatial import cKDTree
near = cKDTree(houses); lamps, n = [], 0
for f in json.loads((RAW/"vector"/"troncon_de_route.json").read_text()):
    p = f["properties"]; kind = p.get("nature") or ""
    if not any(k in kind for k in ("chaussée", "Rond-point", "Bretelle")): continue
    g = f["geometry"]
    for line in (g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]):
        q = np.array([(c[0] - OX, OY - c[1]) for c in line]); wide = float(p.get("largeur_de_chaussee") or 4.5); n += 1
        d.line([((x - m["west"]) / 2, (z - m["north"]) / 2) for x, z in q], fill=255, width=max(2, round(wide / 2)), joint="curve")
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        for t in np.arange(12, L[-1], 27.0):
            i = min(np.searchsorted(L, t, "right") - 1, len(q) - 2); u = (q[i + 1] - q[i]) / max(L[i + 1] - L[i], 1e-6); s = 1 if int(t / 27) % 2 else -1; c = q[i] + u * (t - L[i]) + np.array([-u[1], u[0]]) * s * (wide / 2 + 1.1)
            if near.query(c)[0] < 38: lamps.append(c)
lamps = np.array(lamps); keep = np.ones(len(lamps), bool)
for a, b in cKDTree(lamps).query_pairs(15): keep[max(a, b)] = False
lamps = lamps[keep]; px = ((lamps - [m["west"], m["north"]]) / 2).astype(int); ok = (px > 0).all(1) & (px[:, 0] < W) & (px[:, 1] < H); lamps, px = lamps[ok], px[ok]
np.stack([lamps[:, 0], hgt[px[:, 1], px[:, 0]], lamps[:, 1]], 1).astype("<f4").tofile(OUT/"lamps.f32")
road = nd.gaussian_filter(np.asarray(mask, np.float32) / 255, 0.6).reshape(H // 2, 2, W // 2, 2).mean((1, 3)); pool = np.zeros((H // 2, W // 2), np.float32); np.add.at(pool, (px[:, 1] // 2, px[:, 0] // 2), 1.0); glow = np.clip(nd.gaussian_filter(pool, 1.5) * 13 + nd.gaussian_filter(pool, 6) * 26, 0, 1)
(np.stack([road, glow], -1) * 255).round().astype(np.uint8).tofile(OUT/"roads_4m.rg8"); print("roads", n, "lamps", len(lamps))
