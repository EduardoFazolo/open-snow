from build import *

spec = {
    "edge_bite": (14, 0.3, 0.8, 0.46),
    "powder_burst": (14, 1, 2.2, 1.6),
    "land_powder": (12, 1, 2, 1.55),
    "land_piste_light": (12, 0.7, 1.6, 1.14),
    "land_piste_heavy": (10, 0.7, 1.6, 1.33),
    "stop_spray": (10, 1.2, 2.5, 1.91),
    "step_cold_pack": (20, 0.25, 1.28, 0.61),
    "chough": (14, 0.2, 2.6, 0.87),
}


def find(k, n):
    count, low, high, ideal = spec[k]
    x, s = sf.read(raw / (n + ".wav"), always_2d=True)
    assert s == S
    x = filt(
        mono(x), 650 if k == "chough" else 150 if k == "step_cold_pack" else 42, "high"
    )
    e = db(np.mean(x[: len(x) // 480 * 480].reshape(-1, 480) ** 2, 1))
    noise, loud = np.percentile(e, [14, 98])
    floor = max(noise + 7, loud - 38)
    mask = nd.binary_closing(e > floor, iterations=5 if k == "edge_bite" else 9)
    for (sl,) in nd.find_objects(nd.label(mask)[0]):
        a, b = sl.start, sl.stop
        if a < 10 or b > len(e) - 10 or e[a:b].max() < loud - 20:
            continue
        top = e[a:b].max()
        a += np.argmax(e[a:b] > top - 34)
        a = max(0, a - 2)
        end = min(len(e), max(b + 9, a + int(low * 100)))
        if (
            end - a > high * 110
            or end - a < low * 99
            or end > b
            and e[b:end].max() > top - 17
        ):
            continue
        dur = (end - a) / 100
        if dur > high:
            continue
        active = (b - a) / 100
        tail = db(np.mean(amp(e[min(end - 1, a + int(ideal * 32)) : end]) ** 2)) - top
        score = (
            abs(np.log(max(active, 0.02) / ideal)) * 6
            + max(0, noise + 40 - top) * 0.25
            + max(0, e[end - 6 : end].max() - top + 35) * 0.4
        )
        if k.startswith(("land", "stop", "powder")):
            score += max(0, -33 - tail) * 0.15
        y = x[a * 480 : end * 480]
        if abs(y).max() < 0.0001:
            continue
        yield (float(score), n, a / 100, y.copy(), round(float(tail), 1))


def rms(x):
    return np.sqrt(np.mean(x * x))


def finish(k, j, y):
    # The original decay stays in the take. Reinforce it with a unique section
    # of recorded snow at each impact, fading the body before the finer grains.
    powder = "powder" in k
    land = k.startswith("land")
    edge = k == "edge_bite"
    length = len(y)
    start = max(0, np.argmax(abs(y) > 0.13 * abs(y).max()) - 960)
    t = np.maximum(0, np.arange(length) - start) / S
    u = t / t[-1]

    def layer(name, delta):
        x = mono(
            sf.read(
                out / (name + ".opus"),
                start=int((j * 2.61 + delta + list(spec).index(k) * 5.38) % 37 * S),
                frames=length,
                always_2d=True,
            )[0]
        )
        return x / rms(x)

    bed = layer(
        "carve_powder_hard"
        if powder
        else "carve_piste_soft"
        if edge
        else "skid_piste_hard",
        0.51,
    )
    dust = layer("spray_fall", 1.4)
    if land:
        # Keep the low pressure transient. Soften hard secondary impacts.
        y = filt(y, 1800 if powder else 5300, "low")
        y = y + filt(y, 220 if powder else 300, "low") * 2.2
        y *= 0.12 + 0.88 * np.exp(-t / 0.27)
    elif powder:
        y = filt(y, 4400, "low")
    y /= max(np.max(nd.uniform_filter1d(y * y, 1440)) ** 0.5, 1e-8)
    y = np.tanh(y / 2.1) * 2.1
    if powder:
        bed = filt(bed, 1250, "low")
        dust = filt(dust, 5000, "low")
    if edge:
        bed = filt(bed, 520, "high")
    if k == "powder_burst":
        bed = filt(bed, 145, "high")
        y *= 0.08 + 0.42 * np.minimum(1, t / 0.28) ** 2
        dust = filt(dust, 900, "high")
    if land:
        dust = filt(dust, 1600, "high")
        bed = filt(bed, 130, "high")
    if k == "stop_spray":
        y = filt(y, 8000, "low")
    attack = 0.013 if edge else 0.025 if land else 0.12
    flow = (1 - np.exp(-t / attack)) * np.exp(-u * (4.9 if land else 3.6))
    rain = (1 - np.exp(-t / 0.21)) * np.exp(-u * 2.85) * (1 - u**4)
    amount = (
        0.38
        if powder and land
        else 0.48
        if powder
        else 0.27
        if land
        else 0.16
        if edge
        else 0.19
    ) * [0.9, 1.15, 0.8, 1.05][j % 4]
    return (
        y * (0.76 if powder else 0.89)
        + bed * flow * amount
        + dust
        * rain
        * (
            0.055
            if edge
            else 0.21
            if k == "powder_burst"
            else 0.11
            if powder
            else 0.145
        )
    )


def bank(k):
    count, low, high, ideal = spec[k]
    opts = sorted(
        [
            v
            for i in range(3)
            if (raw / (k + str(i) + ".wav")).exists()
            for v in find(k, k + str(i))
        ],
        key=lambda a: a[0],
    )
    print(
        k,
        len(opts),
        "need",
        count,
        [(v[1][-1], round(len(v[3]) / S, 2), v[4]) for v in opts[:count]],
        flush=True,
    )
    assert len(opts) >= count
    reject = {
        "land_piste_heavy": {20.04, 24.9},
        "step_cold_pack": {31.52},
        "land_piste_light": {22.31, 14.99, 35.07, 12.51, 27.56},
        "stop_spray": {6.83, 10.19},
    }
    opts = [v for v in opts if v[2] not in reject.get(k, set())]
    if k == "step_cold_pack":
        opts = [v for v in opts if v[1].endswith("2")]
    if k == "stop_spray":
        opts = [v for v in opts if v[1].endswith("0")]
    if k == "land_powder":
        opts = [v for v in opts if not v[1].endswith("0")]
    if k == "land_piste_heavy":
        opts = [v for v in opts if v[1].endswith("0")]
    assert len(opts) >= count
    selected = []
    # Diversify across both recording and gesture, including lagged duplicates.
    signatures = []
    for a, n, t, y, tail in opts:
        r = sig.resample_poly(y, 1, 8)
        signatures.append(r / np.linalg.norm(r))
    penalty = np.zeros(len(opts))
    scores = np.array([v[0] for v in opts])
    if k == "chough":
        scores += np.array([4 if v[1].endswith("1") else 0 for v in opts])
    for j in range(count):
        q = int(np.argmin(scores + penalty))
        selected.append(opts[q])
        scores[q] = 1e6
        for u, r in enumerate(signatures):
            similarity = abs(sig.correlate(signatures[q], r, method="fft")).max()
            penalty[u] = max(penalty[u], 18 * similarity)
            if opts[u][1] == opts[q][1]:
                scores[u] += 0.5

    parts = []
    sources = []
    takes = []
    gap = np.zeros(4800)
    idx = 0
    for score, n, t, y, tail in selected:
        j = len(takes)
        speed = [
            1,
            0.94,
            1.04,
            0.88,
            1.07,
            0.96,
            1.02,
            0.91,
            1.06,
            0.98,
            0.93,
            1.03,
            0.89,
            1.08,
            0.97,
            0.95,
            1.01,
            0.92,
            1.05,
            0.99,
        ][j]
        if k == "chough":
            speed *= 0.94
        speed = max(len(y) / S / high, min(speed, len(y) / S / low))
        y = sig.resample(y, round(len(y) / speed))
        if k not in ["chough", "step_cold_pack"]:
            y = finish(k, j, y)
        # Remove quiet lead-in while leaving an onset guard and the complete tail.
        trim = max(0, int(np.argmax(abs(y) > 0.046 * abs(y).max())) - 720)
        y = y[trim:]
        if len(y) < round(low * S):
            y = np.pad(y, (0, round(low * S) - len(y)))
        y[:240] *= np.linspace(0, 1, 240)
        l = min(len(y) // 5, 4800)
        y[-l:] *= np.cos(np.linspace(0, np.pi / 2, l)) ** 2
        if k == "chough":
            y = filt(y, 4750, "low")
        if k == "step_cold_pack":
            grain = mono(
                sf.read(
                    out / "slide_scrape.opus",
                    start=j * 84000,
                    frames=len(y),
                    always_2d=True,
                )[0]
            )
            y += (
                grain
                / rms(grain)
                * rms(y)
                * 0.36
                * np.sin(np.linspace(0, np.pi, len(y))) ** 2
            )
        # Peak control within families, preserving differences between gestures.
        y *= amp(-4.9 - db(abs(y).max() ** 2))
        parts.extend([gap, y])
        idx += len(gap)
        takes.append([idx / S, len(y) / S])
        idx += len(y)
        sources.append([n, t, tail, round(speed, 5), trim])
    x = np.concatenate(parts + [gap])[:, None]
    z = encode(k, x, 98)
    tp = peak(z)
    if tp > -3:
        z = encode(k, x * amp(-3.8 - tp), 98)
        tp = peak(z)
    update(
        k,
        "takes",
        dict(file=k + ".opus", takes=takes),
        dict(sources=sources, peak=tp, candidates=len(opts)),
    )


if __name__ == "__main__":
    for k in sys.argv[1:] or spec:
        bank(k)
