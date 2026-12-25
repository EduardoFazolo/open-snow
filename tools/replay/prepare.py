"""Everything that needs the film itself. python3 prepare.py key name t0 t1 : motion record, motion over the snow, stills. t0 t1: seconds in which the rider is on the snow (stills are taken for the whole film).
Work folder afterwards: <key>.npz, <key>d.npz, <key>flow.npz, cache/<key>_*c.jpg. Those and data/baked are all the solver needs."""
import sys, subprocess, numpy as np, film
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
key, name, a, b = sys.argv[1:5]; a, b = float(a), float(b); W = film.WORK; W.mkdir(parents=True, exist_ok=True); here = Path(__file__).parent; mp4 = str(film.FILMS / f'{name}.MP4')
run = lambda *c: subprocess.run([str(x) for x in c], check=True, cwd=here)
for n, stream, tool, out in (('djmd', 2, 'motion_dump.py', f'{key}.npz'), ('dbgi', 3, 'debug_dump.py', f'{key}d.npz')):
    if not (W / out).exists(): run('ffmpeg', '-v', 'error', '-y', '-i', mp4, '-map', f'0:{stream}', '-c', 'copy', '-f', 'data', W / f'{key}.{n}'); run(sys.executable, tool, W / f'{key}.{n}', W / out)
cuts = np.arange(a, b, 20.); part = lambda t: W / f'{key}fl_{t:.0f}.npz'
def flow(t):
    if not part(t).exists(): run(sys.executable, 'flow.py', key, name, t, min(t + 20.2, b), part(t))
with ThreadPoolExecutor(film.WORKERS) as ex: list(ex.map(flow, cuts))
o = np.concatenate([np.load(part(t))['obs'] for t in cuts]); np.savez_compressed(W / f'{key}tracks.npz', i=o[:, :2].astype(np.int32), p=np.round(o[:, 2:] * 32).clip(0, 65535).astype(np.uint16))  # single points on the snow, pixels times 32
r = np.concatenate([np.load(part(t))['rows'] for t in cuts]); r = r[np.argsort(r[:, 0], kind='stable')]; r = r[np.r_[True, np.diff(r[:, 0]) > 2]]; v = r[:, 4:7] / .1001 * 1.65; good = (r[:, 7] > .5) & (np.linalg.norm(v, axis=1) < 25); v[~good] = np.nan
np.savez(W / f'{key}flow.npz', r=r, t=r[:, 0] / film.FPS, v=v, good=good); print('motion over the snow:', len(r), 'steps,', round(good.mean() * 100), '% good')
run(sys.executable, 'stills.py', key, name, 0, len(np.load(W / f'{key}.npz')['q']) / film.FPS - .5)
