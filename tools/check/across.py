"""Does a groomed run tilt sideways more than the bare ground under it? python3 tools/check/across.py <raw with true mnt> <baked>... [--save tests/bare_across.json]
Every 20 m along every groomed run: the tilt across the middle 10 m, averaged over 16 m of way, in the game and in the bare 1 m laser ground. --save writes the bare tilts for tests/scale.test.js."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
args = sys.argv[1:]; save = None
if "--save" in args: i = args.index("--save"); save = Path(args[i + 1]); del args[i:i + 2]
RAW, B = Path(args[0]), [Path(a) for a in args[1:]]; R = json.loads((B[-1] / "resort.json").read_text())["pistes"]; U = np.arange(-5, 6.)
P = [] # the same places, in the same order, as in tests/scale.test.js
for p in R:
    if p["kind"] != "downhill" or p.get("area") or p["level"] == "freeride": continue
    q = np.array(p["pts"], float)[:, :2]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; m = 10.
    while m < s[-1] - 10:
        t = m + np.arange(-8, 9, 4); x, z = np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1]); d = np.array([x[-1] - x[0], z[-1] - z[0]]); d /= np.hypot(*d) or 1; P.append((p, x, z, d)); m += 20
X = np.array([[x - d[1] * u for u in U] for _, x, z, d in P]); Z = np.array([[z + d[0] * u for u in U] for _, x, z, d in P])
def tilt(y): return np.degrees(np.arctan(((y - y.mean(1, keepdims=True)) * U[None, :, None]).sum(1) / (U ** 2).sum()).mean(1))
def bare():
    out = np.full(X.shape, np.nan); I, J = ((X - here.WEST) // 2000).astype(int) * 2000 + here.WEST, ((Z - here.NORTH) // 2000).astype(int) * 2000 + here.NORTH
    for a, b in sorted(set(zip(I.ravel().tolist(), J.ravel().tolist()))):
        f = RAW / "mnt" / f"{here.OX + a}_{here.OY - b - 2000}.bil"
        if f.exists(): k = (I == a) & (J == b); out[k] = nd.map_coordinates(np.memmap(f, "<f4", "r", shape=(2000, 2000)), [Z[k] - b - .5, X[k] - a - .5], order=1, mode="nearest")
    return tilt(out)
L = bare(); print(f"{len(P)} places of 20 m on groomed runs; bare ground known at {np.isfinite(L).sum()}")
for D in B:
    T = tilt(nd.map_coordinates(np.memmap(D / "height_2m.f32", "<f4", "r", shape=(here.H, here.W)), [(Z - here.NORTH) / 2 - .5, (X - here.WEST) / 2 - .5], order=1)); more = np.where(np.isfinite(L), np.abs(T) - np.abs(L), -9)
    print(f"== {D}\ntilts more than bare by over 1.5 degrees: {(more > 1.5).sum()} ({(more > 1.5).mean() * 100:.2f} %), over 3: {(more > 3).sum()} ({(more > 3).mean() * 100:.2f} %)")
    for i in np.argsort(-more)[:12]: p, x, z, _ = P[i]; print(f"  {p['name'] or 'no name'} ({p['level']}) at {x[2]:.0f}, {z[2]:.0f}: {T[i]:.1f}, bare {L[i]:.1f}")
if save: save.write_text(json.dumps(dict(note="tilt across the bare laser ground, tenths of a degree, written by tools/check/across.py --save", places=len(P), last=[round(float(v), 1) for v in (P[-1][1][2], P[-1][2][2])], tilt=np.round(L * 10).astype(int).tolist()), separators=(",", ":")) + "\n")
