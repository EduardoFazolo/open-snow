# VR

Open the game over HTTPS or on localhost in a WebXR browser with WebGPU. **Enter VR** appears on the title and pause screens when the browser reports a headset. Leaving VR pauses the ride in place. **Resume** uses your previous view and settings.

Lean forward to go, sideways to turn and back to brake. Or steer with the left stick and use the right trigger to go or the left one to brake. On Touch controllers press B or Y for the menu and the map, point and squeeze a trigger.

## The menu, the map and the wingsuit

B or Y stops the ride and opens both sheets at once: the menu (`src/vr/board.js`, drawn by `sign.js`) and beside it the living map of the website (`map.js`; only where a mountain has one). A beam of light from each hand shows where it points (`beam.js`). Slow movements of the hand are calmed there, quick ones come through at once, and it is held firmer while a finger goes down. The glove feels a new choice and the click.

On the map the run he points at lights up, and a blue dot shows where he would stand. **Trigger:** he stands there. **Trigger beside a run, or the grip:** he takes hold of the mountain and moves it. **Stick:** closer, further, round. The map is `site/map/map.js` with its `off`: a size, a clock and no page. It is fetched when the menu opens for the first time and drawn only while something on it moves. A headset by itself lets go of it when the menu closes.

**Wingsuit** in the menu, or a place on the map while he wears it, takes him to the nearest edge he can fly from. `src/wing/edges.js` looks for it by rule, a little in every picture, and also flies the first seconds in numbers to see that no tree, house or rope is in the way. It puts him on the very edge: from standing he leaps only two metres far, and his boots hang behind him by then. So it also leaps from half a step behind and to either side, turned a little, and takes the first spot from which all of these come clear (`lip`).

| | |
|---|---|
| Leap | trigger, or a real jump |
| Turn | lean sideways, hold both arms out and lower one, or the left stick |
| Dive, climb | lean forward, lean back, or the left stick |
| Slow down | grip |
| Roll aside | right stick |
| Parachute | trigger, pressed anew |
| Land softly | lean back, or hold the trigger |
| Back to the edge | A, in the snow or on his feet |

His eyes go from over his boots to before his chest as he lies down on the air (`Seat.#fly`), and the world never leans, however he banks.

Without a headset, open `/?vr=pretend` on localhost. Move the mouse to look around, ride with the usual keys and press Escape to leave. Right-click for the menu, look at a choice and click it. Add `&gl` to try the WebGL copy.

## In the headset's own browser

A Quest by itself has the chip of a phone, but its browser says it is a computer. `worn` (`src/graphics.js`) knows it by name: it gets the level Lowest, which only it has, the small maps and work in small pieces, like a phone, and 0.8 of the dots the headset asks for. A computer with a headset on its cable keeps its own level.

The first thing in the glass is always `src/vr/wait.js`: an evening sky with "Getting the mountain ready". It costs almost nothing. Behind it `Eyes.prepare` goes once through a whole picture and only asks for its programs. The mountain comes when they are there, or after 40 s with whatever there is.

Nobody can see an error in there, so the page says it afterwards, under the button: what went wrong, or how many FPS it ran at, and which way the picture went to the glass. Work the chip refuses drops the whole picture without a word. When that goes on for 30 errors, or the chip is lost, he is let out of VR.

`tools/vr/alone.mjs` is the game as that browser sees it. `LOST=3` takes the chip away in the middle, `GONE=1` never gives a surface.

## One ride, two eyes

Each headset frame advances the ride once. One camera encloses both views to choose ground, buildings and trees. The eyes share shadows, cloud lighting and snow maps. Each eye uses its own position in metres and its own off-centre lens. Only the depth scale changes.

Each eye goes through the game's drawing and smoothing, remembering its own colour, depth, motion, shade and clouds. WebGPU draws straight into the headset when available. Otherwise WebGL copies each finished canvas. Joining the copies slowed all three test rides.

Scene size follows the usual sharpness steps, counting missed headset refreshes. Both eyes always get a fresh view. Near the rim of each lens we reuse more of the last picture on still ground. This saved work at the same resolution. Moving shadows and newly exposed edges still get painted immediately.

### One landscape for both (`src/vr/once.js`)

In a headset by itself (`worn`) the landscape is painted once, from the left eye and about a tenth wider. The left eye cuts its own part out, dot for dot. The right eye looks for each of its dots in that picture, by the distance painted there and with both real lenses. Where only the right eye can see, beside something near, what stands behind goes on; never the near thing.
His body, hands and board and the snow in the air are drawn for each eye, at their real distance. On a lift each eye still gets its own landscape: posts and roof are too near there.
What is left to see: behind a branch nearer than an arm's length the right eye has a combed strip, and its outermost dots on the right smear when a tree stands right there. A computer's sharper picture shows that more, so a headset on a cable keeps two landscapes. On localhost `?twice=1` paints two and `?twice=0` one, in any headset.

### One landscape for several pictures (`src/vr/light.js`)

The level of a headset by itself (`least`, menu: Lowest) goes further. Its numbers stand in `src/graphics.js` (`LEVELS.least`, `SHARP.least`, `LEAST`), and no other machine has it. `?level=least` shows it on localhost.
The landscape is painted for up to four pictures, as long as his eyes went no further than 0.7 m since (0.4 m beside trees and walls), and never twice in a row while he rides. In between each eye looks for its dots in the last one from where it is now, by the distance painted there. So the head, his body, his shadow and the snow in the air move in every picture. People, lifts, cars, clouds and the trough in the snow move once for each landscape, and the snow within a step of him goes along with him until the next one.
Each eye is put together in one drawing, already in the camera's colours, and then enlarged once onto the glass. It has 0.6 million dots. At 0.5 million far ridges were soft in the middle of the lens. His clothes keep dyes, broad folds and snow, but no weave, seams or gloss.
What is left to see: behind a trunk two or three metres away the trees are streaked in some pictures, mostly at the outer rim. Wet roads at night are a little grainier. On a lift each eye still gets its own landscape in every picture, so there only the dots are saved.

## A headset linked to a computer (OpenXR)

Measured with Chrome 159, SteamVR and its null driver at 80 Hz, 1904 × 1992 an eye, on a GTX 1070. Chrome gives WebGPU straight into the headset only with `--enable-features=WebXRWebGPUBinding`; without it the WebGL copy runs, and the same level lost about 10 FPS.
On a computer Lowest finishes each eye at 1.8 million dots, a headset by itself at 0.6, and a landscape lasts for 0.6 m beside trees and walls (0.4). Measured at the 2576 × 2700 an eye that SteamVR asks for with a Quest 2 on this card, 80 Hz, pictures a second:

| dots of an eye | slope | village | hard stop | forest |
|---|---|---|---|---|
| 0.6 million | 80 | 80 | 80 | 76 to 79 |
| 1.2 | 80 | 79 | 80 | 69 to 70 |
| 1.8 | 80 | 80 | 80 | 68 to 69 |
| 1.8, a landscape for 0.6 m | | | 80 | 75 |
| 1.8, the scene at 0.6 of it each way instead of 0.53 | | | 75 | 62 |
| 2.4, for 0.6 m | | | 68 | 67 |
| 3.2 | 80 | 80 | 69 | 49 |

Filling fewer dots of the glass (4.5 million in place of 7) gained nothing one could measure. The forest is the dearest: its landscape takes the chip some 20 ms, and comes in every third picture.
Older numbers, at 1904 × 1992: `?level=least` paints one landscape for several pictures there too, as in a headset by itself: 80 of 80 on the slope, in the forest and in the village. With two landscapes the same level had 58 to 70, Low 45 to 57. Low with one landscape (`?twice=0`) had 78, 69 and 78.
Uncapped numbers of `speed` are too kind here: the runtime waits for page and chip one after the other, so what the page does counts in full. Still to do: on a computer with a headset the game should measure this itself and choose between Lowest and Low with one landscape.
The null driver of SteamVR hangs on its head (orientation 0, 0, 1, 0). The picture is upside down in its window, and right in a headset.

## Checks

With Vite running, replace `PORT` with its port. The simulator has two 1440 × 1584 views 64 mm apart, a 72 Hz clock and two controllers. It is as strict as a real one: the window's own clock stands still meanwhile (checks wait for `window.beat`) and every picture gets a new surface.

```sh
bash tools/turn.sh node tools/vr/session.mjs PORT
bash tools/turn.sh node tools/vr/alone.mjs PORT gpu
bash tools/turn.sh node tools/vr/see.mjs PORT gpu
bash tools/turn.sh node tools/vr/see.mjs PORT gl thick
PLAIN=1 ALONE=1 bash tools/turn.sh node tools/vr/speed.mjs PORT
WORN=1 TWICE=1 ALONE=1 bash tools/turn.sh node tools/vr/speed.mjs PORT low forest
bash tools/turn.sh node tools/vr/once.mjs PORT gpu slope,forest,village,stop,turn
bash tools/turn.sh node tools/vr/menu.mjs PORT PREFIX
bash tools/turn.sh node tools/vr/menu.mjs PORT PREFIX '&mountain=zermatt'
bash tools/turn.sh node tools/vr/change.mjs PORT
bash tools/turn.sh node tools/vr/sharp.mjs PORT PREFIX 'least:0.6,least:1.8,medium:3.7' slope,forest,village
```

`see` puts the two eyes above the ordinary game at the same moment in `shots/vr/`. `speed` counts uncapped pairs at 60 km/h including the monitor copy. Add `GL=1` for the WebGL path. `WORN=1 TWICE=1` is the headset by itself and takes two landscapes, one landscape and one eye alone by turns (`STOP=1` while he brakes hard). `once` draws the same moment with two landscapes and with one, counts the dots that are off and shows where in red (`shots/vr/once-*.jpg`, `-ten` is ten pictures in a row; also `woods`, `trunk`, `chair`, `cabin`, `dusk`, `powder`, `back`). `LEAST=1` compares Low with the level of a headset by itself instead, `FPS=36` at as many pictures a second as a small chip manages. `light` gives what both levels cost the chip and the page, by turns in one browser; it can also say which pass or which part of the page.

On an M3 Pro, Medium was the highest level above 72 FPS on all three rides with direct WebGPU. It reached 90 FPS on the slope, 74 in the forest and 85 in the village. With WebGL the highest was Low. A real headset still needs testing for speed, tracking, comfort and controller fit.
