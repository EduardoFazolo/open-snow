"""The surfaces of everything built (src/resort/stuff.js), eight of them, two small pictures each: public/resort/stuff/<name>.webp and <name>_hue.webp.

    python tools/resort/stuff.py <folder with the Poly Haven 1k JPGs> [sheet.png]

<name>.webp, 1024 x 1024: R G how the surface leans (slope right, slope up), B how light it is against its own mean (half is the mean), A how rough.
<name>_hue.webp, 512 x 512: R how much redder and B how much bluer than its mean (half: not at all), G how much open sky a dimple still sees, A how high it stands.
A is never below 0.4 in the file (`lift`), so that no browser loses colour where it multiplies by it.
Files needed: <asset>_diff.jpg, <asset>_nor_gl.jpg, <asset>_arm.jpg for the assets below (CC0, https://polyhaven.com/license). Steel, zinc and rubber are made here by rule."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / 'public/resort/stuff'
out.mkdir(parents=True, exist_ok=True)
N = 1024
# asset, how strongly its light and dark show, its hues, its slopes, and up to how many waves a tile patches are levelled (they repeat as stripes along a wall)
SCANS = {
    'boards': ('wooden_planks', 1.1, .9, 1, 2.2),
    'plaster': ('white_stucco_02', .3, .12, .38, 9),
    'concrete': ('concrete_wall_008', .8, .6, 1, 2.2),
    'stone': ('rustic_stone_wall', .85, .55, 1, 0),
    'timber': ('rough_wood', .5, .6, 1, 2.2),
}
ORDER = ['boards', 'plaster', 'concrete', 'stone', 'timber', 'paint', 'zinc', 'rubber']
LUM = np.array([.2126, .7152, .0722])
fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)
ring = np.hypot(fx, fy)


def band(a, low, high):
    """What of a picture is between so many and so many waves a tile. Everything here closes on itself at the edges."""
    f = np.fft.fft2(a)
    return np.real(np.fft.ifft2(f * np.exp(-(ring / high) ** 2) * (1 - np.exp(-(ring / max(low, 1e-3)) ** 2))))


def noise(seed, low, high, stretch=1):
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(N, N)))
    r = np.hypot(fx, fy * stretch)
    a = np.real(np.fft.ifft2(f * np.exp(-(r / high) ** 2) * (1 - np.exp(-(r / low) ** 2))))
    return a / a.std()


def lean(h):
    """Slopes of a height, right and up."""
    return (np.roll(h, 1, 1) - np.roll(h, -1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2


def spangle(seed, n):
    """Zinc freezes in flakes: for every point the number of its flake, the two nearest distances."""
    rng = np.random.default_rng(seed)
    at = rng.random((n, 2)) * N
    best, second, who = np.full((N, N), 1e9), np.full((N, N), 1e9), np.zeros((N, N), int)
    y, x = np.mgrid[0:N, 0:N]
    for i, (a, b) in enumerate(at):
        dx, dy = np.abs(x - a), np.abs(y - b)
        d = np.hypot(np.minimum(dx, N - dx), np.minimum(dy, N - dy) * .8)
        nearer = d < best
        second = np.where(nearer, best, np.minimum(second, d))
        who = np.where(nearer, i, who)
        best = np.where(nearer, d, best)
    return who, best, second


def even(a, gaps):
    """Boards of one width: every gap moves to its place, so that the shader can count them (BOARD in src/resort/stuff.js)."""
    k = len(gaps)
    want = np.arange(k + 1) * N / k
    have = np.interp(np.arange(N) + .5, want, np.append(gaps, gaps[0] + N)) % N
    i = np.floor(have).astype(int)
    f = (have - i).reshape(-1, *[1] * (a.ndim - 1))
    return (a[i % N] * (1 - f) + a[(i + 1) % N] * f).astype(np.float32)


def scan(name):
    asset, contrast, colour, steep, level = SCANS[name]

    def read(kind):
        with Image.open(src / f'{asset}_{kind}.jpg') as image:
            return np.asarray(image.convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255

    normal, diffuse, arm = read('nor_gl') * 2 - 1, read('diff') ** 2.2, read('arm')
    if name == 'boards':
        rows = (diffuse @ LUM).mean(1)
        gaps = [74, 136, 205, 281, 351, 420, 489, 536, 606, 682, 745, 820, 890, 952, 1022]  # where this scan has them
        gaps = [g - 6 + int(np.argmin(rows[np.arange(g - 6, g + 7) % N])) for g in gaps]
        normal, diffuse, arm = (even(a, gaps) for a in (normal, diffuse, arm))
    slope = normal[:, :, :2] / np.maximum(normal[:, :, 2:], .3) * steep
    light = diffuse @ LUM
    if level:
        light = light / np.maximum(band(light, 0, level), .02)
    value = (light / light.mean()) ** contrast
    hue = lambda k: np.log(np.maximum(diffuse[:, :, k] / diffuse[:, :, k].mean(), .02) / np.maximum(diffuse @ LUM / (diffuse @ LUM).mean(), .02)) * colour
    return slope[:, :, 0], slope[:, :, 1], value, arm[:, :, 1], hue(0), hue(2), 1 - (1 - arm[:, :, 0]) * steep ** 1.5, np.clip(.5 + band(light / light.mean() - 1, 6, 400), 0, 1)


def made(name):
    flat = np.zeros((N, N))
    if name == 'paint':
        # a roller's or spray gun's orange peel, a few runs, knocks that go down to the primer
        peel = noise(3, 40, 110)
        h = peel * .55 + noise(4, 3, 9) * .6
        knocks = np.clip((noise(5, 14, 46) - 3.1) * 1.6, 0, 1)
        a, b = lean(h - knocks * 2.5)
        fade = noise(6, 1, 4) * .01 + noise(8, 3, 20, 7) * .008  # sheet is even in colour, only its shine changes
        return a * .15, b * .15, (1 + fade) * (1 - .42 * knocks), np.clip(.40 + noise(7, 2, 12) * .05 + knocks * .4, 0, 1), flat + knocks * .22, flat - knocks * .15, 1 - knocks * .3, .5 - knocks * .3
    if name == 'zinc':
        who, d, e = spangle(11, 900)
        rng = np.random.default_rng(12)
        tone, turn, dull = rng.random(900)[who], rng.random(900)[who] * 2 * np.pi, rng.random(900)[who]
        edge = np.clip(1 - (e - d) / 3.0, 0, 1)
        broad = noise(13, 1, 5)
        h = noise(14, 3, 14) * .35
        a, b = lean(h)
        return a * .5 + np.cos(turn) * .02, b * .5 + np.sin(turn) * .02, .90 + .2 * tone - .04 * edge + .03 * broad, np.clip(.52 + .10 * dull + .02 * broad + .05 * edge, 0, 1), flat, flat + .03 * (tone - .5), 1 - .1 * edge, .5 - edge * .2
    # rubber, plastic, leatherette: a fine grain of cells
    cells = noise(21, 50, 130)
    h = np.minimum(cells, .5) * 1.0
    a, b = lean(h)
    worn = noise(22, 2, 9)
    return a * .42, b * .42, 1 + .05 * worn + .05 * np.minimum(cells, .6), np.clip(.78 + worn * .05, 0, 1), flat, flat, np.clip(.94 + cells * .04, 0, 1), np.clip(.5 + cells * .1, 0, 1)


def one(name):
    sx, sy, value, rough, red, blue, open_, high = scan(name) if name in SCANS else made(name)
    sx, sy = sx - sx.mean(), sy - sy.mean()
    full = pack(.5 + sx * .5, .5 + sy * .5, .5 * value / value.mean(), lift(rough))
    hue = pack(.5 + (red - red.mean()) * .5, open_, .5 + (blue - blue.mean()) * .5, lift(high)).resize((N // 2, N // 2), Image.BOX)
    full.save(out / f'{name}.webp', quality=82, alpha_quality=70, method=6, exact=True)
    hue.save(out / f'{name}_hue.webp', quality=68, alpha_quality=50, method=6, exact=True)
    size = sum((out / f'{name}{k}.webp').stat().st_size for k in ('', '_hue'))
    print(f'{name:9} {size // 1024:5} KB   lean {np.hypot(sx, sy).mean():.3f}   light +- {(value / value.mean()).std():.3f}   rough {rough.mean():.2f} +- {rough.std():.2f}   open {open_.mean():.2f}')
    small = lambda part: Image.fromarray(np.uint8(np.clip(part, 0, 1) * 255)).resize((316, 316))
    return size, small(np.dstack([.5 + sx * .5, .5 + sy * .5, np.ones((N, N))])), small(np.dstack([.5 * value / value.mean()] * 3))


lift = lambda a: .4 + .6 * np.clip(a, 0, 1)
pack = lambda *c: Image.fromarray(np.uint8(np.clip(np.dstack(c), 0, 1) * 255 + .5), 'RGBA')
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(8) as pool:
        done = list(pool.map(one, ORDER))
    print(sum(d[0] for d in done) // 1024, 'KB in all')
    if len(sys.argv) > 2:
        sheet = Image.new('RGB', (4 * 320, 4 * 320))
        for i, d in enumerate(done):
            for k in (0, 1):
                sheet.paste(d[1 + k], ((i % 4) * 320, (i // 4) * 640 + k * 320))
        sheet.save(sys.argv[2])
