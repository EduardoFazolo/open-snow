"""Does the rider touch the rock he sees? Compares every spot of the drawn walls that he could stand or fall on with the ground he gets there, square to the surface.
    python touch.py <folder with walls.json, height_2m.f32, terrain.json> [steepest, 60]"""
import sys, json, numpy as np
from pathlib import Path
from scipy import ndimage as nd
D = Path(sys.argv[1]); most = float(sys.argv[2]) if len(sys.argv) > 2 else 60; J = json.loads((D / "walls.json").read_text()); T = json.loads((D / "terrain.json").read_text()); n, S, K = J["n"], J["square"], J["touch"]
files = [np.memmap(D / f"walls{i}.bin", "u1", "r") for i in range(len(J["starts"]))]; H = np.memmap(D / "height_2m.f32", "<f4", "r", shape=(T["height"], T["width"])); off, plain = [], []; g = (np.arange(n) + .5 - n / 2) * J["res"]; vv, uu = np.meshgrid(g, g, indexing="ij"); rng = np.random.default_rng(1); q = J["squares"]; per = (K - 4) / S
def smooth(a, v, u): return nd.map_coordinates(a, [v, u], order=3, prefilter=False, mode="nearest")
for X, Z, count, o in [q[i] for i in rng.permutation(len(q))[:60]]:
    f = np.searchsorted(J["starts"], o, "right") - 1; B = files[f]; o -= J["starts"][f]
    lay = np.frombuffer(B[o + S * S:o + S * S + K * K * 2].tobytes(), "<i2").reshape(K, K) * .002; o += S * S + K * K * 2; i0, j0 = int((X - T["west"]) / 2) - 4, int((Z - T["north"]) / 2) - 4; h = np.array(H[j0:j0 + 40, i0:i0 + 40], float); P, F = [], []
    for k in range(count):
        a = np.frombuffer(B[o:o + 24].tobytes(), "<f4").astype(float); r = np.frombuffer(B[o + 32:o + 32 + n * n * 2].tobytes(), "<u2").reshape(n, n) & 8191; o += 32 + n * n * 2; C, A = a[:3], a[3:]; U = np.array([A[2], 0, -A[0]]); U /= np.linalg.norm(U); V = np.cross(A, U)
        t = (r - 4096.) * .003; dv, du = np.gradient(nd.gaussian_filter(t, 1), .25); N = A - du[..., None] * U - dv[..., None] * V; N /= np.linalg.norm(N, axis=-1, keepdims=True); p = uu[..., None] * U + vv[..., None] * V + t[..., None] * A; ok = (nd.minimum_filter(r, 3) > 0) & (np.abs(p) < J["cube"] / 2).all(-1); p = p + C; ok &= (p[..., 0] >= X) & (p[..., 0] < X + S) & (p[..., 2] >= Z) & (p[..., 2] < Z + S); P.append(p[ok]); F.append(N[ok])
    if not P or not sum(map(len, P)): continue
    P, F = np.concatenate(P), np.concatenate(F); base = smooth(h, (P[:, 2] - T["north"]) / 2 - .5 - j0, (P[:, 0] - T["west"]) / 2 - .5 - i0); feel = base + smooth(lay, (P[:, 2] - Z) * per + 1.5, (P[:, 0] - X) * per + 1.5)
    # only the uppermost rock counts: nobody stands under an overhang, or where the wall has slipped below the ground
    c = ((P[:, 2] - Z) * 2).astype(int) * 128 + ((P[:, 0] - X) * 2).astype(int); high = np.full(128 * 128, -1e9); np.maximum.at(high, c, P[:, 1]); gentle = F[:, 1] > np.cos(np.radians(most)); k = gentle & (P[:, 1] > high[c] - 1.0) & (P[:, 1] > base + .15); off.append((feel - P[:, 1])[k] * F[k, 1]); plain.append((base - P[:, 1])[k] * F[k, 1])
for name, a in (("without this", plain), ("now", off)): a = np.abs(np.concatenate(a)); print(f"{name:13s} {len(a)} spots up to {most:.0f} degrees: middle {np.median(a) * 100:.0f} cm, nine in ten under {np.quantile(a, .9) * 100:.0f} cm, 99 in 100 under {np.quantile(a, .99) * 100:.0f} cm, within 10 cm: {(a < .1).mean() * 100:.0f} %")
