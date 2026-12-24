"""Take the modelled stitching off the rider. The threads are under a millimetre wide, so at riding distance they turn into
flickering black dots. Run once after tools/rider/model.py, from the project root: python3 tools/rider/threads.py"""
import struct
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
F = 'public/rider/shell.bin'; b = bytearray(open(F, 'rb').read()); n = struct.unpack('<I', b[:4])[0]; at = 12 + n * 48; d = np.frombuffer(bytes(b), '<f4', n * 12, 12).reshape(n, 12); raw = np.frombuffer(bytes(b), '<u2', offset=at).copy(); idx = raw[:len(raw) // 3 * 3].reshape(-1, 3); p = d[:, :3]
ids = {}; t = np.array([ids.setdefault(tuple(v), len(ids)) for v in np.round(p * 20000).astype(int)])[idx]; m = len(ids); r, c = np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]]; k, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), (m, m)), directed=False); piece = lab[t[:, 0]]
E = np.stack([np.linalg.norm(p[idx[:, i]] - p[idx[:, (i + 1) % 3]], axis=1) for i in range(3)], 1); area = np.linalg.norm(np.cross(p[idx[:, 1]] - p[idx[:, 0]], p[idx[:, 2]] - p[idx[:, 0]]), axis=1) / 2; thin = 2 * area / (E.max(1) + 1e-9); gone = 0
for q in np.unique(piece):
    s = piece == q
    long = np.ptp(p[idx[s]].reshape(-1, 3), axis=0).max(); fine = np.median(thin[s])
    # threads; the sewn-on cords along back and sleeves; the single teeth of the zip
    if (fine < .0016 and long > .012) or (fine < .00178 and long > .35) or (s.sum() <= 10 and long < .009 and d[idx[s][0, 0], 9] == 16): idx[s] = idx[s][:, :1]; gone += 1  # a triangle with one corner three times is never drawn
raw[:idx.size] = idx.reshape(-1); b[at:] = raw.astype('<u2').tobytes(); open(F, 'wb').write(b); print(gone, 'threads removed')
