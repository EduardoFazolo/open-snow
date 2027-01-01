# Pictures on the graphics chip

Asked of the chip itself by `tools/check/textures.mjs <port>` (every picture) and `textures.mjs <port> reads` (the ground's program counts its own reads). Ultra, 1512 x 982 with doubled points, 1 January 2027, GTX 1070.

## What lies there
174 pictures, 2264 MB, beside some 300 MB of buffers. None is packed. 73 of them never change after the start and hold 8 bits a channel: 1047 MB. By size:

| MB | What | Could be |
|---|---|---|
| 163 | heights, 2 m, 16 bits in two channels | a number: stays |
| 121 | rock of the laser, 1 m, one channel | a height: stays exact on Ultra |
| 96 | runs (4 channels; the last one is nearly empty, 0.0002 in the middle) | packed, if the edges of runs bear it |
| 168 | the two pictures of all trees from every side, drawn at the start | packed by the chip itself |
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
- Heights: 8 to 10 on open ground, because every number is gathered twice, once for each of its two bytes.
- Tracks of earlier riders 7 to 12, lumps 2 to 6, streets 1 to 7.
- Every other map 0 to 2.

Resting maps asked at the same place with the same slopes, so that one picture could answer for two: cover and rock of the mountains around (20 m and 10 m a point), runs and roads (six channels; one has smaller sizes, the other none). Nothing else: everywhere else the place, the size or the level differs.
