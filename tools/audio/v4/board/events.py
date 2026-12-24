"""Produce the v3-style mono banks. All source rows use zero-based prompt indices."""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import ndimage as nd
from scipy import signal as sig

from build import S, base, board3, out, raw

# Source slots selected by ear. Shorter and lighter gestures come first.
slots = {
    "weight_powder": [9, 5, 7, 3, 0, 15, 6, 1, 17, 4, 12, 8],
    "weight_piste": [3, 13, 0, 8, 15, 11, 4, 7, 10, 19, 17, 1],
    "powder_spill": [9, 3, 13, 2, 5, 0, 11, 1, 15, 14],
    "body_powder": [3, 7, 1, 2, 5, 4, 6, 14, 0, 17, 16, 10],
    "body_piste": [2, 17, 3, 19, 12, 1, 11, 14, 0, 6, 5, 4],
    "body_wood": [12, 3, 2, 11, 0, 7],
    "branch_brush": [0, 20, 9, 16, 1, 8, 22, 17, 4, 2, 13, 18],
    "body_wall": [11, 1, 7, 0, 8],
    "body_rock": [13, 0, 12, 8, 5, 1],
    "gear_rattle": [10, 1, 12, 3, 8, 11, 0, 15],
    "breath_ride": [
        0,
        13,
        6,
        3,
        22,
        5,
        12,
        1,
        2,
        19,
        18,
        15,
        4,
        11,
        16,
        7,
        14,
        25,
        10,
        17,
        24,
        27,
        30,
        29,
    ],
    "breath_hit": [0, 7, 13, 6, 15, 1, 8, 16, 10, 4],
    "breath_relief": [1, 5, 2, 7, 8],
    "tree_whoosh": [0, 3, 4, 7, 8, 10, 11, 13, 15, 16, 19, 21],
}


# A second session addressed repeated gestures. Map bank position to
# session B slot and the seconds of leading room tone to discard.
alternates = {
    "branch_brush": {
        0: (1, 0),
        2: (3, 0),
        3: (0, 0),
        5: (10, 0),
        7: (6, 0),
        9: (7, 0),
        10: (2, 0),
        11: (9, 0.13),
    },
    "gear_rattle": {
        0: (1, 0.09),
        2: (5, 0.14),
        3: (2, 0.10),
        5: (4, 0.19),
        7: (0, 0.44),
    },
    "body_rock": {0: (1, 0), 2: (0, 0), 3: (4, 0), 5: (10, 0)},
}


def unit(x, ms=25):
    # RMS of the strongest block, independent of the length of the decay.
    return x / max(1e-10, np.sqrt(nd.uniform_filter1d(x * x, ms * 48).max()))


def cut(x, lo, hi):
    return base.filt(x, [lo, hi])


def pulse(t, rise, decay):
    a = np.sin(np.minimum(1, t / rise) * np.pi / 2) ** 2
    return a * np.exp(-np.maximum(t - rise, 0) / decay)


def source(k, i, lead=0):
    section = json.loads(Path(k + ".json").read_text())["sections"][i]
    start = max(0, section["start"] - lead)
    x, sr = sf.read(
        raw / (k + ".wav"), start=round(start * S), stop=round(section["end"] * S)
    )
    assert sr == S
    return base.mono(x)


def layer(name, rng, n, lo, hi, region=None):
    folder = board3 if (board3 / (name + ".opus")).exists() else out
    start = rng.uniform(0.1, 36) if region is None else region + rng.uniform(0, 0.35)
    x, sr = sf.read(folder / (name + ".opus"), start=int(start * S), frames=n)
    assert sr == S and len(x) == n
    x = cut(base.mono(x), lo, hi)
    return x / x.std()


def align(x, at, n):
    # Centre the recorded impulse on contact plus the measured compression time.
    peak = nd.uniform_filter1d(x * x, 1440).argmax()
    offset = round(at * S) - peak
    return np.pad(x[max(0, -offset) :], (max(0, offset), n))[:n]


def soften(x, width):
    # Vary group delay to spread isolated grains without adding echoes.
    freq = np.fft.rfftfreq(len(x), 1 / S)
    phase = width * (
        np.sin(freq / 31) + 2.3 * np.sin(freq / 82) + 0.25 * np.sin(freq / 11)
    )
    return np.fft.irfft(np.fft.rfft(x) * np.exp(1j * phase), n=len(x))


def weight(k, x, f, rng):
    powder = k == "weight_powder"
    n = round(
        S
        * (
            (0.88 if powder else 0.50)
            + f * (0.43 if powder else 0.24)
            + rng.uniform(-0.06, 0.06)
        )
    )
    t = np.arange(n) / S
    rise = rng.uniform(0.061, 0.085) if powder else rng.uniform(0.042, 0.061)
    crest = rise + rng.uniform(0.014, 0.035)
    decay = (0.10 if powder else 0.052) * (1 + f * 0.58) * rng.uniform(0.77, 1.19)
    # Remove the initial clack. The low, compressed part of each recorded
    # landing pushes through a longer cushion of snow, then the fines settle.
    low = cut(x[:S], 34, 139 if powder else 168)
    low = unit(align(low, crest, n), 30) * pulse(t, rise, decay * 1.25)
    roll = layer("deep_powder", rng, n, 37, 142 if powder else 183)
    roll *= pulse(t, rise, decay)
    grain = layer(
        "carve_powder_hard" if powder else "skid_piste_hard",
        rng,
        n,
        145,
        2200 if powder else 7800,
    )
    dust = layer("spray_fall", rng, n, 540, 5100 if powder else 10900)
    dust = soften(dust, 5)
    grain *= pulse(t, rise * rng.uniform(0.74, 1.15), decay * 1.35)
    dust *= pulse(t, rise * rng.uniform(1.45, 2.4), decay * 2.1)
    return (
        low
        + roll * rng.uniform(0.48, 0.73)
        + grain * rng.uniform(0.23, 0.39) * (1 if powder else 1.42)
        + dust * rng.uniform(0.046, 0.093) * (1 if powder else 1.5)
    )


def impact(k, x, f, rng):
    powder = k == "body_powder"
    rock = k == "body_rock"
    snow = k in ("body_powder", "body_piste")
    wood = k == "body_wood"
    n = round(
        S
        * (
            (1.05 if powder or wood else 0.61 if snow else 0.49)
            + rng.uniform(-0.07, 0.12)
        )
    )
    t = np.arange(n) / S
    at = (
        rng.uniform(0.085, 0.137)
        if powder
        else rng.uniform(0.045, 0.084)
        if snow
        else rng.uniform(0.028, 0.066)
    )
    decay = (0.142 if powder else 0.088 if snow else 0.068) * rng.uniform(0.85, 1.26)
    # Keep the fabric, bark or edge sound around the original impact.
    top = 1850 if powder else 4900 if rock else 3400 if snow else 2600
    hit = unit(align(cut(x[:S], 40, top), at, n))
    hit *= pulse(t, 0.026 if powder else 0.012, decay * 2.95)
    bottom = layer("deep_powder", rng, n, 43, 158 if powder else 226)
    bottom *= pulse(t, at, decay * rng.uniform(0.73, 1.45))
    fabric = layer(
        "slide_powder" if powder or wood else "slide_piste",
        rng,
        n,
        208,
        3500 if powder else 7800,
    )
    fabric *= pulse(t, at * rng.uniform(0.52, 1.6), decay * rng.uniform(0.96, 1.96))
    if rock:
        hit *= np.exp(-np.maximum(0, t - at) / 0.118)
        edge = layer("slide_scrape", rng, n, 620, 9800)
        hit += edge * pulse(t, at * 0.71, rng.uniform(0.065, 0.155)) * 0.40
        # A separate gritty tail keeps the contact distinct from the
        # smoother piste. These are the six rough scrapes in session B.
        slot = [3, 5, 7, 9, 6, 8][round(5 * f)]
        rough = cut(source("body_rock_b", slot)[:S], 380, 6800)
        rough = unit(align(rough, at + 0.084, n))
        hit += rough * pulse(t, at + 0.047, 0.16) * 0.52
        fabric += edge * pulse(t, at * 0.54, 0.091)
    if wood:
        dust = layer("spray_fall", rng, n, 800, 7900)
        fabric += (
            soften(dust, 2.8)
            * pulse(np.maximum(0, t - at), rng.uniform(0.11, 0.28), 0.23)
            * rng.uniform(0.22, 0.45)
        )
    return (
        hit * (1.02 if powder else 0.98 if rock else 1.16)
        + bottom * (0.72 if powder else 0.49 if rock else 0.31) * (0.92 + 0.18 * f)
        + fabric
        * rng.uniform(0.19, 0.32)
        * (1 if snow else 0.99 if rock else 0.71 if wood else 0.35)
    )


def detail(k, x, f, rng, speed):
    if k == "powder_spill":
        n = round(S * (0.93 + f * 0.77 + rng.uniform(-0.06, 0.06)))
        t = np.arange(n) / S
        snow = layer("spray_fall", rng, n, 375, 10700)
        y = unit(cut(x[:n], 1550, 11900), 65)
        wash = layer("slide_powder", rng, n, 265, 2150)
        cloud = soften(0.36 * y + 0.27 * snow, 6.6)
        return (cloud + 0.41 * wash) * pulse(t, rng.uniform(0.12, 0.35), t[-1] * 0.40)
    if k == "branch_brush":
        n = round(S * min(0.80, 0.72 / speed))
        t = np.arange(n) / S
        leaves = unit(cut(x[:n], 630, 8200))
        # Keep only fine needles where the branch sound has a low bump.
        leaves = np.tanh(leaves * 0.83)
        snowdust = layer("slide_powder", rng, n, 345, 4600)
        leaves += 0.31 * snowdust * pulse(t, 0.13, 0.26)
        snow = layer("spray_fall", rng, n, 830, 11000)
        twigs = 0.38 * leaves + 0.57 * soften(leaves, 4.2)
        return twigs * pulse(t, 0.065, 0.54) + 0.32 * soften(snow, 2.4) * pulse(
            t, rng.uniform(0.11, 0.29), 0.19
        )
    n = round(min(0.93, 0.74 / speed) * S)
    t = np.arange(n) / S
    y = unit(cut(x[:n], 104, rng.uniform(1750, 3450)))
    y *= np.interp(
        t,
        [0, 0.08, 0.15, 0.27, 0.42, 0.82],
        [
            0,
            rng.uniform(0.29, 1),
            0.78,
            rng.uniform(0.52, 1.22),
            rng.uniform(0.27, 1.12),
            0.12,
        ],
    )
    fabric = layer("slide_powder", rng, n, 270, 3700)
    return (0.75 * y + 0.25 * soften(y, 1.3)) * pulse(
        t, 0.034, 0.52
    ) + 0.34 * fabric * pulse(t, 0.065, 0.16)


def breath_colour(x, y):
    # Transfer the broad, moving resonances of a recorded breath to a
    # noise carrier. Smoothing over several hundred Hz rejects whistles.
    kw = {"fs": S, "nperseg": 1024, "noverlap": 768}
    _, _, z = sig.stft(x, **kw)
    _, _, carrier = sig.stft(y, **kw)

    def spectrum(z):
        p = nd.gaussian_filter(abs(z) ** 2, (4.5, 6))
        p /= np.maximum(p.sum(0), 1e-15)
        return base.db(p)

    p = spectrum(z)
    p = np.stack(
        [
            np.interp(np.linspace(0, 1, carrier.shape[1]), np.linspace(0, 1, len(v)), v)
            for v in p
        ]
    )
    gain = np.clip(0.60 * (p - spectrum(carrier)), -7, 7)
    carrier *= base.amp(gain)
    return sig.istft(carrier, **kw)[1][: len(y)]


def air(k, x, i, rng):
    if k == "tree_whoosh":
        n = round(rng.uniform(0.395, 0.696) * S)
        t = np.arange(n) / n
        # The dry passes sound almost identical. Retain their pressure
        # envelope under much wider, different pieces of the flight recording.
        low = layer("flight", rng, n, 54, rng.uniform(295, 620))
        high = layer("flight", rng, n, 390, rng.uniform(950, 2650))
        p = rng.uniform(0.40, 0.64)
        swell = np.sin(np.pi * np.interp(t, [0, p, 1], [0, 0.5, 1])) ** rng.uniform(
            1.5, 3.8
        )
        breeze = unit(align(cut(x, 57, 250), p * n / S, n))
        return (low + high * rng.uniform(0.19, 0.44) + 0.29 * breeze) * swell

    inhale = k == "breath_ride" and i % 2 == 0
    hit = k == "breath_hit"
    relief = k == "breath_relief"
    # Find the actual breath envelope, skipping rumble and the next breath.
    x = cut(x[: round(S * (2.33 if relief else 0.59 if hit else 1.88))], 255, 6900)
    e = np.sqrt(np.maximum(nd.uniform_filter1d(x * x, 1440), 0))
    active = np.flatnonzero(e > 0.095 * e.max())
    a = max(0, active[0] - 2400)
    b = min(len(x), active[-1] + 4200)
    x = x[a:b]
    e = e[a:b]
    if hit or relief:
        # Keep the long unvoiced release and slow the shortest huffs.
        n = round(S * rng.uniform(0.31, 0.52) if hit else S * rng.uniform(2.12, 3.38))
        e = np.interp(np.arange(n) / n, np.arange(len(e)) / len(e), e)
        if relief:
            # Stretch the recorded release envelope over unvoiced air.
            # Avoid both the little mouth noises in the rest and the
            # stutter that repeating short pieces of the breath can make.
            t = np.arange(n) / n
            offset = 7.8 * slots[k].index(i)
            carrier = layer("flight", rng, n, 410, 1720, offset)
            carrier += 0.46 * layer("flight", rng, n, 1540, 5300, offset + 3.8)
            contour = nd.uniform_filter1d(e / e.max(), 4800) ** 0.54
            tail = int(0.56 * n)
            contour[tail:] = np.minimum.accumulate(contour[tail:])
            contour *= np.sin(np.pi * t**0.64) ** 0.53
            return breath_colour(x, carrier * contour)
        x = sig.resample(x, n)
    else:
        # Use the clean breath's changing shape. A filtered, unpitched
        # carrier avoids sharp formants, little chirps and lip sounds.
        n = round(S * rng.uniform(0.96 if inhale else 1.26, 1.75 if inhale else 2.15))
        t = np.arange(n) / n
        xp = np.linspace(0, 1, len(e))
        shape = np.interp(t, xp[::240], nd.gaussian_filter1d(e[::240], 7))
        # A small late artifact in a recorded rest must not retrigger a breath.
        shape = np.maximum(shape / shape.max(), 0.001) ** 0.60
        tail = max(int(n * 0.72), shape.argmax())
        shape[tail:] = np.minimum.accumulate(shape[tail:])
        if inhale:
            shape *= np.sin(np.pi * t) ** 0.60 * (0.41 + 1.31 * t)
        else:
            shape *= np.sin(np.pi * t**0.70) ** 0.51 * (1.14 - 0.57 * t)
        noise = rng.standard_normal(n)

        def colour(l, h):
            a = cut(noise, l, h)
            return a / a.std()

        throat = colour(310, 830 if inhale else 720)
        air = colour(
            630 if inhale else 490,
            rng.uniform(1700, 2280) if inhale else rng.uniform(1270, 1720),
        )
        upper = colour(1680, 5200 if inhale else 4460)
        sibilance = colour(4000, 8100)
        y = (
            0.38 * throat
            + air * (0.61 + 0.34 * t)
            + upper * ((0.64 if inhale else 0.48) - 0.26 * t)
            + 0.11 * sibilance
        )
        return breath_colour(x, y * shape)
    # Short overlapping bins suppress residual voicing, lip noise and room
    # tones. Keep broad resonances moving with the original air stream.
    _, _, z = sig.stft(x, S, nperseg=1024, noverlap=768)
    p = nd.gaussian_filter(abs(z) ** 2, (1, 3))
    avg = nd.gaussian_filter(p, (5, 4))
    z *= np.clip(avg / (p + 1e-15), 0.001, 5) ** 0.47
    dry = sig.istft(z, S, nperseg=1024, noverlap=768)[1][: len(x)]
    dry = unit(cut(dry, 430, 5350))
    dry = soften(dry, 1.2)
    n = len(x)
    t = np.arange(n) / n
    breeze = layer("flight", rng, n, 330, 2100)
    fine = layer("flight", rng, n, 1650, 6100)
    contour = nd.uniform_filter1d(e / e.max(), 1200) ** 0.65
    contour *= np.sin(np.pi * t**0.66) ** 0.78
    y = dry * 0.78 + (breeze + 0.42 * fine) * contour * 0.5
    return y * pulse(t, 0.08, 2.8)


def bank(k):
    rows = slots[k]
    rng = np.random.default_rng(7541 + list(slots).index(k))
    parts, records = [], []
    guard = np.zeros(4800)
    for j, i in enumerate(rows):
        f = j / (len(rows) - 1)
        speed = rng.uniform(0.81, 1.13) - f * 0.09
        if k == "branch_brush":
            speed = rng.uniform(0.87, 1.36)
        if k == "gear_rattle":
            speed = rng.uniform(0.74, 1.08)
        if k == "breath_ride":
            speed = rng.uniform(0.80, 1.15) if i % 2 == 0 else rng.uniform(0.74, 0.98)
        if k == "breath_relief":
            speed = rng.uniform(0.86, 1.02)
        session = k
        lead = 0.32 if k.startswith("breath") and k != "breath_hit" else 0
        if j in alternates.get(k, {}):
            session += "_b"
            i, skip = alternates[k][j]
            lead = -skip
        x = source(session, i, lead)
        x = sig.resample(x, round(len(x) / speed))
        if k.startswith(("breath", "tree")):
            y = air(k, x, i, rng)
        elif k.startswith("weight"):
            y = weight(k, x, f, rng)
        elif k.startswith("body"):
            y = impact(k, x, f, rng)
        else:
            y = detail(k, x, f, rng, speed)
        y[:240] *= np.linspace(0, 1, 240)
        end = min(len(y) // 4, 12000)
        y[-end:] *= np.cos(np.linspace(0, np.pi / 2, end)) ** 2
        # Equalise within a short window, then apply a single gain per
        # bank. Preserve the dynamic range between the smallest and largest.
        y = unit(y, 55)
        y = 3.25 * np.tanh(y / 3.25)
        y *= base.amp((f - 1) * (10 if k.startswith(("body", "weight")) else 7))
        parts.append(y)
        records.append(
            {"session": session, "slot": i, "speed": round(speed, 5), "lead": lead}
        )
    # Match the energy ranking used by Bank.take and carry the metadata
    # along when two similarly sized gestures swap places.
    order = sorted(range(len(rows)), key=lambda j: np.sum(parts[j] ** 2))
    records = [records[j] for j in order]
    pieces = [parts[j] for j in order]
    position = 0
    takes = []
    parts = []
    for y in pieces:
        parts.extend([guard, y])
        position += len(guard)
        takes.append([position / S, len(y) / S])
        position += len(y)
    x = np.concatenate(parts + [guard])[:, None]
    x *= base.amp(-4.9) / np.max(abs(x))
    z = base.encode(k, x, 98)
    tp = base.peak(z)
    if tp > -3:
        z = base.encode(k, x * base.amp(-3.8 - tp), 98)
        tp = base.peak(z)
    item = {"file": k + ".opus", "takes": takes}
    if k == "breath_ride":
        item["kind"] = ["out" if r["slot"] % 2 else "in" for r in records]
    base.update(k, "takes", item, {"sources": records, "peak": tp})
    print(k, len(rows), tp, flush=True)


if __name__ == "__main__":
    for key in sys.argv[1:] or slots:
        bank(key)
