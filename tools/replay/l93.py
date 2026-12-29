"""Longitude, latitude to the map's axes (Lambert-93, for mountains in France; the origin comes from mountain.json; x east, z south)."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parents[1] / 'mountain')); from here import OX, OY
e = .0818191910428158; n = .7256077650532670; C = 11754255.426; XS, YS = 700000., 12655612.050
def to_map(lon, lat):
    f = np.radians(np.asarray(lat, float)); L = np.log(np.tan(np.pi / 4 + f / 2) * ((1 - e * np.sin(f)) / (1 + e * np.sin(f)))**(e / 2)); r = C * np.exp(-n * L); g = n * np.radians(np.asarray(lon, float) - 3)
    return XS + r * np.sin(g) - OX, OY - (YS - r * np.cos(g))
