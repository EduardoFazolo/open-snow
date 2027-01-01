# Snow Trip Simulator

**An Open Source snow resort experience**

Where people can contribute with their experiences and learn the resorts before going to it.

![A carve above Les 2 Alpes](docs/pictures/carve.jpg)

Real ski resorts at their real size: every slope, run, lift, house and tree stands where the national laser survey and OpenStreetMap say it stands. Snowboard, ski, walk around and shape snow, or fly a wingsuit in the browser. There is no score and no timer.

**Try it: [snowtripsimulator.org](https://snowtripsimulator.org).** Twelve resorts are ready now — **Les 2 Alpes**, **Zermatt**, **Chamonix**, **Val d'Isère & Tignes**, **Les 3 Vallées**, **Verbier**, **Vail**, **Jackson Hole**, **Niseko**, **Hakuba**, **Nozawa Onsen**, and **Shiga Kogen** — each with a fast 3D map that opens on any phone or computer in a second, and a full rideable mountain. The game needs a current Chrome or Edge on a computer with a real graphics chip, and loads some 280 MB the first time.

Every mountain is one folder of data. [How to make a new one](docs/MOUNTAINS.md).

|  |  |
|---|---|
| ![Skiing in Zermatt](docs/pictures/skis.jpg) | ![Wingsuit flight above Zermatt](docs/pictures/wingsuit.jpg) |
| ![Thrown snow](docs/pictures/powder.jpg) | ![The village at dusk](docs/pictures/village.jpg) |
| ![3D resort maps and mountain picker](docs/pictures/map.jpg) | ![Snow Trip Simulator title screen](docs/pictures/title.jpg) |

## Play it from your own copy

You need [Node.js](https://nodejs.org) 22.15 or newer, a current Chrome or Edge (the game draws with WebGPU), a computer with a real graphics chip, and about 4 GB of free disk.

```sh
git clone --filter=blob:none https://github.com/EduardoFazolo/snow-trip-simulator.git
cd snow-trip-simulator
npm install
npm run dev
```

Then open <http://localhost:5173>.

The first `npm run dev` fetches the mountain itself (1 GB, once, no login). If the line breaks, run it again: it goes on where it stopped. Every other mountain is fetched when you first go there.

It was made on a MacBook Pro with an M3 Pro, where the full picture runs at about 70 FPS. A GTX 1070 runs it too. On first start the game measures your computer and picks a level; **Settings, Graphics** has lighter ones.

## Keys

| Board & skis | |
|---|---|
| A D | carve / turn |
| W, S | tuck and let it run (skate on the flat on skis), brake (snowplough when slow on skis) |
| arrows | slide the board or skis by hand, shifty / turn in the air |
| Space | jump, grab in the air |
| V | through the rider's own eyes |
| R, Tab | back a little way, back to where this run began |
| X | step on/off; hold to open the wheel (on foot, board, skis, wingsuit) |
| F | take the lift, get off |

| Wingsuit | |
|---|---|
| Shift + W, Space | run over a steep edge or leap to fly |
| W, S | dive, pull up |
| A D | turn |
| ← → | roll aside |
| Shift | slow down |
| Space | open parachute (`A D` steer, `W` descend faster, `S` flare to land) |
| V, Tab | through the flyer's eyes, back to the edge |

| On foot | |
|---|---|
| W A S D, Shift | walk, run |
| G | kneel down and shape the snow with the mouse |
| B, T | a ball of snow, then a stone, twig or carrot to put on it |

| Everywhere | |
|---|---|
| M | the mountain from above: click anywhere to drop in, or switch mountains |
| Q E, C | the hour, the weather |
| N, H, Esc | sound, hide everything written, pause |

Controllers work too, and every key can be changed in **Settings, Controls**.

## To do

Currently, this repo is closer to SnowSlop than a Snow Trip Simulator, there's a lot here to get done:

- [ ] Much smarter default graphics selection and more options of lowering graphics (like using non realistic but still pretty snow in slower machines)
- [x] Separate map only VS "game mode" (map only should be extremely fast and easy so anyone going to a ski resort and just needing a map can use it instead of having to load a full game they won't play)
- [x] The website and host it online without going bankrupt
- [ ] Aim for steady 60fps on mobile
- [ ] Faster loading
- [ ] Resort Creation Pipeline
- [x] Volumetric Clouds
- [x] ADD SKIS
- [x] Wingsuit
- [ ] Add some other sports (skydive, paragliding, etc)
- [ ] MMO mode / private mode and all that comes with it: invite links, layered lobbies, and so on. I think we can aim for hundreds of simultaneous players in the same mountain? Who knows.
- [x] VR mode, in the same game: connect a headset to your computer and press **Enter VR** (only tried with a simulated headset so far)
- [ ] Optional camera body track?

My goal is to have a full lightweight (somehow) simulation of what it is to be in a ski resort, feeling less gamey and more realistic and the feeling of being in the snow, as well as helping people never get lost at resorts again. Feel free to fork and copy and yank whatever the hell you want, or to contribute if you'd like to help this improve!

## Contribute

- **You know the place.** Something is wrong or missing: a run, a shop, a lift, the way light falls at four in the afternoon? [Open an issue](https://github.com/EduardoFazolo/snow-trip-simulator/issues) and say where (the map shows heights and names).
- **You write code.** [docs/HOW.md](docs/HOW.md) says how each part works, [AGENTS.md](AGENTS.md) how it is worked on, what it should look like, and which traps have been stepped into already. `npm test` runs the tests; the checks in `tools/check/` open the real game.
- **You want another resort.** Everything is made by rule from open data (heights, laser points, aerial photos, the road and piste map), and no code knows a place by name where a rule will do. [docs/MOUNTAINS.md](docs/MOUNTAINS.md) walks through the pipeline (`tools/mountain/make.mjs` already supports France, Switzerland, Italy, the US and Japan — adding more countries' surveys and refining resorts is always welcome).

If you use a coding agent, it will find `AGENTS.md` by itself.

## Credits

**Special thanks** to [dxu](https://github.com/dxu/wobble-fx) ([@wobsobby](https://x.com/wobsobby)): the snow you ride on is a port of their wobble-fx. If you like it, [sponsor them](https://github.com/sponsors/dxu). And to [three.js](https://threejs.org), which draws all of it.

The mountains are built on open data from IGN, swisstopo, USGS, GSI, the OpenStreetMap contributors, OpenSkiMap, BRGM, GLIMS and more; the look of the snow is a port of [wobble-fx](https://github.com/dxu/wobble-fx). Everything and everybody is named in [CREDITS.md](CREDITS.md).

## License

The code is [MIT](LICENSE). Map data, pictures and other people's work keep their own terms, listed in [CREDITS.md](CREDITS.md).
