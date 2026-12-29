# The village as it really is

What a walk along the **Rue des Vikings** shows on an evening in early December, a quarter of an hour past sunset (some 330 m, lens at chest height: from the shops to the small roundabout, then onto the avenue), in words and numbers.
This is the measure for everything in the village. Where the game shows something else, the game is wrong.

## Light, a quarter past sunset
- The sky is deep, clear blue, almost one colour from the ridge upwards (about 20 45 110 of 255), not black, not grey. The slopes over the houses are pale blue snow with black forest.
- Two kinds of lamps on the same green posts (RAL 6018 to 6029, clean, slim): high up (about 8 m) an arm with a warm orange lamp, every 25 to 30 m, that makes snow salmon pink to amber and asphalt brown; lower (3.5 m) a pair of
  white glass globes, slightly green, soft, on curved arms. Banners hang from some posts.
- Shop windows are the brightest thing in the street, white to pale violet, and throw a carpet of light over pavement and road. Restaurants glow red and orange, with chains of bulbs along the eaves.
- High on the slope some thirty chalets lie as small orange groups. That is half the beauty of the picture: far, small, warm lights in blue.
- Measured in the finished picture, 0 to 255 (`tools/check/nightlook.py` holds the whole table and measures the game's own pictures against it): snow under an orange lamp 250 208 144, 5 m from it 174 137 110, 12 m
  118 100 102, out of reach of every lamp 35 46 60; high sky 12 53 110, at the ridge 16 59 116; far snowy slope 15 51 107. So: warm pools, dark between them, and the ground beyond the lamps darker than the sky.
- Christmas: a white-blue star of light on every second lamp, firs wound with chains of cold white-blue bulbs, one large fir full of them on the roundabout.

## Ground
- The banks beside it are low and narrow (ankle to knee high, half a metre to a metre and a half across), trodden all over, with a torn edge; big heaps only where roads meet.
- The road is **bare, wet, black asphalt**, 7 to 8 m wide, with fresh white marks: broken middle and edge lines, zebra crossings, parking bays, "give way". Every lamp stands in it as a long soft streak: orange, green, white, red from the brake lights.
- The snow lies beside it: a ploughed bank 0.3 to 0.8 m high and 1 to 1.5 m wide between road and pavement, lumpy, frozen again, grey only at the foot; large heaps at crossings and in parking places; between them thin trodden ice that breaks off in flakes and islands.
- The pavement is 2.5 to 3 m wide: brown asphalt along the bays (from Sport 2000 to Intersport), after the roundabout light grey-beige stone setts (about 20 x 10 cm, in rows), cleared, damp, with rests of ice in the joints and along the edge.
- On a snowy day all this is white; it is cleared again within hours. So the state of the streets belongs to the day: wet and black, frozen patches, or freshly snowed.

- On the tall posts of this street hangs a pair of white globes too, half way up; every post stands in a square block of concrete that looks a foot out of the snow.

## Streets read from the air, every village by one command
The road map knows a street only as a thin line with one width. How it really lies there comes from three open sources: the road map, the national aerial photo (20 cm a point) and OpenStreetMap.
1. `python3 tools/fetch_data.py <raw> vector`, once for a new area.
2. `uv run --no-project --with numpy --with scipy --with pillow python tools/resort/readstreets.py <raw> --air <folder outside the repo> --jobs 6` reads all streets of all villages in the area of `data/baked/terrain.json` and writes `mountains/les-2-alpes/survey/streets.json`.
   350 streets, 76 km: some 1.5 minutes, the first time some 9 more to fetch the photo square by square. `--look <folder>` draws every street with what was read, `--only <name>` takes one street.
3. `ways.mjs <raw>`, `drive.mjs <raw>`, `things.mjs`, strictly in this order (a minute together). `ways.mjs` changes `mountains/les-2-alpes/town/street.f32` in place: take the one from git first (`git checkout mountains/les-2-alpes/town/street.f32`).
Per street: lanes, asphalt beside them (`yards`), parking rows, zebra crossings, paths, bare or white in winter. Where the photo is unclear nothing is written and the general rule stays. No place is named in the code. Tests: `tests/readstreets.test.js`, `tests/ways.test.js`.
`mountains/les-2-alpes/survey/byeye.mjs` holds the Rue des Vikings, read by hand (`strip.py` rolls a street out as a picture): in use there, and the measure for the reader.
How good it is, held against that entry: 3 of 4 crossings found, none false; lane edges within 0.5 m on 62 % of the length; 36 % of the metres of bays; one path of four, in part. By eye on five other streets: crossings 28 of 38 right, none false; bays along the street 627 of some 1930 m right, 5 m wrong. On all other streets two of 69 crossings looked wrong.
Known gaps: bays along the street are written only where at least four cars stand in a row (in practice the Avenue de la Muzelle), a wrong one being worse than none; the most worn crossings; shadows of walls. A read width never changes by more than 0.5 m in 10 m, but the game draws widths in steps of 1 m (`drawn` in `measured.mjs`), so a step remains there.
On small streets without a pavement the cars keep to the map's line and width (`drive.mjs`), because people walk at that edge.

In the game the banks are drawn in three steps: from near (`CLOSE` in `src/resort/banks.js`, 13 m) with clods and a blunt edge that crumbles away grain by grain (`maskNode`: a pointed edge looked like torn paper), then coarser, then as one low form.
Where snow ends at tar or stone its edge is broken in crumbs of 2 to 6 cm (`chip` in `src/snow/street.js`), worked out where the ground's maps are painted: nothing a picture.

## Things along the way
- (In the game: peeled pine with checks and knots, each cap of snow its own, the rope wound of three strands, `src/resort/avenue.js`.)
- Round wooden posts, 0.9 m high, 15 cm thick, every 2 to 2.5 m along the road, a thick pale rope hung between them, their feet in the snow bank.
- Boulders of 0.6 to 1.5 m in rows as edges, grey-brown; low walls of flat dry stone with a cushion of snow; barriers of peeled wood with crossed struts; benches of split logs.
- Large wooden boxes for rubbish, 2 m high; round slatted baskets 1.5 m wide; brown slatted litter bins; a red hydrant; a parking meter; direction signs in white stacks on one pole; "give way" and "no parking" signs.
- Terraces of restaurants: wooden walls 1.1 m high, closed parasols, menus, a hanging sign with a light behind it.
- Trees between road and houses: tall firs and pines, dark, their lower branches lit from below by the lamps; bare birches.

## Houses
- Blocks of six to eight storeys from the seventies in pale concrete, with stacked, slanting balconies, dark at night but for one window in ten; under them one wide, lit row of shops with a flat, snowy roof that juts out.
- Large chalets like hotels: one wide, low gable (about 20 degrees) over four to five storeys, brown timber, long balconies, stone or plaster below, the name in plain letters on the wood.
- Small chalets between them, steep roofs, lit eaves. Wooden sheds and stalls right at the pavement.

## Life
- Cars: small vans, estates, an off-roader with a box on its roof; about one in fifteen seconds passes slowly (25 to 30 km/h) with its lights on; parked ones stand close, half on the snow, with snow on roof and bonnet. A shuttle bus.
- Few people at that hour, in twos, with hats, hands in pockets; they talk, stop at windows, wait at the crossing.
