"""Where the names over the shops hang. Every name stands over the panes of its own shop, on the wall it belongs to: before the rail where a balcony hangs over the shop, and beside whatever part of a house stands in front of the wall.
And no shop looks out over a roof: a wall that begins on top of a lower part of its house keeps ordinary windows.
houses.py calls both at its end. Alone, for shells that are baked already (seconds, needs no raw data):  python tools/resort/signs.py [data/baked]   then: node tools/resort/spill.mjs, tools/data.mjs put"""
import json, re, sys
from pathlib import Path
import numpy as np
UNIT, TALL, OFF, OVER = 2.75, .52, .16, 2.68  # units of a storey; height of a name, how far before the wall, how many units over the floor
SILLS, HEADS = ([float(v) for v in re.search(rf"const {n} = \[(.*?)\]", (Path(__file__).parents[2]/"src/resort/architecture.js").read_text(encoding="utf8"))[1].split(",")] for n in ("sills", "heads"))  # of the ten styles of windows

def short(name, most=30):
    """A name as it is painted over a door: whole words only. What stands in brackets or behind a dash goes first."""
    name = " ".join(name.split())
    for cut in (r"\s*\(.*$", r"\s+[-–|]\s.*$"):
        if len(name) > most: name = re.sub(cut, "", name)
    while len(name) > most and " " in name: name = re.sub(r"(\s+(-|–|&|et|de|des|du|la|le|les|l'|d'))+$", "", name.rsplit(" ", 1)[0], flags=re.I)
    return name

def walls(V):
    """Every wall with windows as src/resort/details.js reads it: first corner, floor, metres to a unit, length, what is written in its first normal."""
    a = np.flatnonzero((V[:, 8] == 0) & (V[:, 6] == 0) & (V[:, 7] < 0) & (V[:, 4] >= 8)); a = a[a + 3 < len(V)]
    up = (V[a + 2, 1] - V[a, 1]) / (V[a + 2, 7] - V[a, 7])
    return dict(at=a, p=V[a][:, [0, 2]], floor=V[a, 1] - V[a, 7] * up, up=up, out=V[a][:, [3, 5]], t=np.stack([V[a, 5], -V[a, 3]], 1), L=V[a + 1, 6], says=V[a, 4].astype(int), seed=V[a, 9], top=V[a + 2, 1])

def no_shops_on_roofs(V, height):
    """The survey calls the whole house commercial (32); only a wall that stands on the ground may take that for shops. height(x, z): the snow."""
    W = walls(V); n = 0
    for i in np.flatnonzero(W["says"] & 32):
        m = W["p"][i] + W["t"][i] * W["L"][i] / 2 + W["out"][i] * .6
        if W["floor"][i] - height(*m) > 1.9: V[W["at"][i], 4] -= 32; n += 1
    return n

def seat(signs, V, I, houses):
    """signs: [name, x, z, height, tx, tz, wide] each; comes back the same with the places put right. houses: [seed, style] of each."""
    seeds = np.array([h[0] for h in houses])
    W = walls(V); P = V[I.reshape(-1, 3)]; kind = P[:, :, 8].max(1); P = P[:, :, :3]; mid = P.mean(1); span = np.abs(P - mid[:, None]).max((1, 2)); out, moved, taken = [], dict(floor=0, rail=0, aside=0, narrower=0, still=0), {}
    for name, x, z, y, tx, tz, w in signs:
        t = np.array([tx, tz]); o = np.array([-tz, tx]); d = np.array([x, z]) - W["p"]
        along = (d * W["t"]).sum(1); off = (d * W["out"]).sum(1)
        fits = np.flatnonzero((W["says"] & 16 > 0) & (np.abs(off - OFF) < .1) & (along > 0) & (along < W["L"]) & ((W["t"] @ t) > .999) & (W["floor"] < y) & (W["top"] > y - 2))
        if not len(fits): out.append([name, x, z, y, tx, tz, w]); continue
        k = fits[np.argmin(np.abs(W["floor"][fits] + OVER * W["up"][fits] - y))]; a, L, s = W["p"][k], W["L"][k], along[k]
        style = houses[np.abs(seeds - W["seed"][k]).argmin()][1]; sill = UNIT + SILLS[style] - .055 * (HEADS[style] - SILLS[style])  # the foot of the sill above
        high = W["floor"][k] + min(OVER * W["up"][k], sill * W["up"][k] - TALL / 2 - .02); moved["floor"] += abs(high - y) > .1; near = np.hypot(mid[:, 0] - a[0] - t[0] * L / 2, mid[:, 2] - a[1] - t[1] * L / 2) < L / 2 + 8 + span
        Q = P[near]; K = kind[near]; q = np.stack([(Q[:, :, [0, 2]] - a) @ t, Q[:, :, 1], (Q[:, :, [0, 2]] - a) @ o], 2)
        # What stands before this wall, up to 3 m: cut into points 15 cm apart, or a large face would count where it is not.
        front = (q[:, :, 2].max(1) > OFF) & (q[:, :, 2].min(1) < 3) & (q[:, :, 1].max(1) > high - .4) & (q[:, :, 1].min(1) < high + 1.4) & (q[:, :, 0].max(1) > -.5) & (q[:, :, 0].min(1) < L + .5)
        dots = [np.zeros((0, 4))]
        for f, c in zip(q[front], K[front]):
            n = int(np.clip(np.ceil(max(np.linalg.norm(f[1] - f[0]), np.linalg.norm(f[2] - f[0]), np.linalg.norm(f[2] - f[1])) / .15), 1, 260)); i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1), indexing="ij"); g = i + j <= n; u, v = i[g] / n, j[g] / n
            r = f[0] + (f[1] - f[0]) * u[:, None] + (f[2] - f[0]) * v[:, None]; dots.append(np.c_[r, np.full(len(r), c)][(r[:, 2] > OFF - .05) & (r[:, 2] < 3) & (np.abs(r[:, 1] - high - .4) < 1.2)])
        dots = np.concatenate(dots); hung = np.isin(dots[:, 3], (3, 4)) & (dots[:, 2] < 2.6); rail, solid = dots[hung], dots[~hung & np.isin(dots[:, 3], (0, 1, 2, 11))]
        def place(s, w, down):
            """How it would hang there: how much stands in its way, height, how far out."""
            r = rail[np.abs(rail[:, 0] - s) < w / 2 + .05]; h, f = high - down, OFF
            if len(r) > 3: f = r[:, 2].max() + .05; h = r[:, 1].min() + .1 + .23  # on the edge of the slab and the foot of the rail
            b = solid[(np.abs(solid[:, 0] - s) < w / 2 + .06) & (np.abs(solid[:, 1] - h) < TALL / 2 + .02) & (solid[:, 2] > f - .06)]
            others = any(abs(s - p) < (w + e) / 2 + .1 for p, e in taken.get(k, []))
            return len(b) + 1e4 * others + 100 * (f == OFF and h + TALL / 2 > W["top"][k] + .2), h, f
        # The nearest free place: a little lower, under an eave, rather than far away; narrower only where it must be.
        tries = sorted((abs(c - s) + 2 * down + 12 * (1 - q), c, w * q, down) for q in (1, .85, .7) if q == 1 or w * q >= .9 for down in (0, .2, .4, .6) for c in np.r_[s, np.arange(w * q / 2 + .1, L - w * q / 2 - .1, .15)])
        best = None
        for _, c, wide, down in tries:
            b, h, f = place(c, wide, down)
            if best is None or b < best[0]: best = (b, c, wide, h, f)
            if not b: break
        b, c, wide, h, f = best; moved["rail"] += f > OFF; moved["aside"] += abs(c - s) > .05; moved["narrower"] += wide < w; moved["still"] += b > 0; taken.setdefault(k, []).append((c, wide)); g = a + t * c + o * f
        out.append([name, *(round(float(v), 2) for v in (*g, h)), tx, tz, round(float(wide), 2)])
    return out, {k: int(v) for k, v in moved.items()}

if __name__ == "__main__":
    B = Path(sys.argv[1] if len(sys.argv) > 1 else "data/baked"); V = np.fromfile(B/"buildings.v.f32", "<f4").reshape(-1, 10); I = np.fromfile(B/"buildings.i.u32", "<u4"); R = json.loads((B/"resort.json").read_text(encoding="utf8"))
    T = json.loads((B/"terrain.json").read_text(encoding="utf8")); H = np.memmap(B/"height_2m.f32", "<f4", "r", shape=(T["height"], T["width"]))
    def height(x, z): return float(H[int(np.clip((z - T["north"]) / 2, 0, T["height"] - 1)), int(np.clip((x - T["west"]) / 2, 0, T["width"] - 1))])
    print("shops taken off roofs", no_shops_on_roofs(V, height)); R["signs"], moved = seat(R["signs"], V, I, R["houses"]); print("signs", len(R["signs"]), moved)
    if "try" not in sys.argv: V.tofile(B/"buildings.v.f32"); (B/"resort.json").write_text(json.dumps(R, ensure_ascii=False), encoding="utf8")
