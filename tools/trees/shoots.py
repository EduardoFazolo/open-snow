"""Where the shoots run on every twig that carries needles: the skeleton under the pictures, for the real needles of the nearest boughs (src/trees/needles.js).

  python tools/trees/shoots.py        writes public/trees/shoots.json; needs numpy only. Run it after build.py.

It grows the very same twigs with build.py's own code and the same chance numbers, and keeps only their wood: four points a shoot, in tenths of a millimetre.
`w`, `h`: size of the twig's picture in dots. By these the game finds which twig a sheet shows, so nothing has to be kept in step by hand."""
import json
from pathlib import Path
import numpy as np
here = Path(__file__).parent; out = here.parents[1] / "public/trees/shoots.json"; src = (here / "build.py").read_text(encoding="utf8")
cut = lambda a, b: src[src.index(a):src.index(b)]
SPECIES = json.loads((here / "species.json").read_text())["species"]; NEAR = 1 / .0007
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9); V3 = lambda *a: np.array(a, np.float64)
exec(cut("class Blades:", "def picture(")); exec(cut("def line(", "# ---- the shared picture"))
shoots, plain = [], wood
def wood(B, P, w0, w1, col, r): shoots.append((P, w0, w1)); plain(B, P, w0, w1, col, r)
R = {}
for name, s in SPECIES.items():
    if not s["evergreen"]: continue
    c = s.get("close", s); kind = name + ":close"; SPECIES_ = c["twig"]; SPECIES = dict(SPECIES); SPECIES[kind] = c; leaf = SPECIES_["leaf"]; twigs = []
    for i, L in enumerate(c["twigs"]):
        shoots.clear(); bl, half = twig(kind, L, 100 + i * 7 + len(kind)); half = min(half, float(np.abs(np.r_[bl[0][:, 0], bl[1][:, 0]]).max()) + .004); z1 = max(L, float(bl[1][:, 2].max())) + .006
        S = []
        for P, w0, w1 in shoots: # twig() draws an axis before what grows on it; how bare its foot is comes from its level
            lv = next(j for j, l in enumerate(SPECIES_["levels"]) if tuple(l["thick"]) == (w0, w1)); l = SPECIES_["levels"][lv]; t = np.linspace(0, 1, len(P)); Q = np.stack([np.interp(np.linspace(0, 1, 4), t, P[:, a]) for a in range(3)], 1)
            S.append([lv, *np.round(Q.ravel() * 1e4).astype(int).tolist()])
        twigs.append(dict(w=int(round(2 * half / .0007)), h=int(round((z1 + .02) / .0007)), half=round(half, 4), z=[-.02, round(z1, 4)], shoots=S)); print(name, L, len(S), "shoots", twigs[-1]["w"], twigs[-1]["h"], round(sum(np.linalg.norm(np.diff(P, axis=0), axis=1).sum() for P, _, _ in shoots), 2), "m")
    R[name] = dict(bark=SPECIES_["bark"], leaf=leaf, levels=[dict(thick=l["thick"], leaves=l["leaves"], bare=l.get("bare", 0)) for l in SPECIES_["levels"]], twigs=twigs)
out.write_text(json.dumps(R, separators=(",", ":"))); print(out.stat().st_size, "bytes")
