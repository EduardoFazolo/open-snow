# The skier: what is left

One line each: what, where, how to see it. `clip` is `bash tools/turn.sh node tools/feel/clip.mjs <port> <ride> <out.mp4>` with `WEAR=skis`, `sheet` is `node tools/rider/skisheet.mjs <scene> <view> <out.png>` (no browser).

- **A strip of his own sleeve at the left edge, just after he leaves the snow in a turn.** About a twentieth of the picture wide, gone 0.3 s later; it was about three times as large. The lens makes way in `#unseen` (`src/play.js`) by where the shoulder's bone is, the real cloth stands out further. `clip first` with `STILLS=4.4,4.5,4.6`; the sheets, with stiff clothes, do not show it.
- **Riding straight he sees only the grips, no shaft.** His hands are low and the poles point back under his arms (`Poles` in `src/motion/ski.js`). `sheet straight eyes`.
- **Ski tips are rarely in his picture while he skates or pushes with the poles.** `#unseen` in `src/play.js`, `lens` in `src/motion/ski.js`. `sheet skate eyes`, `sheet pole eyes`.
- **The click of the bindings comes about 1.2 s too early.** The sound follows `play.gear` (`src/sound.js`); the moment itself is told by `figure.onClick(place, opens)` (`src/figure.js`), nobody listens yet. Step out of the skis and back in, with sound.
- **`public/programs.bin` is older than the skier** (49 bones in place of 39): costs time at a first start, nothing else. `tools/programs.mjs <port> look` says how many still fit, without `look` it writes them anew.
- **In every real fall both skis come off, and then glide to their place by rule** instead of sliding and tumbling by themselves. `src/motion/bindings.js`, `src/figure.js`. `sheet crash side`.
- **Bindings and buckles look blocky from very close.** Tables in `src/motion/skigear.js`. `sheet off close`.
- **Standing at ease he hardly moves**, and facing straight up or down a slope of 30 degrees he leans a little. `src/motion/ski.js`. `sheet stand side`, with `deg: 30, heading: 0` put into that scene.
- **Not measured: skis with pictures in between** (`src/between.js`), whether fast ski and pole tips stay whole there.
