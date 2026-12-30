# The real mountains against ours

`tools/check/skyline.mjs` takes a real photograph, finds the edge between sky and mountain, and works out where the camera stood, where it looked, its tilt and its lens, by fitting the
skyline computed from our height files. Then it takes the same picture in the game and lays the lines over each other: red photo, yellow height data, blue game.
Photographs, authors and licences: kept beside the photographs, not in git.

## Four photographs, December 2026

Typical = half of the skyline is closer than this. Pixels are of a 2400 px wide picture; metres are at the distance of the crest.

| Mountain | Standpoint | Lens | Height data against photo | Camera moved from the given spot | Game against height data |
|---|---|---|---|---|---|
| La Meije | Signal de l'Homme, Auris (GPS) | 61 mm | 0.8 px, **2.8 m**, worst tenth 9 m | 7 m | 7 px, **25 m**, worst tenth 109 m |
| La Muzelle | Col du Jandri | 292 mm | 2.8 px, **1.5 m**, worst tenth 4 m | 13 m | 54 px, **30 m**, worst tenth 53 m |
| Grandes Rousses, Pic Bayle | Le Mais | 905 mm | 3.8 px, **0.9 m**, worst tenth 2.4 m | 1 m | 105 px, **25 m**, worst tenth 40 m |
| Aiguilles d'Arves | Signal de l'Homme, Auris (GPS) | 56 mm | 0.6 px, **2.0 m**, worst tenth 11 m | 11 m | 5 px, **17 m**, worst tenth 87 m |

**The height files are right. The drawing is not.** The Meije turns into a ramp, the Muzelle gets a flat top, one needle of the Arves is missing.

## Why, and what would fix it everywhere

1. **Triangles far away are too big (the main fault).** `src/terrain-view.js`, `QUADS = 256`: 64 m from 4 to 8 km, 128 m from 8 to 16 km, 256 m beyond. A crest between two corners is cut off.
   Proof: triangles rebuilt from our heights with the same spacing predict the game's skyline to 2 to 7 m, instead of 17 to 30 m. Worst tenth of the skyline, in pixels at the game's own lens (71 degrees, 1080 rows):

   | Triangles no bigger than | Meije | Muzelle | Rousses | Arves |
   |---|---|---|---|---|
   | as now | 4.5 | 3.7 | 2.1 | 3.5 |
   | 128 m | 2.7 | 3.3 | 2.1 | 1.8 |
   | 64 m | 1.4 | 2.2 | 1.0 | 0.8 |
   | 32 m | 0.7 | 1.0 | 0.4 | 0.4 |

   So at least the crests need 32 m. Not tried: finer triangles only where the ground is steep or on a crest, or moving the corners of big triangles onto the crest.
2. **Everything beyond 20 km is too low**: 782 summits above 2400 m, middle value 10.7 m, worst 46 m. `tools/bake_far.py` blurs the map (7.6 m) and `tools/bake_peaks.py` writes `far_25m.u16` without the
   `spline_filter` that `peak_10m.u16` gets (3 m). With the filter and no blur the middle value is 0.0. The blur was there against terraces in the source, so look at the slopes after removing it. About half a pixel at the game's lens, 1.5 pixels at worst.
3. **Needle tops are missing in the 5 m laser grid itself**: Meije 3969 instead of 3983 m, southern Arves 3505 instead of 3514 m. Our 10 m map loses only 1.3 m more (546 summits, worst 7 m). Only a finer download would help.

## Seen in the same pictures, not measured

- Haze is much too strong at 5 to 20 km on a clear day: the photographs keep nearly black rock at 11 km, ours is pale blue. The sky is too pale.
- Real rock stands in many small dark ribs with snow between them. Ours are large soft patches.
- The dates differ (photographs from March and April, our sun is lower), so do not compare shadows or bare brown slopes.

## Limits

- Snow (1 to 3 m, cornices more) is part of the photograph and not of the height files. Below about 2 m the comparison says nothing.
- Lens and distance can trade against each other. The fit holds the lens within 5 % of what the camera wrote (after allowing for the Arves picture being cropped) and the place within the stated metres; a good fit from a wrong place is possible.
  "Roche de la Muzelle @ Séa" did that (2 m error, camera 300 m too low), so it was dropped. Use only photographs whose standpoint is known.
- Clouds touching the crest must be cut out by hand with `skip`.

## After the fix (24 December, tiles as fine as their shape needs)

Typical distance between the game's skyline and the photograph's, pixels of a 2400 px wide picture:

| | Before | After |
|---|---|---|
| Meije | 6.4 | 1.9 |
| Muzelle | 49 | 3.0 |
| Grandes Rousses | 93 | 3.7 |
| Arves | 4.6 | 1.2 |

Open: summits beyond 20 km are still about 10 m too low (point 2 above).

## Near ridges against the raw 1 m laser
`tools/check/outline.mjs` records the outlines the game draws in the 32 cliff places of `views.mjs`, `tools/check/outline.py` holds them against the laser (or the winter surface where it is higher).
Middle 0.10 m off, worst tenth 0.74 m. The made-up rock blocks move the outline by 0.00 m in the middle and in the worst tenth (up to 0.2 m at one place).
An earlier version read 15 to 34 m at f12b, c40b and h150b: the check itself looked only 52 degrees to each side, and a lens tilted up sees further round. Now 0.2 to 1.3 m there.
What this check cannot see: whatever IGN's own 1 m ground map (MNT) has lost. It proves only that the game draws that map faithfully.

## The 1 m ground map against the original laser points (24 December, `tools/resort/lidar.py` squares, every class kept)
Two faults, both measured:
1. **Our copy of the MNT lay 0.50 m too far north. Corrected on 25 December**: fetched again in the survey's own 0.5 m cells, and everything baked from it rebuilt once.
   `tools/check/ground_shift.py` in the 70 map squares that have points and enough gentle open land: before, the map had to move 0.49 m south (5 to 95 %: 0.44 to 0.54); now 0.01 m
   (-0.04 to 0.02), east 0.00. Height left over on gentle ground 0.15 m before, 0.04 m now. `tools/check/stands.py`: the worst lift station stood 2.3 m under the bare laser ground, now 0.4 m;
   houses stand as before. The largest changes of height, up to 42 m, are all on faces about 100 m high that moved half a metre.
2. **On the steepest walls a 1 m map loses real shape**, because it keeps one height per 2 to 3 m2 of rock and cannot hold an overhang. Shift removed:

| Wall (over 55 degrees) | Points per m2 of rock | In class ground | Other classes on the rock | Off the MNT, straight out: middle / worst tenth | Up: middle / worst tenth / largest | Real relief the MNT lacks |
|---|---|---|---|---|---|---|
| c40a, up to 75 degrees | 12.7 | 89 % | plants 11 % | 0.17 / 0.73 m | 0.42 / 2.5 / 27 m | 0.32 m |
| A, x -7250 z -1670 | 11.1 | 73 % | high plants 27 % | 0.08 / 0.22 m | 0.16 / 0.44 / 1.8 m | 0.11 m |
| B, x -7470 z -310 | 8.7 | 44 % | unclassified 20 %, plants 35 % | 0.08 / 0.22 m | 0.15 / 0.42 / 1.9 m | 0.10 m |

The off-the-MNT columns are ground points only. "Real relief" is the spread, over 30 to 50 cm patches, that two random halves of the ground points both see; their noise is 0.02 to 0.04 m.
A and B were drawn by a fixed random seed from the squares already fetched.

### Why the copy was shifted, and which layers are (24 December)
The IGN picture server is exact in the survey's own 0.5 m cells. Asked for larger cells it answers from reduced copies that lie off their place, by an amount that follows no simple rule
(moving the box by 0.5 m moved the result by 1.0 m). Cure: ask for 0.5 m cells and average them ourselves (`tools/fetch_data.py`).

| Layer | Asked cell | File must move east | south | Held against |
|---|---|---|---|---|
| ground (mnt) | 0.5 m | 0.00 to +0.02 | -0.01 to 0.00 | laser points, 4 places |
| the same, averaged to 1 m by us | 1 m | 0.00 to +0.02 | -0.01 to +0.01 | laser points, 3 places |
| ground (mnt), what we had until 25 December | 1 m | 0.00 | **+0.50** | laser points, 15 map squares |
| **ground (mnt), what we have now** | 0.5 m, averaged to 1 m by us | 0.00 | -0.01 | laser points, 70 map squares |
| ground, trial | 2 m | +0.02 | +1.52 | laser points, 1 place |
| ground, trial | 5 m | -0.24 | -0.73 | laser points, 1 place |
| ground (peaks), what we have | 5 m | 0.00 | -0.5 | the 1 m ground, 8 x 8 km, its own shift taken off |
| plain (peaks) | 5 m | 0.15 | 0.25 | the same; an older survey, 1.6 m off in height, so weak |
| far | 25 m | -1.0 | +0.25 | the same, weak |
| tree heights (mnh) | 2 m | 0.00 | 0.00 | the 0.5 m file; that one agrees with the points to one cell |
| wood | 10 m | 0.00 | -0.2 | mnh |
| aerial photo | 1 m | 0.0 | 0.0 | only the same photo at 0.2 m, so its true place is not proven |

The signs of the peaks, plain, far and wood rows are those of `file value = ground at (place + shift)`; all are under a sixth of a cell.

## The next mountains (29 December, `tools/mountain/make.mjs`, nothing tuned for them)

Pixels of a 2400 px wide picture. "Game": the crest found in the game's own picture; its worst tenth says nothing here, for in front of the sun the finder loses the crest in both pictures.

| Mountain | Picture | Heights against photo | Game against photo |
|---|---|---|---|
| Matterhorn, Zermatt | from the village, 62 mm | 0.8 px, **0.8 m** | 0.9 px |
| Matterhorn, Zermatt | 109 mm | 1.8 px, **3.2 m** | 2.7 px |
| Ridge north of Zermatt | 25 mm | 1.0 px, **8.6 m** | 2.7 px |
| Verte, Drus, Grandes Jorasses, Mont Blanc | Lac Blanc, 25 mm | 0.6 px, **2.3 m** | 4.9 px |
| Grandes Jorasses to Mont Blanc | Lac Blanc, 22 mm | 1.0 px, **0.9 m** | 2.8 px |
| Rocher du Charvet and Bellevarde, Val d'Isère | above the church, 24 mm | 4.6 px, **4.4 m** (woods on the left edge) | by eye: line on line |
| Lavachet, Tovière, Grande Motte, Tignes | panorama from the village | stitched, no fit | by eye: summit by summit |
| Valley of Belleville, Les 3 Vallées | from the Cime Caron, 55 mm and 140 mm | not fitted | by eye: summit by summit |
| Ridge from the Mont de Péclet to the Chambre, Les 3 Vallées | Val Thorens | not fitted | by eye: line on line |
| Ridge from Savoleyres to the Ruinettes, Verbier | above the roofs, 55 mm and 28 mm | not fitted | by eye: line on line, and house by house |
| Bec des Rosses, Verbier | from the way to La Chaux, 52 mm | not fitted | by eye: its outline; more bare rock than after a fresh fall |
| Haut de Cry across the Rhône, Verbier | from the run to La Tzoumaz, 29 mm | not fitted | by eye: summit by summit |
| Front side of Vail | from Gore Creek above the village, summer | not fitted | by eye: run by run and the line of the wood |
| Hills across the valley, Vail | from the slopes, 28 mm | not fitted | by eye: line on line; the village lies where it should |
| Grand Teton, Mount Owen, Teewinot | from the upper slopes of Jackson Hole | not fitted | by eye: summit by summit; the detailed rock is still missing |
| Nez Perce and Grand Teton | from Jackson Hole, looking north | not fitted | by eye: summit by summit |
| Teewinot | from the valley floor | not fitted | by eye: the same teeth in the same order |
| Mount Yotei | from the runs above Hirafu, 55 mm and 21 mm | not fitted | by eye: the crater rim, its gullies and the hills on both sides, line on line |
| Niseko Annupuri | from Hanazono | not fitted | by eye: the same ridge |
| Hills east of the valley, Hakuba | from the Happo runs, 35 mm | not fitted | by eye: line on line, with the two round tops behind; the villages and the gondola lie where they should |
| Goryu, the Happo ridge and the valley between | from the fields of Hakuba, 27 mm, summer | not fitted | by eye: the same V and the same slopes; the two ski jumps of 1998 are missing |
| Iwatake and the hill beside it | from Happo village, 38 mm | not fitted | by eye: line on line; the houses as tall and as white and brown as there |
| Valley of the Hirakawa | from the foot of Hakuba 47, 23 mm | not fitted | by eye: the wooded side, the V and the white side |
| Mount Kenashi between its two wooded shoulders, Nozawa Onsen | from the flower fields by the river, 32 mm, spring | not fitted | by eye: line on line, with the snowy notch in the middle |
| Madarao over the river plain | from the same fields, 32 mm, spring | not fitted | by eye: the same broad summit with its two steps, the same hills before it; the river itself lies under snow in the game |
| Wooded side of the river valley below Nozawa Onsen | from the bank at the bridge, spring | not fitted | by eye: the same slope; the bridge is missing, and more than 1.8 km from the nearest run the woods stand thinner than they are |
| Kasagatake, the twin hills and the pass between, Shiga Kogen | from the road below Yokoteyama, 25 mm, spring | not fitted | by eye: line on line from the cone to Kosha on the far right, with the snowy shoulder before it and the volcanoes behind; the Northern Alps, a white row on the left in the photograph, drown in the pale air |
| Kasagatake alone | from the summit of Yokoteyama, 34 mm, summer | not fitted | by eye: the same cone with its steep right side and the long back to the left; the rest house and its walls stand elsewhere, for the photograph says only roughly where it was taken |
| Mount Kosha over the valley, from the runs of Ryuo | 46 mm, winter | not fitted | by eye: the same summit, the same runs down both sides, the same ribbed hill before it; valley mist hides the villages the photograph shows in clear air, and the woods beyond the near map are one flat grey |
| Ridge east of the lily pond, Shiga Kogen | from its bank, 30 mm, autumn | not fitted | by eye: line on line, with the two small far tops in the gap; the pond lies under snow |
| Sea of Japan | from the summit of Annupuri | no photograph | drawn as water; the coast as in the survey |

Snow brighter than the sky leaves the finder no edge. There, name the summits instead: a winter picture from Planpraz over Chamonix was solved from six of them (Midi, Tacul, Maudit, Mont Blanc, Goûter twice), which all lay within 6 px but the round Dôme du Goûter (14 px sideways, where its top is hard to point at).
The place written beside that picture was the summit of the Brévent, 1.5 km away and 400 m too high: a fit that runs away is more often a wrong place than a wrong mountain.

