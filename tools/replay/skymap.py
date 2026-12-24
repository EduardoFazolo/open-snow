"""The whole sky of a film, put together from every direction the camera looked. python3 skymap.py key name solve.npz t0 t1 step out.jpg
Rows: 80 degrees up to 12 below, columns: compass from the map's north (0..360), 4 px per degree. For measuring only, never for git."""
import sys, numpy as np, cv2
from multiprocessing import Pool
import film
from scipy.spatial.transform import Rotation as R
key, name, src, t0, t1, st, out = sys.argv[1:8]; f = film.Film(key, name); S = np.load(src); T, X = S['t'], S['x']; K = 4
az = np.radians((np.arange(360 * K) + .5) / K); el = np.radians(80 - (np.arange(92 * K) + .5) / K); E, A = np.meshgrid(el, az, indexing='ij'); D = np.stack([np.sin(A) * np.cos(E), np.sin(E), -np.cos(A) * np.cos(E)], -1)
def one(t):
    im = next(f.frames(t, 1))[1]; x = np.array([np.interp(t, T, X[:, c]) for c in range(6)]); r = film.world(x[3]) * R.from_rotvec([np.radians(x[4]), np.radians(x[5]), 0]) * f.picture(t * film.FPS); d = r.inv().apply(D.reshape(-1, 3)); p = film.pixels(d).reshape(D.shape[:2] + (2,)).astype(np.float32)
    ok = np.isfinite(p).all(-1) & (p[..., 0] > 20) & (p[..., 0] < 1260) & (p[..., 1] > 12) & (p[..., 1] < 708) & (d[:, 2].reshape(p.shape[:2]) > .3); q = np.nan_to_num(p, nan=-9); return cv2.remap(im, q[..., 0], q[..., 1], cv2.INTER_LINEAR), ok
if __name__ == '__main__':
    with Pool(5) as p: r = p.map(one, np.arange(float(t0), float(t1), float(st)), chunksize=3)
    a = np.stack([x[0] for x in r]).astype(np.float32); m = np.stack([x[1] for x in r]); a[~m] = np.nan
    import warnings; warnings.simplefilter('ignore'); b = np.nanmedian(a, 0); np.savez_compressed(out.replace('.jpg', '.npz'), sky=np.nan_to_num(b).astype(np.uint8), seen=m.sum(0).astype(np.uint16)); b = np.nan_to_num(b).astype(np.uint8)
    for d in range(0, 360, 30): cv2.putText(b, str(d), (d * K, 14), 0, .5, (0, 255, 255), 1)
    cv2.imwrite(out, b)
