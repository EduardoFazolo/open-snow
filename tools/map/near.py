# What stands on the land near the eye: the trees and the houses of a mountain, packed for the tiles of level 7 (bake.py lays them behind the picture; site/map/worker.js takes them apart).
import json, zlib
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from lib import ROOT, span

# As in firs.mjs
SPRUCE_TALL, SPRUCE_SLIM, SPRUCE_OPEN, SPRUCE_YOUNG, LARCH_TALL, LARCH_MID, PINE, BROAD = range(8)
# src/resort/species.js: shares of spruce, larch, pine and broad-leaved trees in what the map of the forest calls 1 .. 10
SHARE = {1: [0.05, 0.03, 0, 0.92], 2: [0.14, 0.8, 0.05, 0.01], 3: [0.86, 0.07, 0.03, 0.04], 4: [0.07, 0.15, 0.78, 0], 5: [0.6, 0.12, 0.26, 0.02], 6: [0.24, 0.12, 0.02, 0.62], 7: [0.52, 0.18, 0.04, 0.26], 8: [0.08, 0.06, 0.02, 0.84], 9: [0.3, 0.22, 0.08, 0.4], 10: [0.34, 0.36, 0.28, 0.02]}  # fmt: skip


def kinds(land, T):
    """Which tree stands for it: the rule of the game (kindAt), with dice of its own."""
    x, y, z, h = T.T
    n = len(T)
    dice = np.random.default_rng(7)
    u, v = dice.random(n), dice.random(n)
    belt = lambda a: a + land.about.get("treeline", 2000) - 2000
    up = np.clip((y - belt(1350)) / 500, 0, 1)
    s = np.stack([0.36 - 0.1 * up, 0.16 + 0.3 * up, 0.04 + 0.22 * up, 0.44 * (1 - up)], 1)
    file = land.home / "species.png"
    if file.exists():
        m = np.asarray(Image.open(file).convert("L")) >> 4
        at = m[np.clip((z - land.box[1]) // 8, 0, m.shape[0] - 1).astype(int), np.clip((x - land.box[0]) // 8, 0, m.shape[1] - 1).astype(int)]
        for k, share in SHARE.items():
            s[at == k] = share
    s[:, 3] *= np.clip(1 - (y - belt(1850)) / 200, 0, 1)
    k = (np.cumsum(s, 1) < (u * s.sum(1))[:, None]).sum(1).clip(0, 3)
    pairs = cKDTree(T[:, [0, 2]]).query_pairs(7, output_type="ndarray")
    crowd = np.bincount(pairs[:, 0], h[pairs[:, 1]] > h[pairs[:, 0]] * 0.62, n) + np.bincount(pairs[:, 1], h[pairs[:, 0]] > h[pairs[:, 1]] * 0.62, n)
    high = np.clip((y - belt(1350)) / 450, 0, 1)
    spruce = np.where(h < 5, SPRUCE_YOUNG, np.where((h < 17) & (crowd < 0.5), SPRUCE_OPEN, np.where(h < 7.4, SPRUCE_YOUNG, np.where(v < 0.25 + 0.4 * high, SPRUCE_SLIM, SPRUCE_TALL))))
    return np.choose(k, [spruce, np.where(h > 15.5, LARCH_TALL, LARCH_MID), PINE, BROAD])


def planes(v, bits=16):
    """Differences from one number to the next, all low bytes first: that packs best."""
    d = np.diff(v.astype("i8"), prepend=0) & 0xFFFF
    return (d & 255).astype("u1").tobytes() + (d >> 8).astype("u1").tobytes()


def near(land, level=7):
    """{(x, y): bytes} for the tiles of this level that have anything standing on them."""
    size, out = span(level), {}
    T = np.fromfile(land.maps / "trees.f32", "<f4").reshape(-1, 4) if (land.maps / "trees.f32").exists() else np.zeros((0, 4), "f4")
    T = T[T[:, 3] > 1.2]
    kind = kinds(land, T) if len(T) else np.zeros(0, int)
    qx, qz = np.floor((T[:, 0] + ROOT / 2) / (size / 2)).astype(int), np.floor((T[:, 2] + ROOT / 2) / (size / 2)).astype(int)
    order = T[:, 3] * np.random.default_rng(3).uniform(0.75, 1.25, len(T))  # tall ones first: from afar only so many of them are drawn
    at = np.lexsort((-order, qx, qz))
    woods = {}
    if len(T):
        cuts = np.flatnonzero(np.diff(qz[at] * 100000 + qx[at], prepend=-1))
        for a, b in zip(cuts, [*cuts[1:], len(at)]):
            i = at[a:b]
            cx, cz = qx[i[0]] * size / 2 - ROOT / 2, qz[i[0]] * size / 2 - ROOT / 2
            woods[qx[i[0]], qz[i[0]]] = np.stack([(T[i, 0] - cx) / (size / 2) * 256, (T[i, 2] - cz) / (size / 2) * 256, T[i, 3] * 5, kind[i]], 1).clip(0, 255).astype("u1")
    homes = houses(land, size)
    for key in {(x >> 1, z >> 1) for x, z in woods} | set(homes):
        four = [woods.get((key[0] * 2 + i, key[1] * 2 + j), np.zeros((0, 4), "u1")) for j in (0, 1) for i in (0, 1)]
        v, tri = homes.get(key, (np.zeros((0, 5), int), np.zeros(0, int)))
        head = np.array([*map(len, four), len(v), len(tri), 0, 0], "<u4").tobytes()
        body = np.vstack(four).T.tobytes() + b"".join(planes(v[:, c]) for c in range(3)) + v[:, 3].astype("u1").tobytes() + v[:, 4].astype("u1").tobytes() + planes(tri)
        c = zlib.compressobj(9, zlib.DEFLATED, -15, 9)
        out[tuple(map(int, key))] = c.compress(head + body) + c.flush()
    print("near", len(T), "trees", sum(len(t) // 3 for _, t in homes.values()), "triangles of houses", len(out), "tiles", sum(map(len, out.values())), "bytes, at most", max(map(len, out.values()), default=0))
    return out


def houses(land, size):
    """Walls and roofs, without what is smaller than 3 square metres: {tile: (corners (x, y, z in 16ths of a metre, what it is, a number of the house), three a triangle)}."""
    file = land.maps / "buildings.v.f32"
    if not file.exists():
        return {}
    v = np.fromfile(file, "<f4").reshape(-1, 10)
    i = np.fromfile(land.maps / "buildings.i.u32", "<u4").reshape(-1, 3)
    gone = np.array([g[0] if isinstance(g, list) else g for g in land.resort.get("gone", [])], "f4")
    kind, seed = v[:, 8].astype(int), v[:, 9]
    p = v[:, :3].astype("f8")
    a, b, c = p[i[:, 0]], p[i[:, 1]], p[i[:, 2]]
    large = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2 > 3
    what = kind[i[:, 0]]
    ok = large & np.isin(what, (0, 1)) & ~np.isin(seed[i[:, 0]], gone)
    i = i[ok]
    # a house belongs to the tile of its middle, whole
    names, no = np.unique(seed, return_inverse=True)
    no = no.ravel()
    mid = np.stack([np.bincount(no[i].ravel(), p[i.ravel(), k], len(names)) for k in (0, 2)], 1) / np.maximum(np.bincount(no[i].ravel(), minlength=len(names)), 1)[:, None]
    # one seed may stand for houses far apart: then every triangle goes by itself
    wide = np.zeros(len(names))
    np.maximum.at(wide, no[i].ravel(), np.abs(p[i.ravel()][:, [0, 2]] - mid[no[i].ravel()]).max(1))
    middle = np.where((wide[no[i[:, 0]]] > 200)[:, None], p[i].mean(1)[:, [0, 2]], mid[no[i[:, 0]]])
    tile = np.floor((middle + ROOT / 2) / size).astype(int)
    out = {}
    for key in np.unique(tile, axis=0):
        t = i[(tile == key).all(1)]
        t = t[np.argsort(no[t[:, 0]], kind="stable")]
        w, n = key * size - ROOT / 2
        q = np.stack([np.round((p[t.ravel(), 0] - w + 1024) * 16), np.round(p[t.ravel(), 1] * 16), np.round((p[t.ravel(), 2] - n + 1024) * 16), kind[t.ravel()], np.floor(np.modf(seed[t.ravel()] * 7.31)[0] * 256)], 1).astype(int)
        _, first, which = np.unique(q, axis=0, return_index=True, return_inverse=True)
        rank = np.argsort(np.argsort(first))  # in the order in which they are first used
        out[tuple(map(int, key))] = (q[np.sort(first)], rank[which.ravel()])
        assert len(first) < 65536, "too many corners in one tile"
    return out
