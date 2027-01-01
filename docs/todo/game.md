# The game as a whole: what is left
One line each: what, where, how to see it. What belongs to one part stands in its own file beside this one.

- **The steady 120 FPS are not reached everywhere**: woods, the village and a first person view deep in snow are the slow places. `ALONE=1 bash tools/turn.sh node tools/check/drops.mjs <port> forest,village,eyes`.
- **Never tried on a real iPhone, in Safari or in Firefox.** What a phone needs is only imitated (`tools/check/phone.mjs`).
- **His outline is jagged on Low**, one or two dots beside him. `tools/check/him.mjs` with `?level=low`.
- **At 110 km/h down a steep stretch he dissolves in a coarse grid for some pictures**, inside the cloud of his own snow. `tools/check/flash.mjs <port> <prefix> deep`.
- **Grounds are hard to tell apart by ear alone**: glide on ice, tar and turf are the weakest; the left and the right ski sound alike. `src/sound/ground.js`, `src/sound/contacts.js`, docs/AUDIO.md.
- **The sunny gap in a tree's shadow is not equally bright in every ride** past the same tree. `tools/check/pops.mjs <port> <prefix> forest`.
- **The wingsuit**: hardly any wing in his own view, its wind not judged by ear, never flown with a real pad; the thin lines of the canopy break into dashes when the picture is drawn coarse.
- **Mountains**: Hakuba lacks its two ski jumps, Nozawa Onsen and Shiga Kogen their rivers and bridges; the houses on the Italian side of Zermatt are all 5 m high; only Les 2 Alpes has baked rock walls and loose stones. docs/MOUNTAINS.md.
- `?aa=0` (the scene without its smoothing) no longer starts since `src/between.js` asks the smoothing for its picture; `tools/check/holes.mjs`, `outline.mjs` and `far.mjs` still ask for it and wait in vain.
