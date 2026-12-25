# Real stones

Rebuild, about two minutes each:
1. `python3 tools/bake_stones.py <raw> data/baked 3` finds the candidates.
2. `python3 -I tools/fetch_stone_photos.py data/baked/stones.candidates.npy <folder>` gets a 0.2 m photo of each (4866 pictures, 20 to 30 minutes, once).
3. `python3 tools/bake_stones.py <raw> data/baked 3 all <folder>` writes `stones.bin` with only the sure ones. Again whenever `height_2m.f32`,
   `control_4m.rgba` or `roads_4m.rg8` changes: tops and depths are measured against them.
4. `node tools/trim_stones.mjs data/baked` always last, also after new shapes: finds how much of each foot goes under the snow so that no splinters lie about.
`python3 tools/bake_stone_shapes.py data/baked` makes the twelve blocks (`stone_shapes.bin`), independent of the map. Then step 4 again.

## Rules
- A boulder is as high as the laser says, without a limit; the test compares every seventh. High ones get one of the six tall shapes, broad below and stepped.
  Scree was not measured and is kept low.
- The cliffs (`crags.r8`, rock share in `control_4m`) hold the same boulders as smeared mounds. `StoneField.claim` takes them out at load, or each is drawn twice.
- Cliff pieces sit on the raised rock, more than half inside it.
- Light in the shade: sky from above plus 0.7 of it back from the snow. The baked darkness counts only there, never below 0.45, never in the sun.

| What | Source | Licence |
|---|---|---|
| Where, how big, how high | IGN LiDAR HD bare ground, 1 m (`raw/mnt`) | Licence Ouverte / Etalab 2.0 |
| Is it rock, what colour | IGN aerial photo (`raw/ortho`) | Licence Ouverte / Etalab 2.0 |
| Trees and shrubs to leave out | IGN LiDAR HD height above ground (`raw/mnh`) | Licence Ouverte / Etalab 2.0 |
| Block shapes | made in `tools/bake_stone_shapes.py`, original | ours |
| Rock colour | measured on photographs, see ROCK.md | numbers only |
| Fracture grain | `public/scan/rock.webp`, see SCANS.md | CC0 |

- The height-above-ground map does not hold the boulders. Its blobs above the trees are shrubs, vehicles and noise on cliffs. The boulders are in the bare ground.
- A boulder must drop on every side to ground that lies on one plane (32 heights round it). Without that test most finds are ridges and spurs, and taking
  the snow mound off those would change the mountain.
- The winter ground was laid over boulders like a cloth. `StoneField.carve` takes the mound away at load, so the stone stands in a hollow. It changes
  `ground.data` before anything else reads it, so riding, drawing and shadows agree.
- Checking places by eye: `node tools/check/stones.mjs <port> <prefix> x,z,kind,hour`. Cost: `tools/check/versus.mjs rocks,rocks2,cretes` with `'<port>&scale=1&stones=0' '<port>&scale=1'`.

For riding: `stones.hit(p, v, r)` gives `null` or `{ stone, point, normal, depth, speed }` for a ball at `p` with radius `r`. It is one shared object: read it
before asking again. In a corner between two pieces ask two or three times, pushing by `depth` along `normal` each time.

## How many are right
A boulder counts only if the laser sees it stand clear of plain ground on all sides, the 18 m round it are plain too, and the sharp photo shows a shadow, a border
and faces. 278 of 4866 candidates pass. Sixty-three drawn at random from them (seed 4711), judged by eye by one judge: 51 right, 12 rock but perhaps outcrop, 0 wrong.
About 20 of these were also in the sheet the last limit was set on. The 43 that were not: 35 right, 8 perhaps outcrop, 0 wrong.
Before (first round): 40 right, 7 wrong, 19 doubtful, 6 too dark, of 72.
Same sheet: `python3 -I tools/check/stones_photo.py data/baked/stones.bin <out.png> 0 63 4711 <folder>`. Cliff pieces and scree were not counted.

## Cost
`versus.mjs`, 24 Dec, 2268 x 1473, quiet chip, with minus without stones, ms, during the last changes: rockiest view +0.07, +0.02, +0.11, -0.51; second rockiest +0.33, -0.69;
Petites Cretes -0.24, -0.24, +0.71, -0.32. The same game without stones measured twice differs by up to 1.6 ms, so the cost is too small to see this way, not proven to be zero.

## Colour against photographs
Middle of the rock pixels if snow is 0.85 (linear): bedrock in sun 0.21 0.19 0.18; loose stones 0.06 0.04 0.04 and 0.09 0.09 0.08 (sunny and shaded faces together).
Round-about numbers: the camera's own contrast is still in them.

## Traps
- three cuts everything below zero from `colorNode`. Shadow depths were negative beyond the camera and stones shaded themselves. `terrain.castDepth` now adds 5000
  for everybody (Trees lane, 44d4c04), and stones also write through `fragmentNode`.
- A shape is one distance per direction from its middle: several flat-faced blocks round one point. Never smooth it afterwards, that made lumps. Planes closer than
  0.15 to the middle would smear the map.
- Nothing may float: a shape widens down to its `foot` (about three quarters down), and the foot must be under the snow all round. `settle` does it, the test checks it.
- Banked snow must be lit by the very formula of the ground's snow, or it shows as a patch. If that formula changes, change it in `stones.js` too.
- The simple shadow model must never stand far out of the real one, or a stone shades itself. `tests/stones.test.js` guards it.
