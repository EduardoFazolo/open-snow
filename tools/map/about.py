# about.py <mountain> [out]: public/maps/<mountain>/map.json, all that is written on a map: runs, lifts, peaks, places, and the numbers the page needs for its sun and its first view.
import json, pathlib, re, subprocess, sys
import numpy as np
from lib import REPO, Land

def colours(land):
    """The colour on the signs of this land for every level (src/signs.js), and off-piste."""
    said = subprocess.run(["node", "--input-type=module", "-e", "import { signs } from './src/signs.js'; console.log(JSON.stringify(signs(process.argv[1])))", land], cwd=REPO, check=True, capture_output=True, text=True)
    return {**json.loads(said.stdout), "freeride": "free", "extreme": "free"}


def length(p):
    return float(np.linalg.norm(np.diff(p, axis=0), axis=1).sum())


def seats(v):
    """"6/10" is a lift with chairs and cabins: the larger ones."""
    return max([int(n) for n in re.findall(r"\d+", str(v or 0))] or [0])


def even(p, step=24):
    """Points along a line of (x, z) at an even distance, with both ends."""
    p = np.asarray(p, "f8")
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, s[-1], max(int(s[-1] / step) + 1, 2))
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]


def fewer(p, off=1.6):
    """Leaves out every point that lies closer than this to the line without it."""
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]
        t = np.clip((p[a + 1 : b] - p[a]) @ d / max(d @ d, 1e-9), 0, 1)
        far = np.linalg.norm(p[a + 1 : b] - p[a] - t[:, None] * d, axis=1)
        k = int(far.argmax()) + a + 1
        if far.max() > off:
            keep.add(k)
            todo += [(a, k), (k, b)]
    return p[sorted(keep)]


def landmarks(land, runs):
    """Summits everybody knows the place by: nothing within 10 km is as high, and a run comes within 4 km."""
    west, north, cell, a = next(l for l in land.layers[0] if l[2] >= 90)
    x, z = west + (np.arange(a.shape[1]) + 0.5) * cell, north + (np.arange(a.shape[0]) + 0.5) * cell
    q, out = np.concatenate([np.array(r["pts"], "f8") for r in runs]), []
    for p in land.resort.get("peaks", []):
        ele, far = float(p.get("ele") or 0), np.hypot(x[None] - p["x"], z[:, None] - p["z"])
        if np.hypot(q[:, 0] - p["x"], q[:, 2] - p["z"]).min() < 4000 and not ((a > ele - 20) & (far > 400) & (far < 10000)).any():
            out.append(p | {"ele": ele})
    return out


def picture(at, d, a, p, high, lens, aspect):
    """From a point of the land to its place in the picture, -1..1 to the right and upwards."""
    o = np.array([at[0] - np.sin(a) * np.cos(p) * d, high(at[None])[0] + np.sin(p) * d, at[1] + np.cos(a) * np.cos(p) * d])
    f = np.array([at[0], o[1] - np.sin(p) * d, at[1]]) - o
    f /= np.linalg.norm(f)
    right, t = np.array([-f[2], 0, f[0]]) / np.hypot(f[0], f[2]), np.tan(np.radians(lens / 2))
    return lambda v: ((v - o) @ right / ((v - o) @ f) / t / aspect, (v - o) @ np.cross(right, f) / ((v - o) @ f) / t)


def seat(runs, high, lens, aspect, box, a=None, p=0.9, marks=()):
    """Where one stands to have the runs in the given part of the picture (-1..1: left, right, bottom, top), as near as that allows. Without a: so that the resort is longest upwards, uphill. marks: summits that must be in it too."""
    q = np.concatenate([np.array(r["pts"], "f8") for r in runs if r["level"] != "free"])
    c = q.mean(0)
    if a is None:
        x, z = q[:, 0] - c[0], q[:, 2] - c[2]
        axis = np.arctan2(2 * (x * z).sum(), (x * x - z * z).sum()) / 2
        up = np.sign(((np.cos(axis) * x + np.sin(axis) * z) * (q[:, 1] - c[1])).sum()) or 1
        a = float(np.arctan2(np.cos(axis) * up, -np.sin(axis) * up))
    d, at = 9000.0, np.array([c[0], c[2]])
    for _ in range(80):
        put = picture(at, d, a, p, high, lens, aspect)
        s = [np.percentile(k, (5, 95)) for k in put(q)]
        if len(marks):
            s = [np.array([min(k[0], m.min() - more), max(k[1], m.max() + more)]) for k, m, more in zip(s, put(marks), (0.14, 0))]  # its name has a width
        d *= max((s[0][1] - s[0][0]) / (box[1] - box[0]), (s[1][1] - s[1][0]) / (box[3] - box[2])) ** 0.5
        r, u = (s[0].sum() - box[0] - box[1]) / 2 * d * 0.3 * aspect, (s[1].sum() - box[2] - box[3]) / 2 * d * 0.4
        at += [np.cos(a) * r + np.sin(a) * u, np.sin(a) * r - np.cos(a) * u]
    return {"x": round(float(at[0])), "z": round(float(at[1])), "d": round(d), "a": round(a, 3), "p": p}


def with_villages(runs, high, spots, lens, aspect, box, a=None, p=0.9, marks=()):
    """The seat from which one also sees where people stay: villages with a run or a lift beside them, as they stand in mountain.json. For the first of them the eye goes back up to half as far again, for every other one a tenth; what costs more stays out."""
    q, marks = np.concatenate([np.array(r["pts"], "f8") for r in runs if r["level"] != "free"]), list(marks)
    best, chief = seat(runs, high, lens, aspect, box, a, p, np.array(marks, "f8").reshape(-1, 3)), True
    for s in spots:
        v = np.array([s["x"], s["y"], s["z"]], "f8")
        if np.hypot(q[:, 0] - v[0], q[:, 2] - v[2]).min() > 700:
            continue
        x, y = picture(np.array([best["x"], best["z"]], "f8"), best["d"], best["a"], best["p"], high, lens, aspect)(v)
        if box[0] < x < box[1] and box[2] - 0.05 < y < box[3] + 0.2:
            chief = False
            continue
        got = seat(runs, high, lens, aspect, box, a, p, np.array([*marks, v]))
        if got["d"] < best["d"] * (1.5 if chief else 1.1):
            best = got
            marks.append(v)
        chief = False
    return best


def globe(survey, box):
    """From the globe to the map: x = the sum of these six times 1, u, v, u*u, u*v, v*v, with u and v degrees of longitude and latitude from `at`; z the same. Right to a hand's breadth."""
    from pyproj import Transformer  # tools/mountain/make.mjs keeps a python that has it: PYTHON=<it> in tools/map/make.sh

    back = Transformer.from_crs(survey["crs"], 4326, always_xy=True)
    x, z = (a.ravel() for a in np.meshgrid(np.linspace(box[0], box[2], 9), np.linspace(box[1], box[3], 9)))
    lon, lat = (np.array(a) for a in back.transform(survey["origin"][0] + x, survey["origin"][1] - z))
    at = [round(float(a.mean()), 5) for a in (lon, lat)]
    u, v = lon - at[0], lat - at[1]
    terms = np.c_[u * 0 + 1, u, v, u * u, u * v, v * v]
    way = [np.linalg.lstsq(terms, q, rcond=None)[0] for q in (x, z)]
    off = max(np.abs(terms @ w - q).max() for w, q in zip(way, (x, z)))
    assert off < 0.5, f"the globe is {off:.1f} m off"
    return {"at": at, "x": [round(float(c), 2) for c in way[0]], "z": [round(float(c), 2) for c in way[1]]}


def sun(hour, at, hours, grid, day=358):
    """Towards the sun on the map (x, up, z) by local clock time on 24 December; as src/daytime.js has it."""
    lat, r = np.radians(at["latitude"]), np.pi / 180
    b, dec = 2 * np.pi * (day - 81) / 364, -23.44 * r * np.cos(2 * np.pi * (day + 10) / 365.25)
    late = 9.87 * np.sin(2 * b) - 7.53 * np.cos(b) - 1.5 * np.sin(b)
    turn = (hour - hours + at["longitude"] / 15 + late / 60 - 12) * 15 * r
    east, north = -np.cos(dec) * np.sin(turn), np.sin(dec) * np.cos(lat) - np.cos(dec) * np.sin(lat) * np.cos(turn)
    way = np.arctan2(east, north) - (np.sin(grid["parallel"] * r) * (at["longitude"] - grid["meridian"]) * r if grid else 0)
    flat = np.hypot(east, north)
    return np.array([np.sin(way) * flat, np.sin(lat) * np.sin(dec) + np.cos(lat) * np.cos(dec) * np.cos(turn), -np.cos(way) * flat])


def opens(runs, high, at, hours):
    """The hour the map opens at: the middle of the afternoon, 15 o'clock in the Alps, half an hour or more earlier where the clocks run ahead of the sun; the morning where the runs get a fifth more sun then."""
    p = np.concatenate([np.array(q, "f8")[:, [0, 2]] for r in runs if r["level"] != "free" for q in r.get("parts", [r["pts"]])])
    e, s = np.array([25.0, 0]), np.array([0, 25.0])
    n = np.stack([high(p - e) - high(p + e), np.full(len(p), 50.0), high(p - s) - high(p + s)], 1)
    n /= np.linalg.norm(n, axis=1)[:, None]
    late, early = (round((h + hours - at["longitude"] / 15) * 2) / 2 for h in (14.4, 9.6))
    lit = lambda h: np.maximum(n @ sun(h, at, hours, at.get("grid")), 0).mean()
    print(f"sun on the runs: {lit(early):.2f} at {early}, {lit(late):.2f} at {late}")
    return early if lit(early) > 1.2 * lit(late) else 15 if abs(late - 15) <= 0.5 else late


def main():
    id = sys.argv[1]
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else REPO / "public" / "maps" / id
    land, up = Land(id), None
    land.heights()
    west, north, cell, near = land.layers[2][0]
    about = land.about

    def high(p):
        u, v = np.clip(((p[:, 0] - west) / cell - 0.5).astype(int), 0, near.shape[1] - 1), np.clip(((p[:, 1] - north) / cell - 0.5).astype(int), 0, near.shape[0] - 1)
        return near[v, u]

    # A run lies in the survey in several pieces. What is drawn is all of them; how long it is, is the longest way down through them.
    groups, colour = {}, colours(about.get("country", "FR"))
    for p in land.resort["pistes"]:
        level = colour.get(p["level"])
        if not level or p["area"] or len(p["pts"]) < 2 or p["kind"] not in ("downhill", "skitour", "connection"):
            continue
        if p["kind"] == "skitour":
            level = "free"  # a tour on skins is no run, however it is graded
        xz = even(p["pts"])
        pts = np.c_[xz[:, 0], high(xz), xz[:, 1]]
        if pts[0, 1] < pts[-1, 1] - 3:
            pts = pts[::-1]
        groups.setdefault(f"{p['name']}|{level}" if p["name"] else f"|{len(groups)}", {"name": p["name"], "level": level, "parts": []})["parts"].append(pts)
    runs = []
    for g in groups.values():
        parts, best = g["parts"], {}

        def way(i, seen):
            if i in best:
                return best[i]
            got = (length(parts[i]), [i])
            for j, q in enumerate(parts):
                if j in seen or np.hypot(*(parts[i][-1] - q[0])[[0, 2]]) > 45:
                    continue
                more = way(j, seen | {j})
                if length(parts[i]) + more[0] > got[0]:
                    got = (length(parts[i]) + more[0], [i, *more[1]])
            best[i] = got
            return got

        long, order = max((way(i, {i}) for i in range(len(parts))), key=lambda w: w[0])
        first, last = parts[order[0]][0], parts[order[-1]][-1]
        lines = [np.round(fewer(q)).astype(int).tolist() for q in parts]
        main = [p for i in order for p in lines[i]]
        run = {"name": g["name"], "level": g["level"], "area": "", "len": round(long), "drop": round(float(first[1] - last[1])), "pts": main}
        if len(parts) > 1:
            run["parts"] = lines
        runs.append(run)
    runs.sort(key=lambda r: (not r["name"], r["name"].casefold()))
    lifts = []
    for l in land.resort["lifts"]:
        p = np.array(l["pts"], "f8")
        lifts.append({"name": l["name"], "kind": l["kind"], "seats": seats(l["seats"]), "len": round(length(p)), "rise": round(float(p[-1, 1] - p[0, 1])), "pts": np.round(p).astype(int).tolist()})
    for many in (runs, lifts):
        for n, o in enumerate(many):
            o["n"] = n
    paths = np.concatenate([[p[:2] for p in r["pts"]] for r in land.resort["pistes"]])  # x and z, a point every few metres
    skied = [l for l in lifts if min(np.hypot(*(paths - [p[0], p[2]]).T).min() for p in (l["pts"][0], l["pts"][-1])) < 500]  # a cable car between two villages of the valley says nothing of the resort's height
    ends = [p[1] for r in runs if r["level"] != "free" for p in (r["pts"][0], r["pts"][-1])] + [p[1] for l in skied for p in l["pts"]]
    place = lambda x, z: round(float(high(np.array([[x, z]], "f8"))[0]))
    great = landmarks(land, runs)
    peaks = [{"name": p["name"], "ele": round(float(p.get("ele") or 0)), "x": round(p["x"]), "y": place(p["x"], p["z"]), "z": round(p["z"])} | ({"great": 1} if any(p["name"] == q["name"] for q in great) else {}) for p in land.resort.get("peaks", [])]
    spots = [{"name": n, "x": round(x), "y": place(x, z), "z": round(z)} for n, x, z in about.get("places", [])]
    hours = about.get("hours", round(about["longitude"] / 15))
    hour = opens(runs, high, about, hours)
    told = {
        "id": id, "name": about["name"], "country": about.get("country", "FR"), "lat": about["latitude"], "lon": about["longitude"], "hours": hours, "grid": about.get("grid"), **({"hour": hour} if hour != 15 else {}),
        "top": round(max(ends)), "base": round(min(ends)), "low": 1290 + min(about["treeline"] - 2000, about.get("foot", 9999) - 1670), **({"twigs": 1} if max(about.get("woods", {}).get(k, [0] * 4)[3] for k in ("low", "high")) > 0 else {}), "box": [round(v) for v in land.box],
        "globe": globe(about["survey"], land.box),
        "view": about.get("overview") or with_villages(runs, high, spots, 50, 1.3, (-0.9, 0.9, -0.8, 0.7), -0.35, 0.8),
        "tall": with_villages(runs, high, spots, 62, 0.46, (-0.84, 0.84, -0.56, 0.56), marks=[[p["x"], p["ele"], p["z"]] for p in great]),
        "runs": runs, "lifts": lifts, "peaks": peaks, "places": spots,
    }  # fmt: skip
    out.mkdir(parents=True, exist_ok=True)
    (out / "map.json").write_text(json.dumps(told, ensure_ascii=False, separators=(",", ":")))
    print(id, len(runs), "runs", sum(1 for r in runs if r["name"]), "named", len(lifts), "lifts", told["base"], told["top"], (out / "map.json").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
