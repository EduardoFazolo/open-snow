"""Where blue sky ends on the mountain: the one edge in a frame that cannot be mistaken."""
import numpy as np, cv2


def border(im):
    """Pixels where blue sky ends downwards: x, y."""
    a = cv2.GaussianBlur(im, (0, 0), 1.2).astype(np.float32); b = a[..., 0] - a[..., 2]; blue = (b > 38) & (a[..., 0] > 90); out = []
    n, lab, st, _ = cv2.connectedComponentsWithStats(blue.astype(np.uint8)); big = np.isin(lab, [k for k in range(1, n) if st[k, 4] > 4000 and st[k, 1] < 200]); m = cv2.morphologyEx(big.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5)))
    for x in range(8, 1272, 3):
        c = m[:, x]; on = np.nonzero(c)[0]
        if len(on) < 14: continue
        y = on[-1]
        if y > 705 or c[max(y - 13, 0):y].mean() < .95: continue
        up, dn = a[y - 5, x], a[min(y + 6, 719), x]
        if dn[2] - up[2] > 18: out.append((x, y + .5))  # snow below is redder and brighter than the sky above
    return np.array(out, float).reshape(-1, 2)

def cloudy(im, still=2.6):
    """The same border on a day with grey cloud: from the top down the picture is calm, then the mountain starts. Cables and chairs are bridged. Pixels: x, y."""
    a = cv2.GaussianBlur(im, (0, 0), 1.3).astype(np.float32); g = max((np.hypot(cv2.Sobel(a[..., c], cv2.CV_32F, 1, 0) / 8, cv2.Sobel(a[..., c], cv2.CV_32F, 0, 1) / 8) for c in range(3)), key=lambda q: q.mean())
    calm = (g < still).astype(np.uint8); calm[:3] = 1; calm[:, :3] = calm[:, -3:] = 0; n, lab, st, _ = cv2.connectedComponentsWithStats(calm, connectivity=4); top = np.bincount(lab[4, 4:-4], minlength=n); top[0] = 0; big = np.isin(lab, [k for k in range(1, n) if top[k] > 25 and st[k, 4] > 3000])
    m = cv2.morphologyEx(np.pad(big.astype(np.uint8), 20, mode='edge'), cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))[20:-20, 20:-20]; m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)); out = []
    for x in range(8, 1272, 3):
        c = m[:, x]; on = np.flatnonzero(c == 0); y = (on[0] if len(on) else 720) - 1
        if y < 14 or y > 705: continue
        w = np.linalg.norm(a[max(y - 8, 0):min(y + 14, 719), x][6:] - a[max(y - 8, 0):min(y + 14, 719), x][:-6], axis=1)  # the steepest step close by
        if w.max() < 9: continue
        out.append((x, max(y - 8, 0) + int(w.argmax()) + 3.5))
    p = np.array(out, float).reshape(-1, 2)
    if len(p) < 9: return p
    ok = np.array([abs(p[k, 1] - np.median(p[max(0, k - 4):k + 5, 1])) < 14 for k in range(len(p))]); return p[ok]
