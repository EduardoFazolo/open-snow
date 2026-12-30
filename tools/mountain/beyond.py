"""The woods of the land 20 to 50 km away, which one sees and never reaches: MOUNTAIN=<id> python3 tools/mountain/beyond.py <folder with cover_20m.rgba>
They go into the fourth number of that map (how broken the ground is, which nobody reads), as 100 x 100 km in cells of 50 m, row 0 = north: the game needs no further map for them. `maps.woods` in mountain.json says they are there.
Without them a wooded country turns white at a line as straight as a ruler, 20 km out: nobody sees it from a run in the Alps, everybody sees it on the map of a wide plateau.
From ESA WorldCover 2021, 10 m, the whole earth. CC BY 4.0, name "ESA WorldCover". Only the coarser picture of 40 m inside each file is read over the line: a few megabytes, half a minute. Can be run again at any time, also on finished maps."""
import math, sys
from pathlib import Path
import numpy as np, rasterio
from rasterio.enums import Resampling as How
from rasterio.transform import from_origin
from rasterio.warp import reproject, transform_bounds
from rasterio.windows import from_bounds
from scipy import ndimage as nd
from here import CRS, FAR
URL = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"
N, TREES = 2000, 10  # cells across; what the survey calls ground under trees
at = Path(sys.argv[1])/"cover_20m.rgba"; cover = np.fromfile(at, np.uint8).reshape(N, N, 4)
to = from_origin(FAR[0], FAR[3], (FAR[2] - FAR[0]) / N, (FAR[3] - FAR[1]) / N); west, south, east, north = transform_bounds(CRS, 4326, *FAR, densify_pts=50); all_ = np.zeros((N, N), np.float32)
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_USERAGENT="map-reader/1.0", GDAL_HTTP_MAX_RETRY=5, GDAL_HTTP_RETRY_DELAY=2):
    for lat in range(math.floor(south / 3) * 3, math.ceil(north), 3):
        for lon in range(math.floor(west / 3) * 3, math.ceil(east), 3):
            name = f"{'NS'[lat < 0]}{abs(lat):02d}{'EW'[lon < 0]}{abs(lon):03d}"
            try: d = rasterio.open(URL.format(name))
            except rasterio.errors.RasterioIOError as e:
                if "404" not in str(e) and "not exist" not in str(e): raise
                print(name, "is all sea"); continue
            with d:
                q = from_bounds(max(west, lon), max(south, lat), min(east, lon + 3), min(north, lat + 3), d.transform).round_offsets().round_lengths(); k = 4
                a = d.read(1, window=q, out_shape=(max(int(q.height) // k, 1), max(int(q.width) // k, 1)), resampling=How.nearest); x0, y0, x1, y1 = d.window_bounds(q)
                part = np.zeros((N, N), np.float32); reproject((a == TREES).astype(np.float32), part, src_transform=rasterio.transform.from_bounds(x0, y0, x1, y1, a.shape[1], a.shape[0]), src_crs=d.crs, dst_transform=to, dst_crs=CRS, resampling=How.average)
                np.maximum(all_, np.nan_to_num(part), out=all_); print(name, f"{(a == TREES).mean():.0%} woods", flush=True)
# This survey calls every clearing between trees a wood, the finer one nearer by does not: left alone, the land would get darker at the line where one takes over. So, in the ring from 15 to 20 km, where both are
# known, the shares are counted: as many cells there as the finer survey leaves open stay open further out, first those with the fewest trees in and round them. (The mean share for every cell looks the same from
# afar, but the game breaks half a wood into specks, and the line was there again.)
ramp = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); hides = lambda r: ramp(.1, .62, 1 - (1 - np.clip(r, 0, 1)) ** 2.4)  # how much of the ground they hide in the game (WOOD in src/terrain-view.js)
ring = lambda n: np.maximum(*np.abs(np.mgrid[:n, :n] - (n - 1) / 2)) > n * .375; true = np.sort((cover[..., 0].astype(np.float32) / 255).reshape(1000, 2, 1000, 2).mean((1, 3))[ring(1000)])
near = sum(k * nd.gaussian_filter(all_, d) for k, d in ((1, 0), (.5, 1), (.05, 4), (.01, 16))); mine = np.sort(near[600:1400, 600:1400][ring(800)]); part = np.linspace(0, 1, 401); at_ = lambda a: a[(part * (len(a) - 1)).astype(int)]
x, first = np.unique(at_(mine), return_index=True); told = np.interp(near, x, np.add.reduceat(at_(true), first) / np.diff(np.r_[first, 401])) * (all_ > 0)
show = lambda a: hides(a)[600:1400, 600:1400][ring(800)].mean(); print(f"woods hide {hides(true).mean():.0%} of the ground 15 to 20 km out, by this survey {show(all_):.0%}, now {show(told):.0%}; {hides(told).mean():.0%} of the whole square")
cover[..., 3] = (np.clip(told, 0, 1) * 255).round(); cover.tofile(at)
