"""A clip from clip.mjs held still on one stretch of the horizon, to see popping, gaps and shimmer. python3 steady.py path.json clip.mp4 clip-start-second out.png az0 az1 el0 el1 t,t,t[...]
path.json comes from: node tools/replay/steady.mjs <film id> path.json. Prints how much each pixel jumps from picture to picture and back (shimmer), which steady motion does not do."""
import sys, json, subprocess, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial.transform import Rotation as R, Slerp
src, clip, start, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]; az0, az1, e0, e1 = map(float, sys.argv[5:9]); ts = [float(t) for t in sys.argv[9].split(',')]
C = json.load(open(src)); L = C['lens']; q = R.from_quat(C['q']); S = Slerp(np.arange(len(C['q'])), q); r_ = np.linspace(0, 1.7, 4000); th = r_ * (1 + L['k1'] * r_**2 + L['k2'] * r_**4); n = int(np.argmax(np.diff(th) <= 0)) or 4000
W = 1500; H = int(W * (e1 - e0) / (az1 - az0)); A, E = np.meshgrid(np.radians(np.linspace(az0, az1, W)), np.radians(np.linspace(e1, e0, H))); D = np.stack([np.sin(A) * np.cos(E), np.sin(E), -np.cos(A) * np.cos(E)], -1).reshape(-1, 3)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', clip, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout; F = np.frombuffer(raw, np.uint8).reshape(-1, 720, 1280, 3); fps = C.get('fps', 30)
def still(i):
    t = start + (i + 1) / fps; v = S((t - C['from']) * C['hz']).inv().apply(D); h = np.hypot(v[:, 0], v[:, 1]); k = np.interp(np.arctan2(h, -v[:, 2]), th[:n], r_[:n]) * L['F'] / np.maximum(h, 1e-9); x, y = L['cx'] + v[:, 0] * k, L['cy'] - v[:, 1] * k
    return np.stack([nd.map_coordinates(F[i][..., c].astype(np.float32), [y, x], order=1, cval=0) for c in range(3)], -1).reshape(H, W, 3)
rows = []; jumps = []
for t in ts:
    i = int(round((t - start) * fps)); s = [still(j) for j in range(i, min(i + 4, len(F)))]
    for a, b, c in zip(s, s[1:], s[2:]): d1, d2 = (b - a).mean(-1), (c - b).mean(-1); jumps.append(np.where(d1 * d2 < 0, np.minimum(abs(d1), abs(d2)), 0))
    for j, a in enumerate(s[:2]): m = Image.fromarray(np.uint8(np.clip(a, 0, 255))); ImageDraw.Draw(m).text((6, 4), f'{t:g} s, picture {j}', fill=(255, 0, 0), font_size=20); rows.append(m)
J = np.mean(jumps, 0); print(f'shimmer: {J.mean():.2f} of 255 on average, {np.percentile(J, 99):.1f} in the worst hundredth, {(J > 8).mean() * 100:.2f} % of the picture jumps back and forth by more than 8'); rows.append(Image.fromarray(np.uint8(np.clip(J * 12, 0, 255))).convert('RGB'))
o = Image.new('RGB', (W, (H + 3) * len(rows))); [o.paste(m, (0, k * (H + 3))) for k, m in enumerate(rows)]; o.save(out)
