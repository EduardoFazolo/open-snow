"""Piste snow ends where the village begins: takes it off the streets and from between the houses in data/baked/control_4m.rgba (the rule: `in_town` in tools/snow.py). Seconds. After every bake of the terrain, then
tools/resort/ways.mjs and `node tools/data.mjs put`.   uv run --no-project --with numpy --with scipy --with pillow python tools/town_snow.py <raw maps>"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import snow
D = Path(__file__).parent.parent/"data"/"baked"; RAW = Path(sys.argv[1]); meta = json.loads((D/"terrain.json").read_text()); E0, N0 = meta["origin_l93"]; H, W = meta["height"] // 2, meta["width"] // 2
ctl = np.fromfile(D/"control_4m.rgba", np.uint8).reshape(H, W, 4); was = ctl[..., 0].astype(np.float32) / 255
runs = [(p["pts"], snow.HALF.get(p["level"], 10) if p["kind"] == "downhill" else 5, p["area"]) for p in json.loads((D/"resort.json").read_text())["pistes"]]; streets = []
for f in json.loads((RAW/"vector"/"troncon_de_route.json").read_text()):
    q, g = f["properties"], f["geometry"]; k = q.get("nature") or ""
    if not any(n in k for n in ("chaussée", "Rond-point", "Bretelle")) or (q.get("position_par_rapport_au_sol") or "0") not in ("0", 0): continue
    for c in g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]: streets.append(([(p[0] - E0, N0 - p[1]) for p in c], float(q.get("largeur_de_chaussee") or 4.5) / 2, False))
box = np.fromfile(D/"buildings.box.f32", "<f4").reshape(-1, 6)[:, :5]
now = snow.in_town(was, runs, streets, box, meta["west"], meta["north"], meta["step"] * 2); ctl[..., 0] = np.round(np.clip(now, 0, 1) * 255); ctl.tofile(D/"control_4m.rgba")
print(f"piste snow taken away: {((was - now).clip(0)).sum() * 16 / 1e4:.1f} hectares in {int((was - now > .1).sum())} squares of 4 m; added: {(now - was).clip(0).sum():.2f}")
