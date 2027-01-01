"""Take the modelled stitching off the rider. The threads are under a millimetre wide, so at riding distance they turn into
flickering black dots. Run once after tools/rider/model.py, from the project root: python3 tools/rider/threads.py"""
import struct
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
F = 'public/rider/shell.bin'
with open(F, 'rb') as file:
    b = file.read()
n, gear, body = struct.unpack('<3I', b[:12])
d = np.frombuffer(b, '<f4', n * 12, 12).reshape(n, 12)
idx = np.frombuffer(b, '<u2', offset=12 + n * 48).reshape(-1, 3)
p = d[:, :3]
keep = np.ones(len(idx), dtype=bool)
ids = {}; t = np.array([ids.setdefault(tuple(v), len(ids)) for v in np.round(p * 20000).astype(int)])[idx]; m = len(ids); r, c = np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]]; k, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), (m, m)), directed=False); piece = lab[t[:, 0]]
E = np.stack([np.linalg.norm(p[idx[:, i]] - p[idx[:, (i + 1) % 3]], axis=1) for i in range(3)], 1); area = np.linalg.norm(np.cross(p[idx[:, 1]] - p[idx[:, 0]], p[idx[:, 2]] - p[idx[:, 0]]), axis=1) / 2; thin = 2 * area / (E.max(1) + 1e-9); gone = 0
for q in np.unique(piece):
    s = piece == q
    long = np.ptp(p[idx[s]].reshape(-1, 3), axis=0).max(); fine = np.median(thin[s])
    # threads; the sewn-on cords along back and sleeves; the single teeth of the zip
    if (fine < .0016 and long > .012) or (fine < .00178 and long > .35) or (s.sum() <= 10 and long < .009 and d[idx[s][0, 0], 9] == 16):
        keep[s] = False
        gone += 1

# A row of a pad closes to one point at each end. Half its triangles
# join that point to itself. Only drop coincident edges on a rigid part
# with the same binding at both ends. Cloth edges can open when dressed.
for i in range(3):
    a, b = idx[:, i], idx[:, (i + 1) % 3]
    fixed = (d[a, 9] <= 2) | (d[a, 9] == 15)
    same = np.all(p[a] == p[b], axis=1) & np.all(d[a, 9:] == d[b, 9:], axis=1)
    keep &= ~(fixed & same)

# Reclaim the corners too. Keep their order (a boot is one run of corners) and
# both draw boundaries, so hands can still replace the old ones in glovebake.
used, remap = np.unique(idx[keep], return_inverse=True)
with open(F, 'wb') as file:
    file.write(struct.pack('<3I', len(used), 3 * keep[:gear // 3].sum(), 3 * keep[:body // 3].sum()))
    file.write(d[used].tobytes())
    file.write(remap.astype('<u2').tobytes())
print(gone, 'threads removed,', n - len(used), 'unused corners')
