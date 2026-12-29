# about.py <mountain> [out]: public/maps/<mountain>/map.json, all that is written on a map: runs, lifts, peaks, places, and the numbers the page needs for its sun and its first view.
import json, pathlib, re, sys
import numpy as np
from lib import REPO, Land

COLOUR = {"novice": "green", "easy": "blue", "intermediate": "red", "advanced": "black", "expert": "black", "freeride": "free", "extreme": "free"}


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
    groups = {}
    for p in land.resort["pistes"]:
        level = COLOUR.get(p["level"])
        if not level or p["area"] or len(p["pts"]) < 2 or p["kind"] not in ("downhill", "skitour", "connection"):
            continue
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
    ends = [p[1] for r in runs if r["level"] != "free" for p in (r["pts"][0], r["pts"][-1])] + [p[1] for l in lifts for p in l["pts"]]
    place = lambda x, z: round(float(high(np.array([[x, z]], "f8"))[0]))
    peaks = [{"name": p["name"], "ele": round(float(p.get("ele") or 0)), "x": round(p["x"]), "y": place(p["x"], p["z"]), "z": round(p["z"])} for p in land.resort.get("peaks", [])]
    spots = [{"name": n, "x": round(x), "y": place(x, z), "z": round(z)} for n, x, z in about.get("places", [])]
    told = {
        "id": id, "name": about["name"], "country": about.get("country", "FR"), "lat": about["latitude"], "lon": about["longitude"], "hours": about.get("hours", round(about["longitude"] / 15)), "grid": about.get("grid"),
        "top": round(max(ends)), "base": round(min(ends)), "low": 1290 + about["treeline"] - 2000, "box": [round(v) for v in land.box], "view": about.get("overview"),
        "runs": runs, "lifts": lifts, "peaks": peaks, "places": spots,
    }  # fmt: skip
    out.mkdir(parents=True, exist_ok=True)
    (out / "map.json").write_text(json.dumps(told, ensure_ascii=False, separators=(",", ":")))
    print(id, len(runs), "runs", sum(1 for r in runs if r["name"]), "named", len(lifts), "lifts", told["base"], told["top"], (out / "map.json").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
