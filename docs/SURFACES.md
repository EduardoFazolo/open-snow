# What lies under him
One question, one answer: `under(ground, x, z)` in `src/surface/surface.js`. Board, skis, boots, a falling body, a gloved hand, the ears and the controller all ask it, and a new sport asks nothing else.

- **`src/surface/kinds.js` is a table**, one row a kind: powder, settled, windpack, crust, groomed, ridden, ice, slush, packed (streets), blackice, tar, stone, scree, turf, floor. A row says how it glides, how much of his weight an edge can push sideways, how packed and how hard it is, how high and how long its unevenness, what flies off an edge there, what mark stays and by what name the ears know it.
- **A place is shares of kinds**, together 1, and every number is the mean of the rows by those shares. So nothing jumps where ice goes over into snow. The shares come from `src/snow/state.js` (snow, ice, wet, new snow, how ridden out: `worn`), from the streets, and from `ground.dry(x, z)`: `{ stone, scree, turf }`, what the picture really shows of the bare mountain.
- **What one sees, feels and hears are the same numbers.** If the picture shows rock, it is rock under him.
- Where nobody works the snow out (films, saved rides, tests), a run is the one of an ordinary morning and everything else untouched snow, to the last digit as ever (`tests/snowstate.test.js`).

A new kind: a row in the table and a line in `shares`. The answer is one shared object: read it before you ask again, or bring your own (`new Under()`), as `rider.under` does.

What the rider makes of it: `glide` is his friction, `hold` the limit of every turn. On ice an edge that asks for more slides out (`wash`). Rough ground shakes him (`#shake` in `src/rider.js`): his knees follow what comes slower than some four times a second and pass on the rest, so a few metres of stone cost him nerves and a field of it throws him.
Tests: `tests/surface.test.js`.
