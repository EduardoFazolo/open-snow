# Snow Trip Simulator sound

## Where things are

- `src/sound.js` listens to the game: physics, the snow under the board, gusts, nearby places, the slopes that send sound back.
- `src/sound/engine.js` turns that into sound. `bank.js` holds the recordings, `space.js` the rooms and echoes, `score.js` the music, `mix.json` every level in dB.
- `lab.html` is the mixing lab: `npm run dev`, then http://localhost:5173/lab.html. It runs the same engine on test scenes (`src/sound/scenes.js`). "Save mix to game" writes `mix.json`. The save address only answers this computer and only exists in the dev server.
- `public/audio/v2/board` and `/world` are the recordings with a `manifest.json` each; a name stands in one of them only, a recording that is replaced goes with its file. Prompts, IDs and rebuild steps: `tools/audio/v2/*/NOTES.md`. Music stems are still in `public/audio`.

## How it works

- Powder is mostly one steady, wide stream of snow and wind (`bed_*`, the first version's recordings in `public/audio/v3/bed`) that leans gently with speed, edge and load. Extra layers on top made it sound like a machine, so keep them few. A groomed run is mostly the newer board recordings (`v3/board`).
- The scene called Yardstick drives the engine exactly like the ride that was judged most real; compare any change with it.
- Nothing loops. A long texture is woven from random stretches of its recording. Single events are dealt from a bag, leaning to softer or heavier takes, so none returns until most others were heard.
- The board is quiet between turns and loud when loaded. Ruts and grain are fixed to the ground, so the same metre always sounds the same. A carve has no sound of its own to start or stop: the stream of snow swells and deepens with pressure over a third of a second. Separate bites and releases at each turn were judged obnoxious and are off. A burst of powder and a landing are events.
- The wind follows the same gust value that blows the visible snow. Echo delays come from real distances to the hillsides, measured every second. Rooms: open mountain, forest, village street, cabin.
- Backgrounds load when needed and are dropped after 25 seconds unused.

- What the rider feels arrives as `load` (g, sideways pull included), `strain`, `stumble`, `ahead` (seconds to the landing) and `fear` (how bad it will be).
- `public/audio/v4/board` holds weight, falling bodies, breath, tree passes, deep powder, slides and flight (notes in `tools/audio/v4/board`). A landing
  brings the lows back: about +4 dB below 150 Hz for a hop, +15 dB for a hard one. Every blow of a body is one `hit` event from `play.contact`: thud, a crisp
  sting, falling snow, rattle. The first blow dulls the hearing for a second, later bounces hardly do.
- The heart is made in the engine, not recorded. It is heard with nearly empty legs, and in the air when the landing ahead is too big.

- Easy riding on a groomed run (under about 13 m/s) has its own voice: `public/audio/v5/board`, `carve_calm` and `glide_calm`, single grains of snow that were
  never smoothed. The wide, noise-like layers fade out there, and the mountain's own wind steps back as soon as he glides. It used to be 13 dB louder than the board.
- Turns swell out of near silence and sink back into it. A brighter or more constant mix was heard as fizz and lost every blind test.
- A listener's numbers for one and the same file drift by about two points from one session to the next. Trust the ranking inside one session, and hide the present mix
  among the new ones as a control.

## What lies under him

- **Every ground has a voice** (`VOICES` in `src/sound/ground.js`), found by the name in the row `sound` of `src/surface/kinds.js`. The shares of a place are the shares of the voices, so nothing switches where ice goes over into snow. A new kind of ground is a row there: its streams, what a pole, a ski that is put down and a blow sound like, how much its unevenness chatters, and `snow`: how much is left of the wide stream of soft snow.
- **Whatever touches the ground speaks for itself** (`contacts(r)` in `src/crafts/`, played by `src/sound/contacts.js`): a list of `{ shape, edge, press, slip, up }`. `does()` makes three things of it: it glides, it is pressed on its edge, it goes sideways. A ski in the air is silent, the outer one is the louder, a plough scrapes twice softly, all without a word about skis. `SHAPES` says how wide a thing rubs; another sport is a row there, or none: then it is heard as skis are.
- **A board on soft snow is heard exactly as before**: its own wide stream (`#board` in `engine.js`) is untouched, `snowy()` is 1 there, and nothing of `contacts.js` exists until it is first heard. Two narrow skis leave less of that stream and say the rest themselves, left and right.
- **What shakes him is heard at the same beat** (`beat`: speed over the length of the unevenness, as in `#shake` of `src/rider.js`). Under some seven a second it is not heard as a chatter, that would be a chugging engine; those are single blows (`rider.struck`).
- **Two skis** are placed some 25 degrees left and right of their middle however far off the eye is (`#touches` in `src/sound.js`): where they really are, behind him, nobody hears two. That alone makes them brighter, so `bright` is small. Skating, the ski he pushes off from swells with the push.
- **Heard blind, twice** (31 December 2026): a board on snow, before and after: no difference. Ice was gravel at first: the slipping edge covered the held one and its recording fluttered by itself. Which ground it is, is not to be told by ear alone from a steady ride: 2 of 10, and a groomed run, untouched, was taken for asphalt twice.
- Recordings: `public/audio/v8/board`, made by `tools/audio/v8/board/build.py` (notes beside it).

## Checks

`STATES=ride.json node tools/feel/clip.mjs ...` writes down what a ride tells the sound engine. `node tools/feel/hear.mjs <port> ride.json out.wav` makes the sound of
it again in seconds, without graphics: one voice alone, some left out (`HUSH`), a try-out (`TWEAK`), or a list of who sounds when and how loud (`VOICES`).

`python3 tools/feel/listen.py clip.mp4 8.5 10.9` prints the level by band before, at and after a moment.

`OLD=shots/old` in front of `hear.mjs` plays the same ride with the engine that lies there (`git archive <commit> src mountains site | tar -x -C shots/old`): the proof that what should not change did not.

`node tools/audio/lab.mjs <port> /tmp/lab "" 30` renders all scenes and prints loudness, tone per band against the reference films, swing, repetition and how well loudness follows the riding. `SOLO=rush,step` renders sounds alone. These are numbers, not ears. Let someone who can hear judge blind before keeping a change; a listener on headphones has the last word.

Do not aim for the tone of the reference films: that microphone muffles the snow. The target is crisp and silky, close to `tools/audio/out/ride.wav`: about -5 dB at 150 to 1200 Hz, -9 at 1.2 to 3.5 kHz, -17 at 3.5 to 8 kHz, -22 above, relative to the total. Loudness should wobble less than 1 dB at 1.5 to 12 Hz, or the snow starts to chug.

`public/audio/v3/world` replaces some v2 files of the same name: helmet wind evened out (`tools/audio/v3/world/even.py`) and village voices blurred until no word survives (`blur.py`). Which folders are used, and in which order, is the list in `bank.js`. The first breathing (`breath_effort`) stays switched off because it sounded like chirps. The one in `v4` is only heard when he is out of breath, after a fall or a fright.

**Tried and left out:** letting the snow bed swell 2.5 dB more in pressed turns above 27 km/h, to win back the body the older mix had. Heard blind, same ride:
chill 6 with it, 9 without it, 8 for the old mix (overall 6, 7, 8). It hissed, droned and filled the gaps between turns.
