"""Fair places to judge rock from: gentle ground, a clear view of a sunlit cliff at a given distance. python3 tools/check/cliff_spots.py [seed]
Prints lines for the table in tools/check/views.mjs."""
import json, sys
import numpy as np
rng = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 1); T = json.load(open("data/baked/terrain.json")); W, H = T["width"], T["height"]
h = np.memmap("data/baked/height_2m.f32", "<f4", "r", shape=(H, W)); c = np.memmap("data/baked/control_4m.rgba", "u1", "r", shape=(H // 2, W // 2, 4))
y = lambda x, z: h[int((z - T["north"]) / 2), int((x - T["west"]) / 2)]; rock = lambda x, z: c[int((z - T["north"]) / 4), int((x - T["west"]) / 4)]
for d in (12, 40, 150, 500):
    found = 0
    for _ in range(400000):
        x, z = rng.uniform(-6500, 7500), rng.uniform(-6000, 6000); g = y(x, z)
        if g < 1900 or rock(x, z)[1] > 8 or rock(x, z)[2] > 0 or abs(y(x + 4, z) - y(x - 4, z)) > 2.4 or abs(y(x, z + 4) - y(x, z - 4)) > 2.4: continue
        a = rng.uniform(150, 330) if d < 400 else rng.uniform(0, 360); s, k = np.sin(np.radians(a)), -np.cos(np.radians(a)); q = np.linspace(.75, 1.5, 9) * d
        try: R = np.mean([rock(x + s * t + o * k, z + k * t - o * s)[1] for t in q for o in (-.25 * d, 0, .25 * d)]); top = y(x + s * d * 1.35, z + k * d * 1.35) - g; mid = y(x + s * d, z + k * d) - g; clear = all(y(x + s * t, z + k * t) - g - 1.8 < (mid - 1.8) * t / d + .06 * d for t in np.linspace(3, d * .8, 14))
        except IndexError: continue
        if R > 90 and .25 * d < top and clear:
            print(f"  c{d}{'abc'[found]}: ['v', {x:.0f}, {z:.0f}, 1.8, {a:.0f}, {np.degrees(np.arctan2(mid - 1.8, d)):.0f}, {rng.choice([11, 12.5, 14, 15])}],"); found += 1
            if found == 2: break
