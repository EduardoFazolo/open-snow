"""The grounds that are not soft snow: ice, slush, crust, stone, scree, tar, turf, and what poles, skis and bindings do.
python3 build.py [folder of the raw recordings]     writes public/audio/v8/board and its manifest, and prints what came out.

A raw recording comes in strokes, swells and knocks. A texture is woven anew from its good seconds: short pieces, each brought to the same loudness, laid over each
other on a circle in an order that never repeats, so that it neither beats nor begins nor ends. Single contacts are cut out, put in order and shortened."""

import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfiltfilt, resample_poly

HERE = Path(__file__).parent
RAW = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "raw"
OUT = HERE / "../../../../public/audio/v8/board"
S = 48000
# name: (recording, good seconds, seconds a piece, how many lie over each other, how far each piece is evened out 0..1, lowest Hz)
TEXTURES = {
    "ice_hiss": ("t_ice_hiss", [(2.2, 4.8), (7.2, 12.8), (15, 19.8)], 0.42, 3, 0.9, 500),
    "ice_scrape": ("t_ice_scrape", [(4.2, 22.8)], 0.5, 5, 0.95, 420),
    "ice_glide": ("t_ice_glide", [(1.2, 3.8), (5.2, 6.8), (8.2, 14.8), (16.2, 19.8)], 0.36, 4, 0.9, 300),
    "slush": ("t_slush", [(6.2, 7.8), (10.2, 11.8), (14.2, 20.8)], 0.4, 3, 0.8, 90),
    "stone": ("t_stone", [(4.2, 9.8), (13.2, 17.8)], 0.5, 2, 0.7, 70),
    "scree": ("t_scree", [(5.2, 16.8)], 0.7, 3, 0.6, 90),
    "tar": ("t_tar", [(2.2, 11.8)], 0.42, 3, 0.9, 90),
    "turf": ("t_turf", [(1.2, 3.8), (6.2, 16.8)], 0.5, 3, 0.8, 90),
}
LONG = 20  # seconds of a texture
EVEN = {"ice_scrape": 0.012}  # evened out within so many seconds, else 0.05: this one rattled by itself, and was heard as gravel
# softer at the very top, or it is heard as fizz: (from which Hz, dB)
SOFT = {"ice_hiss": (6200, -7), "ice_scrape": (6500, -7), "ice_glide": (6000, -6), "slush": (2400, -7), "tar": (6500, -4), "turf": (4500, -10), "scree": (5000, -6), "stone": (6500, -5)}
# name: (recording, takes begun in these seconds are left out, longest, seconds)
TAKES = {
    "crust_break": ("s_crust", [(2, 2.4), (6.3, 6.6), (10.6, 11)], 0.42),
    "pole_snow": ("s_pole_snow", [(10.6, 11), (25.6, 26)], 0.22),
    "pole_ice": ("s_pole_ice", [(17, 23.9)], 0.18),
    "pole_stone": ("s_pole_stone", [(14, 21.5)], 0.18),
    "ski_clack": ("s_ski_clack", [(2, 2.4), (6.3, 6.6), (15, 15.4), (23.5, 23.9)], 0.3),
    "boot_in": ("s_boot_in", [(2, 2.5), (6.3, 6.8), (10.6, 11.1), (15, 15.6)], 0.7),
    "boot_out": ("s_boot_out", [(4.4, 4.8), (8.5, 8.9), (12.6, 13)], 0.6),
    "wet_clod": ("s_wet_clod", [(2, 2.5), (6.3, 6.8), (17, 30)], 0.4),
}


def read(name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(RAW / f"{name}.wav"), "-ac", "1", "-ar", str(S), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(raw.stdout, np.float32).astype(np.float64)


def band(x, lo=None, hi=None, order=2):
    if lo:
        x = sosfiltfilt(butter(order, lo, "high", fs=S, output="sos"), x)
    if hi:
        x = sosfiltfilt(butter(order, hi, "low", fs=S, output="sos"), x)
    return x


def smooth(x, seconds):
    n = max(int(seconds * S), 1)
    c = np.cumsum(np.concatenate([np.zeros(n), x, np.zeros(n)]))
    return (c[n:] - c[:-n])[n // 2 : n // 2 + len(x)] / n


def speed(x, r):
    t = np.arange(0, len(x) - 1, r)
    return np.interp(t, np.arange(len(x)), x)


def loudness(x):
    """LUFS of a mono sound as both ears get it (BS.1770, no gate: these never stop)."""
    y = sosfiltfilt(butter(1, 60, "high", fs=S, output="sos"), x)
    f = np.fft.rfft(y)
    q = np.fft.rfftfreq(len(y), 1 / S)
    f *= 10 ** (4 / 20 * 1 / (1 + (1500 / np.maximum(q, 1)) ** 4))
    return -0.691 + 10 * np.log10(2 * np.mean(np.fft.irfft(f, len(y)) ** 2) + 1e-12)


def weave(rng, x, spans, piece, over, even, low, within=0.05):
    x = band(x, low)
    level = np.sqrt(smooth(x**2, within)) + 1e-6
    x = x * (np.median(level) / level) ** even
    n, total = int(piece * S), LONG * S
    y = np.zeros(total)
    room = [(int(a * S), int(b * S) - int(n * 1.1)) for a, b in spans if (b - a) > piece * 1.1]
    share = np.array([b - a for a, b in room], float)
    hop = n / 2 / over
    recent = []
    for k in range(int(total / hop)):
        for _ in range(12):  # far from what was just heard
            a, b = room[rng.choice(len(room), p=share / share.sum())]
            at = int(rng.integers(a, b))
            if all(abs(at - r) > n * 0.6 for r in recent):
                break
        recent = (recent + [at])[-2 * over :]
        z = speed(x[at : at + int(n * 1.08)], rng.uniform(0.94, 1.06))[:n]
        z = z * (0.9 + 0.2 * rng.random()) * np.sin(np.pi * (np.arange(len(z)) + 0.5) / len(z))
        start = int((k + rng.uniform(-0.3, 0.3)) * hop) % total
        y[(start + np.arange(len(z))) % total] += z if rng.random() < 0.5 else -z
    slow = np.sqrt(smooth(np.concatenate([y[-S:], y, y[:S]]) ** 2, 0.18))[S:-S]
    return y * np.median(slow) / slow


def cuts(x, skip, longest):
    """The single contacts of a recording, softest first."""
    e = np.sqrt(smooth(band(x, 80) ** 2, 0.008))
    found, i, step = [], 0, 480
    floor, top = np.percentile(e, 30) + 1e-7, e.max()
    while i < len(e) - step:
        if e[i] > max(floor * 6, top * 0.012):
            at = i
            j = i
            quiet = 0
            while j < len(e) - 1 and quiet < 0.16 * S:
                quiet = quiet + step if e[j] < max(floor * 3, e[at : j + 1].max() * 0.03) else 0
                j += step
            end = j - quiet
            if not any(a - 0.15 <= at / S <= b for a, b in skip) and end - at > 0.012 * S:
                a = max(at - int(0.004 * S), 0)
                z = band(x, 80)[a : min(end + int(0.03 * S), a + int(longest * S))].copy()
                tail = min(int(0.05 * S), len(z) // 2)
                z[-tail:] *= np.linspace(1, 0, tail) ** 2
                z[:96] *= np.linspace(0, 1, 96)
                found.append((a / S, z))
            i = j
        i += step
    return sorted(found, key=lambda t: (t[1] ** 2).sum())


def write(name, x, rate):
    OUT.mkdir(parents=True, exist_ok=True)
    x = np.clip(x, -0.98, 0.98).astype(np.float32)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(S), "-ac", "1", "-i", "-", "-c:a", "libopus", "-b:a", rate, "-frame_duration", "20", str(OUT / f"{name}.opus")], input=x.tobytes(), check=True)
    return (OUT / f"{name}.opus").stat().st_size


manifest, total = {"textures": {}, "takes": {}}, 0
rng = np.random.default_rng(812)


def texture(name, y):
    global total
    if name in SOFT:
        at, less = SOFT[name]
        q = np.fft.rfftfreq(len(y), 1 / S)
        y = np.fft.irfft(np.fft.rfft(y) * 10 ** (less / 20 / (1 + (at / np.maximum(q, 1)) ** 4)), len(y))
    y = y * 10 ** ((-23 - loudness(y)) / 20)
    size = write(name, y, "52k")
    total += size
    manifest["textures"][name] = {"file": f"{name}.opus", "lufs": round(loudness(np.clip(y, -0.98, 0.98)), 2), "seconds": LONG}
    print(f"{name:12} {size / 1000:5.0f} kB  peak {np.abs(y).max():.2f}")


for name, (raw, spans, piece, over, even, low) in TEXTURES.items():
    texture(name, weave(np.random.default_rng([812, *name.encode()]), read(raw), spans, piece, over, even, low, EVEN.get(name, 0.05)))

for name, (raw, skip, longest) in TAKES.items():
    list_ = cuts(read(raw), skip, longest)
    top = max(np.abs(z).max() for _, z in list_)
    # The softest stay softer, but not lost: half of the difference in dB is left.
    parts, at, takes = [np.zeros(S // 10)], 0.1, []
    for _, z in list_:
        p = np.abs(z).max()
        z = z / p * 0.6 * (p / top) ** 0.5
        parts += [z, np.zeros(S // 5)]
        takes.append([round(at, 4), round(len(z) / S, 4)])
        at += len(z) / S + 0.2
    size = write(name, np.concatenate(parts), "56k")
    total += size
    manifest["takes"][name] = {"file": f"{name}.opus", "takes": takes}
    print(f"{name:12} {size / 1000:5.0f} kB  {len(takes)} takes, {min(t[1] for t in takes):.2f} to {max(t[1] for t in takes):.2f} s")
    if name == "crust_break":  # riding over it: plate after plate, never evenly
        y = np.zeros(LONG * S)
        t = 0.0
        last = -1
        while t < LONG:
            k = int(rng.integers(len(list_)))
            if k == last:
                continue
            last = k
            z = speed(list_[k][1], rng.uniform(0.82, 1.22))
            z = z / np.sqrt((z**2).sum()) * rng.lognormal(0, 0.25)
            y[(int(t * S) + np.arange(len(z))) % len(y)] += z
            t += rng.gamma(2.6, 0.018)
        slow = np.sqrt(smooth(np.concatenate([y[-S:], y, y[:S]]) ** 2, 0.4))[S:-S]
        texture("crust", y * (np.median(slow) / slow) ** 0.7)

(OUT / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
print(f"{total / 1e6:.2f} MB")
