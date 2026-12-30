# A new mountain

One folder is one mountain: `mountains/<id>/`. The code in `src/` knows no place, no lift and no coordinate (`tests/mountain.test.js`). `?mountain=<id>` opens it; without that the first one of `mountains/index.json` opens.

## See it work in a minute
```sh
node tools/mountain/example.mjs                 # makes mountains/example/ (9 MB, not in git) out of plain sums
npx vite --port 5298 --strictPort               # then open http://localhost:5298/?mountain=example
node tools/check/other.mjs 5298 ex example      # title, map, a ride and pause with real keys, pictures in shots/
```
That mountain is 2.6 x 3.1 km, lies at 62 degrees north, and has three runs, a wood and one chairlift. Its script is the shortest description of what a mountain needs.

## What must be there
`mountain.json` with a name and a place on the globe, and three maps in `mountains/<id>/maps/`:

| File | What it holds |
|---|---|
| `terrain.json` | `width`, `height` (cells of 2 m, both divisible by 4), `step`: 2, `west`, `north`: the north-west corner in metres. `tiles`: `"seen"` when `tiles.bin` counts the faults of steep ground by the wall one sees (`tools/bake_tiles.py` does): then far walls get finer triangles. x goes east, z goes south, the origin is free but should lie near the middle |
| `height_2m.f32` | the height of every cell, metres above the sea, rows from the north, 32-bit floats. The game draws a smooth curve near these numbers; `tools/finish.py` turns measured heights into numbers whose curve goes through them |
| `resort.json` | `pistes`: name, kind (`downhill`), level (`novice` to `expert`; its colour goes by the `country` of the mountain, `src/signs.js`: in America `intermediate` is blue), area, `pts` [[x, z], ...] from top to bottom. `lifts`: name, kind (`chair_lift`, `gondola`, `drag_lift` ...), seats, mast (metres), `pts` [[x, y, z], ...] from bottom to top: two ends are enough. `peaks`: name, ele, x, z |

`"maps": { "files": [...] }` in `mountain.json` lists the maps that are there. What is not listed is made at the start by a simple rule (`src/lacking.js`, some seconds): groomed runs, rock where it is steep, the same land mirrored as far as one sees, no houses, no streets, no loose stones. Each real map takes the place of its rule. When all of them are there, leave `files` out.

## What `mountain.json` can say
Everything but the name and the place may be missing.

| Name | Meaning | Without it |
|---|---|---|
| `name`, `about` | the title's words | the folder's name, nothing |
| `country` | its letters, `CH`: the website writes the name | `FR` |
| `latitude`, `longitude` | sun and moon | 45, 0 |
| `hours`, `grid` | the clock in winter against UTC; `parallel` and `meridian` of the survey's grid, whose north is not quite north | from the longitude; true north |
| `treeline` | metres where the woods thin out. Which tree grows where, wind and wet snow all count from it (`belt` in `src/mountain.js`) | 2000 at 45 degrees, 75 less for every degree further from the equator |
| `foot` | metres: a twentieth of all runs lies lower (`tools/mountain/foot.mjs`, `make.mjs` calls it). Valley mist and clouds count from it (`air` in `src/mountain.js`): by the woods alone a village far below them lay in thick mist, as in Chamonix, Vail and Hakuba | mist and clouds go by the woods |
| `walls` | what houses are made of: `small` and `big`, ten shares each, how often every kind of `src/resort/architecture.js` stands there (look at photographs). Which house gets which goes by its size and neighbours (`src/resort/homes.js`) | plaster below and wood above, as in the Alps; a lone house up on the mountain is a timber hut |
| `woods` | where no map says which tree grows where: `low` and `high`, the shares of spruce and fir, larch, pine and broad-leaved trees in the valley and at the last woods; woods painted far off are as grey and light as the broad-leaved share says | those of the Alps |
| `maps` | `at`: where they lie. `wide`, `far`: metres at 0 and metres a step of the two outer maps. `top`: a height above every summit. `base`: where the near ground goes above 4095 m, a height somewhat below its lowest valley (`make.mjs` writes it). `stones`: the height from which the tops in `stones.bin` are counted. `woods`: the woods between 20 and 50 km are known (fourth number of `cover_20m.rgba`; `make.mjs` writes it, `tools/mountain/beyond.py` alone does it for maps that are finished); without it all is white out there. `files`: see above | `mountains/<id>/maps/`, 0 and 0.075 |
| `sea` | `true`: water lies at height 0, dark and without snow, in the game and on the fast map (`make.mjs` sees it itself: half a hundredth of the 100 km at height 0) | no sea |
| `own` | which files of `species.png` and `town/` are there | none |
| `start`, `title`, `overview`, `fly` | where he begins (x, z and, if he shall not look straight down the slope, the way in degrees from north), the picture behind the title, how the map lies, where the cloud page begins | the highest place on a marked run that really goes down from there; views worked out from the runs and lifts (`src/lay.js`) |
| `places` | names on the map: [name, x, z] | only summits, runs and lifts |
| `park` | lines down through a snowpark; the jumps are found in the ground | no park |
| `village` | `middle` (what windows look out on), `bell`, `lit` (corner of the light map), `avenue` (the street with the shops), `words` on signposts | the middle of all houses, no bell, no shops but those the survey knows |
| `lifts` | by name, what the survey does not know: `left`, `cabin`, `pylons`, `towers` (`src/resort/rope.js`) | nothing special |
| `built` | `true`: `built.js` in the folder builds things by hand from the general parts of `src/resort/`; `stations` and `replaced` say which ends of lifts and which shells it takes over | the general stations and houses |
| `films` | where recorded rides lie | none |
| `shelf` | a word added to the name under which the browser keeps tracks and snowmen | `@<id>`, so no mountain sees another's |
| `survey` | only for the bakes, see below | |

## A real mountain, one command
```sh
node tools/mountain/make.mjs <id> --raw=<folder outside the repository>   # some hours the first time, nearly all of it waiting for servers
```
It needs one file from you, `mountains/<id>/mountain.json`: a name, one sentence, a place on the globe, and `survey`:

| In `survey` | What |
|---|---|
| `crs` | number of the grid all maps lie in: that of the best ground survey (2154 France, 2056 Switzerland, 26910 to 26919 the United States by zone) |
| `origin` | what is x 0, z 0, in that grid: near the middle |
| `near` | west, south, east, north edge of the land one rides on, whole steps of 2000 m from each other. 16 x 18 km is well tried |
| `heights` | lower or higher is a hole in the data |
| `from` | which surveys, the finest first (`tools/mountain/sources.py`). Where the first has nothing the next one fills in, laid to fit without a step |
| `balconies` | share of the houses that have any, 0 to 1 (look at photographs). Hotels and flats have them more often: the square root of it. Left out: 1, as in the Alps, along every long wall; some 0.15 in Japan, 0.3 in the Rocky Mountains |

`make.mjs --list` says what is done. Stop it whenever you like: it goes on where it stopped, and does again what was made from something you changed. The steps:

| Step | What it does |
|---|---|
| `map` | runs, lifts, houses, roads and glaciers from OpenStreetMap (houses nobody has drawn there come from the survey's own map, where the country has one: `houses` in `sources.py`); the names on the map by rule (where hotels, shops and restaurants stand together, the most first; blocks of an address, 5-jo 3-chome, are none), unless `places` is there. Summits get one name, in the country's own language, and points of the survey none |
| `wide`, `far`, `near` | the ground of 40 km, of 100 km and of the land one rides on; trees and houses over it. 5 to 15 GB |
| `outer`, `ground`, `resort`, `roads`, `lanes`, `finish` | the maps of the game: snow is laid, runs are groomed, houses, lifts and trees are set. **From here on it can be ridden** |
| `rock`, `crags`, `stone` | which rock, the shape of the cliffs, how they look (docs/ROCK.md) |
| `bury`, `tiles` | small summer things go under the snow; how finely the ground must be drawn |
| `species` | which tree grows where, from the official map of the woods (France so far; elsewhere `woods` and the height above the sea decide). Writes `species.png` and `own`, and git keeps it |

It writes `files` into `mountain.json` by itself. When the maps are good, throw the raw files away. Put the raw folders of several mountains beside each other: what one of them has fetched already (`src/`), its neighbour takes from there.

Then `node tools/check/other.mjs <port> <prefix> <id>`, ride it (`RUN=<name of a run>` before that command rides down the longest piece of it with real keys, with pictures on the way), hold photographs beside it (`MOUNTAIN=<id> node tools/check/skyline.mjs`, docs/SKYLINE.md), and put its name into `mountains/index.json`.

**Sending the maps:** `node tools/data.mjs put <id>` uploads them and writes `mountains/<id>/maps.json`; everybody else says `node tools/data.mjs get <id>`. Who does not is served all the same: the local server fetches a mountain when its first map is asked for (`maps` in `vite.config.js`), never over maps that were baked here. `pack <id>` makes the small copies for a page that is played over a line.

### Where the data comes from
All of it is free; whoever shows the game names these sources.

| In `from` | What | Terms |
|---|---|---|
| `ign`, `ignplain` | France: laser ground at 0.5 m, height of things, photos; the older ground at 1 and 5 m where no laser flew | IGN, Licence Ouverte 2.0 |
| `swisstopo` | Switzerland: laser ground at 0.5 m, surface at 0.5 m, photos | swisstopo, free with its name |
| `aosta` | Aosta Valley: laser ground at 2 m | Regione Autonoma Valle d'Aosta, CC BY 4.0, by way of [vda-3d](https://github.com/lennygr/vda-3d) |
| `usgs` | United States: laser ground at 1 m on most mountains, photos | U.S. Geological Survey (3DEP, NAIP), public domain |
| `gsi`, `gsi5`, `gsi10` | Japan: laser ground at 1 m on many mountains, photos, every house as an outline; the older ground at 5 and 10 m. Small squares, a second each, one after another: no finer than the maps can show, and the older ground only where the newest has holes. An hour for a mountain | Geospatial Information Authority of Japan, free with its name and a link to [its list](https://maps.gsi.go.jp/development/ichiran.html) |
| `tinitaly` | Italy at 10 m | INGV, CC BY 4.0 |
| `canopy` | height of trees all over the world at 1 m | Meta and WRI, CC BY 4.0 |
| `copernicus` | the ground all over the world at 30 m: always last | Copernicus DEM, ESA |
| (always) | the woods 20 to 50 km away, all over the world, ESA WorldCover 2021 (`tools/mountain/beyond.py`) | ESA WorldCover, CC BY 4.0 |

Runs, lifts, houses and roads: OpenStreetMap contributors, ODbL. Rock: Macrostrat, CC BY 4.0. **Another country** is one more class in `sources.py`: which grid, which cells, how one square is read.

### What the command leaves out
Each of these only makes the mountain better, and has to be started by hand. `MOUNTAIN=<id>` before a command chooses the folder.

- **True lifts:** `tools/resort/lidar.py` and `pylons.py` (docs/LIFTS.md): pylons, rope heights and sag from the laser. Without them masts of the usual height stand where the ground asks for them.
- **A village by its streets:** `measure.py`, `houses.py` (docs/HOUSES.md), `readstreets.py`, `ways.mjs`, `drive.mjs`, `things.mjs`, `doors.mjs`, `spill.mjs` (docs/VILLAGE.md). Name what they write under `own`.
- **Rock walls and loose stones:** `bake_walls.py` (docs/WALLS.md, hours) and `bake_stones.py` (docs/STONES.md). After them `make.mjs <id> --again=tiles`.

The first mountain was made step by step by these same bakes, from `tools/fetch_data.py`, `tools/fetch_peaks.py` and the detailed French rock map (`fetch_rock.py`, `bake_rock.py`); its `survey` names no `from`, and `make.mjs` leaves it alone.

What was measured by hand for a place goes into `survey/` in its folder, never into a tool: `looks.json`, `pylons.json`, `finish.json`, `run_fixes.json`, `byeye.mjs`. Each may be missing.

Then `node tools/check/other.mjs <port> <prefix> <id>`, ride it, and hold photographs beside it (docs/SKYLINE.md). At last put its name into `mountains/index.json`.

## On the website
A mountain is found on the front page as soon as it has a `public/maps/<id>/map.json`. One command makes its fast map, its pictures and its place there (docs/MAP.md), with your server on `<port>`:
```sh
bash tools/map/make.sh <port> <id> 16.5      # the hour of its portrait on the front page
```
Only the pictures again: `bash tools/turn.sh node tools/site/pictures.mjs <port> <id> 16.5`, then `node tools/site/ready.mjs`. Give several hours (`9,12,15.5`) and look which one shows the mountain best. Some 1.6 MB a mountain; whoever opens its map on a phone takes 0.5 MB of it.

## Going from one mountain to another
On both maps the mountain's name is a button (`#name`). It opens a list beside the mountain (`site/pick.js`, the same one for the website and the game; in the game `src/ui/peaks.js` fetches it when the map is first seen): mountains that are ready stand there at once with their pictures (`site/ready.json`), typing searches all resorts of the world.
The website goes to `map.html?m=<id>`, the game to `?mountain=<id>&map`; the hour comes along. `?map` opens the game on the mountain seen from above, with the title behind it. A mountain that has only its fast map leads there from the game too.
While he rides, the address says which mountain it is (`address` in `src/mountain.js`), or loading again would set him down on the first one. What stands beside the mountain (`beside` in `src/ui.js`: his runs, this list) is closed by Escape or a click on the mountain; M leaves the map as always.

## What the bakes read
Plain files, so they do not care where the data came from. In `<raw>`, all rows from the north, 32-bit floats, metres:

| File | What |
|---|---|
| `mnt/<x>_<y>.bil` | bare ground, 2000 x 2000 cells of 1 m; x and y are the south-west corner in the grid |
| `mnh/<x>_<y>.bil` | height of trees and houses over the ground, 1000 x 1000 cells of 2 m |
| `ortho/<x>_<y>.jpg` | photo from the air, 2000 x 2000. Only for loose stones (docs/STONES.md): `fetch.py <raw> photos`. No step of `make.mjs` asks for it |
| `peaks/ground_<x>_<y>.bil`, `plain_`, `wood_` | 5 km squares of the 40 km round the origin: laser ground and any other ground at 5 m, tree height at 10 m |
| `far/<x>_<y>.bil` | 25 km squares of the 100 km round the origin at 25 m |
| `vector/osm_ski.json` | runs, lifts, summits (Overpass, `out tags geom`) |
| `vector/batiment.json`, `troncon_de_route.json` | houses and roads as lists of GeoJSON features with the names of the French map; `[]` if you have none |
| `vector/ice.json` | outlines of glaciers; without it ice is found by the French rule |

## What is still hard
- **Where no laser flew** (cells coarser than 1 to 2 m) the runs come out soft and rock is only painted.
- **The outer maps have a fixed size:** 40 km at 10 m and 100 km at 25 m round the origin. The near map may be smaller or larger, but it must lie inside the 40 km, and beyond 18 x 16 and 12 x 26 km nobody has tried it: the page keeps all of it in memory. Trees stand only in the near map, beyond it the woods are a colour on the ground: with a very small near map one sees that edge from above.
- **`public/programs.bin`** holds the programs of the graphics chip as the first mountain asks for them. Another mountain's few numbers in them differ, so its first start takes some seconds longer; the browser keeps them after that.
- **Many checks know only the first mountain:** the seats of `views.mjs`, `same.mjs`, `shots.mjs`, the rides of `tools/feel/` and the film in `public/films/` are places and runs of Les 2 Alpes. `other.mjs` is the one that works everywhere. Never run it beside `npm test`: a test writes the example mountain, and every open page loads again.
- **Things built by hand** (`built.js`) are code and need somebody who looks at photographs. Most stations no longer need it: the general halls follow the lift.
- **The southern half of the globe:** the sun is right, but the date is fixed in December, so it is summer there (`sunAt` in `src/daytime.js`).
- **The rules were measured on one real mountain** and have been tried on Zermatt, Chamonix, Val d'Isère and Tignes and Les 3 Vallées since. What they taught went into the rule each time: summits above 4095 m (`maps.base`), tiles as fine as what one sees of a wall and not of the map, glaciers from the map of ice, names everybody uses, open areas that never bridge a cliff, sums that also hold with 170 000 points of runs. Depth of snow and the share of rock are still those of the first one: hold a winter photograph beside every new one.
- **A lift that hangs for kilometres** (over a glacier, from summit to summit) gets a mast where OpenStreetMap has a point of its line, whether one stands there or not. `lidar.py` and `pylons.py` would know.
- **Ropes look like trees:** the laser sees ropes, cabins and pylons, and a map of tree heights shows them as a row of spruces up an open face. `tools/mountain/ropes.py` keeps them away: nothing stands within 7 m of a gondola, 5 m of a chairlift, 3 m of a drag lift, and under a cable car only woods that go on beside it (`tests/ropes.test.js`). Both bakes ask it; on maps made before, `python3 tools/mountain/ropes.py mountains/<id>/maps` takes them out in seconds, and the squares of the fast map they stood in must be painted again.
- **Woods without a laser** (`canopy`, heights guessed from pictures): crowns run into one, and only every third tree has a top of its own. `bake_resort.py` fills such a wood up, each tree as far from the next as trees of its height stand: all of it within 600 m of runs and lifts, less and less up to 1.8 km. Vail has 150 a hectare beside its runs instead of 48.
- **Houses nobody drew:** a village may be missing from OpenStreetMap although its streets are there: within 700 m of the middle of Nozawa Onsen it knows 21 of 1087 houses, and trees stood in their place. Always look at the village from above. Japan's survey has every house in its vector tiles; `fetch.py` adds those of a quarter in which the volunteers have drawn fewer than half as many within 100 m. Elsewhere theirs stay alone: out in the country the survey sets a house up to 15 m beside its place, and both together would stand double. It also marks houses of concrete with three floors or more (`solid`), which then stand as high as hotels do.
- **Houses nobody measured:** OpenStreetMap seldom says how tall a house is (23 of 9350 in Niseko, 17 of 3933 in Hakuba), and a map of trees guessed from pictures says nothing about roofs: read as roofs it made houses as tall as the spruces over them. Such a house gets the middle height of measured ones with as large a footprint, 4.5 m for a hut to 9.5 m from 550 m2 on; hotels and blocks of flats, by their own tags or a hotel's point inside them, 7 to 14.4 m (`guess` in `tools/bake_resort.py`, from 34,000 houses and 884 hotels a laser saw). What `building:levels` or `height` says goes before it. Only the houses anew, in seconds, when a list or the rule has changed: `MOUNTAIN=<id> python tools/bake_resort.py <raw> mountains/<id>/maps houses`; then the squares of the fast map with houses in them. What is mapped as a building while the ground falls more than twice its height under it is an open stand or a stair, not a house, and is left out.
