"""Everything the game needs to sound like a film, put into its finished ride: python3 tools/replay/film_sound.py <id>
Loudness curves, wind, blows, rustles, knocks, breaths: moments and strengths measured in the film, never its sound.
Run it after every rebuild of a ride. It replaces what an earlier run wrote and touches nothing else."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter1d as G
here = Path(__file__).resolve().parent; root = here.parents[1]; sys.path.insert(0, str(here))
import film
from bands import loud
from snow_audio import add_snow
FILE = """import { decodeRide, encodeRide } from './src/replay/format.js'; import fs from 'node:fs';"""
NODE = ['node', '--input-type=module', '-e']


def read(path):
    # tracks the format does not know stay as they are: their bytes travel as text
    js = FILE + """const b = fs.readFileSync(process.argv[1]), r = decodeRide(b); for (const t of Object.values(r.tracks)) t.raw ? (t.raw = Buffer.from(t.raw).toString('base64')) : (t.values = Array.from(t.values)); console.log(JSON.stringify(r));"""
    return json.loads(subprocess.check_output(NODE + [js, str(path)], cwd=root))


def write(path, ride):
    js = FILE + """const r = JSON.parse(fs.readFileSync(0)); for (const t of Object.values(r.tracks)) if (t.raw) t.raw = new Uint8Array(Buffer.from(t.raw, 'base64')); fs.writeFileSync(process.argv[1], new Uint8Array(encodeRide(r)));"""
    subprocess.run(NODE + [js, str(path)], input=json.dumps(ride).encode(), cwd=root, check=True)


def contacts(f, stances, bands, speed, t0):
    """Falls as the camera felt them, and every rustle while he sits, straps in or gets up. speed(t) in m/s."""
    hits, tg, blow = [], f.m['t'], np.linalg.norm(f.m['a'], axis=1)
    for a, b, s in stances:  # the first blow is the body, the small ones after it are hands and knees
        if s != 'fall': continue
        end = next((q for p, q, r in stances if r == 'rise' and p >= a), b); last = -9
        for i in np.nonzero((tg > a - .6) & (tg < end))[0]:
            if blow[i] > 1.65 and tg[i] - last > .3 and blow[i] == blow[max(i - 9, 0):i + 10].max():
                big = blow[i] > 4; last = tg[i]
                hits.append(dict(time=round(float(last - t0), 3), type='hit', part='hip' if big else 'hand', material='piste', force=round(float(min(55 * blow[i], 420) if big else min(45 * (blow[i] - .9), 46)), 1), speed=round(float(speed(last - .2)), 2)))
    up_ = G(bands[:, 2:].mean(1), 1.5)
    for a, b, s in stances:
        if s not in ('sit', 'strap', 'lie', 'rise', 'fall'): continue
        i0, i1 = int((a + (.6 if s == 'fall' else 0)) * 30), int(b * 30); med = np.median(up_[i0:i1]); last = -9
        for i in range(max(i0, 4), min(i1, len(up_) - 5)):
            if up_[i] == up_[i - 4:i + 5].max() and up_[i] - up_[max(i - 9, 0):i + 1].min() > 3 and i - last > 5:
                last = i; k = float(np.clip((up_[i] - med + 4) / 14, .05, 1))
                hits.append(dict(time=round(i / 30 - t0, 3), type='rustle', part='glove' if k > .5 else 'jacket', force=round(k, 2)))
    return sorted(hits, key=lambda h: h['time'])


if __name__ == '__main__':
    id = sys.argv[1]; path = root / f'public/films/own/{id}.firn'; ride = read(path); name = ride['source']['film']; t0 = ride['source']['from_']
    small, full = (film.FILMS / (name + e) for e in ('.LRF', '.MP4'))
    bands = loud(small if small.exists() else full); sp = np.array(ride['tracks']['speed']['values']); hz = ride['tracks']['speed']['hz']
    stances = json.loads((here / f'moments_{id}.json').read_text())['stances']
    kinds = ('hit', 'rustle', 'knock', 'chatter', 'exhale', 'breath')
    ride['events'] = [e for e in ride['events'] if e['type'] not in kinds] + contacts(film.Film(id, name), stances, bands, lambda t: np.interp(t - t0, np.arange(len(sp)) / hz, sp), t0)
    add_snow(ride, bands, full); write(path, ride)
    n = {}
    for e in ride['events']: n[e['type']] = n.get(e['type'], 0) + 1
    print(id, n)
