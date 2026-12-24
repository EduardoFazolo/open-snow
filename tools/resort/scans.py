"""Pack Poly Haven 1k JPG diffuse and OpenGL normal pairs into linear WebP data."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / 'public/resort'
for name, target in [('weathered_plank_siding', 'siding'), ('grey_plaster', 'render'),
                     ('concrete_wall_009', 'cement'), ('rustic_stone_wall', 'masonry'),
                     ('blue_metal_plate', 'steel')]:
    def read(channel):
        with Image.open(src / f'{name}_{channel}.jpg', formats=['JPEG']) as image:
            assert image.size == (1024, 1024)
            return np.asarray(image.convert('RGB'), dtype=np.float32) / 255

    normal = read('nor_gl') * 2 - 1
    slope = normal[:, :, :2] / np.maximum(normal[:, :, 2:], .3)
    slope -= slope.mean(axis=(0, 1))
    diffuse = read('diff') ** 2.2
    lum = diffuse @ np.array([.2126, .7152, .0722])
    # Preserve joints, pits and grain. Neutralize the source finish for tinting in game.
    value = (lum / lum.mean()) ** .78
    data = np.dstack((.5 + slope / max(.08, 7 * slope.std()), .5 * value))
    Image.fromarray(np.uint8(np.clip(data, 0, 1) * 255 + .5)).save(
        out / f'{target}.webp', quality=95, method=5)
    print(target, slope.std(), value.std())
