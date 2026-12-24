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
