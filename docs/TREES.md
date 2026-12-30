# The forest

| What | Source | Licence |
|---|---|---|
| Where every tree stands and how tall it is | IGN LiDAR HD | Etalab 2.0 |
| What kind of tree grows where (`mountains/les-2-alpes/species.png`) | IGN BD Forêt v2, `LANDCOVER.FORESTINVENTORY.V2:formation_vegetale`, data.geopf.fr | Etalab 2.0 |
| Bark (`public/trees/bark.webp`) | upper half: Poly Haven `fir_tree_01`; lower half (larch, pine): grown by `cracked()` in `build.py`, only its fine grain comes from `pine_tree_01` | CC0 1.0 |
| Needle and wood colours | measured from the twig scans of the same two models | CC0 1.0 |
| Twigs, boughs, snow, trunks (`leaf`, `form`, `forest.*`) | grown by `tools/trees/build.py` | ours |

**How it works.** A tree is a trunk plus up to 250 boughs out of a library of 17. The graphics chip gives each bough its own detail by its own distance (5 steps).
Beyond 60 to 86 m a tree is one picture out of 24, taken at start-up from the very same model, with surface direction and depth kept.
Where few trees stand they keep their boughs up to 2.4 times further off (`stay`, `more`, `least` in `forest.js`; the numbers of each level in `src/main.js`): there one sees a single tree change.
Snow is a real volume settled on each bough, heavy or light. Every tree has its own load; higher up they carry more.

**The picture must look like the model.** With the snow of wobble-fx it does not hold colours but what lies there: how bright needles and wood are, how much loose snow, how much thick snow (`mat4of`), and `#card` lights each by the model's own rules (`#light`).
The trap was the averaging. Hundreds of needles share one dot, and the mean of all that can be seen always points at the eye: lit by it, every far tree turned bright with the sun behind the eye and lost its form, a pale skin over the woods. So the part of the direction
that points at the eye is held small, and what is missing to a whole length says how far the needles are spread (`spread`): the light is the mean of what each gets, not what their mean direction would get. Cushions of snow lie on boughs, so they are tipped towards the sky.
What is wood the picture says itself: needles have at least a tenth of loose snow there, wood none (`NEEDLE`). Guessed from a straight trunk in the middle, every bent pine got a green one.
`node tools/check/alike.mjs <port> <prefix> [kinds] [hour] [front,side,back]` puts model and picture side by side at the place where one becomes the other, for every kind.

**The foot of a tree (`src/trees/foot.js`, drawn by `#wells` in `forest.js`).** Photographs show that the round hollow is the exception. What a tree is and where it stands decides, in plain numbers: boughs that come down to the snow keep it off and leave a hollow under them;
a trunk that is bare below stands in the snow with a gap no wider than a hand; on a slope snow leans against the uphill side and the trunk shows lower down on the other; small laden trees stand on a mound of what fell off them; where no wood stops the wind it scoops one side
and leaves a tail on the other. The numbers come from the species (`foot`, `reach`, `evergreen`, or `roof` where a crown shuts out more or less of the sky than that says), the load of the tree, the loose snow of the place (`air.looseAt`, may be missing), the slope and how closed the wood is.
Before, every tree had the same bowl with a rim, whatever its kind. Test: `tests/foot.test.js`.

**From below** a cushion shows the needles it rests on: a thick piece of bough out of the picture of the twigs (`TUFT`), laid on mirrored, with a little snow in its gaps. One coarse noise that parted snow from needles looked like printed camouflage cloth.

**Use it elsewhere.** `src/trees/` knows nothing of this game. It needs `src/noise.js`, the files in `public/trees/` and three.js with WebGPU and
reversed depth. `standOf([{ x, z, kind: 'spruce_tall', height: 18 }, ...])` makes a stand, `plainAir()` a sun and a sky, `new Forest(stand, air, scene)` the forest;
call `choose(renderer, camera)` before every picture. `trees.html` is the smallest working example: an empty scene with a flat floor
(`node tools/check/alone.mjs <port> <prefix>` photographs it and lists what else it loads). What belongs to Les 2 Alpes, where trees stand, which species, cliffs, walls,
is in `src/resort/forest.js`, `species.js` and `trees.js`. After a change that must not change the picture, `tools/check/programs.mjs` compares what the graphics chip is given.

**A new species is a recipe, not code.** Everything about a species sits in `tools/trees/species.json`: how its boughs lift, sag and curl, and under `twig` how its
twigs branch, level by level (gaps, reach, angles), with needles, buds and cones, and under `look` its colour from afar and how much sun its crown takes. `trees` lists the single trees: height, crown, trunk, load of snow. Then rebuild.
Tried with a silver fir and a winter birch as twigs. What still needs code: big single leaves such as a palm or a summer maple.

**Close up.** A species may have a second twig recipe, `close`, for the nearest two or three levels of detail: finer twigs and more of them (`times`), hanging (`hang`).
Larch, stone pine and spruce have one. `bundle`: needles leave the twig in bundles, five on a stone pine. Snow on evergreen boughs is one cushion along the branch (`snow()` in `build.py`):
few large pieces stay round at 15 m, many small ones turn into flakes there. `sheds`: from how many degrees it slides off. The old bark with plates and furrows is only on trunks, branches keep fine bark.

**Closed stands.** The reference film shows them solid and nearly black from 2.8 km (`node tools/check/stands.mjs <port> <prefix>` takes that view). Three rules make it so:
neighbours take the sky from a tree in a stand, needles too far to be seen singly do not shine, and the woods painted on the ground whiten only with the day's snow on the trees.
Known gap: the survey names one tree for about 120 m2 of closed forest, our crowns cover far less, so from 100 m to 2 km snow still shows between them. Wider crowns cost 2 to 3 %.

**What costs time.** The number of triangles, not the work per dot. While two shapes melt into each other both are drawn, so the melts are short (`MELT`, `BAND` in `forest.js`): 10 % fewer
triangles than with melts twice as long, and the same picture. What is the same for a whole tree (haze, sun behind the mountain) is worked out once per tree (`breathe`), never per corner; `castOne` asks a shadow
picture only where it has a say. `node tools/check/count.mjs <port>` counts them by part and level of detail. In open forest most
needle triangles stand 29 to 54 m away. Tried without gain: throwing holes away before working them out, drawing the nearest first, cheaper light on needles.

**Rebuild.** `python tools/trees/build.py <folder with fir/ and pine/ bark_*_2k.jpg> public/trees` (needs numpy, scipy, pillow, scikit-image, fast_simplification, a C compiler; two minutes). Then `attached.py`, `floating.py` and `outside.py public/trees`: does every bough grow out of wood, does all snow lie on something, does every face look outwards.
`tools/trees/species.py` makes the species map.
A rebuild on another machine moves a few twigs in the picture (chance numbers at a threshold), so pictures and `forest.bin` always belong to one run. The brown of the larches (26 December) changed colours only: their six twigs
were drawn again with the new recipe and laid over the old ones dot for dot, `forest.bin` and `form.webp` stayed.

**For other lanes.** `forest.shake(index, force 0..1, heading)` makes a tree shudder and drop its snow. `forest.touch(position, radius)` says which trunk or boughs a body
touches: `{ index, trunk, depth, nx, nz }`. The snow round their feet is drawn by `forest.sink` into `terrain.wells`.
Pictures: `node tools/check/tree.mjs <prefix> <port> spruce_tall:3,larch_mid:-1` (metres from the crown, negative: from the trunk); `SHAKE=0.9` runs into it.
