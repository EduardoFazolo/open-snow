# The houses as they are

Every house within reach of the laser flight of September 2021 has its own roof, storeys and balconies from measurement. Nothing here is drawn from a seed except the shade of plaster and wood.

## The chain
1. `tools/fetch_data.py <raw> vector` (IGN BD TOPO: footprints, height, storeys, materials) and the shops from OpenStreetMap as `<raw>/vector/osm_houses.json` (Overpass, `shop`, `amenity`, `tourism`, `building` with `out tags center geom`).
2. `tools/resort/lidar.py data/baked/resort.json <laser> houses=<raw>/vector/batiment.json`: only the laser points round houses (IGN LiDAR HD), some 40 minutes, 2 GB, outside the repository.
3. `tools/resort/measure.py <raw> <laser> <measured.json>`: the measurements. Finished squares are kept beside the file; 10 minutes with four processes.
4. `tools/resort/houses.py <raw> <measured.json> data/baked`: the shells, in place, after `bake_resort.py` and `finish.py`. 15 seconds.
5. `tools/town_snow.py <raw>`: `bake_terrain.py` lets the open ground beside a run be ridden far out; this takes that piste snow off the streets and from between the houses again.
6. `node tools/resort/doors.mjs`, `node tools/resort/ways.mjs <raw>`, `node tools/resort/drive.mjs <raw>`, `node tools/resort/things.mjs`, `node tools/resort/spill.mjs`; then `tools/data.mjs put`.

## How a roof is found (`tools/resort/roofs.py`)
The highest point in every half metre of the footprint is fitted by the simplest roof that explains it: flat, one slope, two slopes, two slopes with hips or half hips, a valley. If that is not good enough, the footprint is cut along the directions of its
own walls, at its corners first, and each part is tried again; parts that one roof explains as well are joined afterwards. So edges are always straight and follow the walls. Ground seen inside a footprint counts too: a part that is only a terrace gets no house.
A wing runs on into the slope it leans on. Roofs reach over the walls as far as the laser saw, never into a neighbour.
Groups of points well above the roof are chimneys (small) or housings and dormers (large). Points hanging off a wall below the eaves are balconies: walls have either many or almost none, so the limit (0.55 a square metre) is not delicate. Balconies set back into the house (loggias) hang off nothing: they are points 0.6 to 2.2 m behind the face, under the roof (`loggia` in `measure.py`).
More than 0.3 a square metre over at least 60 % of the length gives balconies 0.7 m deep instead of 1.25; other walls show about 0.3 at most from windows alone.
Where two parts of a house meet, the overhang of each roof ends at the line between them (`past` in `houses.py`), or the eaves cross in an X. The floor of a shop follows the street in front of that wall, not the middle of the house: snow lies at most some 15 cm above it.
Boards, undersides and snow edges of the eaves are drawn only within 512 m, balconies within 256 (`buildingIndex` in `src/resort/details.js`). A balcony in the file is a slab of five faces and a rail of four: the slab's back and the rail's ends are left out, and `details.js` counts on exactly that (steps of 360 numbers).

## Walls
- `datum` is the ground floor on the lowest side; a storey is the height to the eaves divided by the number of storeys (the survey's own number where it fits). Each wall starts at the first storey whose floor is not under the snow; below that it is stone without windows.
  A wall along a steep street is stepped every metre or so of fall.
- The looks count in units: 2.75 units are one storey, however high. `up` in `details.js` is metres to a unit.
- The upward part of the first normal of a wall says what it is (1 shop, 2 no windows, 4 flat roof, 16 a name over the door, 32 a house of commerce, 8 always). `details.js` takes it away again.
  From 64 on: what the shops behind it sell, a digit to the base of 5 for every three windows from the left (0 nobody knows, 1 skis, 2 clothes, 3 food and presents, 4 restaurant), from the open map; `trade` in `src/resort/architecture.js` reads it.
  A house of commerce without a known shop has shops only where it looks out on the avenue. Without either: no shops.
- A gable starts at a storey line, and its windows are cut into it: two surfaces close together flicker through each other. The same for walls of parts that overlap by a few centimetres (`hair` in `walls`).
- New kinds of face: 9 the snow edge of an eave (gets gutter, snow lip, ice), 11 a storey of windows in a gable. Both become ordinary at load.
- `resort.json`: `houses` (seed, look), `flues` (chimneys), `signs` (names over shops, `src/resort/signs.js`). The seed is chosen so that the shader's own dice give the wanted plaster, wood and stone foot.
- `mountains/les-2-alpes/survey/houses.json` is the table to read: id, x, z, kind, look, storeys, height of a storey, height, material code, names.
- Names (`tools/resort/signs.py`): the height follows the floor of the shop itself, never above the foot of the sill over it. Under a balcony the name hangs on the edge of its slab, before the rail. Where a part of the house stands before the wall, it moves aside, a little lower, or gets narrower, in that order.
  At most 30 letters, whole words: brackets and what follows a dash go first. `python tools/check/names.py` looks at each from the street: 75 of 202 were at least half hidden before, 4 are now.
- The mark 32 only stands on outer walls that begin at most 1.9 m over the snow: a wall on top of a lower roof of the same house had shop windows a storey too high (Le Windsor).

## What they are made of
Eight surfaces serve everything people built, houses, lifts, rails, signs and benches: boards, plaster, concrete, stone, timber, paint, zinc, rubber (`STUFF` in `src/resort/stuff.js`: size of a tile, how rough, how much bare metal). All lie as layers in two pictures, so a thing of six materials binds as much as a thing of one. `tools/resort/stuff.py` writes them.
- **One light for all:** `matter` in `src/terrain-view.js`: sun, shadows, sky, sunlit snow from below and lamps as everywhere, and what a surface mirrors of them by how rough it is (GGX for the sun, sky above and snow below for the rest). Bare metal has only what it mirrors. Roughness 1 is snow and shines not at all. Whoever draws something built asks `built(t, maps, { rgb })`, never `shade`, and never adds a gleam of his own.
- **The colour says the material** (`kindOf`, in plain numbers `named`): brown is timber, a neutral grey zinc, a warm one concrete (not on lifts, `cast: 0`), nearly black rubber, a strong colour paint, nearly white snow. So a new part needs a colour and nothing else. Wood runs up and down in upright pieces and shows boards on broad ones: `block` in `details.js` says so by the length of the normal (`formed` in `stuff.js`), and how low a place lies on its piece: there wood goes grey and a thin line of dirt stands on paint. A moving thing brings its own axes (`at`, `side`, `turn`), or the grain swims.
- **Wear is a rule** (`facade.js`), from the place on the wall and the way it faces: broad patches some metres wide, thin streaks under the sills and more of them on the weather side, a damp foot where snow lies, wood that pales in the sun. Never make it by hand for one house.
- **Far away it costs nothing:** dimples, hue and roughness are only read where a dot of the picture is small enough to show them (walls 1 to 3 cm, other things 6 to 14 mm), the change goes over metres. Where a surface turns much within one dot its gleam is wider (`turns`), or thin rails would flash.
- **Boards from afar:** a picture of boards goes over into one flat brown with distance. So the light and dark one sees from across the street is not in it: each board has a number from its place, a dark gap lies between two (`planks` in `facade.js`, `grown` in `stuff.js`), both by how much of a dot they cover, gone before a dot is as wide as a board. After that only long stretches differ. The fifteen boards of the tile are evenly wide (`even` in `stuff.py`), so the numbers fall on them.
- **Painted sheet is even in colour**, only its shine changes. Broad parts of lifts are that, bare zinc only their tubes. Station hoods come in panels (`panels`): a seam every 1.1 m and thin threads of dirt running down beside it.
- **Cars** (`#paint` in `src/people/carlook.js`) go through the same light: flakes that mirror sky and snow broadly, a clear coat over them that grows towards the edge, dark glass, matt tyres, salt along the sills and in a plume behind each wheel.
Look: `tools/check/built.mjs <port> <prefix> [seats] [port of the version before]`. Test: `tests/stuff.test.js`.

## What is known and what is a rule
Known: outline, roof, height, balconies, chimneys, names of shops (map), and for about a third the material of the walls. Rule: everything else about the face. Four or more storeys with a large outline or many flats is a block (concrete bands, white render, posts of wood);
pitched houses under four storeys are chalets with plaster below and wood above; below 1350 m (Venosc, Mont-de-Lans, the hamlets) houses are old: stone or render with small windows; sheds have no windows on short walls; above 1950 m dark timber.

## What keeps its old shell
Houses with the wheel of a gondola or cable car in or right beside them, and those under its first metres when nobody measured the rope: the halls (`src/resort/halls.js`) were fitted to these outlines. Houses built by hand (`looks.json`). The villages down in the other valleys (north of z -3700, east of x 4000), only to save download.
Houses built after the flight get a guessed roof (one ridge along the house, the survey's height) but the same walls as all others.

## Checks
`python tools/check/roofs.py <raw> <laser> <baked> [<baked to compare>]`: drawn roof against laser, house by house, with the worst twenty. `bash tools/turn.sh node tools/check/houses.mjs <port> <prefix>`: twelve houses from eye height.
`python tools/check/twice.py`: square metres of wall that lie double (452 in all, 24 inside one house; 903 before).
