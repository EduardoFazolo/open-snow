"""Judge rendered scenes by numbers. usage: measure.py <folder with wav + json from lab.mjs>
tone = dB per band relative to the loudest low band. swing = 10th to 90th percentile of 50 ms loudness. repeat = strongest
likeness of the sound with itself 1.5 to 20 s later (1 = exact copy). follows = how well loudness tracks speed, edge and skid."""
import json, sys
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile
B = [(30, 120), (120, 400), (400, 1200), (1200, 3500), (3500, 8000), (8000, 16000)]
print(f"{'scene':22} LUFS  peak  tone {' '.join(str(b[0]).rjust(5) for b in B)}  swing repeat follows  ms/update  events")
for f in sorted(Path(sys.argv[1]).glob("*.wav")):
    info = json.loads(f.with_suffix(".json").read_text()); r, x = wavfile.read(f); x = x.astype(np.float64) / 32768; m = x.mean(1)
    k = signal.sosfilt(np.r_[signal.butter(2, 38, "high", fs=r, output="sos")], x, axis=0); lo = signal.sosfilt(signal.butter(1, 1500, "high", fs=r, output="sos"), k, axis=0); k = k + 0.58 * lo
    p = (k ** 2).sum(1); blocks = np.array([p[i:i + int(.4 * r)].mean() for i in range(0, len(p) - int(.4 * r), int(.1 * r))]); keep = blocks[blocks > 1e-7]; keep = keep[keep > keep.mean() / 10] if len(keep) else np.array([1e-9]); lufs = -0.7 + 10 * np.log10(keep.mean())
    F, P = signal.welch(m, r, nperseg=8192); e = np.array([10 * np.log10(P[(F >= a) & (F < b)].sum() * F[1] + 1e-13) for a, b in B]); e -= e[:3].max(); n = r // 20; env = 10 * np.log10((m[:len(m) // n * n].reshape(-1, n) ** 2).mean(1) + 1e-10); swing = np.percentile(env, 90) - np.percentile(env, 10)
    S = np.abs(signal.stft(m, r, nperseg=4096, noverlap=2048)[2]); edges = np.geomspace(60, 14000, 33); fq = np.fft.rfftfreq(4096, 1 / r); bands = np.log(np.array([S[(fq >= a) & (fq < b)].mean(0) if ((fq >= a) & (fq < b)).any() else np.zeros(S.shape[1]) for a, b in zip(edges[:-1], edges[1:])]) + 1e-6); fine = bands - signal.medfilt(bands, (1, 25)); fine -= fine.mean(1, keepdims=True); fine /= np.linalg.norm(fine, axis=1, keepdims=True) + 1e-9; hop = 2048 / r; best = max((float((fine[:, :-L] * fine[:, L:]).sum(1).mean()) * fine.shape[1] / (fine.shape[1] - L), L) for L in range(int(1.5 / hop), min(int(20 / hop), fine.shape[1] // 2)))
    d = np.array(info["drive"], float); y = env[:len(d)]; d = d[:len(y)]; follows = "   -"
    if d.std(0).max() > 0.02: A = np.c_[d, d ** 2, np.ones(len(d))]; y = np.convolve(y, np.ones(5) / 5, "same"); fit = A @ np.linalg.lstsq(A, y, rcond=None)[0]; follows = f"{np.corrcoef(fit, y)[0, 1]:.2f}"
    print(f"{info['name']:22}{lufs:6.1f}{20 * np.log10(info['peak'] + 1e-9):6.1f}       {' '.join(f'{v:5.0f}' for v in e)}  {swing:5.1f}  {best[0]:.2f}   {follows:>5}   {info['cost']:.3f}     {' '.join(f'{k}:{v}' for k, v in info['events'].items())}")
miss = sorted({m for f in Path(sys.argv[1]).glob("*.json") for m in json.loads(f.read_text())["missing"]}); print("not delivered:", ", ".join(miss) or "nothing")
