"""The groomer on made-up ground where the right answer is known. Run by tests/snow.test.js."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).resolve().parents[1])); import snow
N = 200; z, x = np.mgrid[0:N, 0:N] * 2.0 + 1  # 400 m square, 2 m cells
def groom(ground, *lines):
    slope = np.degrees(np.arctan(np.hypot(*np.gradient(ground, 2)))); runs = [dict(id=str(i), kind="downhill", level="easy", traced=True, wide=0, pts=p) for i, p in enumerate(lines)]
    h, _, L = snow.groom(ground, snow.lay(ground, slope), runs, 0, 0, slope=slope); return h, snow.faults(ground, h, L, 0, 0)
down = lambda at: [[at, s] for s in range(20, 381, 10)]; out = {}; keep, sys.stdout = sys.stdout, sys.stderr
even = 2000 + .22 * x - .25 * z; h, f = groom(even, down(180), down(204))  # two runs side by side on a slope that also falls to one side: the chairlift in film r9
row = h[60:140, 70:122].mean(0); out["even"] = dict(f, step=round(float(np.abs(np.diff(row) / 2 - .22).max()), 3))
cliff = 2000 - .15 * z - 60 * np.clip((x - 210) / 8, 0, 1); h, f = groom(cliff, down(196)); out["cliff"] = dict(f, most=round(float((h - cliff)[20:180].max()), 2))
side = 2000 + .45 * np.where(np.abs(x - 200) < 7, .16 * (x - 200), (x - 200) - np.sign(x - 200) * 5.88) - .1 * z; h, f = groom(side, down(200)); a, b = h[60:140, 98].mean(), h[60:140, 101].mean()
out["track"] = dict(f, tilt=round(float(b - a) / 6, 3)); sys.stdout = keep; print(json.dumps(out))
