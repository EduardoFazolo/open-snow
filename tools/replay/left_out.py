"""The honest test for a film whose places hang on single landmarks: leave out one at a time and see how far the path moves. python3 left_out.py key name att.npz ride.npz "low a-b,.." out-prefix "Mark:a-b" "Mark+Mark:a-b" ...
Every mark whose name begins with Mark is left out. In its seconds a-b the start is a straight line between the neighbours, so that nothing of the answer leaks in; 45 s to either side are solved again. NEAR and SLOPE pass through.
The files <out-prefix>_*.npz go into quality_flat.py."""
import sys, os, json, subprocess, numpy as np
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
key, name, att, ride, low, pre = sys.argv[1:7]; S = np.load(ride); T, X = S['t'], S['x']; here = Path(__file__).parent; M = json.loads((here / f'marks_{key}.json').read_text())['marks']


def test(job):
    who, span = job.rsplit(':', 1); a, b = map(float, span.split('-')); names = [m['name'] for m in M if any(m['name'].startswith(w) for w in who.split('+'))]; o = f"{pre}_{who.replace(' ', '').replace('+', '_')}_{a:.0f}"; x = X.copy(); k = np.flatnonzero((T > a - 4) & (T < b + 4)); i, j = max(k[0] - 1, 0), min(k[-1] + 1, len(T) - 1)
    for c in (0, 1): x[k, c] = np.interp(T[k], T[[i, j]], X[[i, j], c])
    np.savez(o + '_start.npz', t=T, x=x)
    with open(o + '.txt', 'w') as f: subprocess.run([sys.executable, str(here / 'whole.py'), key, name, att, o + '_start.npz', o + '.npz', str(max(a - 45, T[0])), str(min(b + 45, T[-1] + 1)), low, 'b12,6,5,4,3', '3'], stdout=f, stderr=f, env=dict(os.environ, HOLD=','.join(names)), check=True)
    H = np.load(o + '.npz'); s = sorted({s[0] for m in M if m['name'] in names for s in m['seen'] if a <= s[0] <= b}); far = lambda t, x: np.array([np.hypot(*(x[t == u][0] - X[T == u][0])[:2]) for u in s]); d, d0 = far(H['t'], H['x']), far(T, x)
    print(who, span, f'path moved m median {np.median(d):.1f} worst {d.max():.1f} | the start was off by {np.median(d0):.1f}, {d0.max():.1f} |', *[f'{t:.0f}:{v:.1f}' for t, v in zip(s, d)], flush=True)


with ThreadPoolExecutor(int(os.environ.get('TESTS', 3))) as p: list(p.map(test, sys.argv[7:]))
