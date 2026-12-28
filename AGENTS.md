# Open Snow: how it is built

A calm, open-world snowboarding game set in the real Les 2 Alpes, in three.js (WebGPU, TSL and WGSL). The bar: you cannot tell it from real video, it feels good to ride, and it runs at 100 fps on an M3 Pro (14-core graphics).
This file is for whoever changes the code, people and their agents alike. **How each part works, and what was tried and failed, stands in [docs/HOW.md](docs/HOW.md): read the paragraphs of the part you touch first.**

## Start
`npm install`, then `npm run dev`. The first start fetches the map files (some 1 GB, once): they are not in git but in the release `data`; `data/manifest.json` names the exact version each commit needs (`tools/data.mjs get|put`).
Further worktrees: `bash tools/setup.sh` borrows packages and maps from the first one, without taking disk on a Mac. Then `npx vite --port <yours> --strictPort`.
Over a line the page can download the maps packed (283 MB in place of 736, bit for bit the same): `node tools/data.mjs pack` makes `data/packed/`. After a bake, run `pack` again, or the page takes the raw maps; `src/packed/packed.js` asks the server whether the raw map is still the one that was packed. A tool that writes a map must not put back its old time.
After a change of the bytes in `src/packed/codec.js` raise `VERSION` in `packed.js`. On localhost the page takes the raw maps (the disk is quicker than unpacking); `?packed=1` and `?packed=0` choose, to compare. Test: `tests/packed.test.js`.
Your own helmet films, solved with `tools/replay/`, lie in `public/films/own/` with an `index.json` of their own; git leaves them alone. `public/films/demo.firn` is steered by `tools/replay/demo.mjs`: run it again after a new bake of the ground at Petites Crêtes.

## Before a pull request
One change at a time, and only what is better than what is there. `npm test`, then `smoke.mjs`, `warm.mjs` and `budget.mjs` from below, and pictures of before and after for everything one sees. After a conflict keep the intent of both sides and look at the result in the game.
`bash tools/ship.sh` does all of it and pushes to `main` (for those who may).

## Where things are
| Part | Files |
|---|---|
| Trees | `src/trees/`, `src/resort/forest.js`, `src/resort/species.js`, `src/resort/trees.js`, `public/trees/` |
| Mountains, drawing, speed | `src/terrain-view.js`, `src/noise.js`, `src/ground.js`, `src/taau.js`, `src/smooth.js`, `src/between.js`, the drawing pipeline in `src/main.js`, `tools/bake_*` |
| Body: animation, falls, clothes | `src/figure.js`, `src/body.js`, `src/motion/`, `public/rider/`, `tools/rider/` |
| Riding, camera, sound | `src/rider.js`, `src/play.js`, `src/chase.js`, `src/sound*`, `lab.html`, `public/audio/`, `tools/feel/` |
| Snow | `src/wobble/` (how it looks, lies and flies), `src/snow/` (what lies where), `src/snowday.js`, `src/replay/snow-*.js`, `src/snowlight/`; the look from before: `src/grain/`, `src/tracks.js`, `src/spray.js`, `src/wake.js` |
| Snow in the hands | `src/handsnow/`, `src/motion/handle.js` |
| People and cars | `src/people/`, `public/people/`, `tools/rider/people.mjs` |
| Village, lifts, houses | `src/resort/`, `src/resort.js`, `public/resort/`, `tools/resort/` |
| Screens, fingers and music | `src/ui.js`, `src/ui/` (phones: `touch.js`, `tools/online.mjs`), `src/opening/` (loading screen: `public/opening/`, `tools/opening/`), `src/sound/score.js`, `public/audio/ui/` |
| Sky, light, clouds | `src/weather.js`, `src/sky.js`, `src/daytime.js`, `src/clouds/`, `sky.html` |
| Replays | `src/replay/`, `tools/replay/` |

## Checks (all in `tools/check/`)
Anything that opens a browser or loads the graphics chip goes through `bash tools/turn.sh <command>`, speed measurements through `ALONE=1 bash tools/turn.sh ...`: several agents may share one machine, and it waits while the computer is short of memory (exit 75: try later). Close every browser and server you start.
Every check opens Chrome through `tools/chrome.mjs`, which finds it on Mac, Windows and Linux (`CHROME=<path>` names another); new checks import `puppeteer` from there. Films and contact sheets (`clip`, `past`, `align`, `edge`, `trail`) need ffmpeg.
`views.mjs <prefix> <port> a,b` pictures of set places, `ride.mjs <port>` real keys, `flicker.mjs <port> <prefix> piste|forest '' [0.01]` shimmer,
`flash.mjs <port> <prefix> [ride] [from] [to]` (does anything flash up for a single picture at speed; also with `FPS=30`, where he comes further from picture to picture: maps that travel with him must keep up),
`holes.mjs` missing ground, `pace.mjs` old and new speed in turns, `parts.mjs <port>` what each part costs, `passes.mjs <port> [x:z:heading:hour]` what every drawing pass costs on the chip's own clock (`ALONE=1`; `PARTS=1`: with one thing hidden after another), `sharp.mjs <port> <prefix>` how sharp the picture is while he rides, against the same moment painted at every dot (`THIRD=1` from behind), `smoke.mjs`, `warm.mjs <port>` (half a minute, part of `tools/ship.sh`: does the start behind the loading screen, `src/warm.js`, change anything drawn, against `?warm=0`; after a change of a drawing pass also `warm.mjs <port> index.html long` and `oldsnow.html long`, with a film, and look at `shots/warm_*`; `index.html prove` puts old faults back and must catch them), `past.mjs <prefix> <kmh> <port> <page>` (he rides close past a snowy tree: its snow must fall over his shoulder, not behind the camera).
`budget.mjs <port> [list|write]` (part of `tools/ship.sh`): memory of the graphics chip, download and `public/` may not grow more than 1 % over `tools/check/budget.json`, and a fast ride may leave nothing behind. `list` names the largest things. With a good reason `write` puts in the new numbers, in the same commit.
`smooth.mjs <port> [ride|rest]` (does a picture ever hang: start, three rides at 130 km/h, weather, map, walking, digging, a fall, the hour; names what ran in every slow frame. `ALONE=1`; `PLAIN=1` leaves the watching out, those figures are the honest ones; if the last column is far above 1, other programs were busy and the figures say nothing).
Riding: `tools/feel/` `bench.mjs` (numbers, no browser), `clip.mjs <port> <ride> <out.mp4>` (same ride filmed with sound; `WALK=x:z,x:z,...`: he walks there instead, any street, `FIRST=1` his own eyes), `walls.mjs` (camera in houses), `hands.mjs` (keys, pad), `cost.mjs` (frame cost and hitches), `step.mjs` (the hidden rock step), `frame.mjs` (how far he travels across the picture), `falls.mjs` (how long falls last), `powder.mjs` (is the thrown snow visible; `smoke.mjs` checks a hard stop too), `cloud.mjs` (what it costs), `groove.mjs <port> <prefix>` (his track from above at 15, 40 and 70 km/h), `flown.mjs` (no browser: where the thrown snow is, how high, how long it lives), `eyes.mjs <port> <prefix> <ride> 2.3,4.3 ["now=;;other=js"] ['&light=new']` (`BACK=1` from behind, `BIG=2` twice as sharp; moments through his own eyes, sharp, the same moment drawn several ways: **judge snow, hands and thrown snow there first**), `cover.mjs <port> <prefix>` (first person: share of the picture under snow 0.1, 0.3, 0.6 and 1 s after a hit, on three falls), `pole.mjs <port> <prefix>` (he rides into a marker pole: it bends, stands up again, no fall), `edge.mjs <prefix> 2,15,40 <port>` (new snow: share of the board covered, must be 0), `align.mjs <prefix> <port> <page> brake,tb,turn,slow` (the board lies in its own track, also sliding sideways), `trail.mjs <prefix> <port> <page> carve,skid,stop,spin` (the finished trail from close by: one soft valley, no ribs, steps or scratches), `landing.mjs <port> <out.jpg> [hour] ['&query'] ['a=1;;b=1'] [sun|deep|run]` (a hard landing: two wings of torn snow, never a fog he vanishes in).
Getting up after a fall: `tools/rider/getup.mjs [48] [--list] [--one=12]` (no browser, seconds: times, stalls, jumps, joint speeds, balance, what is in the snow or floats), `risefilm.mjs draw <prefix> 0,14,28 side,behind` (the same falls as sheets of pictures, no browser, stiff clothes; with a port instead of `draw`: real clothes).
Shaped snow: `keep.mjs <port> look|past|many|carry` (a snowman after closing and opening the game; riding past it at 120 km/h, with `ALONE=1`; memory with 1 and 200 places).
Screens: `screens.mjs <port> <prefix> ['&hour=16'] [title,map,pause]` (every screen with real mouse and keys, pictures, and how smooth the flights are), `voice.mjs <port>` (do they sound).
Snow: `tools/feel/snow.mjs` (same seats, any hour, clear or misty), `snowcost.mjs` (what each part costs), `hitch.mjs`; `?snow=0` shows the untouched look to compare. Do not edit files while one runs: the page reloads.
Settings: `choices.mjs <port>` (real mouse and keys from title and pause, a muted channel measured in the ride and in a film, everything still there after loading again).
Clouds: `skies.mjs <port> <prefix> bright,sea title,top,mid,cretes,west 14` (the game on its days, with their cost), `skyplaces.mjs <port> <prefix>` (ride, first person, map, walk), `skychange.mjs <port>` (hitch at C), `calm.mjs <port> <prefix> sea,torn 225,270 2440,40 60 0 1.5` (do they flicker: the eye swings to and fro, pictures from the same angle are compared, with and without clouds), `fly.mjs <port> film through|skim|look` and `ALONE=1 ... fly.mjs <port> cost` (whole picture with and without), `clouds.mjs` (pictures of `sky.html`).
Pictures land in `shots/` (not in git).
- Wait for one `requestAnimationFrame` before every `game.frame()`. three.js only advances its frame there; without it passes are skipped and you chase faults
  the game does not have.
- After a jump in time call `game.terrain.light(game.sky, game.renderer, true)`, or old shadow strips stay in the picture.
- Compare speeds only in alternating short samples (`pace.mjs`); other programs make single runs differ four times over.
- Look at every picture yourself, at full size, and judge motion in sequences of frames. Numbers alone have been wrong before.

## What it should look and feel like (learned the hard way)
- **Real place, real scale, no cheating.** Fix the general method, then grade it on places it was not tuned on. Never invent mountain shapes, never shape one spot by hand. The lens is 71 degrees vertical, never narrower.
- **Where a photograph, a film or a measurement disagrees with the game on a length, width, height, slope or bend, the game is wrong until proven otherwise.** Find the exact cause (survey data, bake, filter, lens, speed, line of the run, snow depth), fix it where it is made, rebuild everything it touches, and check that other runs and other mountains improve too.
- **Everything by rule, so every mountain gets it.** New places come from data, never from code that names them.
- **Snow is clean, bright and made of big soft forms.** Contrast must rise with size: forms of 0.2 to 3 m (drifts, pillows, dents, soft tracks) carry it, grain below 5 cm is almost nothing. Measured on real snow: 0.8 1.3 2.3 3.4 3.4 2.7 % from 1 to 64 px. The same contrast at every size looks like cloth, and dirty.
  Untouched snow: crumbs only in clear bands (edge of a run, along tracks), large clean areas between. Ridden runs: full of real pieces of snow, solid near him and never only paint, and he feels their bumps. One real relief that light brings out or hides, never painted brightness. Warm sun against blue shade, never grey or purple, never burnt out towards a low sun. Never hard, solid, scratched or gritty, no gutters or rims.
  The trail is one deep clean soft valley, lit on one side and shaded on the other, plus a torn ribbon of powder.
- **Thrown snow must be SEEN** in every carve, stop, landing and fall, on runs too, from behind and in first person. White on white vanishes: it needs its own shadow, a shaded side and height. Judge the picture with it on and off, not the number of particles.
- **Distance is crisp**, also while turning. No blur on far things.
- **Turns keep speed**, letting go drifts back to the fall line, holding W never flips the rider, W alone lets the board run. No hidden speed caps.
- **No popping, no flicker, nothing floating.** Things read their height from the ground at load.
- **Sound is chill, connected and never loops audibly.** Crisp and silky. The carving sound is the glide itself swelling with pressure. No separate zips at each turn.
- Look at a change blind, against the version before, with somebody who did not make it. Nothing is finished on one opinion.

## Traps
- A name that is imported at the top of `src/terrain-view.js` and declared again in its long constructor means the later thing in all of it, without an error: `ground.trod` built shaders instead of numbers, 4 s of every start, and no walker found a path. What the ground answers in numbers is tested on a real `TerrainView` (`tests/trod.test.js`: it is built in node in 0.1 s).
- **Less work for every picture, and what it asks of new code:** numbers that are the same for every thing come from `src/shared.js` (`uniform`, `uniformArray`: kept and sent once a picture); what changes from thing to thing (`onObjectUpdate`, `onBeforeRender`) must take three.js's own.
  `src/onesend.js`: a picture goes to the chip in one sending, in the order it was asked for; whoever reads the canvas in the same step calls `device.queue.submit([])` first, or it is still black. `src/lean.js` asks three.js's questions about every drawn thing in a shorter way (only with version 188): nobody may shift, turn or repeat a map by its own matrix (`texture.repeat`, `offset`).
  Houses are drawn twice: first how far away every wall is, then the paint of what is really seen; both materials carry `invariant`, or they flicker. The scene is painted in little more than half of the screen's dots each way and `src/smooth.js` puts the picture together: a new material needs nothing for that, but code of the chip written by hand (`wgslFn`) must take its lengths from `dFdx`, never from the size of a point (`src/finer.js`).
- `wgslFn` calls the FIRST function in its code: helpers stand after it. The other way round the whole ground became a flat white sheet, without an error.
- Two skinned meshes that share a material share its program, and that reads `bindMatrixInverse` from whichever was made first: give both the same matrix objects (`inner` in `src/figure.js`), or one is drawn nowhere, without an error.
- In first person only the new thrown snow is drawn (`newSnow`, `own` in `src/grain/game.js` says how much more of it he sees); the older puffs of `src/snow/powder.js` right before the lens looked like yellow fur.
- `snowDay.apply` leaves something behind for `pale` (`this.tone`). Called inside an `If` it is lost outside, without an error, and all groomed snow turns a third too dark. Shaped snow goes through the same steps as the ground (`apply`, `pale`) and only takes its own direction back.
- A see-through material that shows both sides is drawn twice by three.js, back and front, with a program for each. Flat sheets (shadows, nets, spray, light) say `forceSinglePass: true`; `warm.mjs` reports "made 2 times" otherwise.
- A WGSL helper function may exist only once per shader; helpers travel with the `wgslFn` that includes them. Per shader stage: 40 textures (this Mac allows 48) but
  only 16 samplers. A texture with nearest filtering brings no sampler of its own and may still be read smoothly through another texture's sampler (see `scans` in
  `src/terrain-view.js`). `smoke.mjs` opens a film, so a texture too many stops the ship.
- Anything drawn over the picture (spray, mist, clouds) writes `velocity: vec4(0)`; the 0 in the fourth number means "leave what is behind me alone". Judge every
  change of picture in motion with `tools/check/motion.mjs`: it compares a riding frame with the same view standing still.
- There is no map page: `ui.sight` (`src/ui/sight.js`) takes the camera off the rider and brings it back. `ui.sight.on` = the ride does not own the camera; `play.paused` stays true and `aloft()` in `src/main.js`
  keeps the mountain going until he lands. `ui.show('ride')` jumps there at once (checks use it); after a click on `#go` wait for `!game.ui.sight.on`. Losing the mouse while riding is a pause, unless `play.hands.busy`.
  Key hints stay plain strings, `<kbd>A</kbd> carve <kbd>W</kbd> ...`: `lines()` in `src/ui.js` sets them one under the other.
- The sun's disc is so bright that a cloud which hides 99 % still shows it as a hard dot: thick cloud must be shut entirely (`lay` in `src/clouds/clouds.js`).
- Moving things must write true `velocity`, or the smoothing smears them. Nothing is smeared by speed any more (28 Dec): the `.z` some materials still write is read by nobody.
- How sharp the scene is drawn follows the frame rate (`src/pace.js`). Judge by the middle of many pictures, never by single ones: on a screen of 120 Hz, 95 pictures a second come as 8 and 17 ms by turns, and the long ones once kept the picture soft for minutes.
- Judge pictures and films as sharp as they are seen (`deviceScaleFactor: 2`, as `clip.mjs` does). At half of that, thrown snow looks like fog or confetti.
- The snow of `src/wobble/` gets its programs side by side before it is made (`src/ahead.js`: its constructor runs once for show against a chip that only listens). So a program is made in a constructor, never later, and a constructor there reads nothing back from the chip. `tests/ahead.test.js` and `warm.mjs` say so when one slips past.
- The start rehearses one frame behind the loading screen (`src/warm.js`), so the first picture does not freeze. A new drawing pass can be made ready for the wrong target and then
  hides something without an error: compare with `?warm=0`. Things first seen a few seconds later belong in its `hidden` list in `src/main.js`; what a frame shows and hides by itself must stay visible while `ready` is set, as in `src/walls.js`.
- The rehearsal calls `onAfterRender` without having drawn or sent anything. Whoever lets go of a copy there first asks `backend.get(attribute).buffer`: the house walls once lost
  their windows this way, without any error. Large maps go to the chip in pieces of 4 MB (`src/slices.js`), so the page keeps some 400 MB less.
- The sun's three shadow pictures are drawn one a frame, never all at once (`castShadows` in `src/resort.js`); after a jump call it with `force`. Rides are kept whole up to three hours.
- Snow under the board: nothing may stand higher than the base inside the board's outline (`limit` in `src/grain/ride.wgsl.js`, `most` where it is drawn). The lifted nose must press too, or snow lies on the deck.
- The drawn track (`src/tracks.js`) follows the middle of the board, never its nose: sliding sideways the nose is half a metre beside the way. Only `groove` may stay in the map. The board's own shape (`plate`, `underFn`)
  lowers the snow in this one picture and is never written down: stamped into the map it left ribs like a tyre all along the trail. A piece wider than its square (`BOX`) is cut off and leaves a scratch.
- Real needles near the eye (`src/trees/needles.js`, up to about 1.8 m for spruce, 3.2 m for pine): they stand on the twigs of `public/trees/shoots.json`; after `tools/trees/build.py` run `tools/trees/shoots.py`, or they no longer fit the pictures.
- `storage()` called twice for one buffer counts twice towards the 8 a shader stage may have: make it once and share it. In a compute step there is no `cameraPosition` (`castOne` crashes there): use `castFor` with the eye. A material with a `vertexNode` can change the order of the camera's numbers that all programs share; `warm.mjs` then finds "other" draws.
- Snow off a tree (`src/trees/fall.js`): the powder is as thin as its place is small (`thin`, `THICK`), sinks at many speeds and has a sunny and a shaded side (`bulk`), or two hundred puffs over one bough close up to a hard white ball. Look at it from the front too: `tools/check/past.mjs` only sees it from behind.
- Snow cushions on trees come from a few shapes; `#cushion` in `src/trees/forest.js` makes each bough its own (size, lumps, gaps). `forest.pass(p, vx, vz)` every frame lets boughs move and drop snow near somebody's way.
- Maps come in through `src/load.js` (tries again, says so on the loading screen). Never fetch a map past it.
- A picture only the graphics chip reads goes through `letGo` (`src/graphics.js`): the page's unpacked copy is closed once the chip has it. Never set `needsUpdate` on it again without a new `image` (three.js then warns and keeps the old one), never let two textures share it.
- "GPU Hang" or "Device Lost" in a check: look in `/Library/Logs/DiagnosticReports/gpuEvent*` at that second for who else was hit.
- A place that is not a number makes the loops on the graphics chip run for ever, and macOS then restarts the chip, screen and all. Checks that set `rider.sink` by hand set `rider.sinking` too; every loop there has an upper bound; a script that draws many pictures waits after each (`await device.queue.onSubmittedWorkDone()`).
- Does the sun reach a point? Ask `ground.sunny` (0..1, by the same rule as the shade on the ground: change both together), never walk along `ground.height` yourself: that map ends 8 to 9 km out, and near its southern end the mountains beyond it are what throws the shade (he and his powder once glowed there as in full sun).
- `three` has no 16-bit integer texture: heights are two bytes in an RG texture.
- After any change of `height_2m.f32`, the maps made against it must follow, in this order: `bake_crags.py`, `bake_stone.py` and `bake_tiles.py` (3 minutes, may run together),
  `bake_walls.py` for the squares that changed (docs/WALLS.md; hours for all of them), then `tools/check/wall_own.py data/baked apply` on those squares (without it planks and white teeth come back),
  `bake_stones.py` with its photos (docs/STONES.md), then `bury.py data/baked` once (winter snow hides summer paths, stream beds and the marks of the scan; it changes nothing under the things before it), `bake_tiles.py` again, `trim_stones.mjs`, `tools/replay/demo.mjs`, then `tools/data.mjs put`. `tools/check/ground_shift.py` and `stands.py` prove the result.
  Otherwise cliffs and far ground stand on the old surface. `resort.json` and `buildings.*` belong to one run of `bake_resort.py`: always ship them together.
- The groomer (`tools/snow.py`) once levelled every run into a terrace: banks of 2 to 4 m and snow hung 60 m over cliffs, none of it in the survey or the films. Rule: on even ground it follows the
  slope, only tracks cut into a hill are levelled, added snow is never steeper than the ground round it nor deeper than 2.6 m. `tests/snow.test.js` and `snow.faults()` in the bake stop anything else.
- A pattern counted from the origin must never be turned or stretched by a map that changes smoothly: kilometres times the smallest turn drew the rock's blocks out into ruler-straight stripes (`heldFn` in `src/terrain-view.js`; `tools/check/rock_frame.py` counts it). Where the frame jumps, torn snow must lie over the seam (`seamFn`), or a slab ends there along a smooth curve like a paper cut-out. The torn number (`much`) only says where rock shows; how snow leans goes by `whole`, or the torn outline lies on clean snow as grey patches.
- Never re-run `tools/resort/streets.mjs` blindly.
- The project disk is not endless: clean your own big temporary files.
