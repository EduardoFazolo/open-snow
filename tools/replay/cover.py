"""A film's sky as a few numbers: cloud cover and cloud brightness every 15 degrees of compass and 10 heights. python3 cover.py skymap.npz [skymap2.npz ...] > numbers.json
BLUE="grey,low,high" in the environment: blue minus red of plain cloud, of open sky at 3 degrees and of open sky at 32 degrees in this film, when the camera drew it paler than film r9 (r3: 8,45,28)."""
import sys, os, json, numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
EL = [3, 5, 7.5, 10, 13, 17, 22, 28, 40, 60]; NA = 24; C = np.full((len(EL), NA), np.nan); B = C.copy()
def clear(el): e = np.clip(el, 3, 35); return np.interp(e, [3, 5, 8, 12, 18, 25, 32], [115, 117, 117, 108, 101, 84, 66])  # blue minus red of open sky in this film
GREY, *_b = [float(v) for v in os.environ.get('BLUE', '0,0,0').split(',')]
if _b[0]: clear = lambda el: np.interp(np.clip(el, 3, 32), [3, 32], _b) - GREY
for p in sys.argv[1:]:
    s = np.load(p); a = s['sky'].astype(float); n = s['seen']
    for i, el in enumerate(EL):
        for j in range(NA):
            if not np.isnan(C[i, j]): continue
            r = int((80 - el) * 4); c = int((j + .5) * 15 * 4); h = max(3, int(el * .5)); w = a[max(r - h, 0):r + h, c - 24:c + 24]; m = n[max(r - h, 0):r + h, c - 24:c + 24] > 0
            if m.mean() < .5: continue
            q = w[m]; d = q[:, 0] - q[:, 2]; L = q @ [.11, .59, .3]
            if np.median(L) > 190 and np.median(d) < 25 and el < 9: continue  # snow, not sky
            k = np.clip(1 - (d - GREY) / clear(el), 0, 1); C[i, j] = k.mean(); B[i, j] = (L * k).sum() / max(k.sum(), 1e-3) if k.mean() > .12 else np.nan
def fill(g):
    g3 = np.hstack([g, g, g]); i = distance_transform_edt(np.isnan(g3), sampling=[1, 1.2], return_distances=False, return_indices=True); return g3[tuple(i)][:, NA:2 * NA]
C, B = fill(C), fill(B); print(json.dumps(dict(heights=EL, cover=np.round(C, 2).tolist(), light=np.round((np.clip(B, 0, 250) / 255)**2.2, 2).tolist())))
