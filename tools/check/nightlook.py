"""The light of the village at dusk against the reference walk (docs/VILLAGE.md): the table, from four pictures. Numbers are the finished picture, 0 to 255.
DAY=clear FACE=1 bash tools/turn.sh node tools/check/village.mjs <port> <prefix> 17.6 avenue,north,middle,second   then   python tools/check/nightlook.py <prefix> [hour 176] [prefix to compare]
The .json beside each picture says what lies where (snow so many metres from a lamp, road, sky); of all such points the median is taken, so somebody who stands in front of a few does not count."""
import json, sys
import numpy as np
from PIL import Image
PLACES = ("avenue", "north", "middle", "second"); LUM = np.array([.2126, .7152, .0722])
FILM = {"whole <25 25- 60- 120- >200": "11.3 53.1 24.9 9.3 1.4", "lower half 120 to 200": "17 to 22", "snow under an orange lamp": "250 208 144", "snow 5 m from it": "174 137 110", "snow 12 m from it": "118 100 102", "snow out of reach": "35 46 60", "high sky": "12 53 110", "sky at the ridge": "16 59 116",
        "far snowy slope": "15 51 107", "forest on it": "nearly black", "asphalt dry-looking": "42 34 32", "asphalt wet": "55 51 44", "asphalt, orange streak": "216 191 124", "halo at 1 core": "134 104 49", "halo at 1.5": "94 68 42", "halo at 2": "58 48 47", "globe, outer part": "188 249 255", "pale facade lit": "102 70 54", "pale facade unlit": "70 66 80", "lit shop window": "236 237 227", "bank, rough 2 4 8 16 32 px": "7.3 12.1 16.7 18.0 19.9"}
BANK = ("avenue", 650, 640, 760, 800) # trodden snow close by; how much its brightness changes over so many pixels of a picture 960 wide
# Pale walls stand still in the same four views (FACE=1): place, left, top, right, bottom.
WALLS = {"pale facade lit": [("avenue", 1440, 300, 1560, 390), ("avenue", 1190, 370, 1215, 410)], "pale facade unlit": [("middle", 10, 95, 110, 128), ("avenue", 40, 5, 110, 50)]}

def table(pre, hour):
    got, all_, low = {}, [], []
    add = lambda k, v: got.setdefault(k, []).extend(v)
    for place in PLACES:
        try: im = np.asarray(Image.open(f"shots/{pre}_{place}_{hour}.png").convert("RGB"), float); S = json.load(open(f"shots/{pre}_{place}_{hour}.json"))
        except FileNotFoundError: continue
        H, W = im.shape[:2]; at = lambda x, y, r=2: im[max(int(y) - r, 0):int(y) + r + 1, max(int(x) - r, 0):int(x) + r + 1].reshape(-1, 3).mean(0); Y = im @ LUM; all_.append(Y.ravel()); low.append(Y[H // 2:].ravel())
        for x, y, hi, lo, d, way, el in S["ground"]:
            c = at(x, y)
            if way < 2 and d < 90:
                if hi < 2.6: add("snow under an orange lamp", [c])
                elif 4.3 < hi < 5.7: add("snow 5 m from it", [c])
                elif 11 < hi < 13 and lo > 9: add("snow 12 m from it", [c])
                elif hi > 27 and lo > 27: add("snow out of reach", [c])
            elif way == 2 and d < 45: add("road", [c])
            elif d > 600 and el > 4 and place == "north" and x < W * .3: add("slope", [c])
        top = max((y for x, y, e in S["sky"]), default=0)
        for x, y, e in S["sky"]:
            c = at(x, y)
            if c[2] > 2 * c[0] and c[2] > 1.3 * c[1]: add("high sky" if e > 22 else "sky at the ridge" if e < 9 else "-", [c])
        for x, y, kind, d, m in S["lamps"]:
            if kind == 0 and 14 < d < 70:
                for n, k in ((1, "halo at 1 core"), (1.5, "halo at 1.5"), (2, "halo at 2")): r = n * .55 * m; add(k, [at(x + r * u, y + r * v, 1) for u, v in ((-1, 0), (1, 0), (-.7, -.7), (.7, -.7)) if 2 < x + r * u < W - 2 and 2 < y + r * v < H - 2])
            if kind == 1 and d < 30: add("globes", [np.r_[at(x + s * .45 * m * q + .16 * m * u, y + .16 * m * v, 0)] for q in (1,) for s in (-1, 1) for u, v in ((-1, 0), (1, 0), (0, -1)) if 2 < x + s * .45 * m + .16 * m * u < W - 2 and 2 < y + .16 * m * v < H - 2])
        for x, y, d, m in S["shops"]: add("lit shop window", [at(x + .5 * m * u, y + .3 * m * v, 2) for u in (-1, 0, 1) for v in (-1, 0, 1) if 3 < x + .5 * m * u < W - 3])
        for k, l in WALLS.items(): add(k, [im[t:b, a:r].reshape(-1, 3).mean(0) for p, a, t, r, b in l if p == place])
    out = {}; Y = np.concatenate(all_); L = np.concatenate(low); share = lambda v, e: [100 * np.mean((v >= a) & (v < b)) for a, b in zip(e, e[1:])]
    out["whole <25 25- 60- 120- >200"] = " ".join(f"{v:.1f}" for v in share(Y, (0, 25, 60, 120, 200, 256))); out["lower half 120 to 200"] = f"{share(L, (120, 200))[0]:.1f}"
    say = lambda v: " ".join(f"{x:.0f}" for x in v); part = lambda v, a, b: np.mean(sorted(v, key=lambda c: c @ LUM)[int(len(v) * a):max(int(len(v) * b), int(len(v) * a) + 1)], 0)
    if "road" in got:
        v = got.pop("road"); out["asphalt dry-looking"] = say(part(v, .15, .35)); out["asphalt wet"] = say(part(v, .55, .75)); w = [c for c in v if c[0] > c[2] + 35]
        if w: out["asphalt, orange streak"] = say(part(w, .985, 1))
    if "slope" in got: v = got.pop("slope"); out["far snowy slope"] = say(part(v, .75, .95)); out["forest on it"] = say(part(v, .03, .08))
    if "globes" in got: out["globe, outer part"] = say(part(got.pop("globes"), .4, .8))
    if "lit shop window" in got: out["lit shop window"] = say(part(got.pop("lit shop window"), .7, .95))
    for k, v in got.items(): out[k] = say(np.median(v, 0))
    a = np.asarray(Image.open(f"shots/{pre}_{BANK[0]}_{hour}.png").convert("RGB").resize((960, 540), Image.LANCZOS)) @ LUM; l, t, r, b = (round(v * .6) for v in BANK[1:]); a = a[t:b, l:r]
    out["bank, rough 2 4 8 16 32 px"] = " ".join(f"{(abs(a[:, d:] - a[:, :-d]).mean() + abs(a[d:] - a[:-d]).mean()) / 2:.1f}" for d in (2, 4, 8, 16, 32))
    return out

if __name__ == "__main__":
    pre, hour, other = (sys.argv[1:] + ["176", ""][len(sys.argv) - 2:])[:3]; new = table(pre, hour); old = table(other, hour) if other else {}
    print(f"{'':30}{other or '':>28}{pre:>28}{'film':>28}")
    for k in FILM: print(f"{k:30}{old.get(k, ''):>28}{new.get(k, '-'):>28}{FILM[k]:>28}")
