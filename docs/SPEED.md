# What a frame costs

Goal: 10 ms or less for a whole frame at pixel ratio 1.5 in the busiest places, on the M3 Pro.

## Measuring
- `ALONE=1 bash tools/turn.sh node tools/check/versus.mjs cretes,powder,forest <port old> <port new>` compares versions. Use this one. Frames are drawn back to back
  on the graphics chip's own clock, and it says how much of the chip other programs took. With other programs running, the same frame reads
  7 ms or 15 ms, so milliseconds only count when it reports enough quiet samples. Percentages survive a busy machine better.
- `ALONE=1 bash tools/turn.sh node tools/check/gpu.mjs <port> cretes,forest` shows roughly what each part costs. Noisy: good for "large or small", not for tenths.
- Then look at the pictures at full size. An average difference of 0.4 out of 255 once hid a run that had lost its ski tracks.

## Whole frame, quiet machine, 2268 x 1473 at 77 % (ms)

| Place | 24 Dec, start | Snow painted once per spot |
|---|---|---|
| Petites Crêtes | 10.0 | 8.3 |
| Powder | 8.9 | 7.5 |
| Forest | 10.2 | not measured quietly yet |

## Who spends what (Petites Crêtes, start of 24 Dec, rough)

| Lane | Part | ms |
|---|---|---|
| Mountains | snow and rock paint, slope, haze, light on the ground | about 5 |
| Mountains | shape of the ground | 0.9 |
| Mountains | smoothing and sharpening, glow | 1.6 |
| Trees, village | buildings, lifts, choosing trees (forest itself costs more in the forest) | 1.6 |
| Trees, body | shadow pictures of trees and rider | 0.5 |

## How the snow maps work (`src/snow-paint.js`)
Untouched snow looks the same from everywhere, so eight nested maps round the rider keep its paint. Only new ground is painted as you move, by the same
`surfaceFn` the pixels use. Rock, roads and far ground still paint themselves. So: nothing that changes with time, weather or the eye may go into `surfaceFn`;
put that after the two branches in `mat.colorNode`. If the paint itself must change, set `terrain.paint.level.forEach(l => (l.x = null))`. Memory: 100 MB.
