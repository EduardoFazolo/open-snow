"""Air and sky against photographs: python3 air.py <prefix> meije,arves,muzelle misty,clear
Far ground (4 km and more, from our own height maps and the solved camera) and sky are measured in the same places of photo and game, as light (not display values)."""
import sys, json, os, numpy as np, cv2
from pathlib import Path
here = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(here / 'tools/replay')); import relief
from scipy.spatial.transform import Rotation as R
pre, names, kinds = sys.argv[1], sys.argv[2].split(','), sys.argv[3].split(','); REF = Path(os.environ.get('FIRN_REF', Path.home() / 'open-snow-reference')); lin = lambda im: np.where(im / 255 <= .04045, im / 255 / 12.92, ((im / 255 + .055) / 1.055)**2.4)[..., ::-1]
for n in names:
    d = json.loads((REF / f'solved/sky_{n}.json').read_text()); c = d['camera']; w, h = 300, round(300 * d['size'][1] / d['size'][0]); f = h / 2 / np.tan(np.radians(c['fov'] / 2)); u, v = np.meshgrid(np.arange(w) + .5 - w / 2, h / 2 - np.arange(h) - .5)
    r = R.from_euler('YXZ', [-c['heading'], c['pitch'], c['roll']], degrees=True); D = r.apply(np.stack([u.ravel(), v.ravel(), np.full(u.size, -f)], 1)); D /= np.linalg.norm(D, axis=1)[:, None]; eye = np.array([c['x'], c['y'], c['z']]); hit = np.full(len(D), np.inf); a = np.arange(len(D))
    for s in np.geomspace(3, 45000, 900): P = eye + D[a] * s; low = P[:, 1] - s * s / 14.8e6 * 0 < relief.height(P[:, 0], P[:, 2]) - s * s / 14.8e6; hit[a[low]] = s; a = a[~low]
    hit = hit.reshape(h, w); sky = cv2.erode(np.isinf(hit).astype(np.uint8), np.ones((5, 5))) > 0; far = cv2.erode(((hit > 4000) & np.isfinite(hit)).astype(np.uint8), np.ones((3, 3))) > 0; print(f'== {n}: far ground {far.mean():.0%} of the picture, middle distance {np.median(hit[far]) / 1000:.1f} km, sky {sky.mean():.0%}')
    src = [('photo', cv2.imread(str(REF / f'solved/sky_{n}_photo.jpg')))] if (REF / f'solved/sky_{n}_photo.jpg').exists() else []
    for k, im in src + [(q, cv2.imread(str(here / f'shots/air/{pre}_{n}_{q}.png'))) for q in kinds]:
        m = lin(cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA).astype(float)); L = m @ [.2126, .7152, .0722]; lo, hi = np.percentile(L[far], [3, 97]); s = np.median(m[sky], 0); snow = np.median(m[far & (L >= hi * .9)], 0); dark = np.median(m[far & (L <= lo * 1.15)], 0); t = np.where(sky)[0].min(); top = np.median(m[t:t + 12][sky[t:t + 12]], 0); y = lambda q: q @ [.2126, .7152, .0722]
        near = hit < 400; front = np.percentile(cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA).astype(float).mean(2)[near], [50, 90]).round() if near.mean() > .03 else '-'
        print(f'  {k:8} front snow {front} of 255 | snow {hi / lo:5.1f} times as bright as rock | darkest rock {y(dark) / y(snow):.3f} of snow, blue/red {dark[2] / max(dark[0], 1e-4):.1f} | sky {y(s) / y(snow):.2f} of snow, blue/red {s[2] / s[0]:.1f}, top {y(top) / y(snow):.2f} and {top[2] / top[0]:.1f}')
