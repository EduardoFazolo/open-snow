# What he goes by
`src/rider.js` is a body that glides, jumps, flies, lands and falls. What he stands on is a **craft** (`src/crafts/`): `rider.craft`, changed with `rider.mount(craft)`. The wheel (X held, `src/ui/wheel.js`) chooses; another sport that glides is a file there, a line in `index.js` and a line in `GEAR` (its name, its sign, what one says for stepping on, and its own key hints). The last one is remembered (`ride.craft`).

A craft has
- `name`, and `catches`: landing further across his way than this (0..1) at speed, an edge catches;
- `steer(rider, dt, a)`: what its edges do. `a` holds the pull of the slope already; the craft adds what the snow pushes with, turns `rider.heading`, and gives back how fast (rad/s). It reads the ground only through `rider.under` ([SURFACES.md](SURFACES.md));
- `contacts(rider)`: the long narrow things that touch the snow, one entry each (below);
- `clear(rider)`, `fly(rider, dt)`, `turned(rider)` if it needs them: set down somewhere, in the air, landed backwards;
- `stand(rider)`: where its parts are, after every step, when he has come to his new place. Worked out earlier they lag a step behind him, 8 cm at 35 km/h;
- `keep(rider, numbers, from)` and `recall(rider, numbers)`: what a film has to remember besides what every rider has, ten numbers at most (track `own`; track `craft` says which sport). A ride on the board is written as ever. `tests/skis-replay.test.js`.

It keeps these numbers true, because camera, sound, snow and body read them: `edge` (rad, right edge down is +), `slip` (how far it points off his way), `skid`, `skew`, `drift`, `heap`, `low`, `wash`.

## What touches the snow
The snow (`src/wobble/`) knows no board and no skis, only **contacts**: `{ shape, at, along, across, edge, press, slip, bend, up }`, the numbers of `rider.skis` below. `shape` names a row in `src/wobble/shapes.js`: half length, waist, how much wider the ends are, how round they are, how far they are turned up. Another sport is another row there (at the end: the kept trail remembers the number) and a `contacts` in its craft; tracks, scratches on ice, thrown snow and the trail that stays follow by themselves.
- They glide **together**: the deepest of them makes the floor, the highest heap counts once, so what one ski throws up does not fill the track of the other (`together` in `trail.js`).
- `press` 0 or `up` over 2 cm: it leaves nothing. More `press` than the others: it goes deeper and throws more.
- The snow writes back on each contact: `sunk` (m, how deep it lies), `lies` (m, how high the middle of its base stands over the survey, `ground.height`), `tips` (rad, how much further its nose is up than the slope). They are worked out in `carries`, before the figure is drawn. **Whoever draws the skis takes these**, then they lie in their own tracks. They follow every mound, each ski its own, quicker than he does: knees and hips take that up.
- `drawn: true` (the board): taken from the figure as it is drawn, nothing is written back.
- What stays goes by the ground (`mark` in `src/surface/kinds.js`): snow is cut as deep as he goes, ice keeps a bright scratch along the low edge and no more, stone, grass and tar keep nothing. What flies as well: fine low shavings on ice, heavy wet clods in slush.

## Skis (`src/crafts/skis.js`)
A turn is his lean: the snow pushes his way round exactly as hard as it asks for, against the pull of the slope. So he stands nearly straight high up in a turn and has to lean most at its end. The skis then carve where their sidecut (16 m times the cosine of the edge) fits that way, are steered across it where it is tighter, and smear where it is wider; the angle between ski and way brakes.
- `rider.incline` his lean, `rider.knees` what knees and hips tip the skis further, `rider.smear` how far they point into the turn, `rider.light` 0..1 weight off between two turns, `rider.plough` the wedge, `rider.stops` how he brakes (`across` or `plough`), `rider.about` how far he has turned round on his skis: half a turn, and he rides backwards until he wants speed, brakes or slows down, then he pivots round on flat skis. The skis point to `heading + slip + about`.
- `rider.stroke` `{ kind: 'skate' | 'pole' | '', phase: 0..1, side: -1 | 1, much: 0..1, arms: 0..1 }`: W on the flat. `arms`: skating slowly, both poles go in at every second push of the legs; from 5.6 m/s on they only swing.
- `rider.skis[0..1]` (left, right), all in the world: `at` (middle of the ski on the snow), `along`, `across`, `edge`, `press` (times his weight), `slip` (rad between ski and way), `bend` (1/m), `up` (m over the snow).
- `rider.poles[0..1]`: `plant` 1 as it goes in, 0 a quarter of a second later, `at` where.

Every number beside what real skiers do: `node tools/feel/skis.mjs`. Tests: `tests/skis.test.js`, and `tests/feel.test.js` for the board.
