# Pictures on the graphics chip

Asked of the chip itself by `tools/check/textures.mjs <port>` (every picture) and `textures.mjs <port> reads` (the ground's program counts its own reads). Ultra, 1512 x 982 with doubled points, 1 January 2027, GTX 1070.

## What lies there
174 pictures, 2264 MB, beside some 300 MB of buffers. None is packed. 73 of them never change after the start and hold 8 bits a channel: 1047 MB. By size:

| MB | What | Could be |
|---|---|---|
| 163 | heights, 2 m, 16 bits in two channels | a number: stays |
| 121 | rock of the laser, 1 m, one channel | a height: stays exact on Ultra |
| 96 | runs (4 channels; the last one is nearly empty, 0.0002 in the middle) | packed, if the edges of runs bear it |
| 168 | the two pictures of all trees from every side, drawn at the start | packed by the chip itself: tried, one sees it in the crowns |
| 89 | bark and needles, colour and lean (alpha of the second always 1) | packed |
| 67 | the three scans: grain, crumb, rock (alpha always 1) | packed |
| 64 | heights of the mountains around, 16 bits | a number: stays |
| 36 | roads and lamps (88 % of its squares are one flat value) | packed, two channels |
| 43 | rock and cover of the mountains around | packed |
| 17 | stones | packed |

What moves with him or is drawn anew (snow maps, tracks, paint, smoothing) is the other half and cannot be packed: the chip writes it.
No channel equals another one. Constant: alpha of needles, scans, lumps and figures' leans; the smallest block of a packed picture already costs nothing for it.
Drawn and read by nobody: the picture of the shades with four looks (30 MB), once it is put together.

## What the ground's program reads
45 pictures, 175 reads in its text. One point makes 36 (slope), 44 (forest), 48 (village), 53 (where he rides over tracks).
- Heights: 8 to 10 on open ground, because every number was gathered twice, once for each of its two bytes. Since then they lie in one channel (`src/sixteen.js`): 4 to 5.
- Tracks of earlier riders 7 to 12, lumps 2 to 6, streets 1 to 7.
- Every other map 0 to 2.

Resting maps asked at the same place with the same slopes, so that one picture could answer for two: cover and rock of the mountains around (20 m and 10 m a point), runs and roads (six channels; one has smaller sizes, the other none). Nothing else: everywhere else the place, the size or the level differs.

## Reads that were not needed
Reads for one point of the ground near the eye, standing, 1 January 2027 (the scales of the day decide a little: two runs differ by 1):

| | road | rock | plain snow near | plain snow far |
|---|---|---|---|---|
| before | 163.9 | 68.1 | 50.9 | 42.1 |
| a road asks the short lists of 16 m (`shortList` in `src/snow/ways.js`) | 80.5 | 66.9 | 51.0 | 41.0 |

On a GTX 1070, looking at a road from eye height: 35.2 ms a picture before, 31.0 after. Elsewhere nothing one can measure.
Heights in one channel save half of the gathers everywhere (one for each pair) and nothing in time on that chip.
Thrown away, and no longer read: the shade of the mountain once more for the mist (2), the shade of far clouds nearer than 1500 m (1), the light out of the windows by day (1).

Measured and left out, because all of them together with the four above brought at most 0.3 ms of 22 there:
- Cover, runs and roads only where snow is painted that is not resting (3 reads).
- The wide rock map only outside the ski area, the fine one only inside (1 to 2).
- The sky behind the mist with one smoothed read in place of four (3): not the same picture to the last digit.
- Cover with rock, runs with roads in one picture: at most 2 reads of 45, and new maps to download.
- The picture of the shades with four looks (30 MB): three.js already asks the chip to keep none of it where the browser can (`TRANSIENT_ATTACHMENT`).

## Packed (`src/slim.js`)
| | pictures | less on the chip | time of the chip, once, behind the loading screen |
|---|---|---|---|
| Ultra | 12 | 143 MB | 0.6 s |
| Low | 12 | 36 MB | 0.1 s |

The start takes as long as before (GTX 1070, 29.3 s and 27.7 s; without packing 30.2 and 28.6), and so does a picture while riding (old and new by turns: village 44.0 and 44.2 FPS, forest 31.1 and 31.4, Low the same within 1 %). It is there for the memory.
Left plain because it could be seen or measured (fine contrast of the picture against the plain one):
- the tile of broken snow: 94 % at Toura, every crumb a little softer. It holds heights;
- the scan of rock: 99 %, the specks where snow holds on rock grew coarser. It says where;
- the two pictures of all trees (another 95 MB on Ultra): 2 % of the dots in a wood differ by more than 6 of 255;
- phones and headsets keep everything: they know other ways of packing (ASTC, ETC2), and no chip that has them was there to check on.
