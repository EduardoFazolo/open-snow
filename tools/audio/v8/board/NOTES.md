# What lies under him: ice, slush, crust, stone, scree, tar, grass, poles and bindings

Sixteen recordings out of a sound generator (31 December 2026); the exact words and settings stand in the `.json` beside this file, `t_` for a long texture, `s_` for a row of single contacts. The raw files are not in git.

`python3 build.py <folder with the raw WAVs>` writes `public/audio/v8/board`:

- **Textures** (20 s, one channel, 52 kbit/s): the raw ones came in strokes, louder and softer several times a second, which is heard as chugging. The script takes the good seconds only, evens them out and weaves short grains of them into a new, steady stretch. Left over: 4 to 12 % of swelling between 4 and 12 Hz (raw: 18 to 52 %). The crust keeps 55 %, it is made of breaking plates.
- **Takes**: cut out one by one, softest first, the first milliseconds kept.

`python3 build.py` changes nothing else; loudness is set in `src/sound/mix.json`, and which recording is heard on which ground in `src/sound/ground.js`.

The scrape of a slipping edge on ice is evened out within 12 ms (`EVEN`) and has nothing under 420 Hz: as it was recorded it rattled by itself, and a blind listener heard gravel.

Weak spots: the gliding on ice, tar and grass had no long steady stretch, so their weave is made of few seconds.
