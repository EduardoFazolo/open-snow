# Lifts and roofs from the laser

Source: IGN LiDAR HD, classified points (`.copc.laz`), Licence Ouverte / Etalab 2.0, https://geoservices.ign.fr/lidarhd. Flown 31 August to 7 September 2021.
Attribution: "IGN, LiDAR HD". Lines, seats, ride times and capacities: OpenStreetMap contributors (ODbL).

## Rebuild
1. `python3 tools/resort/lidar.py data/baked/resort.json <points folder>` fetches only strips along the lifts (about 630 MB kept). The server
   allows about one request a second; the tool joins requests and waits its turn. Needs `laspy[lazrs] numpy requests`.
   The numbering of lifts comes from the map file, so use a `resort.json` whose inner points are still the map's (any version before this one).
2. `python3 tools/resort/pylons.py <that resort.json> <points folder> mountains/les-2-alpes/survey/pylons.json table.md views` finds pylons, rope heights, sag and spacing, and draws a side view
   of every lift to check by eye. Takes about 15 s.
3. `bake_terrain`, `bake_resort`, `bake_roads`, `bake_lanes`, `finish` as before. The bake reads `pylons.json` only; the points are not needed.

Each lift in `resort.json` may now carry `heads` (true x, altitude, z of the rope at every support), `sag` (dip of each span in metres), `half` (half the distance between the
ropes), `flow` (people an hour) and `minutes` (ride time). `pts` holds the feet. Lifts without `heads` are guessed from the map line, as before.

## What was wrong
The map knew nearly every pylon, but not one height. Error of the drawn rope at the pylons, against the wheels in the laser:

| Lift | Pylons on the map | Measured | Missing on the map | Foot moved 3 to 10 m | Usual move | Rope height at the pylons, error before | worst before | after | Between the ropes |
|---|---|---|---|---|---|---|---|---|---|
| Signal | 14 | 14 | 0 | 0 | 0.9 m | 2.2 m | -5.9 m | 0.06 m | 3.2 m |
| Bellecombe | 14 | 13 | 0 | 0 | 0.9 m | 1.7 m | +5.3 m | 0.08 m | 4.4 m |
| Thuit Crêtes | 9 | 8 | 0 | 0 | 1.2 m | 1.1 m | +5.3 m | 0.19 m | 4.2 m |
| Petite Aiguille | 11 | 11 | 0 | 0 | 0.5 m | 3.5 m | -4.6 m | 0.14 m | 3.2 m |
| Fée | 22 | 22 | 0 | 0 | 0.9 m | 3.2 m | -7.8 m | 0.07 m | 3.8 m |
| Super Diable | 17 | 16 | 0 | 1 | 0.4 m | 3.6 m | -8.2 m | 0.11 m | 4.0 m |
| Village 1800 | 15 | 13 | 1 | 0 | 0.8 m | 4.0 m | -8.8 m | 0.07 m | 3.6 m |
| Diable | 18 | 18 | 0 | 1 | 1.0 m | 1.8 m | +7.3 m | 0.18 m | 4.4 m |
| Côte | 9 | 8 | 0 | 1 | 1.0 m | 1.8 m | -7.7 m | 0.06 m | 3.8 m |
| Mont-de-Lans | 12 | 9 | 0 | 0 | 1.3 m | 2.7 m | +3.8 m | 0.10 m | 2.6 m |
| Venosc | 15 | 15 | 3 | 2 | 1.5 m | 3.8 m | +40.1 m | 0.16 m | 3.4 m |
| Alpette | 3 | 2 | 0 | 0 | 0.7 m | 0.6 m | +0.6 m | 0.05 m | 3.4 m |
| Signal | 10 | 9 | 0 | 0 | 0.6 m | 1.9 m | +5.3 m | 0.13 m | 4.4 m |
| Sautet | 6 | 6 | 0 | 0 | 0.8 m | 1.6 m | -3.4 m | 0.10 m | 5.0 m |
| Pierre Grosse | 15 | 14 | 0 | 9 | 3.6 m | 3.4 m | -15.7 m | 0.06 m | 2.6 m |
| Crêtes | 15 | 15 | 0 | 13 | 6.9 m | 2.8 m | +6.1 m | 0.10 m | 7.2 m |
| Toura | 10 | 11 | 2 | 0 | 1.5 m | 4.7 m | -8.6 m | 0.10 m | 6.8 m |

"After" compares with the same wheels the heads were taken from, so it only proves that nothing was lost on the way. The +40 m on Venosc was the old workaround that raised
masts until the rope cleared the slope.

The independent check: the rope itself is seen on the Crêtes chair, 298 points along it lie 0.15 m from the drawn rope (typical), 0.6 m for the worst tenth.

Drag lifts keep the poles of the map; their heights are measured:

| Lift | Kind | Poles on the map | Measured | Height before | Height measured |
|---|---|---|---|---|---|
| Puy Salié 1 | t-bar | 14 | 13 | 6 | 7.6 to 10.3 |
| Lauze | t-bar | 8 | 7 | 6 | 8.1 to 8.9 |
| Trifides | platter | 1 | 1 | 6 | 10.6 to 10.6 |
| Puy Salié 2 | t-bar | 14 | 13 | 6 | 7.6 to 11.2 |
| Lutins | platter | 7 | 5 | 6 | 6.0 to 11.4 |
| Côte Brune | drag_lift | 7 | 6 | 6 | 7.2 to 8.8 |
| Plateau d'Emparis | platter | 15 | 13 | 6 | 7.0 to 11.7 |
| Champamé | drag_lift | 5 | 5 | 6 | 7.3 to 10.9 |
| Balmettes | platter | 9 | 8 | 6 | 6.8 to 8.6 |
| Plagnes | platter | 8 | 7 | 6 | 7.4 to 10.1 |

Trifides and Plateau d'Emparis have too few poles on the map for the rope to clear the snow, so the game still spaces those itself.

Kept as on the map, with masts of the usual measured height, because the laser cannot judge them:

| Lift | Why |
|---|---|
| Vallée Blanche | another lift or none in the laser |
| Glaciers de La Meije I | huge towers and spans, not for this method |
| Glaciers de La Meije II | huge towers and spans, not for this method |
| Girose | poles not seen |
| Dôme Nord | poles not seen |
| Muretouse | poles not seen |
| Mickeys | poles not seen |
| Super Venosc | another lift or none in the laser |
| Grand Viking | poles not seen |
| Envers | poles not seen |
| Belle Étoile | another lift or none in the laser |
| Jandri I | another lift or none in the laser |
| Dôme Sud | nothing there in the laser |
| Gentianes | poles not seen |
| Orée des pistes | poles not seen |
| Jandri II | another lift or none in the laser |
| Séa | poles not seen |

## Roofs
`tools/bake_resort.py` takes roof altitudes from the LiDAR HD rasters (ground + height) inside each footprint instead of the map's `hauteur`. The map was off by more than 3 m on
1,344 of 4,135 roof parts. Footprints over 300 m2 are cut where the roof really steps by more than 2.2 m. What was built after 2021 keeps the map's height, or 5 m if it has none.

## Two faults found on the way
- `tools/snow.py` averaged heights inside a 2 m cell as if all were taken at its centre: a comb of up to 40 cm on every steep bank beside a run, and random snow depth on cliffs.
- Shadows: three.js cuts material colours off at zero, so depths on the far side of the camera from the sun were lost. See `LIFT` in `src/terrain-view.js`.

## Stations, chairs and big towers
- Which lifts have detachable grips is read from their speed: over 3.2 m/s (length over ride time), or 6 and more seats, or a gondola. Their stations are open: a hull that ends one
  metre under the rope on posts in the middle. Where the survey knows a building round the wheel, that building is the station and no second roof or wheel is drawn.
- Chairs brake to 1 m/s in such stations and run round the back on a level rail (`timetable`, `round` in `src/resort.js`). Braking (1.2 m/s2) and the 5 m of rail are estimates; at the
  top of the Crêtes chair the result leaves the chairs about as far apart as in the film.
- The seat hangs 3.6 m under the rope, the eyes of somebody sitting 2.7 m, the board 4.25 m, judged from the film against the width of the chair (4.1 m for eight seats).
- Crêtes top station: outline from the aerial photo, rope height from the laser, posts, ramp and signs from film r9 at 330 to 349 s. The ramp is ground (`ramp` in `tools/finish.py`).
- Gondolas with 20 seats and more run on two carrying ropes and one hauling rope a side over lattice towers (`src/resort/towers.js`). Only one tower is measured: Jandri I at -4215.5, 117.75
  (feet from the aerial photo, head 51 m up from the film; its shadow at 660 s falls within 5 m of the film's). The other towers get 34 m or what the slope asks for: a guess.
- Ropes thinner than a pixel are drawn one pixel wide, dark, and with a steady share of that pixel (about half up to 220 m, a seventh at 1300 m). Making them fainter by their true
  thickness lost them, and a blind test saw chairs floating. Far chairs keep at least 0.6 of their thin bars up to 300 m.
- Gratings and thin rails on the pylons throw no shadow (`airy` in `src/resort/lifts.js`): as solid shadows they drew separate dark fingers across the slope. Slats and nets are drawn by how much of a pixel they cover.
- `mountains/les-2-alpes/built/plaza.js` holds what stands in the middle of film r9 and is built by hand: the restaurant with its sun deck, the gondola hall and garage behind it, the terminal, the lower
  station of Thuit Crêtes, the white station behind the restaurant and three huts. Sizes come from the film (829 to 945 s) and the survey. The survey's own shells there are listed under
  `gone` in `mountains/les-2-alpes/survey/looks.json` and sink into the ground at load; they are not deleted, because other lists count on their order. The slanted roof comes from the laser (`great`).
- Six ropes of the big gondola lie side by side: each takes 0.4 of a single rope's darkness (`bundle` in `src/resort.js`), or they add up to a dark band.
- Far chairs and cabins (over 150 m, the big gondola over 420 m) are a few bars, each kept a pixel thick and faded by its true thickness (`bars` in `src/resort/lifts.js`). In the
  shadow picture they keep their true size: there the camera is the sun, and thickening by distance once threw stripes tens of metres long.
- Roof terraces with railings come from `rail` in `mountains/les-2-alpes/survey/looks.json`.

## The rider's own chair
- `src/resort/seat.js` draws the chair somebody sits in: side tubes, arms, back rest, safety bar with clamps and foot rests, measured in film r9 at 125 to 342 s. It replaces the
  ordinary chair that would hang there. The bar comes down three seconds after sitting and goes up before the station; a film can say when (`bar`).
- `resort.bar` is null, or `{ left, right, axis, up }`: two points in the world for the hands, the direction of the tube, and 0 (on the lap) to 1 (folded away over the head).
- Everybody rides the strand that climbs. On Crêtes and Belle Étoile that is the left rope (`climbsLeft` in `src/resort/rope.js`, seen in the films); the other lifts climb on the right, which is a guess.
- `src/resort/swing.js` lays the shadow of every near chair and cabin on the snow and moves it along. The wide shadow picture is redrawn too seldom for that, so carriers are left out there.

## A lift as it ran on a certain day
`resort.clock({ name: { speed, every, up, down, stops, bar, leave } })` and `resort.show(seconds)`; a ride carries this as `ride.lifts`. Crêtes in film r9:
- 4.194 m/s and one chair every 10.43 s, from fourteen pylons passed on the way up (one straight line, none more than 1.1 m off, odd and even pylons agree to 0.001 m/s) and 34 chairs
  seen between 35 and 793 s (about 2 m off on average, 7 m for the worst, at 640 s).
- The lift stood still from about 806 s on, at least until 868 s. When it started again is not known; the ride takes 1056 s.
- Open station at the top: chairs brake over about 13 m to 0.75 m/s, 9 m past the wheel, and turn at 13 m (`OPEN` in `src/resort.js`), from the size of the chair ahead at 339 to 346 s.
- Work platforms hang on the inside of the wheels. On the outside, where they were, the arms of the chairs would hit them.

## Halls of the gondolas and cable cars
Every end of a gondola or cable car that is a surveyed house is open, with a room inside: 17 halls, one method (`src/resort/halls.js`, numbers only; `src/resort/hallwork.js` draws it). `node tools/check/halls_plan.mjs`
prints how each one fits, without a browser; `tools/check/halls.mjs` takes the pictures; `?halls=0` shows the closed stations from before.
- **Method.** The house is found round the end of the rope in the survey's shells. In its outline the room is the widest strip along the rope that holds the wheel, both strands and the cabins with air beside them. The opening is as
  wide and high as the cabins need, never wider than the wall. Floor: where the cabin's own floor stands at the platform, not under the snow. A rope end the laser never saw hangs as low as the snow allows (higher when it must pass over a
  house in front: Jandri II below). The wheel moves along the rope, never more than the room needs. A low neighbour under the rope gets a passage cut through it. Outside, walls and roof keep the survey's shape and size.
- **Order at load** (`src/main.js`): `plan`, `digOut` (the ground under a room is lowered, before it is packed for the graphics chip), `moveIn` (the ends of the rope), then the resort. `ground.floors` lifts whoever stands or rides there on to the floor.
  In `resort.boxes` the solid block of the house is replaced by its walls, sills and barriers.
- **Cabins** brake in the room, creep round the wheel with the speed of the detachable grip lifts, and speed up again. Their distance never falls under their length (`tests/halls.test.js`). A cable car has two cabins that go up and down their own strand and stand 60 s in the station.
- **He** gets in beside the wheel and gets out on to the platform, on foot, looking the way out. Where no way out fits (Vallée Blanche below, La Meije II above, Super Venosc below) he gets in and out before the house, as everywhere until now.
- **Light** is worked out once per corner: daylight from the opening, falling with distance, and lamps that count for more after dusk. One draw call for all halls, not drawn beyond 900 m, no texture, no shadow of its own.
- **No hall:** Super Venosc above (the surveyed house is 5.7 m wide, two cabins need 5.9; its roof is also only 3.8 m up), Belle Étoile above (built by hand, stands free), Diable above (open station).
- **Known** (published): Jandri I and II are the two sections of the Jandri 3S, built by Poma, cabins by Sigma, stations by Sacmi; 1650 to 3200 m in 17 minutes, 1800 people an hour at first. Super Venosc: Poma, ten seats, 2021, 1168 m long.
  Venosc: Poma, six seats, 1994.
- **Guessed:** everything inside. No picture of the inside of these stations could be found that one may study: the size of the wheel, the orange rail, beams, lamps, colours, barriers, doors, which wall the door is in, the speed at the platform and the minute the cable car waits.
  Pictures or a film from inside one of them would settle most of it.

## Seen in the films
- `src/resort/terminal.js` is the one station roof of lifts with detachable grips (section from the laser at Crêtes, ends and ceiling from film r9 at 337 to 343 s). The hand-built stations
  of Crêtes and every everyday open station use it, stretched to the lift's own width.
- Diable, Vallée Blanche and Belle Étoile carry cabins and chairs on one rope: every fifth is a black cabin, chairs with red cushions between them (counted at 1016 to 1040 s in r9 on Belle
  Étoile only; the other two are taken to be the same). Which side of a cabin carries "BELLE ÉTOILE" is a guess.
- Belle Étoile was built after the laser flew. Its two upper pylons are 21.8 and 24 m tall, not the usual 14 (`tall` in `src/resort/towers.js`). With that, 27 of 28 cars read from the film
  between 1020 and 1040 s fall within 13 pixels (1280 wide), before it was 20 to 120. The lower pylons are still guessed. That day it ran at 4.0 m/s, a car every 10.6 s.
