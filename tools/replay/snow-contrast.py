"""Compare three sizes of snow detail. python3 tools/replay/snow-contrast.py ref_dir prefix 806,817,829,841

At the game's output resolution take the lower left patch used by pair.py.
Subtract successive Gaussian low passes (diameters 3, 12, 40 px). These
overlapping bands describe detail, not independent bins of a spectrum.
"""
from pathlib import Path
import sys

import cv2
import numpy as np


def measure(frame):
    y = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).astype(np.float32)
    patch = np.s_[480:700, 100:500]
    levels = [y] + [cv2.GaussianBlur(y, (0, 0), sigma) for sigma in (1.5, 6, 20)]
    return [y[patch].mean(), y[patch].std(),
            *((fine - broad)[patch].std() for fine, broad in zip(levels, levels[1:]))]


if __name__ == '__main__':
    ref, prefix, times = sys.argv[1:]
    root = Path(__file__).resolve().parents[2] / 'shots/replay'
    rows = []
    print('time source   mean   std   1-3  4-12 13-40')
    for t in times.split(','):
        film = cv2.imread(str(Path(ref) / f'film_{t}.jpg'))
        game = cv2.imread(str(root / 'game' / f'{prefix}_{t}.png'))
        if film is None or game is None or game.shape[:2] != (720, 1280):
            raise ValueError(f'Need a film still and a 1280x720 game frame at {t}')
        film = cv2.resize(film, (1280, 720), interpolation=cv2.INTER_AREA)
        for label, frame in [('film', film), ('game', game)]:
            print(f'{t:>4} {label:6}', ' '.join(f'{v:5.1f}' for v in measure(frame)))
        rows.append(np.hstack([film, game]))
    cv2.imwrite(str(root / f'{prefix}.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 96])
