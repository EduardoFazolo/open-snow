from events import *

manifest = json.loads((out / "manifest.json").read_text())
records = json.loads(Path("measurements.json").read_text())
assert set(manifest["textures"]) == set(targets) and set(manifest["takes"]) == set(spec)
size = sum(p.stat().st_size for p in out.iterdir())
print(size, "bytes")
assert size <= 14000000
for group, items in manifest.items():
    for k, v in items.items():
        x, s = sf.read(out / v["file"], always_2d=True)
        assert s == 48000 and np.isfinite(x).all()
        r = records[group][k]
        assert r["peak"] <= -3
        if group == "textures":
            assert (
                x.shape == (40 * S, 2) and abs(meter.integrated_loudness(x) + 23) < 0.2
            )
            st = stats(x)
            assert st["wobble"] <= 0.75 and st["correlation"] > 0
            print(
                k,
                st["bands"],
                st["wobble"],
                st["correlation"],
                r["seam"],
                round(max(mod(env(x[:, [i]])).std() for i in [0, 1]), 2),
            )
        else:
            count, low, high, _ = spec[k]
            assert len(v["takes"]) == count
            prev = 0
            for a, b in v["takes"]:
                assert low <= b <= high and a >= prev + 0.09 and a + b <= len(x) / S
                y = x[round(a * S) : round((a + b) * S)]
                assert abs(y).max() > 0.01 and abs(y[-48:]).max() < 0.01
                prev = a + b
            print(k, count, r["peak"])
