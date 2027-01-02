# The fast map

`map.html?m=<id>` shows the mountain of the game to somebody who only wants to look at it: on a phone, within a second, without WebGPU and without the game. It is not the game made smaller but a page of its own (`site/map/`, WebGL 2, no library), and it takes everything from the game: heights, colours, light, trees, runs. Change the game, bake again, and the map follows.

The bar: beside the game's own map (key M) nobody can say which is which from half a kilometre up. The first picture stands at once, the living map comes up in the same place without a jump, and pieces still on their way are never seen as holes.

## What is sent
| File in `public/maps/<id>/` | What | In git |
|---|---|---|
| `first.webp`, `firsttall.webp` | the first view as a small picture, wide and tall | yes |
| `map.json` | runs, lifts, peaks, villages, first views, numbers for the sun (`about.py`) | yes |
| `tall.bin`, `wide.bin` | which tiles there are, and those the first view needs, coarse ones first (`first.mjs`) | release |
| `t/<level>/<x>_<y>.bin` | every tile by itself (`bake.py`) | release |
| `wide`, `tall`, `card`, `map`, `maptall.webp`, `still.json` | the front page, and the still picture for a browser without WebGL 2 (`site/still.js`) | yes |
| `front`, `fronttall.webp`, `lines.svg` | only for the one mountain of the first screen: its summit cut out against nothing, and as lines of equal height (`tools/site/front.mjs`) | yes |

Les 2 Alpes: 1329 tiles, 44 MB; a phone takes 3 MB for its first view, picture and program and all.
The pieces lie in the release `data`, one file a mountain; `data/tiles.json` names the version (`tools/map/tiles.mjs`). `node tools/data.mjs get` brings the first mountain, `get <id>` or `get all` others, `put` uploads what was baked anew.

**A tile** is a square of the land, 512 x 512 points of colour and 256 x 256 cells of height; level 0 is 131 km across, level 8 is 512 m (1 m of colour, 2 m of height). Heights only say what the next coarser tile did not know: the page draws a smooth curve through that one and adds the rest. The colour is what lies on the ground in even light, painted by the game itself from straight above (`paint.mjs`), once as it is and once with black snow: the difference says how much of a point is snow. Tiles of level 7 carry the trees and houses that stand there (`near.py`).

**On the web** several squares lie in one file (`tools/map/join.mjs`, called by `tools/publish.mjs`; `site/map/lots.js` takes them apart), because the server takes only so many files and sends only whole ones. Here on the disk and in the release they stay single: nothing has to be baked again, and the page reads both.
Which squares lie together is worked out from what people ask for: the page's own rule (`eye.js`, `tiles.js`) says which squares 800 visits need, far and near, over runs, summits and villages, on a phone and a computer; then the two neighbours that cost the fewest unwanted bytes are joined, until 285 files are left. The first parcel stays as it is, so the map opens as quickly as with single squares. Whoever then goes near many places takes about a quarter more bytes; with 488 files it is a tenth (`MOST`: fewer files, more bytes). Joining plain neighbours cost 70 %, and letting a file go half way, once the wanted squares had come, gained nothing.

## How it looks right
- **Light** (`light.js`, `light.bin` from `light.mjs`): the game's sun, sky, air and camera for some thirty heights of the sun; the page only mixes two neighbours, so turning the hour costs nothing. After a change of the game's light run `light.mjs` again. The camera in it is the one the game uses over its own map, without a factor set by hand: with one it fitted a single mountain.
- **The land** (`look.js`): slope and colour of a tile, the light of the sky on snow by the way it faces, rock and wood from the painting, the air between.
- **Mist and bare woods**: mist is lit by the sun only where the sun reaches the land under it (`sun` in `air`, `look.js`), blue in a mountain's shade and golden where a beam comes through; how high the valley mist reaches (`low`) follows the rule of `air` in `src/mountain.js`, and `twigs` says that the woods stand bare in winter; both are written by `about.py` and held by `tests/fastmap.test.js`. The painting from above shows rock too dark, so the page brightens it; bare woods are left as they are, or they turn brown. To compare, put the living map (`living.set`) on the seat of `map.webp` (`still.json`): that one is a picture of the game.
- **Shade** (`shade.js`): three square maps round the place one looks at, near, middle and all of it, worked out on the chip from the same heights.
- **Trees and houses** (`near.js`): near the eye real ones stand up, further off they lie painted on the ground. The two finest levels, where they stand, show the ground without them, all coarser ones with them (squares `n` and `j` against `i`, `m` in `plan.py`).
- **The land outside** (`afar` in `bake.py`): the game paints 33 km each way. Beyond that a tile is snow, rock where it is steep, and woods where the mountain knows them (`maps.woods`, docs/MOUNTAINS.md), by the numbers of the painted land; where the survey ends, 50 km out, it sinks into the mist of the valleys. Where the tiles end too, 65 km out, the sky's program (`HEAVEN`) draws the same plain on to the horizon, in the same light and air: from however high one looks, the map has no edge. `bake.py <mountain>` without a folder makes heights and this land anew and keeps the painted pictures (two minutes, no painting); then `first.mjs`.
- **A small change** (a wood, a row of trees, a house): `plan.py` into an empty folder, `paint.mjs` with the names of the squares it touches, then `bake.py <mountain> <folder> part`: only those squares are taken anew, all trees and houses are read again, every other picture stays byte for byte (proven on Val d'Isère: nothing painted, 1481 tiles the same). Then `first.mjs`.
- **From fine to coarse**: over the last quarter of its reach every tile turns into the picture of the next coarser one, so no square edge is ever seen, whatever the two show. A new kind of picture needs nothing for that. Where some of a tile's four quarters have come and one has not, that one alone is lent the coarser picture (`lent` in `tiles.js`, `tests/pieces.test.js`): once the coarse tile took the place of all four, and sharp land went soft for a moment whenever its neighbour came into view.
- **Lines and names** (`marks.js`): lines lie on the snow and go behind a ridge; names stand on a sheet over it, never on each other and never under the words of the page. Which summit goes first where there is no room for all: the one whose next higher neighbour is furthest away (`site/summits.js`, the game's own map does the same), so passes and shoulders wait behind the summits everybody knows. A tour on skins (`skitour`) is off-piste on both maps however it is graded, and counts neither as a run nor for the highest point. A run lights up where the arrow comes to rest (90 ms), not all those it sweeps over on its way: that blinked.
- **Where am I** (`me` in `site/mountain.js`, phones only): longitude and latitude become metres by six numbers each (`globe` in `about.py`, right to a few metres within the box). It is asked for when the button is touched, stays in the page, and stops while nobody looks.

## On another page
Whoever wants the map on a page of their own puts one line there; nothing else is needed, no key and no program of theirs:
```html
<iframe src="https://snowtripsimulator.org/map?m=zermatt&embed" width="100%" height="560" style="border:0" allow="geolocation"></iframe>
```
`m` is any id of `site/ready.json`. `embed` leaves out the way back and puts the words away (its name brings them), opens every link in a new window and writes a small "Snow Trip Simulator" at the edge. Until somebody touches or clicks the map, the wheel and a finger go on moving the page round it; when the mouse leaves, it is a picture again. Everything else of the address works too: `&hour=9.5`, `&run=<name>`. `allow="geolocation"` is only for "Where am I" on phones and may be left out.
The front page shows it on a drawn page with exactly this line; `site.mjs <port> <prefix> embed` puts it on a page of another address and tries it with wheel, mouse and thumb.

For a page of our own the map is one call, `open(canvas, id, { ... })` in `site/map/map.js`; the options stand at its top. The front page uses `lens` and `least` (a summit against the sky), `coarse` (only the first tiles of the parcel, for a view it was not made for), `hush()` and `start()` (words off and on), `sign()` (something written on the sky, behind the mountains) and `find(x, y)` (the run at a place of the picture).

## Another mountain
It has to stand in the game first (docs/MOUNTAINS.md). With your server on `<port>`:
```sh
bash tools/map/make.sh <port> <id>      # some 15 minutes, most of it the game painting the ground
bash tools/turn.sh node tools/site/front.mjs <port>      # half a minute: which mountain the first screen of the website shows, and its picture
node tools/data.mjs put                 # for those who may; then commit
```
Nothing in `site/` or `tools/map/` names a mountain. First views come by rule (`seat` in `about.py`): the whole resort, on a phone with its long side upright. The villages beside its runs and lifts are in it too (`with_villages`): for the first one named in `mountain.json` the eye goes back up to half as far again, for every other one a tenth. After a change of a first view run `first.mjs` and the last `pictures.mjs` of `make.sh` again. So does the hour the map opens at (`opens` in `about.py`, `hour` in `map.json` where it is not 15): the middle of the afternoon, or the morning where the runs get a fifth more sun then (Jackson Hole faces east).

## Checks
- `bash tools/turn.sh node tools/check/site.mjs <port> <prefix> home,parts,embed [phone,wide,tall,small,pad]`: the search, the front page from top to bottom, the map on a page of somebody else.
- `bash tools/turn.sh node tools/check/site.mjs <port> <prefix> map,flat,hands`: the page with a thumb, a mouse and keys; the still picture; pushing, pinching, turning, tilting, and how long every picture took.
- `tools/map/try.html?x=&z=&d=&a=&hour=`: the map alone, to hold it beside the game.
- Test a poor line (1.6 Mbit/s) and a line that is cut, not only localhost: both hung once.

## Traps
- `map.html` lays `first.webp` where the living map will come up. The lens and the shape of that picture stand in both `map.html` and `first.mjs`: change both, or the picture jumps.
- Nothing is drawn while nothing moves. Whatever changes the picture from outside (a tile, a parcel that ends, a try after a cut line) must say `due = true` and `wake()`.
- A texture of whole numbers left on a unit that another program reads smoothly fails without a word: units a program does not need are given nothing (`bind(gl, unit, null)`).
- `cast` is a word of GLSL.
- The parcel waits until the first picture has come: side by side, on a poor line, the picture came last.
