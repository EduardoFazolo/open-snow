# Snow Trip Simulator on the web

https://snowtripsimulator.org is this repository and nothing else: only files, no server of ours, no database, no login. It lies with Cloudflare as a Worker without a program ("static assets"), where files cost nothing, however many people come.

## Putting it online
```sh
node tools/data.mjs get all && node tools/data.mjs pack all     # every mountain's maps, once
node tools/publish.mjs https://snowtripsimulator.org online             # half a minute: builds the folder online/ (git leaves it alone)
cd online && npx wrangler deploy                                # sends what has changed; the first time all of it, some ten minutes
node tools/check/online.mjs https://snowtripsimulator.org files         # is every map there, whole
bash tools/turn.sh node tools/check/online.mjs https://snowtripsimulator.org look shots/online [mountain]   # front page, map and game in a fresh browser
```
The project was called Open Snow for its first days. Its old address shows one page with two ways on: to OpenSnow, whose name that is, and here, to the same map or mountain; a map on somebody else's page goes on working by itself. What a browser had kept there (settings, runs) stays there; the names the game keeps things under (`open-snow-...`) are still the old ones, so that nobody loses anything on their own computer.

A copy of your own: any other address in place of ours. With `https://<name>.<account>.workers.dev` it needs no domain.

## What is different there
- **Addresses.** `/` is the front page, `/map?m=<id>` the map, `/play?mountain=<id>` the game. In this folder they are `/home.html`, `/map.html` and `/`. Code never writes one down, it takes them from `site/address.js`.
- **Only packed maps.** The raw ones are not there, so `src/packed/packed.js` never asks for them (`alone` in its index).
- **No file above 25 MB, no more than 20 000 files, and no pieces of a file:** the server always sends a whole one. So large packed maps are cut (`cuts`), and the rock walls, 2 GB of which the game reads only the first 139 KB of every square, lie there as some hundred small files (`strewn` in `src/load.js`): neighbours together (`lots`), and every square packed by itself, so that only what is asked for is unpacked. Whole files once took 300 MB in the moment he set out. `tools/publish.mjs` stops when one of the two limits is broken. The 900 to 1800 squares of a mountain's fast map lie together in 285 files (`tools/map/join.mjs`, `MOST`; docs/MAP.md), so a mountain takes some 300 files and a few dozen more mountains fit.
- **Films of the front page** are fetched whole before they play: Safari plays from a server only if that can send pieces.
- **What may be kept for ever** (`_headers`): the code and the pieces of the fast map, whose address changes with them, and the walls. Everything else is asked for again each time and answered with "still the same".

## Who cannot play
The game needs WebGPU. Without it, or when a start breaks off, or when a phone ran out of memory and threw the page away, `stop()` in `src/opening/opening.js` shows a picture of the mountain, says why, and leads to the map, which runs everywhere. Not one byte of the large maps is loaded then.
