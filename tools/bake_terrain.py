"""Raw survey tiles -> the game's winter terrain.

World axes: x = east, z = south, y = up, metres. Origin: `survey` in mountain.json.
One height grid feeds both physics and rendering, so they cannot disagree.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

sys.path.insert(0, str(Path(__file__).parent/"mountain")); from here import CRS, FILES, H, HIGH, LOW, ORIGIN, T, W, X0, Y1, belt, by_hand
RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True); S = 2; N = T // S

ground = np.empty((H, W), np.float32); canopy = np.empty((H, W), np.float32)
ICE = RAW/"vector"/"ice.json"; photo = None if ICE.exists() else np.empty((H, W, 3), np.uint8)  # the photo only says where ice is, and only where no map does

def load(xy):
    x, y = xy; k = f"{x}_{y}"
    r, c = (Y1 - y - T) // S, (x - X0) // S; sl = (slice(r, r + N), slice(c, c + N))
    a = np.fromfile(RAW/"mnt"/f"{k}.bil", "<f4").reshape(T, T)
    a = np.where((a > LOW) & (a < HIGH), a, np.nan)
    ground[sl] = a.reshape(N, 2, N, 2).mean((1, 3))
    m = np.fromfile(RAW/"mnh"/f"{k}.bil", "<f4").reshape(N, N)
    canopy[sl] = np.where((m > 0) & (m < 80), m, 0)
    if photo is not None: photo[sl] = np.asarray(Image.open(RAW/"ortho"/f"{k}.jpg").convert("RGB").resize((N, N), Image.BOX))

with ThreadPoolExecutor(4) as ex:
    list(ex.map(load, FILES))
hole = ~np.isfinite(ground)
print(f"holes {hole.mean():.6%}")
if hole.any():
    idx = nd.distance_transform_edt(hole, return_distances=False, return_indices=True)
    ground = ground[tuple(idx)]

def px(p): return ((p["lon"], p["lat"]))
from pyproj import Transformer
to_l93 = Transformer.from_crs(4326, CRS, always_xy=True)
osm = json.loads((RAW/"vector"/"osm_ski.json").read_text())["elements"]
fixes = by_hand("run_fixes.json", {})  # runs traced by hand where OSM leaves the real track
mask = Image.new("L", (W, H), 0); draw = ImageDraw.Draw(mask); runs = []
for e in osm:
    t = e.get("tags", {})
    if e["type"] != "way" or t.get("piste:type") not in ("downhill", "connection", "snow_park", "sled"): continue
    if t.get("piste:difficulty") == "freeride" or t.get("piste:grooming") == "backcountry": continue
    E_, N_ = to_l93.transform([p["lon"] for p in e["geometry"]], [p["lat"] for p in e["geometry"]]); fix = fixes.get(str(e["id"]))
    q = [((a - X0) / S, (Y1 - b) / S) for a, b in zip(E_, N_)]
    if not fix and (t.get("area") == "yes" or (len(q) > 3 and q[0] == q[-1])): draw.polygon(q, fill=255)
    else: runs.append(dict(id=str(e["id"]), kind=t["piste:type"], level=t.get("piste:difficulty", ""), traced=bool(fix), deep=(fix or {}).get("deep"), pts=fix["pts"] if fix else [(a - ORIGIN[0], ORIGIN[1] - b) for a, b in zip(E_, N_)]))
npiste = len(runs)
import ropes  # what the laser took for trees under a lift is its rope: kept for bake_resort.py, which plants the trees
hung = []
for e in osm:
    k = e.get("tags", {}).get("aerialway")
    if e["type"] == "way" and k: E_, N_ = to_l93.transform([p["lon"] for p in e["geometry"]], [p["lat"] for p in e["geometry"]]); hung.append((k, [(a - ORIGIN[0], ORIGIN[1] - b) for a, b in zip(E_, N_)]))
rope = ropes.seen(canopy > 2, hung, X0 - ORIGIN[0], -(Y1 - ORIGIN[1])); canopy[rope] = 0; np.packbits(rope).tofile(OUT/"ropes.bits"); print("ropes that looked like trees:", int(rope.sum()), "cells"); del rope
for f in json.loads((RAW/"vector"/"troncon_de_route.json").read_text()):  # streets are ploughed level
    k = f["properties"].get("nature") or ""; g = f["geometry"]
    if not any(n in k for n in ("chaussée", "Rond-point", "Bretelle")) or (f["properties"].get("position_par_rapport_au_sol") or "0") not in ("0", 0): continue
    for i, c in enumerate(g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]): runs.append(dict(id=f"road{len(runs)}", kind="road", level="", traced=False, wide=float(f["properties"].get("largeur_de_chaussee") or 4.5), pts=[(q[0] - ORIGIN[0], ORIGIN[1] - q[1]) for q in c]))
sys.path.insert(0, str(Path(__file__).parent)); import snow
slope = np.empty_like(ground)
for to, of, at in snow.bands(H, 1): gy, gx = np.gradient(ground[of], S); slope[to] = np.degrees(np.arctan(np.hypot(gx, gy)))[at]
off = snow.lay(ground, slope); field = nd.gaussian_filter(np.asarray(mask, np.float32) / 255, 2.0)
for to, of, at in snow.bands(H, 8): off[to] = off[to] * (1 - field[to]) + np.clip(nd.gaussian_filter(ground[of], 2.0)[at] + 1.1, ground[to] + .15, ground[to] + 2.6) * field[to]  # open areas, within the groomer's own bounds: smoothed across a cliff that stands in one, the snow dug into its top and hung at its foot
height, deck, lines = snow.groom(ground, off, runs, X0 - ORIGIN[0], -(Y1 - ORIGIN[1]), slope=nd.gaussian_filter(slope, .7)); bad = snow.faults(ground, height, lines, X0 - ORIGIN[0], -(Y1 - ORIGIN[1])); print("groomer faults in hectares, all must be 0:", bad); assert max(bad.values()) < .05, bad; del off; height = height.astype(np.float32); deck = snow.skied(deck, slope, canopy); groomed = np.maximum(field, deck).astype(np.float32)
(OUT/"run_lines.json").write_text(json.dumps({k: v for k, v in lines.items() if not k.startswith("road")}))

del deck, field
if photo is None:  # mapped outlines, where there are some: a photo has shade, summer snow and borders
    ice = Image.new("L", (W, H), 0); draw = ImageDraw.Draw(ice)
    for r in json.loads(ICE.read_text()): draw.polygon([((a - X0) / S, (Y1 - b) / S) for a, b in r], fill=int(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])) > 0))  # the other way round: an island of rock
    glacier = nd.gaussian_filter(np.asarray(ice, np.float32), 4)
else:
    rgb = photo.astype(np.float32) / 255; bright = rgb.mean(2); sat = rgb.max(2) - rgb.min(2); del rgb
    glacier = nd.gaussian_filter(((bright > 0.72) & (sat < 0.12) & (ground > belt(2700))).astype(np.float32), 4)
del photo
rock = np.clip((slope - 40) / 16, 0, 1) * (1 - groomed)
trees = np.clip(canopy / 30, 0, 1)
# A crevasse wall a few metres high is ice and snow, not rock. Only sizeable cliffs inside the glacier outline stay bare.
from scipy import ndimage
lab, n = ndimage.label((rock > 0.12) & (glacier > 0.5), np.ones((3, 3))); small = np.bincount(lab.ravel(), minlength=n + 1) * 4 < 900; small[0] = False; rock[small[lab]] = 0; del lab, canopy, slope

height.tofile(OUT/"height_2m.f32")
with open(OUT/"control_4m.rgba", "wb") as f:
    for to, _, _ in snow.bands(H, 0): ctl = np.stack([m[to] for m in (groomed, rock, trees, glacier)], -1); half = np.clip(ctl, 0, 1).reshape(-1, 2, W // 2, 2, 4).mean((1, 3)); (half * 255).round().astype(np.uint8).tofile(f)
(OUT/"terrain.json").write_text(json.dumps(dict(width=W, height=H, step=S, origin_l93=ORIGIN,
    west=X0 - ORIGIN[0], north=-(Y1 - ORIGIN[1]), min=float(height.min()), max=float(height.max()))))
print("grid", W, H, "range", height.min(), height.max(), "pistes", npiste, "snow depth pct", np.percentile(height - ground, [1, 50, 99]).round(2))

look = np.empty((H, W, 3), np.uint8)
for to, of, at in snow.bands(H, 1):
    hy, hx = (m[at] for m in np.gradient(height[of], S)); n = np.sqrt(1 + hx**2 + hy**2)
    lit = np.clip((0.55 * -hx + 0.45 * -hy + 0.7) / n, 0, 1)[..., None]
    img = (0.25 + 0.75 * lit) * np.array([0.95, 0.97, 1.0]); img *= 1 - 0.55 * rock[to][..., None]
    img = img * (1 - 0.7 * trees[to][..., None]); g = 0.45 * groomed[to][..., None]; img = img * (1 - g) + g * np.array([0.1, 0.45, 1.0]); look[to] = np.clip(img, 0, 1) * 255
Image.fromarray(look).resize((W // 5, H // 5), Image.BOX).save(OUT/"preview.png")
