"""Raw IGN tiles -> the game's winter terrain.

World axes: x = east, z = south, y = up, metres. Origin = Lambert-93 (952000, 6439000).
One height grid feeds both physics and rendering, so they cannot disagree.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
X0, X1, Y0, Y1, T, S = 943000, 961000, 6431000, 6447000, 2000, 2
W, H, N = (X1 - X0) // S, (Y1 - Y0) // S, T // S
ORIGIN = (952000, 6439000)

ground = np.empty((H, W), np.float32); canopy = np.empty((H, W), np.float32)
photo = np.empty((H, W, 3), np.uint8)

def load(xy):
    x, y = xy; k = f"{x}_{y}"
    r, c = (Y1 - y - T) // S, (x - X0) // S; sl = (slice(r, r + N), slice(c, c + N))
    a = np.fromfile(RAW/"mnt"/f"{k}.bil", "<f4").reshape(T, T)
    a = np.where((a > 300) & (a < 4500), a, np.nan)
    ground[sl] = a.reshape(N, 2, N, 2).mean((1, 3))
    m = np.fromfile(RAW/"mnh"/f"{k}.bil", "<f4").reshape(N, N)
    canopy[sl] = np.where((m > 0) & (m < 80), m, 0)
    photo[sl] = np.asarray(Image.open(RAW/"ortho"/f"{k}.jpg").convert("RGB").resize((N, N), Image.BOX))

with ThreadPoolExecutor(6) as ex:
    list(ex.map(load, [(x, y) for x in range(X0, X1, T) for y in range(Y0, Y1, T)]))
hole = ~np.isfinite(ground)
print(f"holes {hole.mean():.6%}")
if hole.any():
    idx = nd.distance_transform_edt(hole, return_distances=False, return_indices=True)
    ground = ground[tuple(idx)]

def px(p): return ((p["lon"], p["lat"]))
from pyproj import Transformer
to_l93 = Transformer.from_crs(4326, 2154, always_xy=True)
osm = json.loads((RAW/"vector"/"osm_ski.json").read_text())["elements"]
fixes = json.loads((Path(__file__).parent/"run_fixes.json").read_text())  # runs traced by hand where OSM leaves the real track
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
for f in json.loads((RAW/"vector"/"troncon_de_route.json").read_text()):  # streets are ploughed level
    k = f["properties"].get("nature") or ""; g = f["geometry"]
    if not any(n in k for n in ("chaussée", "Rond-point", "Bretelle")) or (f["properties"].get("position_par_rapport_au_sol") or "0") not in ("0", 0): continue
    for i, c in enumerate(g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]): runs.append(dict(id=f"road{len(runs)}", kind="road", level="", traced=False, wide=float(f["properties"].get("largeur_de_chaussee") or 4.5), pts=[(q[0] - ORIGIN[0], ORIGIN[1] - q[1]) for q in c]))
sys.path.insert(0, str(Path(__file__).parent)); import snow
gy, gx = np.gradient(ground, S); slope = np.degrees(np.arctan(np.hypot(gx, gy))); off = snow.lay(ground, slope)
field = nd.gaussian_filter(np.asarray(mask, np.float32) / 255, 2.0); off = off * (1 - field) + (nd.gaussian_filter(ground, 2.0) + 1.1) * field  # open areas
height, deck, lines = snow.groom(ground, off, runs, X0 - ORIGIN[0], -(Y1 - ORIGIN[1]), slope=nd.gaussian_filter(slope, .7)); bad = snow.faults(ground, height, lines, X0 - ORIGIN[0], -(Y1 - ORIGIN[1])); print("groomer faults in hectares, all must be 0:", bad); assert max(bad.values()) < .05, bad; deck = snow.skied(deck, slope, canopy); height = height.astype(np.float32); groomed = np.maximum(field, deck).astype(np.float32)
(OUT/"run_lines.json").write_text(json.dumps({k: v for k, v in lines.items() if not k.startswith("road")}))

rgb = photo.astype(np.float32) / 255
bright = rgb.mean(2); sat = rgb.max(2) - rgb.min(2)
glacier = nd.gaussian_filter(((bright > 0.72) & (sat < 0.12) & (ground > 2700)).astype(np.float32), 4)
rock = np.clip((slope - 40) / 16, 0, 1) * (1 - groomed)
trees = np.clip(canopy / 30, 0, 1)
# A crevasse wall a few metres high is ice and snow, not rock. Only sizeable cliffs inside the glacier outline stay bare.
from scipy import ndimage
lab, n = ndimage.label((rock > 0.12) & (glacier > 0.5), np.ones((3, 3))); small = np.bincount(lab.ravel(), minlength=n + 1) * 4 < 900; small[0] = False; rock[small[lab]] = 0
ctl = np.stack([groomed, rock, trees, glacier], -1)

height.tofile(OUT/"height_2m.f32")
half = np.clip(ctl, 0, 1).reshape(H // 2, 2, W // 2, 2, 4).mean((1, 3)); (half * 255).round().astype(np.uint8).tofile(OUT/"control_4m.rgba")
(OUT/"terrain.json").write_text(json.dumps(dict(width=W, height=H, step=S, origin_l93=ORIGIN,
    west=X0 - ORIGIN[0], north=-(Y1 - ORIGIN[1]), min=float(height.min()), max=float(height.max()))))
for name, lon, lat in [("village", 6.1236, 45.007), ("glacier", 6.23, 45.003)]:
    a, b = to_l93.transform(lon, lat); print(name, "game height", round(float(height[int((Y1 - b) / S), int((a - X0) / S)]), 1))
print("grid", W, H, "range", height.min(), height.max(), "pistes", npiste, "snow depth pct", np.percentile(height - ground, [1, 50, 99]).round(2))

hy, hx = np.gradient(height, S); n = np.sqrt(1 + hx**2 + hy**2)
lit = np.clip((0.55 * -hx + 0.45 * -hy + 0.7) / n, 0, 1)[..., None]
img = (0.25 + 0.75 * lit) * np.array([0.95, 0.97, 1.0]); img *= 1 - 0.55 * rock[..., None]
img = img * (1 - 0.7 * trees[..., None]); g = 0.45 * groomed[..., None]; img = img * (1 - g) + g * np.array([0.1, 0.45, 1.0])
Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((W // 5, H // 5), Image.BOX).save(OUT/"preview.png")
