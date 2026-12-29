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
| `terrain.json` | `width`, `height` (cells of 2 m, both divisible by 4), `step`: 2, `west`, `north`: the north-west corner in metres. x goes east, z goes south, the origin is free but should lie near the middle |
| `height_2m.f32` | the height of every cell, metres above the sea, rows from the north, 32-bit floats. The game draws a smooth curve near these numbers; `tools/finish.py` turns measured heights into numbers whose curve goes through them |
| `resort.json` | `pistes`: name, kind (`downhill`), level (`novice` to `expert`), area, `pts` [[x, z], ...] from top to bottom. `lifts`: name, kind (`chair_lift`, `gondola`, `drag_lift` ...), seats, mast (metres), `pts` [[x, y, z], ...] from bottom to top: two ends are enough. `peaks`: name, ele, x, z |

`"maps": { "files": [...] }` in `mountain.json` lists the maps that are there. What is not listed is made at the start by a simple rule (`src/lacking.js`, some seconds): groomed runs, rock where it is steep, the same land mirrored as far as one sees, no houses, no streets, no loose stones. Each real map takes the place of its rule. When all of them are there, leave `files` out.

## What `mountain.json` can say
Everything but the name and the place may be missing.

| Name | Meaning | Without it |
|---|---|---|
| `name`, `about` | the title's words | the folder's name, nothing |
| `latitude`, `longitude` | sun and moon | 45, 0 |
| `hours`, `grid` | the clock in winter against UTC; `parallel` and `meridian` of the survey's grid, whose north is not quite north | from the longitude; true north |
| `treeline` | metres where the woods thin out. Which tree grows where, cloud, wind and wet snow all count from it (`belt` in `src/mountain.js`) | 2000 at 45 degrees, 75 less for every degree further from the equator |
| `maps` | `at`: where they lie. `wide`, `far`: metres at 0 and metres a step of the two outer maps. `top`: a height above every summit. `stones`: the height from which the tops in `stones.bin` are counted. `files`: see above | `mountains/<id>/maps/`, 0 and 0.075 |
| `own` | which files of `species.png` and `town/` are there | none |
| `start`, `title`, `overview`, `fly` | where he begins, the picture behind the title, how the map lies, where the cloud page begins | the highest point of all runs; views worked out from the runs and lifts (`src/lay.js`) |
| `clear` | a line along the runs over which no mountain cloud hangs | round the middle |
| `places` | names on the map: [name, x, z] | only summits, runs and lifts |
| `park` | lines down through a snowpark; the jumps are found in the ground | no park |
| `village` | `middle` (what windows look out on), `bell`, `lit` (corner of the light map), `avenue` (the street with the shops), `words` on signposts | the middle of all houses, no bell, no shops but those the survey knows |
| `lifts` | by name, what the survey does not know: `left`, `cabin`, `pylons`, `towers` (`src/resort/rope.js`) | nothing special |
| `built` | `true`: `built.js` in the folder builds things by hand from the general parts of `src/resort/`; `stations` and `replaced` say which ends of lifts and which shells it takes over | the general stations and houses |
| `films` | where recorded rides lie | none |
| `shelf` | a word added to the name under which the browser keeps tracks and snowmen | `@<id>`, so no mountain sees another's |
| `survey` | only for the bakes, see below | |

## A real mountain in France
All data is free. Python needs `numpy scipy pillow requests pyproj shapely mapbox_earcut scikit-image`, and `laspy[lazrs]` for the laser points of lifts, houses and rock walls. `MOUNTAIN=<id>` before a command chooses the folder; without it the tools work on the first mountain. `<raw>` and `<fresh>` are folders of your own outside the repository, `<maps>` is where the maps shall lie.

1. **Write `survey`** into `mountain.json`, best from a copy of the first one: `origin` (what is x 0, z 0) and `near` (west, south, east, north edge: whole steps of 2000 m from each other) in the survey's grid, `crs` its number, `heights` (lower or higher is a hole in the data), the addresses and `layers` of the servers. All tools read them through `tools/mountain/here.py`.
2. **Fetch:** `python3 tools/fetch_data.py <raw>`, then `python3 tools/fetch_peaks.py <raw>`. The ground comes one file at a time, 64 MB for every 2 x 2 km: leave it alone for an hour or two. Both go on where they stopped. Runs, lifts, summits and shops come from OpenStreetMap in the same go.
3. **Bake the outer land**, seconds each: `bake_far.py <raw> <fresh>`, `bake_peaks.py <raw> <fresh>`. Look at the lowest and highest numbers they print and set `wide` and `far` so that all of it fits into 65535 steps.
4. **Bake the near land**, in this order into `<fresh>`: `bake_terrain.py` (the longest: it lays the snow and grooms the runs), `bake_resort.py`, `bake_roads.py`, `bake_lanes.py`, under a minute each. Then `finish.py <fresh> <maps>` and copy the outer maps beside it.

Now it can be ridden, with `files` listing what there is. Everything after this only makes it better, in this order of worth:

5. **Which tree grows where:** `tools/trees/species.py`, a minute.
6. **Rock:** `fetch_rock.py`, `bake_rock.py`, then `bake_crags.py` and `bake_stone.py` (docs/ROCK.md), a few minutes.
7. **How fine the far land must be drawn:** `bake_tiles.py <maps>`, three minutes. The rule from the start is good enough while you work.
8. **True lifts:** `tools/resort/lidar.py` and `pylons.py` (docs/LIFTS.md): pylons, rope heights and sag from the laser. Without them masts of the usual height stand where the ground asks for them.
9. **A village:** `measure.py`, `houses.py` (docs/HOUSES.md), `readstreets.py`, `ways.mjs`, `drive.mjs`, `things.mjs`, `doors.mjs`, `spill.mjs` (docs/VILLAGE.md). Name what they write under `own`.
10. **Rock walls and loose stones:** `bake_walls.py` (docs/WALLS.md, hours) and `bake_stones.py` (docs/STONES.md).
11. Last of all `bury.py <maps>`, once, and `bake_tiles.py` again.

What was measured by hand for a place goes into `survey/` in its folder, never into a tool: `looks.json`, `pylons.json`, `finish.json`, `run_fixes.json`, `byeye.mjs`. Each may be missing.

Then `node tools/check/other.mjs <port> <prefix> <id>`, ride it, and hold photographs beside it (docs/SKYLINE.md). At last put its name into `mountains/index.json`.

## On the website
A mountain is found on the front page as soon as it has a `public/maps/<id>/map.json` (the baker of the fast map writes it; until then `node tools/site/draft.mjs <id>` makes one out of `resort.json` and the heights). With your server on `<port>`:
```sh
bash tools/turn.sh node tools/site/pictures.mjs <port> <id> 16.5                                    # wide, tall and card, from the seat of the title
bash tools/turn.sh node tools/site/pictures.mjs <port> <id> 15.2 public/maps/<id> map,maptall       # the whole resort from above, and still.json
node tools/site/ready.mjs                                                                           # puts it on the front page
```
Give several hours (`9,12,15.5`) and look which one shows the mountain best. Some 1.6 MB a mountain; whoever opens its map on a phone takes 0.5 MB of it.

## Elsewhere
The bakes read plain files, so another country only needs another way to fetch them. In `<raw>`, all rows from the north, 32-bit floats, metres:

| File | What |
|---|---|
| `mnt/<x>_<y>.bil` | bare ground, 2000 x 2000 cells of 1 m; x and y are the south-west corner in the grid |
| `mnh/<x>_<y>.bil` | height of trees and houses over the ground, 1000 x 1000 cells of 2 m |
| `ortho/<x>_<y>.jpg` | photo from the air, 2000 x 2000 |
| `peaks/ground_<x>_<y>.bil`, `plain_`, `wood_` | 5 km squares of the 40 km round the origin: laser ground and any other ground at 5 m, tree height at 10 m |
| `far/<x>_<y>.bil` | 25 km squares of the 100 km round the origin at 25 m |
| `vector/osm_ski.json` | runs, lifts, summits (Overpass, `out tags geom`) |
| `vector/batiment.json`, `troncon_de_route.json` | houses and roads as lists of GeoJSON features with the names of the French map; `[]` if you have none |

## What is still hard
- **Only France is one command.** The fetchers speak to the French server, and the readers of houses and roads know its words (`nature`, `largeur_de_chaussee`, `hauteur`). Elsewhere somebody writes a fetcher that fills the table above. Without laser data at 1 m the runs come out soft and rock is only painted.
- **The packed maps and the release** (`tools/data.mjs`, `tools/pack.mjs`, `src/packed/`) know one folder, `data/baked`. A second mountain comes unpacked, some 800 MB if it is as large and as complete as the first one.
- **The outer maps have a fixed size:** 40 km at 10 m and 100 km at 25 m round the origin. The near map may be smaller or larger, but it must lie inside the 40 km, and beyond 18 x 16 km nobody has tried it: the page keeps all of it in memory. Trees stand only in the near map, beyond it the woods are a colour on the ground: with a very small near map one sees that edge from above.
- **`public/programs.bin`** holds the programs of the graphics chip as the first mountain asks for them. Another mountain's few numbers in them differ, so its first start takes some seconds longer; the browser keeps them after that.
- **Many checks know only the first mountain:** the seats of `views.mjs`, `same.mjs`, `shots.mjs`, the rides of `tools/feel/` and the film in `public/films/` are places and runs of Les 2 Alpes. `other.mjs` is the one that works everywhere.
- **Things built by hand** (`built.js`) are code and need somebody who looks at photographs. Most stations no longer need it: the general halls follow the lift.
- **The southern half of the globe:** the sun is right, but the date is fixed in December, so it is summer there (`sunAt` in `src/daytime.js`).
- **The rules were measured on one real mountain.** Snow depth, rock, stones and grooming follow general rules, but no second real place has tried them yet. Expect to grade them on photographs of the new one, and to change the rule, never the place.
