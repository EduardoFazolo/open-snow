"""Wide vote on direction: python3 vote.py key name in.npz out.npz [reach deg]
Each frame scores every small turn (compass, two tilts) by how well the far outlines lie along picture edges; a slow, smooth curve through the clearest votes wins."""
import sys, numpy as np, cv2
from multiprocessing import Pool
from scipy.spatial.transform import Rotation as R
import film, relief, match
match.AZ = .2; key, name, src, dst = sys.argv[1:5]; REACH = float(sys.argv[5]) if len(sys.argv) > 5 else 1.8
S = np.load(src); T, X = S['t'], S['x']; f = film.Film(key, name)
W = lambda v: film.world(v[3]) * R.from_rotvec([np.radians(v[4]), np.radians(v[5]), 0])
def unit(g, s):
    g = cv2.GaussianBlur(g.astype(np.float32), (0, 0), s); x = cv2.Sobel(g, cv2.CV_32F, 1, 0) / 8; y = cv2.Sobel(g, cv2.CV_32F, 0, 1) / 8; m = np.hypot(x, y) + 1.5 / s; return x / m, y / m
def frame(k):
    p = film.WORK / f'cache/{key}_{T[k]:.2f}.png'; g = cv2.imread(str(p), 0) if p.exists() else next(f.frames(T[k], 1, gray=True))[1]; i = int(round(T[k] * film.FPS / 2)) * 2; x = X[k]; base = f.picture(i)
    P = match.predict(np.array([x[0], relief.ground(x[0], x[1]) + x[2], x[1]]), W(x) * base, 66); far = P['dist'] > 900
    if far.sum() < 80: return [0] * 5
    d, n, p0 = P['dir'][far], P['n'][far], P['p'][far]; w = np.where(P['sky'][far], 2., 1.); s = np.random.default_rng(0).permutation(len(d))[:420]; d, n, p0, w = d[s], n[s], p0[s], w[s]
    J = []
    for c in (3, 4, 5): v = x.copy(); v[c] += .3; J.append((film.pixels((W(v) * base).inv().apply(d)) - p0) / .3)
    J = np.nan_to_num(np.array(J)); c = np.zeros(3); r = REACH; step = r / 6; con = 0
    for sig in (4., 2., 1.2):
        G = unit(g, sig); a = np.arange(-r, r + 1e-6, step); D = np.stack(np.meshgrid(a, a, a, indexing='ij'), -1).reshape(-1, 3) + c; q = (p0[None] + np.einsum('dc,cnk->dnk', D, J)).astype(np.float32)
        u = cv2.remap(G[0], q[..., 0], q[..., 1], cv2.INTER_LINEAR); v = cv2.remap(G[1], q[..., 0], q[..., 1], cv2.INTER_LINEAR); ok = (q[..., 0] > 3) & (q[..., 0] < 1276) & (q[..., 1] > 3) & (q[..., 1] < 716)
        z = (abs(u * n[:, 0] + v * n[:, 1]) * w * ok).sum(1) / np.maximum((w * ok).sum(1), w.sum() * .4); b = z.argmax(); c = D[b]
        if sig == 4.: con = (z[b] - z.mean()) / z.std()
        top = z[b]; r = step * 1.5; step = r / 5
    return [*c, top, con]
if __name__ == '__main__':
    with Pool(7) as p: V = np.array(p.map(frame, range(len(T)), chunksize=8))
    ok = V[:, 3] > 0; w0 = np.where(ok, np.clip((V[:, 3] - .35) / .15, 0.05, 2), 0); kn = np.arange(T[0], T[-1] + 12, 12.); B = np.maximum(0, 1 - abs(T[:, None] - kn) / 12.); D2 = np.diff(np.eye(len(kn)), 2, axis=0); x = X.copy()
    for c in range(3):
        y = V[:, c]; w = w0.copy()
        for q in range(40): sc = max(1.2 * .985**q, .12); G = np.eye(len(kn)) * (.7 if c else 0); g0 = -np.interp(kn, T, X[:, 3 + c]) * (.7 if c else 0); cf = np.linalg.lstsq(np.r_[B * w[:, None], D2 * (4. if c else 2.), G], np.r_[y * w, np.zeros(len(D2)), g0], rcond=None)[0]; r = y - B @ cf; w = w0 / (1 + (r / sc)**2)
        x[:, 3 + c] += B @ cf; print('turn' if c == 0 else 'tilt', 'change', np.abs(B @ cf).max().round(2), 'agree within .15 deg', (abs(r[ok]) < .15).mean().round(2), 'within .3', (abs(r[ok]) < .3).mean().round(2)); V[:, c] = r
    np.savez(dst, t=T, x=x, v=V)
    for a in range(0, len(T), 8): m = slice(a, a + 8); print(int(T[a]), 'yaw', x[a, 3].round(2), 'tilt', x[a, 4:].round(2), 'score', V[m, 3].mean().round(2), 'off', np.median(abs(V[m, :3]), 0).round(2))
