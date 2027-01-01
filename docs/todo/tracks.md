# Tracks of skis and boards: what is left
One line each: what, where, how to see it. `tracks.mjs` stands in `tools/feel/`; `<port>` is your own server; every line with ice or slush needs `'&day=clear'`.

- **The board's track gets narrow on the same crest**, some 4 m behind him: it lies over short hollows as a stiff plank that follows late. `#lay` and `carries` in `src/wobble/game.js`. The same line without `WEAR=skis`.
- **Scratches on ice end 6 m round him**, because only the near map knows them. `scratched` in `src/wobble/field.wgsl.js`, `src/wobble/scratch.js`. `WEAR=skis node tools/feel/tracks.mjs <port> ice 'ice=-6466:-253:145:9.5:12:stop:1.7' '&day=clear'`, then look back along the track.
- **No mark of a pole is seen on a hard run**; in soft snow the hole and the ring of the basket are there. Poles in `src/wobble/game.js` (`much`). Skate or plant on `-3130:494:347:9.5`.
- **Nothing flies off stone, grass and tar**: no sparks, grit or earth. `src/wobble/throw.js`, `mark` in `src/surface/kinds.js`. Ride over bare ground on skis.
- **He skates in a hard leaned turn** when W is held uphill below 27 km/h, so the turn leaves a herringbone. `push` in `src/crafts/skis.js`. Turn uphill out of a slow traverse with W held.
- **The bank of a hard stop laid again** is shaded a little differently from the one just cut, in a low sun. `src/wobble/trail.js`. `node tools/feel/again.mjs <port> again stop`, also with `WEAR=skis`.
- **What skis cost the page** lies at the upper end of what the gate allows through his own eyes (+3.4 %, between 2.1 and 7.9) and on an open slope (+2.7 %); the chip is not slower. `#lay` in `src/wobble/game.js`, `src/wobble/throw.js`. `ALONE=1 bash tools/turn.sh node tools/check/gate.mjs <port> ultra slope,eyes`.
