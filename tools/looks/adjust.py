"""One bounded adjustment of the rider's shared cloth profiles. Run from measure.py with --try."""
import json
import os
from pathlib import Path
import subprocess
import sys

import numpy as np


def adjust(source, region, samples, step):
    """Change one profile of the cut, measured on the same bones in all poses."""
    if region in ('shoulder', 'chest', 'back', 'waist'):
        table = 'COAT'
    elif region in ('thigh', 'knee', 'calf'):
        table = 'LEG'
    else:
        raise ValueError('No cloth profile for ' + region)
    # Both legs are cut from the same pattern. Fit them together even
    # when the rider puts his weight on one more than the other.
    profiles = [p for pose in samples.values() for p in pose if p['region'] == region]
    edge = {'shoulder': 'top', 'chest': 'right', 'back': 'left'}.get(region, 'width')
    plane = 'xy' if region in ('chest', 'back') else 'zy'
    if not profiles or any(p['edge'] != edge or p['plane'] != plane for p in profiles):
        raise ValueError(f'{region} needs a {plane} profile measuring {edge}')
    stations = np.array(profiles[0]['at'])
    if not all(np.array_equal(p['at'], stations) for p in profiles):
        raise ValueError('Each pose must measure the same stations')
    errors = np.median([p['delta'] for p in profiles], axis=0)
    # Both tables are JSON arrays with dimensions in metres.
    # Decode just the selected array. Leave comments and other cuts alone.
    start = source.index('const ' + table + ' = ') + len('const ' + table + ' = ')
    rows, end = json.JSONDecoder().raw_decode(source, start)
    for row in rows[1:-1]:
        height, _, width, _ = row
        # The top of the yoke is measured outwards from the neck, all
        # other profiles upwards from the origin of the link.
        if region == 'shoulder' and height < .39:
            continue
        station = (width if region == 'shoulder' else height) * 1000
        if not stations[0] <= station <= stations[-1]:
            continue
        # Work over a band of cloth. A single silhouette pixel must
        # never put a dent into a garment. Smaller steps on later tries.
        kernel = np.exp(-((stations - station) / 26)**2)
        correction = -np.average(errors, weights=kernel) * .5
        move = round(float(np.clip(correction, -4, 4)) / (1000 * (1 + step)), 4)
        if not move:
            continue
        if region == 'shoulder':
            row[0] = round(height + move, 4)
        elif region in ('chest', 'back'):
            # Move just one face of the coat by changing centre and
            # radius together. The opposite face stays where it was.
            row[1] = round(row[1] + .5 * move, 5)
            row[3] = round(row[3] + (.5 if region == 'chest' else -.5) * move, 5)
        else:
            row[2] = round(width + move, 4)
    if any(b[0] - a[0] < .006 or min(b[1:3]) < .03 for a, b in zip(rows, rows[1:])):
        raise ValueError('The proposed cut would close or turn back on itself')
    return source[:start] + json.dumps(rows, allow_nan=False) + source[end:]


def rebuild():
    subprocess.run(['bash', 'tools/turn.sh', os.getenv('BLENDER', 'blender'), '-b', '--factory-startup',
                    '-t', '2', '--python-exit-code', '1', '-P', 'tools/rider/model.py'], check=True)
    subprocess.run([sys.executable, 'tools/rider/threads.py'], check=True)
    for task in ['glovebake', 'thin', 'people']:
        subprocess.run(['node', 'tools/rider/' + task + '.mjs'], check=True)


if __name__ == '__main__':
    best = Path(os.environ['LOOKS_BEST'])
    region = os.environ['LOOKS_REGION']
    cloth = Path('src/motion/cloth.js')
    source = (best / 'saved' / cloth).read_text()
    samples = json.loads((best / 'score.json').read_text())['samples']
    proposal = adjust(source, region, samples, int(os.environ['LOOKS_ROUND']))
    if proposal != source:
        print('Adjusting', region, flush=True)
        cloth.write_text(proposal)
        rebuild()
