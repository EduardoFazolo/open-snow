"""Does the game's sound rise and fall with the film's? python3 sound_check.py key from game.wav [...]"""
import sys, numpy as np, film; from bands import loud; from scipy.ndimage import gaussian_filter1d as G
key, t0 = sys.argv[1], float(sys.argv[2]); F0 = np.load(film.WORK / f'{key}_bands.npy'); swing = lambda x: np.round(np.percentile(G(x, 5), 95) - np.percentile(G(x, 5), 5), 1)
for p in sys.argv[3:]:
    B = loud(p); F = F0[int(t0 * 30):][:len(B)]; B = B[:len(F)]; r = lambda c, k=0: np.corrcoef(G(np.roll(B[:, c], k), 5)[30:-30], G(F[:, c], 5)[30:-30])[0, 1]; print(p.split('/')[-1], '| same ups and downs, low to high band', [round(float(r(c)), 2) for c in range(4)], '| best delay of the top band (1/30 s)', max(range(-20, 21), key=lambda k: r(3, k)), '| swing dB top band', swing(B[:, 3]), 'film', swing(F[:, 3]), '| tone', np.round(np.median(B, 0) - np.median(B, 0).max()).astype(int), 'film', np.round(np.median(F, 0) - np.median(F, 0).max()).astype(int))
