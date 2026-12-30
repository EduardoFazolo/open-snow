"""What really grows where: IGN BD Foret v2 (open licence Etalab 2.0) -> one small picture, 8 m a pixel, on the axes of the game's map.
  python tools/trees/species.py <raw>            asks the surveys of `survey.from` in mountain.json (make.mjs does it) and writes species.png into the folder of the mountain; nothing where none of them knows
  python tools/trees/species.py <file.json>      the same from a file: the layer LANDCOVER.FORESTINVENTORY.V2:formation_vegetale for the box `near` of `survey`
Grey level = class * 16: 0 open ground or heath, 1 broad-leaved, 2 larch, 3 spruce and fir (also "one conifer, not a pine": larch has a class of its own), 4 mountain and stone pine, 5 mixed conifers,
6 mostly broad-leaved with conifers, 7 mostly conifers with broad-leaved, 8 open broad-leaved, 9 open mixed, 10 open conifers."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).parents[1]/"mountain")); from here import CRS, HERE, S as SURVEY, X0, X1, Y0, Y1
W, H, S = X1 - X0, Y1 - Y0, 8
def kind(c):
    for k, v in (("FF2-63", 2), ("FF2G61", 3), ("FF2-90", 3), ("FF2G58", 4), ("FF31", 6), ("FF32", 7), ("FF1", 1), ("FO1", 8), ("FO2", 10), ("FO3", 9), ("FF2", 5)):
        if c.startswith(k): return v
    return 0
def stands():
    if Path(sys.argv[1]).is_file(): return json.load(open(sys.argv[1]))["features"]
    from sources import ALL
    return next((ALL[n](sys.argv[1], CRS).stands((X0, Y0, X1, Y1)) for n in SURVEY.get("from", ()) if hasattr(ALL[n], "stands") and ALL[n].crs == CRS), None)
im = Image.new("L", (W // S, H // S), 0); all_ = stands()
if all_ is None: print("no survey here knows which tree grows where: the height above the sea decides"); sys.exit()
for f in all_:
    k = kind(f["properties"]["code_tfv"])
    if not k: continue
    for poly in f["geometry"]["coordinates"]:
        P = [[((p[0] - X0) / S, (Y1 - p[1]) / S) for p in r] for r in poly]; m = Image.new("1", im.size, 0); d = ImageDraw.Draw(m); d.polygon(P[0], fill=1)
        for h in P[1:]: d.polygon(h, fill=0)
        im.paste(k * 16, mask=m)
im.save(sys.argv[2] if len(sys.argv) > 2 else HERE/"species.png", optimize=True); print(np.bincount(np.asarray(im).ravel() // 16))
