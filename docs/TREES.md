# The forest

| What | Source | Licence |
|---|---|---|
| Where every tree stands and how tall it is | IGN LiDAR HD | Etalab 2.0 |
| What kind of tree grows where (`public/trees/species.png`) | IGN BD Forêt v2, `LANDCOVER.FORESTINVENTORY.V2:formation_vegetale`, data.geopf.fr | Etalab 2.0 |
| Bark (`public/trees/bark.webp`) | upper half: Poly Haven `fir_tree_01`; lower half (larch, pine): grown by `cracked()` in `build.py`, only its fine grain comes from `pine_tree_01` | CC0 1.0 |
| Needle and wood colours | measured from the twig scans of the same two models | CC0 1.0 |
| Twigs, boughs, snow, trunks (`leaf`, `form`, `forest.*`) | grown by `tools/trees/build.py` | ours |

**How it works.** A tree is a trunk plus up to 250 boughs out of a library of 17. The graphics chip gives each bough its own detail by its own distance (5 steps).
Beyond 60 to 86 m a tree is one picture out of 24, taken at start-up from the very same model, with surface direction and depth kept.
Snow is a real volume settled on each bough, heavy or light. Every tree has its own load; higher up they carry more.

**Use it elsewhere.** `src/trees/` knows nothing of this game. It needs `src/noise.js`, the files in `public/trees/` (not `species.png`) and three.js with WebGPU and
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

**Rebuild.** `python tools/trees/build.py <folder with fir/ and pine/ bark_*_2k.jpg> public/trees` (needs numpy, scipy, pillow, scikit-image, fast_simplification, a C compiler; two minutes).
`tools/trees/species.py` makes the species map.
A rebuild on another machine moves a few twigs in the picture (chance numbers at a threshold), so pictures and `forest.bin` always belong to one run. The brown of the larches (26 December) changed colours only: their six twigs
were drawn again with the new recipe and laid over the old ones dot for dot, `forest.bin` and `form.webp` stayed.

**For other lanes.** `forest.shake(index, force 0..1, heading)` makes a tree shudder and drop its snow. `forest.touch(position, radius)` says which trunk or boughs a body
touches: `{ index, trunk, depth, nx, nz }`. Snow wells round trunks are drawn by `forest.sink` into `terrain.wells`.
Pictures: `node tools/check/tree.mjs <prefix> <port> spruce_tall:3,larch_mid:-1` (metres from the crown, negative: from the trunk); `SHAKE=0.9` runs into it.
