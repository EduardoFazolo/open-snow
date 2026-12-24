"""Snap the map's outlines to edges in one film frame. The answer is a list of (point on the mountain, edge pixel, normal, weight)."""
import numpy as np, cv2
import film, relief

AZ = .1


def predict(eye, rot, tilt=70):
    """rot: picture axes to world. Outline points in view: world points, pixels, picture normals, sky flag, distance."""
    fw = rot.apply([0, 0, 1.]); c = np.degrees(np.arctan2(fw[0], -fw[2])); az = np.arange(c - tilt, c + tilt, AZ); r = relief.outlines(eye, az); d = relief.directions(r, az); p = film.pixels(rot.inv().apply(d))
    ok = np.isfinite(p).all(1) & (p[:, 0] > 6) & (p[:, 0] < 1273) & (p[:, 1] > 6) & (p[:, 1] < 713); r, d, p = r[ok], d[ok], p[ok]
    # normal from the neighbour on the same edge
    o = np.lexsort((r[:, 2], r[:, 0])); r, d, p = r[o], d[o], p[o]; n = np.full((len(r), 2), np.nan); k = r[:, 0].astype(int); start = np.searchsorted(k, np.arange(len(az) + 2))
    for q in range(len(r)):
        lo, hi = start[k[q] + 1], start[k[q] + 2]
        if hi > lo:
            j = lo + np.argmin(abs(np.log(r[lo:hi, 2] / r[q, 2])))
            if abs(np.log(r[j, 2] / r[q, 2])) < .12:
                t = p[j] - p[q]; L = np.hypot(*t)
                if .2 < L < 12: n[q] = np.array([-t[1], t[0]]) / L
    ok = np.isfinite(n[:, 0]); r, d, p, n = r[ok], d[ok], p[ok], n[ok]; X = eye + d * r[:, 2:3]; X[:, 1] += 0  # curve is put back when projecting
    return dict(X=X, p=p, n=n, sky=r[:, 3] > 0, dist=r[:, 2] / 1, dir=d)


def edges(gray, P, reach, floor=2.5, soft=1.0):
    """For every predicted point the edge within reach pixels along the normal: offset (px) and weight."""
    g = cv2.GaussianBlur(gray.astype(np.float32), (0, 0), soft); s = np.arange(-reach - 1, reach + 1.01, .5); xy = P['p'][:, None] + P['n'][:, None] * s[None, :, None]
    v = cv2.remap(g, xy[..., 0].astype(np.float32), xy[..., 1].astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); e = abs(v[:, 2:] - v[:, :-2]); s = s[1:-1]
    top = (e[:, 1:-1] >= e[:, :-2]) & (e[:, 1:-1] > e[:, 2:]) & (e[:, 1:-1] > floor); near = np.exp(-.5 * (s[1:-1] / (reach * .6))**2); score = np.where(top, np.sqrt(e[:, 1:-1]) * near, 0)
    b = score.argmax(1); k = np.arange(len(b)); return s[1:-1][b], np.where(score[k, b] > 0, np.minimum(np.sqrt(e[k, b + 1] / 10), 1.6), 0)
