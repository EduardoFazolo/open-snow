# What Steep sounds like when you move through it

25 December 2026. I heard the [full 5:48 ride](https://www.youtube.com/watch?v=W7SqRPrPFig) and selected passages of [a longer session](https://www.youtube.com/watch?v=_3MmxYMUWfM) and [speed riding](https://www.youtube.com/watch?v=YB7ueZvA0lo). I checked the picture for the actions below. The longer session has audible lobby music despite its title. I excluded that music from the comparison. Times are approximate. The long recording has gaps and its picture and sound drift by several seconds.

## From the board to the map and back

| Where to listen | What I heard |
|---|---|
| [27:17–27:27, enter the map](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=1637s) | The rough, close tearing of the snow disappears very quickly. A low round note and a tiny bright tick hang over a much deeper, distant rushing sound. The change in distance does most of the work. |
| [27:27–27:32, region panel](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=1647s) | A rounded, almost liquid pair of plucks opens into a soft sustained chord. A brighter ping and a little brush mark the return. You can hear the same opening at [0:42](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=42s). |
| [27:38–29:15, moving over terrain](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=1658s) | The air changes continuously. At times it flutters, then settles to a hollow hum. Thin, distant whistle-like tones slide in and out. At about 28:53 a lower, almost vocal sound blooms above it. I can't assign each one to a particular stick movement. |
| [29:15–29:24, change region](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=1755s) | Three light, hollow metallic taps over a sustained sound. The choice gets a much clearer, brighter strike with a soft low answer. The background changes immediately. |
| [1:05:01–1:05:27, move between events](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=3901s) | A very small dry tick and a thin high ring recur. A short distant crowd cheer is audible near the competition cards. The repeated ticks stay well below the sound of entering the event. |
| [1:07:47–1:08:08, pick a point and return](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=4067s) | The low air swells, a bright two-part sound hangs briefly, then breath, boots and loose snow come right up to the ear. There's a moment of space before the board gets loud. |

## Riding, start and finish

- [Countdown and start, 1:38–1:50](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=98s). Rounded hollow taps in the waiting area. A sweep clears the space. The three countdown hits are harder and brighter, each a second apart. A dry click and low thump give the start weight.
- [Finish and results, 2:57–3:15](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=177s). A low impact, a long wash and then a lull. The rider's voice, the little rattling ticks, and the much higher reward sound arrive separately. [Another finish, 5:46](https://www.youtube.com/watch?v=_3MmxYMUWfM&t=346s) has a similar short run of bright ticks.
- [Early tricks, 0:18–0:44](https://www.youtube.com/watch?v=W7SqRPrPFig&t=18s). A tiny pluck is easiest to hear in the gaps in board noise. The banner around 0:37 has a high birdlike sweep. Similar chirps recur away from banners, so the entire sound can't safely be attributed to the HUD.
- [Big air, 2:40–3:27](https://www.youtube.com/watch?v=W7SqRPrPFig&t=160s). The pitched sound is audible while he's still airborne. The rhythm becomes clearer through the descent. At the crash the beat disappears, leaving a faint high wash, then small physical sounds. [Another jump, 4:42](https://www.youtube.com/watch?v=W7SqRPrPFig&t=282s) exposes the sound of strings again. The recording doesn't establish a particular trigger or track ID.

## Checks and implications for Snow Trip Simulator

I measured the strongest ringing part of six repeated event-focus sounds near 1.44 kHz. Each stayed within 17 dB of its local peak for roughly 0.32–0.37 seconds. The countdown's main strike near 1.05 kHz lasted about 0.08 seconds by the same measure. These are measurements of one frequency band in the game mix. The quieter tail lasts longer.

I also listened to Snow Trip Simulator's Bloom sequence. Choose, Back and Pick a spot all start with a conspicuous midrange knock and a short chord. The map opens with a coarse brush and goes silent. That makes even small actions feel equally important. Keep focus very light, let the map air continue as the player moves, and reserve a full musical response for a choice or a result. Judge the whole transition including the return of close snow.

Keep the four music choices the player marked — Above the clouds, The first ridge, Day one and Day two.

## Coverage limits

I checked the [playlist](https://www.youtube.com/watch?v=6O4Wwctef0U&list=PLJAsLSB6LErxd3Sw-RzJ_EGhSfa52F-9D) by title. Its first 19 entries match the 2016 score. I couldn't hear the separate album recordings or the four Additional Winter Music pieces. I have no clean identification of title navigation, pause and resume, manual restart, a medal by itself, weather or time selection, or saving a ride. No reference recordings are included in the project.

## What the screens took over (26 December)

Seen in the same recordings: Steep has no map page. The camera leaves the rider without a cut, the live mountain carries the names, the way he came is a dashed line, and choosing a place dives back down.
Snow Trip Simulator does the same (`src/ui/sight.js`, `src/ui/marks.js`). Its sounds (`src/ui/voice.js`) follow the notes above: the small Echo set for moving over things, back and a spot on the mountain, the musical Bloom set
only for a choice, a place, a ride that begins, and one wind that goes on and moves with the view. "The first ridge" plays on the title and softly over the mountain. While riding, "Wind at the Col" and
"Above the clouds" joined the day, "Stars over the Village" the night. Levels were set by measurement and nobody has judged them by ear yet.
