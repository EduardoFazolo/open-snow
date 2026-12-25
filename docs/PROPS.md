# Things along the runs

`src/resort/props.js` draws marker poles, snow lances, fan guns, signs, flags, barriers, nets, slat fences, terraces and people from plain lists. All models are
built in code. Every thing reads its height and slope from the ground when it is placed.

A list entry is `{ type, x, z, turn, rgb }` (degrees, linear colour). Special ones:

| type | extra |
|---|---|
| `net`, `slats` | `pts` from post to post, `high`, `posts` (post height, 0 for low stakes), `gap` |
| `boards` | snow fence of seven boards, 2.9 m high, posts every 4.1 m (measured in film r9): `pts` |
| `barriers` | rows of avalanche barriers on a steep slope: `x`, `z`, `rows`, `n` |
| `tracks` | single old tracks under a lift: `pts` the middle of the band, `wide`, `n`. Not on a run, there the snow has its own |
| `banner` | small orange cloth that asks people to slow down: `pts` its two poles, `up` when it stands in a heap of snow |
| `post`, `signpost` | timber post in a red pad, 3.9 m; with one green arrow board, `rgb` changes the board |
| `stake`, `trestle` | bare dark post; two legs with a green number plate |
| `pole` | thin marker pole; `rgb`, `tip` 0 for one without orange top |
| `band` | orange cloth with black arrows, or green with `text`: `pts`, `high`, `up` over the snow, `flip` |
| `stick` | one ski pole stuck in the snow |
| `cap` | pillow of snow on something built: `top` the altitude it lies on, `size` its length in metres |
| `rack` | skis leaning on a frame |
| `deckchairs`, `pavilion` | a row of chairs along `pts`; a round pavilion |
| `terrace` | `pts` the front edge, `deep`, `people`, `shade` [along, back] where the awning stands. Nothing is put inside a house |
| `crowd` | `x`, `z`, `r`, `n`: people standing about in groups of one to four; `during` [from, to] in film seconds, for these and for `person` |
| `person` | `pose` stand, sit, bench, ride; `skis`; `way` [[seconds, x, z], ...] for somebody on the move |

- `props.show({ things, clear })` takes a list. Inside `clear` [x0, z0, x1, z1] only that list stands. `props.show(null)` brings back the everyday resort.
- Everyday rules: poles every 55 m on both sides of a marked run; a round plate at every fourth; lances every 72 m along one side of groomed runs below 2750 m, off the
  runs, away from lifts, houses, trees, rock and steep ground; a fan gun instead on some of the gentler places. These are plausible, not surveyed.
- People that move write where each point of them stood one picture earlier. Their shadow is a drawn streak, because the shadow picture is only redrawn now and then.

## Places from a film
`node tools/replay/places.mjs tools/replay/props/<film>.json --write` turns pixels from several frames into map places and stores them in the ride. The head of the script
explains the list. `move` shifts the solved path once, `marks` are surveyed pylons and roof corners that show how well the camera fits.

After the ground has changed (`height_2m.f32`), `node tools/replay/settle.mjs r9 r3 [--ground <folder>]` puts the paths of the films back on it: board and eye keep their height over the snow, lift, ramp and jumps stay. It may run any number of times. The ride remembers the ground it lies on (`source.ground`).

`drift` { second: [x, z] } puts the solved path right where it wanders, with straight lines in between. It is stored in the ride and never added twice. `turns_<ride>.json` does the same for the
direction of the camera (docs/REPLAY_R9.md, "Direction from the far ridges").

Film r9 (`public/films/r9.firn`, solved for the whole film): around 806 to 841 s its path still stands 0.2, 6.6 m from the surveyed place, because its Crêtes marks use the old
OpenStreetMap pylon feet (see below). `sight` corrects the sight lines by that much; the ride's own path is left alone. Surveyed marks at four moments then fall within 3 pixels
of the film (1280 wide). Things seen in one frame only have no check: the gun below the station moved 13 m between two solutions.

## Walls
Above 1950 m buildings are timber huts, and those the survey calls industrial are lift halls of glass and steel. `tools/resort/looks.json` holds the few that neither can know.
Ridges run the way the laser saw the roof fall.

Check: `ALONE=1 bash tools/turn.sh node tools/check/props.mjs <port>` (cost on and off, a moving person, everyday resort after a film).

`lance` is the short snow lance on its pad, `mast` the tall one with two pads, `panel` an upright board on a pad, `marker` a slim post with a coloured top, `notice` a small square blue board on a steel post in a low red pad. A person may `wait` (upright on skis,
with a pack) and carry `legs`, the colour of the trousers.

People more than 120 m away are drawn up to 22 % taller, wider and darker: at true size snow swallows them, while the film shows them clearly.
The two crowds beside the restaurant in film r9 stand where the film shows people; how many and how they group is a guess.
