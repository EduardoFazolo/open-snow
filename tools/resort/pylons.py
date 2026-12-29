"""True pylons, rope heights and crossarms of every lift, read from the laser points that lidar.py fetched.
usage: pylons.py <resort.json> <points folder> <out.json> [table.md] [folder for side views] [only this lift]
A lift that was built after the flight, or that the laser did not see well, keeps its map line and says so in the table.

How: both ropes run dead straight seen from above, so the pair of parallel lines that collects the most points gives the true centre line and the
spacing. A pylon is the only thing that has points in the middle between the ropes, from low down up to the ropes; chairs hang outside, under one rope.
Rope height: a sagging curve per span through the rope's own points, ignoring what hangs below. The head of a pylon is where the spans on both sides meet."""
import json, math, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parents[1]/"mountain")); from here import OX, OY
src, folder, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
table = Path(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4] else None
views = Path(sys.argv[5]) if len(sys.argv) > 5 and sys.argv[5] else None
only = sys.argv[6] if len(sys.argv) > 6 else None
tiles = {}
def tile(k):
    if k not in tiles:
        f = folder / f"{k[0]}_{k[1]}.npz"; tiles[k] = None
        if f.exists():
            with np.load(f) as d:
                c = d["c"]; ok = np.isin(c, (1, 5, 64, 65)); ok |= (c == 2) & (np.arange(len(c)) % 3 == 0); tiles[k] = {n: d[n][ok] for n in "xzyc"}
    return tiles[k]

def leg_points(a, b, wide):
    """Points beside the line a-b as (s along, d to the right looking up the line, altitude, height over the bare ground, class)."""
    u = (b - a) / np.hypot(*(b - a)); n = np.array([-u[1], u[0]]); L = np.hypot(*(b - a)); ks = set()
    for t in np.linspace(-20, L + 20, int(L / 20) + 3):
        for o in (-wide, wide): p = a + u * t + n * o; ks.add((int((p[0] + OX) // 1000), int((OY - p[1]) // 1000) + 1))
    got = [t for t in map(tile, sorted(ks)) if t is not None]
    if not got: return None, u, n, L
    P = []
    for t in got:
        q = np.c_[t["x"], t["z"]].astype(float) - a; s, d = q @ u, q @ n; ok = (s > -20) & (s < L + 20) & (abs(d) < wide); P.append(np.c_[s[ok], d[ok], t["y"][ok], t["c"][ok]])
    P = np.concatenate(P); g = P[:, 3] == 2
    if g.sum() < 50: return None, u, n, L
    tree = cKDTree(P[g, :2]); k = tree.query(P[:, :2], k=3)[1]; h = P[:, 2] - P[g, 2][k].mean(1); keep = (h > 1.2) & np.isin(P[:, 3], (1, 5, 64, 65))
    return np.c_[P[keep, :3], h[keep], P[keep, 3]], u, n, L

def ropes(P, L, lo, hi):
    """Centre line (offset at the start and at the end) and half the distance between the ropes."""
    q = P[(P[:, 3] > 2.5) & (P[:, 0] > 0) & (P[:, 0] < L)]; ds, dd = 4.0, .2; ns, nd = int(L / ds) + 1, int(24 / dd); grid = np.zeros((ns, nd), bool)
    j = ((q[:, 1] + 12) / dd).astype(int); ok = (j >= 0) & (j < nd); grid[(q[ok, 0] / ds).astype(int), j[ok]] = True
    grid = grid | np.roll(grid, 1, 1); full = grid.mean(1) > .3; grid[full] = False  # a wood or a roof fills the whole width and says nothing
    row = np.arange(ns); f = (row + .5) / ns; best = (-1, 0, 0, lo); G = np.arange(lo, hi + .01, .1)
    for A in (np.arange(-3, 3.01, .4),) * 2, None:
        if A is None: A = best[1] + np.arange(-.5, .51, .1), best[2] + np.arange(-.5, .51, .1)
        for a in A[0]:
            for b in A[1]:
                c = a + (b - a) * f; hits = [grid[row[:, None], np.clip(((c[:, None] + k * G + 12) / dd).astype(int), 0, nd - 1)] for k in (-1, 1)]
                both = hits[0].sum(0) + hits[1].sum(0) + 1.5 * (hits[0] & hits[1]).sum(0) - .15 * ns * (abs(a) + abs(b)) / 20; i = int(both.argmax())
                if both[i] > best[0]: best = (float(both[i]), a, b, float(G[i]))
    seen = best[0] / ns; return best[1], best[2], best[3], seen

def pylons(P, L, a, b, g, rope):
    """Clusters of points in the middle between the ropes that reach from near the ground to the head."""
    c = a + (b - a) * P[:, 0] / L; m = abs(P[:, 1] - c) < max(.5, min(.62 * g, 1.6)); q = P[m & (P[:, 0] > 2) & (P[:, 0] < L - 2)]; q = q[np.argsort(q[:, 0])]; found = []
    if not len(q): return found
    groups = []
    for w in np.split(q, np.nonzero(np.diff(q[:, 0]) > 2.2)[0] + 1):
        # Leaning masts that stand close together overlap seen from above: part them by their heads.
        up = w[w[:, 3] > .72 * np.percentile(w[:, 3], 97)] if len(w) > 30 else w[:0]; h = [k for k in np.split(up, np.nonzero(np.diff(up[:, 0]) > 2.2)[0] + 1) if len(k) > 11] if len(up) else []
        if len(h) > 1 and np.ptp(w[:, 0]) > 5: mid = np.array([np.median(k[:, 0]) for k in h]); near_ = abs(w[:, 0][:, None] - mid).argmin(1); groups += [w[near_ == k] for k in range(len(h))]
        else: groups.append(w)
    for w in groups:
        top = np.percentile(w[:, 3], 97) if len(w) > 20 else w[:, 3].max(); low = w[:, 3].min()
        if len(w) < 6 or top < 3.2 or np.ptp(w[:, 0]) > 14: continue
        if low > .55 * top and len(w) < 25: continue
        if (w[:, 4] == 5).mean() > .5: continue
        at = float(np.median(w[:, 0]))
        if at < 12 or at > L - 12: continue  # the station itself
        head = w[w[:, 3] > top - 2.6]; foot = w[w[:, 3] < min(low + .35 * (top - low), .6 * top)]; s1 = float(np.median(head[:, 0])); s0 = float(np.median(foot[:, 0])) if len(foot) > 2 else s1
        if abs(s1 - s0) > .3 * top: s0 = s1
        near = P[(abs(P[:, 0] - s1) < 1.2) & (P[:, 2] > np.median(head[:, 2]) - 1.6)]; near = near[abs(near[:, 1] - (a + (b - a) * s1 / L)) < g + 1.6]; arm = float(np.ptp(np.percentile(near[:, 1], [2, 98]))) if len(near) > 8 else 2 * g + .8
        if len(w) < 12 and arm < 1.3 * g: continue  # a passing chair, not a crossarm
        side = abs(abs(near[:, 1] - (a + (b - a) * s1 / L)) - g) < .5; wheel = float(np.median(near[side, 2])) if side.sum() > 3 else None
        found.append(dict(wheel=wheel, s=s1, foot=s0, top=float(w[:, 2].max()), n=len(w), low=float(low), high=float(top), arm=arm))
    # two clusters closer than 5 m belong to one head
    j = []
    for f in found:
        if j and f["s"] - j[-1]["s"] < 5: j[-1] = max(j[-1], f, key=lambda v: v["n"])
        else: j.append(f)
    return j

def span(P, L, a, b, g, s0, s1):
    """One sagging curve for both ropes between two supports: height at both ends and the dip in the middle, plus the points it rests on."""
    c = a + (b - a) * P[:, 0] / L; m = (P[:, 0] > s0 + 1.5) & (P[:, 0] < s1 - 1.5) & (abs(abs(P[:, 1] - c) - g) < .45) & (P[:, 3] > 2); q = P[m]
    if len(q) < 4: return None
    # the rope is the highest thing on its line: keep the top point of every metre
    k = np.floor(q[:, 0]).astype(int) * 2 + (q[:, 1] > c[m]); o = np.lexsort((-q[:, 2], k)); q = q[o]; q = q[np.r_[True, np.diff(k[o]) != 0]]
    t = (q[:, 0] - s0) / (s1 - s0); y = q[:, 2]; D = s1 - s0; X = np.c_[1 - t, t, -4 * t * (1 - t)]
    if len(q) < 4 or np.ptp(t) < .35: return None
    prior = np.array([[0, 0, 6.0]]); goal = np.array([6.0 * .012 * D]); w = np.ones(len(q)); v = None
    for i in range(30):
        v = np.linalg.lstsq(np.r_[X * w[:, None], prior / max(2, len(q) ** .5)], np.r_[y * w, goal / max(2, len(q) ** .5)], rcond=None)[0]; r = y - X @ v
        w = np.where(r < 0, 1 / (1 + (r / .25) ** 2), 1 / (1 + (r / .9) ** 2)) ** .5  # what hangs below the rope counts little, what is above it more
    r = y - X @ v; ok = abs(r) < .45
    if ok.sum() < 4 or np.ptp(t[ok]) < .3 or ok.mean() < .25: return None
    return float(v[0]), float(v[1]), float(np.clip(v[2], 0, .08 * D)), int(ok.sum()), float(np.sqrt((r[ok] ** 2).mean()))

def legs(p):
    """The straight pieces of a line (Douglas-Peucker, 4 m)."""
    def cut(i, j):
        u = p[j] - p[i]; d = abs((p[i:j + 1] - p[i]) @ np.array([-u[1], u[0]])) / max(np.hypot(*u), 1e-6); k = int(d.argmax())
        return cut(i, i + k)[:-1] + cut(i + k, j) if d[k] > 4 and 0 < k < j - i else [i, j]
    return cut(0, len(p) - 1)

def study(job):
    at, l = job; say = []
    full = np.array(l["pts"], float); p = full[:, [0, 2]]; heavy = l["mast"] > 7; ks = legs(p); T, spans, why = [], [], ""; ends = [None, None]; G = []; seen = []; match = []; hid = []; turn = [None, None]
    lo, hi = (1.2, 5.5) if heavy else (.4, 2.2)
    if l["kind"] == "cable_car": ks, why = [], "huge towers and spans, not for this method"
    for i, j in zip(ks, ks[1:]):
        P, u, n, L = leg_points(p[i], p[j], 14)
        if P is None or len(P) < 30: why = "nothing there in the laser"; break
        a, b, g, see = ropes(P, L, lo, hi); seen.append(see); G.append(g); f = pylons(P, L, a, b, g, None); nodes = [(q - p[i]) @ u for q in p[i + 1:j]]
        hit = [any(abs(v["s"] - s) < 12 for v in f) for s in nodes]; match += hit
        S = [0] + [k["s"] for k in f] + [L]; F = [span(P, L, a, b, g, s, e) for s, e in zip(S, S[1:])]; at_ = lambda s: p[i] + u * s + n * (a + (b - a) * s / L)
        for k, v in enumerate(f):
            y = [F[k][1]] if F[k] else []; y += [F[k + 1][0]] if F[k + 1] else []; v["y"] = float(np.mean(y)) if y else None; v["gap"] = float(np.ptp(y)) if len(y) > 1 else 0.0; v["x"], v["z"] = map(float, at_(v["s"])); v["fx"], v["fz"] = map(float, at_(v["foot"])); v["g"] = g; v["leg"] = i
        # A drag lift has thin one-armed poles beside the track: take the poles of the map and measure how high each one stands.
        if not heavy:
            f = []
            for q in p[i + 1:j]:
                t, o = (q - p[i]) @ u, (q - p[i]) @ n; w = P[(np.hypot(P[:, 0] - t, P[:, 1] - o) < 3.5) & (P[:, 4] != 5) & (P[:, 3] > 1.5) & (P[:, 3] < 12)]
                if len(w) > 5 and np.ptp(w[:, 3]) > 1.5: m = w[w[:, 3] > w[:, 3].max() - 1.5]; f.append(dict(s=float(t), foot=float(t), x=float(q[0]), z=float(q[1]), fx=float(q[0]), fz=float(q[1]), g=None, arm=None, high=float(w[:, 3].max()), y=float(np.median(m[:, 2])), wheel=None, leg=i, node=True))
            S, F = [0, L], [None]; match = match[:-len(nodes)] if nodes else match; match += [any(abs(v["s"] - s) < 1 for v in f) for s in nodes]
        # map nodes without a laser pylon: where trees hide the view the map is kept, on open ground the laser is believed
        lost = []
        for s, q in zip(nodes, p[i + 1:j]):
            if heavy and not any(abs(v["s"] - s) < 14 for v in f):
                w = P[(abs(P[:, 0] - s) < 5) & (abs(P[:, 1]) < 4)]; hidden = (w[:, 4] == 5).sum() > 40 or ((w[:, 4] != 5) & (w[:, 3] > 5)).sum() > 3
                if hidden: lost.append(dict(s=float(s), x=float(q[0]), z=float(q[1]), leg=i))
        wheel = [P[(P[:, 0] > e - 5) & (P[:, 0] < e + 5) & (abs(P[:, 1]) < g + .5) & (P[:, 3] > 2) & (P[:, 3] < 8) & (P[:, 4] != 5), 2] for e in (0, L)]
        if i == 0 and len(wheel[0]) > 12: turn[0] = float(np.median(wheel[0]))
        if j == len(p) - 1 and len(wheel[1]) > 12: turn[1] = float(np.median(wheel[1]))
        hid += lost; T += f; spans += [(s, e, w) for (s, e), w in zip(zip(S, S[1:]), F)]
        if i == 0: ends[0] = F[0][0] if F[0] else None
        if j == len(p) - 1: ends[1] = F[-1][1] if F[-1] else None
        if views:
            from PIL import Image, ImageDraw
            k = 2200 / L; im = Image.new("RGB", (2240, 620), "white"); d = ImageDraw.Draw(im); red = abs(P[:, 1] - (a + (b - a) * P[:, 0] / L)) < .62 * g
            for ok, col in ((~red, (90, 90, 90)), (red, (200, 60, 30))): d.point(np.c_[20 + P[ok, 0] * k, 380 - P[ok, 3] * 10].ravel().tolist(), fill=col)
            d.point(np.c_[20 + P[:, 0] * k, 510 - P[:, 1] * 7].ravel().tolist(), fill=(60, 60, 160))
            for v in f: d.line([(20 + v["s"] * k, 385), (20 + v["s"] * k, 400)], fill=(0, 140, 0), width=3)
            for q in p[i:j + 1]: s = (q - p[i]) @ u; d.line([(20 + s * k, 400), (20 + s * k, 415)], fill=(230, 0, 200), width=2)
            d.text((20, 5), f"{l['name']} leg {i}-{j} L {L:.0f} spacing {2*g:.1f} offset {a:.1f} {b:.1f} seen {see:.2f}  red: middle, grey: ropes and chairs; green: laser pylon, pink: map node".encode("ascii", "replace").decode(), fill="black"); views.mkdir(parents=True, exist_ok=True); im.save(views / f"{at:02d}_{l['name'].replace(' ', '_').replace('/', '_')}_{i}.png")
    if not why and heavy and (min(seen) < .1 or (min(seen) < .3 and np.mean(match or [0]) < .5)): why = "another lift or none in the laser"
    if not why and not heavy and np.mean(match or [0]) < .5: why = "poles not seen"
    say.append(f"{at:2} {l['name'][:22]:22} {l['kind']:10} map {len(p)-2:2} matched {sum(match):2} laser {len(T):2} spacing {[round(2*g,1) for g in G]} seen {[round(v,2) for v in seen]} spans with rope {sum(w is not None for *_, w in spans)}/{len(spans)} {why}")
    if only:
        for v in T: say.append("  s {s:.0f} foot {foot:.0f} x {x:.1f} z {z:.1f} n {n} low {low:.1f} high {high:.1f} arm {arm:.1f} rope {y} gap {gap:.2f}".format(**v))
        for s, e, w in spans: say.append(f"  span {s:.0f} {e:.0f} {w and [round(q, 2) for q in w]}")
    return at, dict(name=l["name"], why=why, towers=T, ends=ends, spans=[w for *_, w in spans], gauge=G, seen=seen, legs=ks, hid=hid, turn=turn, cuts=[[s, e] for s, e, _ in spans]), "\n".join(say)

if __name__ == "__main__":
    from multiprocessing import Pool
    R = json.loads(src.read_text()); jobs = [(i, l) for i, l in enumerate(R["lifts"]) if l["kind"] not in ("funicular", "magic_carpet") and (not only or l["name"] == only)]; done = {}
    # neighbours in space share tiles, so give each worker a run of them
    jobs.sort(key=lambda j: j[1]["pts"][0][0])
    with Pool(1 if only else 4) as pool:
        for at, r, text in pool.imap(study, jobs, chunksize=3): done[at] = r; print(text, flush=True)
    # Wheels sit a little below the rope: learn by how much from the pylons where both are seen, then use it where the rope itself is not.
    good = {at: r for at, r in done.items() if not r["why"]}; gapw = [v["y"] - v["wheel"] for r in good.values() for v in r["towers"] if v.get("wheel") and v["y"] and v["gap"] < .4]
    drop = float(np.median(gapw)) if gapw else 0; print(f"{len(gapw)} pylons with rope and wheels: rope {drop:+.2f} m from the middle of the wheels, spread {np.percentile(np.abs(np.array(gapw) - drop), 68):.2f}")
    result, lines = [], ["| Lift | Kind | Pylons on the map | Seen by the laser | New | Moved over 3 m | Dropped | Rope over snow-free ground, before | after | Head height error before (median, worst) |", "|---|---|---|---|---|---|---|---|---|---|"]
    for at, r in sorted(done.items()):
        l = R["lifts"][at]; nodes = np.array(l["pts"], float)[1:-1][:, [0, 2]].reshape(-1, 2)
        if r["why"]: result.append(dict(at=at, name=l["name"], start=l["pts"][0][::2], why=r["why"])); lines.append(f"| {l['name']} | {l['kind']} | {len(nodes)} | {r['why']} | | | | {l['mast']} | kept | |"); continue
        T = r["towers"]; heavy = l["mast"] > 7
        if heavy:
            for k, v in enumerate(T):
                est = v["wheel"] + drop if v["wheel"] else None
                if v["y"] is None or (est and (v["gap"] > .8 or abs(v["y"] - est) > .6)): v["y"] = est if est else v["top"] - 2
            # Where the laser caught only chairs, the curve hangs too low at both ends. Keep the sag of a span only if its ends meet the wheels.
            head = {round(v["s"], 1): v for v in T}
            def true(c, w): return bool(w) and all(round(e, 1) not in head or abs(y - head[round(e, 1)]["y"]) < .5 for e, y in zip(c, w)) and w[3] > 7 and w[4] < .3
            r["spans"] = [w if true(c, w) else None for c, w in zip(r["cuts"], r["spans"])]
        away = [min((math.hypot(v["x"] - q[0], v["z"] - q[1]) for q in nodes), default=1e9) for v in T]; own = [min((math.hypot(v["x"] - q[0], v["z"] - q[1]) for v in T), default=1e9) for q in nodes]
        rise = [v["high"] if not heavy else v["high"] - (v["top"] - v["y"]) for v in T]; before = [h - l["mast"] for h in rise]
        lines.append(f"| {l['name']} | {l['kind']} | {len(nodes)} | {len(T)} | {sum(d > 14 for d in away)} | {sum(3 < d <= 14 for d in away)} | {sum(d > 14 for d in own) - len(r['hid'])} | {l['mast']} | {min(rise):.1f} to {max(rise):.1f} | {np.median(np.abs(before)):.1f}, {max(before, key=abs):+.1f} |")
        result.append(dict(at=at, name=l["name"], start=l["pts"][0][::2], heavy=heavy, half=None if not heavy else round(float(np.median(r["gauge"])), 2), ends=[r["ends"][k] or r["turn"][k] for k in (0, 1)],
            towers=[dict(x=round(v["x"], 1), z=round(v["z"], 1), y=round(v["y"], 2), foot=[round(v["fx"], 1), round(v["fz"], 1)], high=round(v["high"], 1), leg=v["leg"], s=round(v["s"], 1)) for v in T] + [dict(x=round(v["x"], 1), z=round(v["z"], 1), y=None, leg=v["leg"], s=round(v["s"], 1)) for v in r["hid"]],
            spans=[[round(c[0], 1), round(c[1], 1), round(w[2], 2)] for c, w in zip(r["cuts"], r["spans"]) if w]))
    for r in result:
        if "towers" in r: r["towers"].sort(key=lambda v: (v["leg"], v["s"]))
    slack = [c[2] / (c[1] - c[0]) ** 2 for r in result if r.get("heavy") for c in r["spans"] if c[1] - c[0] > 60]; print(len(slack), "spans with a clean rope; dip / length squared", np.percentile(slack, [16, 50, 84]))
    for r in result:
        if r.get("heavy"): own = [c[2] / (c[1] - c[0]) ** 2 for c in r["spans"] if c[1] - c[0] > 60]; r["slack"] = round(float(np.median(own if len(own) > 3 else slack)), 7)
    out.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in result) + "\n]\n")
    if table: table.write_text("\n".join(lines) + "\n")
