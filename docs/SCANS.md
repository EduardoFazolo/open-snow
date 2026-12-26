# Photo scans used on the terrain

Source: Poly Haven (https://polyhaven.com), licence CC0 1.0 (https://polyhaven.com/license).

| File | Scan | Real size | Used for |
|---|---|---|---|
| public/scan/grain.webp | snow_02 | 2 m | fine grain on undisturbed snow |
| public/scan/crumb.webp | snow_03 | 2 m | broken snow in tracks and prints |
| public/scan/rock.webp | marble_cliff_02 | 6.8 m | fractures on bare rock, recoloured to the local stone |

Rebuild: download the 2k jpg normal (`_n`) and diffuse (`_d`) maps, then run `tools/bake_scans.py <folder>`.
The grain scan had straight scratches and hooks in the snow, a pattern every 2 m over the whole mountain. `tools/clean_scan.py` covers them with clean grain of the same scan. Look at every new scan laid 2 by 2 before it goes in.
