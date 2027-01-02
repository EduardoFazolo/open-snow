# What a frame costs

Goal: 10 ms or less for a whole frame at pixel ratio 1.5 in the busiest places, on the M3 Pro.

## Measuring
- `ALONE=1 bash tools/turn.sh node tools/check/versus.mjs cretes,powder,forest <port old> <port new>` compares versions. Use this one. Frames are drawn back to back
  on the graphics chip's own clock, and it says how much of the chip other programs took. With other programs running, the same frame reads
  7 ms or 15 ms, so milliseconds only count when it reports enough quiet samples. Percentages survive a busy machine better.
- `ALONE=1 bash tools/turn.sh node tools/check/gpu.mjs <port> cretes,forest` shows roughly what each part costs. Noisy: good for "large or small", not for tenths.
- Then look at the pictures at full size. An average difference of 0.4 out of 255 once hid a run that had lost its ski tracks.

## Whole frame, quiet machine, 2268 x 1473 at 77 % (ms)

| Place | 24 Dec, start | Snow painted once per spot | plus true far mountains and rock from the laser |
|---|---|---|---|
| Petites Crêtes | 9.7 | 7.2 | 7.9 |
| Powder | 7.0 | 6.7 | 7.5 |
| Under a cliff | not measured | 7.3 | 6.4 |
| Forest | 10.2 | 10.8 | 10.6 |

Columns come from different runs, so compare within half a millisecond at best. The first column is from another run than the other two.

## Who spends what (Petites Crêtes, start of 24 Dec, rough)

| Lane | Part | ms |
|---|---|---|
| Mountains | snow and rock paint, slope, haze, light on the ground | about 5 |
| Mountains | shape of the ground | 0.9 |
| Mountains | smoothing and sharpening, glow | 1.6 |
| Trees, village | buildings, lifts, choosing trees (forest itself costs more in the forest) | 1.6 |
| Trees, body | shadow pictures of trees and rider | 0.5 |

## What the paint of the ground is made of (1 January, `tools/check/paint.mjs`)
Ultra, 1512 x 860 with doubled dots, on a graphics card of 2016 (GTX 1070). Every part was answered by a plain number and the scene drawn with and without it by turns; share of the time of the whole scene pass, at a hard stop / in the forest / on a fast slope.
Another chip has other shares: compare the order, not the numbers. Parts overlap, so they add up to more than the whole.

| Part | Stop | Forest | Slope |
|---|---|---|---|
| All paint of the ground | 84 % | 84 % | 79 % |
| The look of the snow (`wbLook`) | 42 % | 61 % | 48 % |
| ...its crust, four readings a side, two sides on steep snow | 14 % | 15 % | 4 % |
| ...the slow patterns of its skin (now read from a map) | 5 % | 8 % | 6 % |
| ...the near, middle and wide map, three readings each | 5 % | 6 % | |
| ...the light of the sky on it | 4.5 % | 7 % | |
| ...its wet shine | 2 % | 7 % | |
| Rock (`surface`) | 30 % | 23 % | 21 % |
| ...seven sizes of blocks | 19 % | 12 % | |
| ...the scanned surface | 6 % | | |
| ...the colour of the stone | 3 % | | |
| ...dead grass and loose stones, only by being in the program | 12 % | 17 % | |
| How firm a street is (`wayFirm`) | 3 % | 8 % | 4 % |
| Lanes of the runs, asked beside rock | 2.4 % | 0 | 0 |
| The groomer's ribs | 1 % | 0 | 7 % |
| Ice and its squares | 2.5 % | 6 % | 7 % |
| The slope of the mountain itself | 2 % | 2 % | 2.5 % |
| Haze | 3 % | 0.5 % | |
| Light on all that is not snow (`before`) | 2 % | | |
| The eye's way down to the snow, tracks and lumps of earlier riders, glints, clouds | below 1 % each | | |

- The sheet beyond 900 m costs a quarter of the paint at the stop and next to nothing in the forest. Three quarters of it is rock, and half of that the blocks.
- *Code that never runs costs too, on this chip.* Near him next to no dot is rock, and yet the scene is 15 to 20 % sooner done with the rock taken out of the near program: the chip keeps as much room for every dot as the worst corner of the program needs, and so
  works on fewer dots at once. The worst corners are the loops of `straw` and `stones` (src/dry/soil.js), with everything the rest still needs held beside them. Taking out one of the two wins nothing, both nearly everything. Seven other ways to write them (loops written out, fewer numbers kept,
  worked out first, readings moved behind them) won nothing either. What would: a program of its own for dots that are sure to be snow. Newer chips hand that room out while they run (Apple since the M3), so measure there first.

Two savings so far, the whole scene pass against the version before on the same card (each side its own browser, one after the other, so to about half a millisecond):

| | Stop | Forest | Slope | Village | Thick forest |
|---|---|---|---|---|---|
| Before | 13.1 ms | 10.5 | 7.95 | 11.8 | 12.6 |
| After | 11.95 ms | 9.75 | 7.5 | 11.6 | 11.7 |

- Two slow patterns of the snow's skin are read from the map of the drifts: fewer sums, which holds on every chip.
- The program of the picture no longer carries the old painted snow (that is for the squares worked out ahead). That code hardly ever ran, so most of this hangs on how a chip hands out its room.
- Tried, and not worth it: a map of the sky's light without its angles, and shine worked out only where it shows (both under 1 %, within the noise); the turns of the blocks from a table (6 % slower).
- Not done yet, with numbers: docs/todo/ground-paint.md.

## How the snow maps work (`src/snow-paint.js`)
Untouched snow looks the same from everywhere, so eight nested maps round the rider keep its paint. Only new ground is painted as you move, by the same
`surfaceFn` the pixels use. Rock, roads and far ground still paint themselves. So: nothing that changes with time, weather or the eye may go into `surfaceFn`;
put that after the two branches in `mat.colorNode`. If the paint itself must change, set `terrain.paint.level.forEach(l => (l.x = null))`. Memory: 100 MB.

## How the ground is drawn
1. Shape only (`terrain.shapes`): nine square rings round the rider up to 500 m, then tiles (`src/far-tiles.js`). `tools/bake_tiles.py` measured how far each tile's flat
   triangles miss the real surface, so the game takes the largest tile that is less than a pixel off, and skips everything hidden behind a ridge. All shapes together: 0.7 ms.
2. Paint (`terrain.sheet`): one sheet over the picture paints every pixel once. Painted triangle by triangle the same paint also ran along every edge.
Measured skylines against four photographs: docs/SKYLINE.md.

## Rock
`tools/bake_crags.py` keeps the 1 m laser shape of the cliffs in the ski area (120 MB) and how much rock each 4 m shows; `tools/bake_stone.py` does the amount for all mountains and
turns the geology (docs/ROCK.md) into layers and tone. The paint adds detail of every size down to the pixel but keeps the amount of rock right from every distance.

## Ground is painted only where you see it (24 December, evening)
`terrain.floor` lays down the ground's depth and marks its pixels, everything solid drawn in front removes the mark (`terrain.mark`, automatic for new things),
and `terrain.sheet` paints last, only where the mark is left. New solid materials need nothing special; transparent ones are left alone.
Old and new measured in the same run, same trees: Petites Crêtes 8.5 -> 6.4 ms, under a cliff 7.7 -> 7.1, forest 13.2 -> 11.0, thick forest 13.3 -> 11.5
(both forest rows from 6 to 7 quiet samples of 14, so less certain). Forest is still over the goal of 10.

Stones (`src/stones.js`), with against without, all samples quiet: rockiest place 7.9 -> 7.9 ms, second rockiest 8.9 -> 9.3, Petites Crêtes 5.9 -> 5.8 (no real difference).

## All six places on a quiet chip (24 December, 22:15), 2268 x 1473 at 77 %, ms
| Petites Crêtes | Powder | Under a cliff | Boulder field | Forest | Thick forest |
|---|---|---|---|---|---|
| 5.6 | 5.6 | 6.1 | 8.3 | 9.5 | 9.0 |

10 to 14 of 14 samples quiet each. The forest gained most from the Trees lane's own work. This is graphics time only, at 77 % scale; the processor's share is not in it.

## Memory
`bash tools/turn.sh node tools/check/memory.mjs <port>` tells what the game holds in main memory. Raw maps went from 975 to 787 MB on 24 December: maps only the graphics
chip reads are let go after loading (`handOver` in `src/terrain-view.js`). The 2 m heights are now kept as 16 bits
with a base for each small block (`src/ground.js`, `tests/pack.test.js`): 163 instead of 288 MB, here and again on the chip. Middle error 0.15 mm, worst 2.5 mm.

## Rock walls and their shadows (25 December, quiet Mac, 24 of 24 samples quiet at each place)
Whole frame against the game of the same hour without walls, in turns: Petites Crêtes 102.5 %, forest 102.8 %, powder 102.9 %, boulder field 104.1 % (9.8 ms), under a steep cliff 105.2 % (8.0 ms).
Won back on the way, with the same picture dot for dot: rock colours only where rock shows; heights read four at once (`textureGather`, a third of the reads); walls behind a ridge are not
drawn (`Ground.hides`, 117 pieces down to 44 at c40a); the smoothing asks how a thing moved only where the old picture does not fit. A new shadow picture next to a cliff took 8.2 ms once, against
3.5 on open ground; it is redrawn only after 14 m of riding. `tools/check/shadow_cost.mjs` measures it. Still open: get that below 4 ms.

## Spray, wake, riding, sound (24 December)
1512 x 982, doubled pixels, scale 0.77, each thing shown and hidden in turn, middle of 9 pairs. The Mac was busy (load 9 to 24): rough numbers.

| Graphics, ms | Open snow | Full brake | Landing |
|---|---|---|---|
| Spray (puffs alive) | 0.5 (2,785) | 1.2 (5,394) | 0.3 (6,078) |
| Wake | 0.4 | 0.4 | 0.2 |

| Processor per frame, ms | Middle | Worst |
|---|---|---|
| Ride and body | 0.2 to 0.3 | 2.9, in a crash |
| Spray | 0.2 to 0.4 | 2.0 |
| Sound | 0.1 | 4.4, once in 240 frames; since moved to loading |
| Camera | under 0.1 | 0.2 |

Not measured since: limbs touching stones in a tumble, and the camera's extra ground lookups over rock (processor only).
Again: `ALONE=1 bash tools/turn.sh node tools/feel/cost.mjs <port> [open|brake|crash|forest]` gives the processor part and any slow frame.

## 24 December, 23:15, main 4c2adc1: 2268 x 1473, graphics ms, and the processor's share for drawing
| Place | 77 % scale | Full scale | Processor, drawing only | Quiet samples |
|---|---|---|---|---|
| Petites Crêtes | 5.6 | 7.2 | 2.9 | 4 of 14 |
| Under a cliff | 6.2 | 8.4 | 2.3 | 12 of 14 |
| Glacier (`powder`) | 5.5 | 7.1 | 2.5 | 6 of 14 |
| Forest | 9.1 | 11.8 | 2.4 | 0 of 14: others used 13 % |
| Thick forest | 9.2 | 11.6 | 2.9 | 0 of 14: others used 23 % |
| Village | 9.2 | 10.8 | 2.5 | 0 of 14: others used 20 % |

Processor and graphics chip work at the same time, so the slower of the two sets the pace. Not in it: riding, sound and spray on the processor (see the Feel lane's table).
Under heavier load the same forest read 12.0 and the village 11.1.

## A headset by itself: Lowest against Low (1 January)
Both eyes, with the dots of a Quest 2, by turns in one browser on a GTX 1070. Share of Low, chip / page. `ALONE=1 bash tools/turn.sh node tools/vr/light.mjs <port>`.

| Pictures a second | Slope, 60 km/h | Forest, 40 km/h | Village, 30 km/h | Hard stop |
|---|---|---|---|---|
| 72 | 47 / 57 % | 48 / 56 % | 43 / 59 % | 46 / 54 % |
| 18 (`RATE=18`) | 65 / 61 % | 62 / 71 % | 67 / 70 % | 43 / 45 % |
| 24 (`RATE=24`), M3 Pro | 68 / 65 % | 70 / 65 % | 58 / 56 % | 62 / 47 % |

The fewer pictures a second, the further he goes in each, and the fewer a landscape lasts: at 18 it is every second one. A picture without a new landscape costs the chip about a third of one with it. What is left is spread thin: the drawing of both eyes, the scene, the snow maps.
