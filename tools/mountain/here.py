"""The mountain a bake works on: MOUNTAIN=<id> python3 tools/bake_..., else the first of mountains/index.json (src/mountain.js does the same for the game).
Every number that belongs to one place comes from here, out of `survey` in its mountain.json (docs/MOUNTAINS.md says what each one means); what was measured by hand lies beside it in survey/."""
import json, os
from pathlib import Path
MOUNTAINS = Path(__file__).resolve().parents[2]/"mountains"
ID = os.environ.get("MOUNTAIN") or json.loads((MOUNTAINS/"index.json").read_text())[0]
HERE = MOUNTAINS/ID; M = json.loads((HERE/"mountain.json").read_text(encoding="utf8")); S = M["survey"]

MAPS = MOUNTAINS.parent/M.get("maps", {}).get("at", f"/mountains/{ID}/maps/").strip("/")  # where its maps lie
CRS = S["crs"]                           # the survey's grid, an EPSG number, in metres
OX, OY = ORIGIN = tuple(S["origin"])     # what lies at x = 0, z = 0 of the game, east and north in that grid. x = east - OX, z = OY - north
X0, Y0, X1, Y1 = S["near"]               # the near map: west, south, east and north edge; its sides are whole numbers of T
T = 2000                                 # one file of the near map, metres
W, H = (X1 - X0) // 2, (Y1 - Y0) // 2    # its cells of 2 m
WEST, NORTH = X0 - OX, OY - Y1           # its corner in the game
WIDE, FAR = ((OX - r, OY - r, OX + r, OY + r) for r in (20000, 50000))  # the wide and the far map: 40 and 100 km round the origin
(WIDE0, WIDE1), (FAR0, FAR1) = (M["maps"][k] for k in ("wide", "far"))  # their 16 bits: metres at 0, metres a step
COUNTRY = M.get("country", "")             # two letters: which language names are taken in
LOW, HIGH = S["heights"]                 # what is lower or higher than this in the survey's laser tiles is a hole, not ground
WMS, WFS, LAYERS = S.get("wms"), S.get("wfs"), S.get("layers", {})  # where the pictures and the outlines come from, if one server has them all (France); elsewhere `from` names the sources (sources.py)
PICTURE = f"{WMS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:{CRS}"
OUTLINE = f"{WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:{CRS}"
FILES = [(x, y) for x in range(X0, X1, T) for y in range(Y0, Y1, T)]  # the south-west corners of the near map's files

def belt(y): return y + M["treeline"] - 2000   # a height that belongs to a belt of the mountain, as in src/mountain.js
def by_hand(name, none): f = HERE/"survey"/name; return json.loads(f.read_text(encoding="utf8")) if f.exists() else none
def to_map():
    """A function from longitudes and latitudes to x and z of the game."""
    from pyproj import Transformer
    t = Transformer.from_crs(4326, CRS, always_xy=True)
    def f(lon, lat): a, b = t.transform(lon, lat); return a - OX, OY - b
    return f
