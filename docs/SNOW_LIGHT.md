# The light of the snow: what is known, and the plan

Step `night/snow-light`, 26 December 2026. Phase A only: read and thought through. Nothing has been traced, trained or changed in the game yet.
Numbers marked (calculated) come from formulas and from five pictures of the game taken before the work was paused, not from a traced truth.

## What the reading says
**Snow itself**
- Clean snow swallows almost no visible light and is a little bluer than white ([Warren 1982](https://apps.dtic.mil/sti/pdfs/ADP000147.pdf)). So hollows can hardly be dark: with an even sky over
  matt snow of 0.93, a place that sees 70 % of the sky is still 97 % as bright as open ground, at 50 % it is 93 % (calculated, if what it sees instead is snow lit like itself). It takes its colour from its neighbours: blue in shade, white beside sunlit snow.
- Light spreads about 5 mm sideways: measured 4.7 mm ([smartphone study, 2022](https://arxiv.org/pdf/2204.08432)), 3 to 4.5 mm by grain size and density (calculated). Grain under a centimetre is softened, a drift is not.
  A wax look over 10 cm is wrong, and so is much light leaking through a crest.
- Seen from above, snow is a matt sheet to within some 10 %. Only looking flat towards a low sun it is far brighter: sun at 10 degrees, eye 15 degrees above the snow, 2.3 times towards the sun and 1.2 times away (calculated with
  Kokhanovsky's formula, its constants from memory: check them in phase B). [Lyapustin 2010](https://acp.copernicus.org/articles/10/4359/2010/acp-10-4359-2010.pdf) found the formula too strong there and not valid within 40 degrees of the sun's own way: it needs a lid.
- Roughness takes light away through shadows and trapped light: a visible 0.03 to 0.04 for deep furrows across a low sun ([Larue 2020](https://tc.copernicus.org/articles/14/1651/2020/)). Small shadows matter more for the look than for the mean brightness.

**Ways to draw it**

| Way | Source | For us |
|---|---|---|
| Horizons of a height field, a few directions, several sizes | [Snyder and Nowrouzezahrai 2008](https://www.microsoft.com/en-us/research/?p=344873), 1024 x 1024 in real time | Yes: the plain formula every network must beat, worked out in the ground's own space |
| Many bounces from the share of open sky, one cubic formula | [Jimenez 2016, GTAO](https://www.iryoku.com/downloads/Practical-Realtime-Strategies-for-Accurate-Indirect-Occlusion.pdf) | Yes, a few operations. Fitted for greyer stuff, so fitted again for 0.9 to 0.96 |
| Glints counted by a binomial law | [Deliot and Belcour 2023](https://arxiv.org/pdf/2306.05051): 1.2 to 1.6 ms a full picture on an RTX 2080, 0.5 without glints. Zirr and Kaplanyan 1.4 to 5 there | Too dear for the whole picture. Ours stays; only number and brightness are compared with the truth |
| Network for a material, per pixel | [NVIDIA 2023](https://arxiv.org/pdf/2305.02678): 2 layers of 32, helped by special hardware WebGPU does not offer | Not per pixel. Per point of a map that changes seldom: yes |
| Learned camera, bilateral grid | [HDRNet 2017](https://arxiv.org/pdf/1707.02880): 14 ms on a phone for the network | Only the idea: a coarse map of large brightness. Small relief is added back in full |
| Snow in games | [God of War Ragnarök, Surricchio](https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made) | About depth and shape, little about light. Nothing solid found on Steep, Horizon, Red Dead 2, Frostpunk 2 |

Named in the brief but not read closely, so nothing here rests on them: NeuMIP, neural BTF, radiance caches, "Enhancing Photorealism Enhancement", Heitz and Neyret, Burley.

**The film** ([code](https://github.com/RWitzner/first-tracks-ski-film), MIT). Its snow is simple: a matt white of 0.915 0.930 0.948, light carried 1.6 mm, two bumps of grain (47 mm wide and 5 mm high, 13.5 mm and 3 mm) that stay to 17 m and 7 m, dents and
crumbs as real shape, glints from cells of 1.2 mm. The rest is path tracing and the camera (`tone` in `comp.py`): sunlit snow always lands near 218 of 255, anything brighter may rise by 0.4 stops at most, small relief is made 1.27 times stronger.

## First finding: a good part of the clay may be the camera, not the light
How many of 255 levels one stop (twice the light) makes on the picture, both curves worked out from the code:

| Snow lands at | Game (AgX and `grade`, no weather grade) | Film, large areas | Film, small relief |
|---|---|---|---|
| 170 to 180 | 33 to 36 | 47 | 70 |
| 195 | 29 | 52 | 77 |
| 218 | 21 | 41 | 60 |
| 230 | 16 | 11 | 48 |

So the same small shadow shows half as strongly in the game or less, while large slopes keep on changing where the film holds them near white. That is "broad grey gradients, little grain". Middle of the sunlit snow in the
pictures: game 174 (run, 13.9 h), 178 (powder, 13.9 h), 212 (evening); film 217 and 229 (`docs/gallery/track.webp`). The reference films keep snow at 160 to 200 (docs/SNOW_LOOK.md): **the lead decides** how far we go towards the film.

## B0, done 26 December: the camera of `?light=new` (`src/snowlight/camera.js`)
Large light and shade are told apart from small relief (a guided filter over the logarithm of the light, at an eighth of the picture). The large part is pressed together, small relief keeps its strength: some 60 levels a stop on lit snow, where
the older curve gave 33 to 36. It keeps nothing from earlier pictures. Pictures of the same seats, older curve left, new right: `docs/snowlight/b1_*.webp` (with B1; the seats themselves are in the commit before B2), taken by `tools/snowlight/seats.mjs`.

| Middle brightness of the lower half of the picture | older | new |
|---|---|---|
| run at 9 (all in shade) | 159 | 173 |
| run at 13 | 177 | 202 |
| run at 16:30 (shade before, sun beside) | 136 | 142 |
| deep snow | 172 | 194 |
| first person in a carve | 186 | 212 |
| village street | 194 | 216 |
| looking towards a low sun | 210 | 222 |

The change between the three programs makes no picture hang (`tools/snowlight/swap.mjs`). At most 0.02 % of the snow is above 250. Cost on the GTX 1070 at 3024 x 1964 on a clear day: 100, 102 and 101 % of the older picture (`pace.mjs` with `&day=clear` on both sides), 0.1 to 0.3 ms.
Reads: in the finished picture one more for each point; at an eighth of its size 32 and four times 7, about one more for each point.
Three programs, one drawn: the older curve (night, films), the new one (every day), and both for dusk. With both in one program every picture cost 1.2 ms more.
Second round: the hue of the sky follows the older curve (blue pressed together turns violet without it, fitted in ten places), large shade is clear blue, and thick air has its own exposure, so the misty day gains too.

## B1, done 26 December: how bright is the far side of a lump?
`tools/snowlight/snowtrace.py` follows light through the snow itself: 3 mm between two turns (packed snow; 5.5 mm for loose coarse snow), out, across the air and into the next lump. A level sheet returns 97 % of the sky's light, as it must.
`ours.py` is the game's formula in the same numbers, `measure.py` holds both side by side (`python tools/snowlight/measure.py tools/snowlight/light.json <folder> clear13 3`, 15 s; `tile`, 2 minutes).
Stops under level snow in the sun, clear day, 13 h:

| | truth 3 mm | truth 5.5 mm | game before | game now |
|---|---|---|---|---|
| 3 cm, far side | -0.7 | -0.3 | -1.7 | -0.5 |
| 10 cm, far side | -1.3 | -1.1 | -1.8 | -1.1 |
| 30 cm, far side | -1.7 | -1.5 | -2.0 | -1.4 |
| 3 cm, shadow on the snow | -1.1 | -0.7 | -0.4 | -0.4 |
| 10 cm, shadow on the snow | -1.9 | -1.6 | -0.6 | -1.6 |
| 30 cm, shadow on the snow | -2.4 | -2.2 | -0.4 | -1.5 |

So it was the wrong way round: every small crumb had a dark hard far side, and no lump threw a real shadow. Over 1.6 m of the lump tile the game missed the truth by 0.41 stops, now by 0.30 (`b1_tile_older_new_truth.webp`).
Put right with the plain formula in `src/snow/chop.js` (`soft`): slope and shadow are read some 1.5 cm wide, the finest form stays half as strong, shadows take 85 % of the sun, and in and beside lumps the shade keeps its blue.
Not good yet: shade beside large lumps is less blue than the truth (blue over red 1.45 against 2 to 3), shadows of 3 cm crumbs are too weak, and seen from one metre shadows look a little like flat spots. Tracks and boot marks still use the older rule.

## What to suspect in the ground's own light (`color` in `src/terrain-view.js`), strongest guess first
Phase B replaces this list with a measured table: each cause put right alone, how much of the difference to the truth goes away.
1. The picture curve above. It belongs to the drawing pipeline in `src/main.js`, another lane.
2. Relief is mostly direction without height: outside tracks and lumps nothing at 5 cm to 5 m throws a shadow. At 9 and 16 h that is most of what tells form.
3. Hollows are painted darker (`sunk`, `pit`, `press`, `relief`, `open` squared) where light going to and fro nearly fills them.
4. The light thrown up by neighbours is one tenth of the sun's colour times the tilt, whether these neighbours lie in the sun or not.
5. `glow` pulls every side that is turned away towards the mean slope, at every size. True for millimetres, wrong for a drift of a metre: wax.
6. The grain is cut to a fifth in free riding (`1 - 0.8 * life`) and gone beyond a few metres; its small shadows are missing as well.
7. Brightness towards a low sun: an invented formula, to be held against the measured one.

## Phase B, the truth (about 60 minutes)
- **Probe:** a small hook in `color` hands out height, direction, sun share, light and colour as numbers, drawn into a float picture of 1024 x 1024. Written, never run, kept outside git (`pending/` in my folder). One browser and one server on 5317, only inside `turn.sh`, about a minute for two places. It is the only part of B that needs the browser.
- **Six patches:** 16 m wide at 1.6 cm from straight above, 64 m at 6 cm round them: powder 2440,40; wind slope -1806,654; run and its chopped edge -4231,331; own track; forest floor -4830,830. The ground's drawn relief is direction only, so height is put together from it by a Fourier solve, on the surveyed height. Two more places are kept away from all fitting.
- **Tracer:** our own, in numba, no Blender: rays over a height field, sun disc of half a degree, sky as the game has it, up to 24 bounces, colour by colour. Light inside the snow is a blur of the arriving light by the known profile (5 mm). First proved on cases with a known answer: a flat sheet, a round bowl, a straight wall.
  Below normal priority, 4 threads, 300 to 500 MB. Estimate 1 to 3 minutes a patch and sun; 6 patches x 5 suns (8.8, 10, 12, 14, 16 h) in pieces of at most two minutes, each saved.
- **Out of it:** pairs of pictures from the same eye with the same exposure, the table of causes, and plain faults put right first, one at a time, each with a picture.

## B2, one rule for every form (26 December)
`src/snowlight/rule.js`, the same in numbers in `tools/snowlight/ours.py`. Old tracks, boots, his own cut and lumps only say how they lean and how much of the sun they hide; the darkest shadow counts, never a product of several.
`snowSun` makes light of the angle, `LEAK` (0.14) of the sun is left in any small shadow, `bluer` gave the sky its own blue back there (taken out again, see E). `snowGlow`, `snowBounce` and the paint on tracks are out; they run only in films and without the switch.
Error against the truth in stops, on squares and hours nobody fitted (224 x 224 points of 5 mm; much of what is left is the tracer's own noise). The rule in the game is a little darker and bluer in shade than the one in this table:

| Square, hour | Before the new light | One rule |
|---|---|---|
| 1000, 820 at 13:00 | 0.66 | 0.46 |
| 1000, 300 at 11:00 | 0.71 | 0.50 |
| 620, 300 at 9:30 | 0.89 | 0.63 |

Shade is still too light and not blue enough: blue over red 1.24 at 13:00, the truth has 1.50; at 9:30 1.39 against 2.90. Thrown snow (`GameSnow.air`) now starts from the light of shaded ground itself (`inShade`), coloured cloth is held back below white instead of being bleached (`cloth` in `camera.js`).
Pictures `docs/snowlight/b2_*.webp`: B1 left, B2 right; `b2_thrown_sun_shade`: a hard stop in the sun and one in full shade.

## B3, below a pixel, cost, thrown snow (26 December)
- **Below a pixel:** from 4 to 28 mm a pixel the lumps fade into the brightness they have together (0.96 to 0.97 of level snow), slopes and shadows alike. Flicker on the run, clear day, same run of the check, without the switch against with it: fast glide 5.00 and 5.05, 1 cm steps 2.33 and 1.54.
- **Cost (GTX 1070, 3024 x 1964):** 103 to 105 % before, now 102 % at three places. The camera's bent curve is a small table (`lines`), its blur two steps instead of four. The goal of 100 is not reached; what is left is mostly the passes for the large light.
- **Black patches in shade:** 0/0 in `chop.js` where the ground itself turns from the sun. Only the Mac showed them. `tools/check/nan.mjs` rides six places and reads the light before the smoothing.
- **Thrown snow (also without the switch):** billows of half a metre and fine torn edges instead of forms of 5 to 15 cm; tongues with gaps (`tongues` in `ride.wgsl.js`), drawn out along the flight. With the switch as bright as the sunlit snow beside it. Not solved: with the sun right behind the camera the thickest part at the board is still nearly flat white.

## B4, misty day, cost, thrown snow near the lens (26 December)
- **Misty day:** small relief is 0.92 there instead of 1.25 (`detail` in `camera.js`). Fast glide 5.50 before, 4.47 now (without the switch 4.40); clear day 5.04, as before. The soft forms stay.
- **Cost (GTX 1070, 3024 x 1964):** cretes 101, powder 102, forest 102 % (before 103, 102, 103). The large light has a sixteenth of the points a side instead of an eighth, and two steps instead of three; edges show no halo. 100 +-1 is reached at one place of three. The Mac has to be measured again.
- **Black patches:** `nan.mjs` begins with the ride that showed them (`patch`: 760,-60 heading 339, 11:30, close camera), and `tests/snowlight.test.js` works out the very line of `chop.js`: with the old line put back it fails. This PC's card hides the fault, so only the Mac can show that `patch` catches it.
- **Thrown snow (also without the switch):** near the lens clods are smaller, torn, and gone right before it; `billow` in `ride.wgsl.js` gives the mass a light and a shaded side in forms of half a metre. **Not solved:** with the sun behind the camera that shows where the mass is thin or young; where it is thickest, late in a hard turn, it is still nearly flat white. Probably (not measured) the many layers lying over one another there even it out, so the next try would be fewer layers, not more shading.
- Pictures `docs/snowlight/b4_*.webp`, before left, after right.

## C, learned against formula: the formula stays
`tools/snowlight/learn.py`, three squares nobody trained on, error in stops (in brackets without the tracer's own noise):

| Square | Formula | Network, many reads | Small network, only the shader's reads (187 numbers) |
|---|---|---|---|
| 13:00 | 0.44 (0.33) | 0.36 (0.20) | 0.37 (0.22) |
| 9:30 | 0.65 (0.58) | 0.45 (0.35) | 0.49 (0.41) |
| 11:00 | 0.50 (0.38) | 0.39 (0.23) | 0.42 (0.27) |

The small one is 16, 25 and 16 % better, 28 to 33 % without the noise: about the fifth that was asked. It was never tried in the game. It knows only lumps in the sun, so in shade and for tracks and boots the formula would have to stay beside it, and it would add work while the cost is still above main. So it is left out. What it shows: most of the gain is at low sun, where the formula's shade is too light.

## Phase C, the smallest thing that comes near (about 50 minutes)
- **Where it lives:** a map in the ground's own rings, beside `SnowPaint`: 8 rings of 512 x 512, four bytes a point, 1.6 cm in the first ring. **8.4 MB.** One number for the sun (small shadows, softened edges), one for sky and bounces, one for how much of the bounced light is sunlit, one spare for the density of the snow.
- **When it works:** only on new strips, where snow changed, and when the sun moved. At 130 km/h about 35 000 points a picture, with 24 reads and 300 multiplications each: expected 0.02 to 0.05 ms on the M3 Pro, to be measured. The clock runs in real time, so the sun's share is renewed ring by ring over about 130 pictures; while the player turns the sky, the near rings first.
- **What it sees:** the slope of the ground at 5 sizes across and along the sun (the coarser rings already hold the larger sizes), plus the height of the old tracks. No new height map.
- **Three runners, same reads, judged on patches none of them saw:** (a) the plain formula: horizon towards the sun and in 4 directions, cubic for the bounces; (b) a network of 24 in, 16, 16, 3 out: 723 numbers, 3 KB; (c) the formula with a small network that corrects it. **The network only wins if its error is a fifth smaller at the same cost.** My guess today: the formula for sky and bounces, a network perhaps for the sun's share.
- **Training without PyTorch:** so small a network trains in plain numpy, some 200 000 points, under 500 MB, one thread, some 10 minutes. No card needed. Test: the WGSL on 1000 stored points gives what the training gives, to 1/255.
- **Grain, glints and brightness by angle** stay in the pixel, as formulas, set by the truth.

## Phase D, in the game (about 60 minutes)
1. `src/snowlight/` and one hook in `color`, behind `?light=new`. Without it not one line of the shader changes; `warm.mjs` must say so.
2. One texture more, no sampler more (read through the one of `grain`). Read once, before any `If`: see the trap of `snowDay.apply`.
3. What the map replaces is taken out in the new look: five reads of the short shadows (`snowShadow`), `glow`, `bounce`, `relief`. That should win back most of what the map costs. Switch to win back more: fewer rings.
4. Same light, where cheap: old tracks and the new snow (their heights are at hand), then shaped snow. Snow on trees gets only the new bounce. Films keep theirs.
5. If the lead agrees, a separate commit for the camera, no network: a lid on large bright areas and more strength for small relief, with the large brightness from the blurred picture `glare` already makes. No new texture, about 0.05 ms. A halo at the skyline is the risk.
6. Judge at 9, 12, 16 h and in shade, on the run, powder, forest, far slopes and at the boots; `flicker`, `motion`, `pace` (at most 103 %), `budget`, `smoke`, `hands`. Two rounds at most.

## What it needs of the PC

| | Memory | Disk | Time | Browser |
|---|---|---|---|---|
| B probe | server 0.4 GB, Chrome 1 to 2 GB, card 2 to 4 GB | 0.2 GB | 4 turns of a minute | yes |
| B tracing | under 0.5 GB, 4 threads | 0.5 GB | 60 to 90 minutes, may be stopped after every piece | no |
| C training | under 0.5 GB, 1 thread | 50 MB | 3 x 10 minutes | no |
| D | as the probe | | some 15 turns of a minute | yes |

Server and browser never run while tracing or training runs. In all about 1 GB on disk instead of the 15 allowed. In the game: 8.4 MB on the card (of 20), under 10 KB to download (of 300 KB).

## Open questions for the lead
1. How bright shall sunlit snow be: near 218 as in the film, or 160 to 200 as in the reference footage?
2. May this step touch the picture curve in `src/main.js`? Without it the light can become right and still look flat.

## D, broken snow after the reference film (26 December, evening)
Measured on four pictures of the reference film (13:30, a run on the Crêtes side), by bands of brightness: darkest fifth 97 111 126, middle 171 to 188, brightest 230, the rider's shadow 86 110 134; green lies 0 to 1.8 over the mean of red and blue. The game had 150 161 176 in the dark, 204 in the middle, green 1 to 2 under it (lilac), and lumps strewn thin.
- **The ground:** `crumbs` in `src/snow/chop.js`, tile `tools/bake_crumble.py`, laid down at 3.3 m and, turned, at 2.6 m, so the crumbs are 0.5 to 4 cm. At two thirds of its baked size they were one size too large and lay apart: popcorn, and on a phone gravel. The same tile once more at 9 m, without its crumbs, gives the soft clumps of 10 to 40 cm (`crumbHeap`): only both together look like the film; old tracks sweep clean bands through them (`strip.broken` in `src/replay/snow-history.js`). Near the eye one sees round each lump (five short steps along the look).
- **Light:** `LEAK` 0.05 instead of 0.14: small shadows are as dark as in the film. `EVEN` 0.62 and the lower foot of `bent`: slopes a little turned away get darker. `OUT` 0.565. Small shadows end at 2.4 stops.
- **Tint:** 1.4 % more green in the sun, a little more in the half shade, none in deep shade (there it turned the morning turquoise).
- **Sharpness:** the lens is open 1/2000 s in the sun, as the action camera is, instead of 1/450.
- **Now:** dark 139 154 167, middle 196 to 204, brightest 226, the rider's shadow 80 106 125, green +0.7 to +1.2.
- **Flicker** (piste, 1 cm steps): 2.38, without the switch 2.14; all of it is the snow right before the lens moving by, nothing in the middle or far.
- **Not solved:** beyond 25 m the run is smoother than in the film; swept bands are too clean; at the foot of steep banks single lumps end the field like a strewn edge.

**26 December, night (seen in our own films):** thrown snow was baby blue because the light of the sun on it had been made neutral (0.88); the camera is set to sunlit snow, which is warm, so neutral
looks blue. `round` in `src/grain/game.js` is now 0.3. Lumps drew out into ribs like a zip where a thick edge faced the eye: the look past the lumps (`q` in `crumbs`) now knows only the lumps, not how thick
they lie. Old tracks fade in and out over metres (`ends`, `far` in `src/replay/snow-history.js`). Shimmer on the run 7.95 before, 7.80 after.

**27 December: the broken snow has a thickness.** Beside the reference film the run still looked painted: there it is a layer of two or three centimetres, and every track that swept it aside leaves a little torn wall, one side in the sun, the other with a sharp shadow on the clean floor. Three things: the layer counts in the height of the track maps (`heightAt` in `src/replay/snow-history.js`, 0.06 m a unit of green), so its edges lean at every distance; `chopped` looks twice along the sun in those same maps for the shadow of the wall (`crumbTop`, only where a pixel is finer than 10 cm); and more of the thin tracks stay to be seen (`hold`), as in the film, where a run is mostly long thin lines with crumbs between them. How far one looks past the lumps now counts from the slope, not from the level. Cost: 103 % of the old light, as before (three looks along the sun with the crumbs at every distance cost 109).
Flying crumbs near the eye have a shape each and a brighter side (`crumbs` in `src/grain/ride.wgsl.js`): round soft discs looked like polka dots.

## E, shade beside sunlit snow (27 December)
The same film once more, blue over red by brightness (110, 125, 140, 155, 170, 185 of 255): film 1.10 to 1.19, 1.08 to 1.12, 1.05 to 1.09, 1.04 to 1.06, 1.03, 1.02; the game had 1.23 at 140. The traced squares had said "not blue enough": they were small and had no wide sunlit run round them.
- **Light:** what a small form loses of the sun, its sunlit neighbours give back by `NEXT` (0.14), into his own long shadow by `ROUND` (0.035), and the sky comes `PALER` (0.22) over sunlit ground. Now 1.28, 1.21, 1.14, 1.10, 1.07, 1.04: still a little bluer than the film.
- **Crumbs** a quarter smaller. Contrast from 1 to 64 pixels: film 6.5 7.4 6.4 4.6 3.2 1.6 1.0, the game 4.5 4.6 4.2 3.8 2.9 2.2 1.7: the finest is still too weak.
- **Untouched snow:** the grain of 5 cm is half as strong (it looked like orange peel), dents and sparks carry it.
- **Cost:** none (100 % of before, taken in turns); flicker 7.9 against 8.9; no point that is not a number.
