# Steep rock close to the runs

A height map keeps one height per spot. On a cliff that stretches the rock, cannot hold an overhang, and turns every edge that runs diagonally into a staircase
of 2 m steps. So steep rock within 250 m of the runs has its own surface, made from the laser points themselves.

| Step | Where | What |
|---|---|---|
| Bake | `tools/bake_walls.py` (long: hours) | cuts the points into cubes of 13 m, one to three small pictures each (96 x 96, every 25 cm) of how far the rock stands out, joins neighbours in four rounds, lays snow on what is flat enough. A last round cuts whatever stands more than 0.9 m above the highest laser point within 2 m: filled gaps ran on past ridges and stood against the sky. All 3116 squares together are 2 GB in three files |
| Files | `walls.json`, `walls*.bin` | squares of 64 m, fetched one by one as you come near |
| Drawing | `src/walls.js` | hands shape and snow to the same sheet that paints the ground (`src/terrain-view.js`); the ground sinks below it and is painted as rock where it looks out. A square of the mesh that is only stretched between two rocks is left out (`tear`); the underside of a lip carries no snow. The coarser meshes beyond 45 m step over the picture's gaps, so each of their pixels must lie within 0.9 m of a real spot of the picture (`bridge`), or they would build the planks again; and a corner on an empty spot borrows the depth of its nearest neighbour, or one missing spot would tear a hole two metres wide. The mesh of a cell is drawn in tiles (`tilesOf`), and one without a single spot of rock that can show is left out: nine in ten squares were filled and thrown away again. Under a cliff 4 to 8 FPS |
| Riding | `ground.js` | reads the small "touch" layer of each square, so the rider touches the rock he sees |

Only shapes finer than the points (about 20 cm) are made up, by the paint, and they never move the outline.

**Proven empty air.** The laser looks down from an aeroplane. Where it met something more than 0.8 m below a spot and nothing above it, its light went through that
spot, so no rock is there. The last round of the bake (`trim`) uses this against planks and poles between two rocks: it tests five spots along every jump of more than
1.2 m, and one spot in proven empty air, more than 0.5 m from any laser point, is enough to cut it. Tried and dropped: cutting only where the rock below is drawn too. It brought most of the planks back.

**One place, one picture** (last step after every bake, 5 minutes): `python tools/check/wall_own.py data/baked apply`. A picture that sees rock edge-on stretches its 25 cm steps to a metre and more, and came through the picture that faces the same rock squarely as
planks and white teeth. Such a spot goes, but only where better pictures go on round it to all sides; loosen that and white windows open in good walls. `count 3121` counts steps of more than a metre: 644,467 before, 318,947 after. It only takes away, so run it once, on fresh squares (`apply x0,z0,x1,z1`).
What it leaves, `wallSame` in `src/walls.js` cuts: a pixel whose surroundings in its own picture mostly lie more than a metre off hangs across a gap. Through a hole the sunk ground shows; where that is steep it is rock too (`floor`).

**After a change of the ground** only the squares that stand on changed ground need baking: `bake_walls.py <new data> <points> --from <folder of the last bake with walls_work>` takes over the rest,
byte for byte the same (tested on two squares baked afresh). 1,065 of 3,494 squares after the groomer of 25 December.

**Which laser points.** `python tools/resort/lidar.py` with extra squares `x,z,13`, one for the middle of every 20 m cell that lies within 250 m of a corner of any run line in `resort.json` and is
steep (15 in 100 of its 2 m steps over 48 degrees). Wherever that cut-out ends a wall ends too, so another cut-out makes other walls: with 10 or 14 instead of 13 nearly no square comes out as before.
The cells themselves were not kept from the first bake; on 26 December they were found again from the finished walls; the rule above gives nearly all of them, not every one.

## Checks
- `python tools/check/touch.py <folder>`: does the rider touch the rock he sees? 96 % within 10 cm.
- `python tools/check/wall_edges.py <folder>`: edges of pictures that no neighbour closes. The count alone says little.
- `python tools/check/edges_seen.py <data/baked> <folder>`: those of them that can be seen from a run at riding height, and views to look at.
- `node tools/check/walls_load.mjs <port>`: do they arrive in time at 28 m/s?

## Known limits
- Steep rock more than 250 m from every run is still the height map. **That includes the rock under most lifts:** about 1,580 steep squares within 250 m of a lift have no wall yet
  (most under Jandri I and II, Lauze, Pierre Grosse and Glaciers de La Meije II), and some 150 at La Grave, at the edge of the map.
- Rock that runs steeply away from its picture has one 25 cm step stretched over metres. No snow is drawn on such a stretched square (`sail` in `src/walls.js`): it stood
  in the rock as a flat white triangle. A few small ones are left, mostly beside gaps.
- Steep ground within 1.2 m of a wall is painted as rock too (`beside`), or the last strip of the old surface showed as a white window with straight edges.
- Snow rims on ledges are thinner than on photographs.
