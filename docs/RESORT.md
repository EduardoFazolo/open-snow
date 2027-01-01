# Resort rendering

## Sources and wiring

The lift machinery, trees, architectural details, curtains, lamps, street props, signs and shader patterns are procedural. The five scanned surfaces below are the photographic assets added to the village. An earlier pass used the [Les 2 Alpes tourist office winter view](https://www.les2alpes.com/winter/offers/electric-vehicle-charging-point-in-rue-des-vikings-les-deux-alpes-en-winter-5284501/) for visual comparison.

Building shells, canopy positions, the height field, roads and the simplified Avenue de la Muzelle centreline come from the project's existing IGN data. Lift alignments come from the project's OpenStreetMap bake; pylons, rope heights, sag and roof heights from IGN LiDAR HD, see [LIFTS.md](LIFTS.md). Furniture locations, shop occupancy, machinery, species and architectural finishes are artistic estimates.

The existing Resort constructor and update, ride, collision and shadow interfaces are unchanged. It reads the ten-float building vertices, indices, collision rectangles, lidar crowns, spatial offsets and resort JSON. Supply fresh vertex buffers per constructor because the detail pass edits them in place. Lamps use raw.lamps when supplied or /data/baked/lamps.f32 otherwise. The new street instances load from /resort/street.f32 through Vite's public directory. No main.js edits are needed.

Regenerate mountains/les-2-alpes/town/street.f32 with `node tools/resort/streets.mjs` from the project root after rebaking roads or buildings. Each record has nine little-endian floats for model ID, world x/y/z, cosine, sine and three scales. The generator samples roads_4m.rg8 at lamp positions to find kerbs, rejects steep or obstructed parking sites and casts rays out from wall bays to select paths to the road. Furniture is decorative and has no extra collision shapes.

## Surfaces

What everything built is made of: eight layers in two pictures (`src/resort/stuff.js`, `public/resort/stuff/`), written by `tools/resort/stuff.py`; how they are used and lit is in [HOUSES.md](HOUSES.md), "What they are made of". Five come from scans; each Poly Haven asset page identifies its files as [CC0 1.0 Universal](https://polyhaven.com/license). The widths are the physical ones from the Poly Haven catalogue, except the wood of single pieces.

| Source | Author | Licence | Width | Layer and use |
|---|---|---|---|---|
| [Wooden Planks](https://polyhaven.com/a/wooden_planks) | Charlotte Baglioni, Dario Barresi | CC0 1.0 | 2 m | boards: cladding, broad wooden faces |
| [White Stucco 02](https://polyhaven.com/a/white_stucco_02) | Dimitrios Savva | CC0 1.0 | 1.8 m | plaster: render |
| [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008) | Charlotte Baglioni, Dario Barresi | CC0 1.0 | 2.71 m | concrete: bands, stair cores, foundations of lifts |
| [Rustic Stone Wall](https://polyhaven.com/a/rustic_stone_wall) | Dimitrios Savva | CC0 1.0 | 1.52 m | stone: the foot of a house |
| [Rough Wood](https://polyhaven.com/a/rough_wood) | Rob Tuytel | CC0 1.0 | 1 m (0.5 in the catalogue) | timber: beams, posts, rails, benches |

Paint, zinc and rubber are made by rule in the same script.

Save the 1k JPG files as `<asset_id>_diff.jpg`, `_nor_gl.jpg` and `_arm.jpg` and run `python tools/resort/stuff.py <folder> [sheet.png]` with Pillow and NumPy (half a minute). `<name>.webp` (1024): slope right and up, light against its mean, how rough. `<name>_hue.webp` (512): hue against the mean, how open a dimple is, how high. Eight layers of RGBA8 with their smaller sizes take 53 MiB on the chip (26.7 before, for five pictures that had neither hue nor roughness). No survey rebake is needed.

## Village light on terrain

Run `node tools/resort/spill.mjs` after changing the building or lamp bake or the window layout. The original procedural light map in `mountains/les-2-alpes/town/spill.rg8` contains 1024 × 2048 pairs of bytes: the warm light of rooms, restaurants and lamps, and the white light of the shops along the avenue (`src/resort/shops.js`). Each texel covers 1.5 metres, starting at world x −6656, z −2048 and increasing towards positive x and z. The outer border is black. The bake uses the three lowest floors, the same occupancy function as the façades and a narrow pool under each surveyed lamp. It approximates indirect light without testing occlusion.

The existing terrain constructor already calls villageSpill() and adds its result to the terrain light using the dusk multiplier. The RG8 texture uses linear filtering. The bake feathers the rear and outside boundaries of each pool. Wall offsets and building occupancy thresholds must agree in architecture.js, facade.js and the spill bake.

## Rendering

- The overhead rig uses both sides of each surveyed alignment, the measured heads and sag (interpolated supports only on lifts the laser did not see), and semicircular returns around permanent wheels. Carriers and the rider use the same sampled strands. The minimum rope radius is 24 mm or 0.00036 times distance, with up to 52% extra coverage on end-on views. A camera-facing strip avoids the intermittent subpixel gaps visible on Lauze. The 11 funicular and carpet ways retain ground travel without overhead geometry.
- Trees live in src/resort/forest.js. Five spruce models run from green to frosted, chosen by altitude. At start-up each model is drawn from 16 sides and 3 heights into one picture sheet that stores brightness and surface direction, so distant trees answer to the same sun as close ones. A compute pass looks at all 477,000 trees every frame, keeps those in view and writes the draw counts. Between roughly 44 and 74 m (nearer in thick forest) the model dissolves into its picture pixel by pixel, at a slightly different distance for every tree. Shadows use the pictures only, in two layers of 190 m and 960 m that always lie on the same ground grid. Tree, lamp and street heights are read from the ground when the game loads, never from the bake.
- The source lacks a reliable construction year. An inferred era, building height and rotated footprint area select six designs with different bay spacing, sill and head heights, cladding and timber, steel, concrete or glass balustrades. Runoff, roller shades, shutters, curtains, room fixtures, books and cabinetry are original shader and mesh details. The top-floor openings, sills and rail ends share window occupancy with the night shader. The rail lighting interpolates between adjacent bays.
- Long walls have a recessed stair bay, return walls and a roof enclosure on flat buildings. The four-component wall attribute packs the wing offset times eight plus the style in its last component. Render-only subdivisions preserve the survey corners and collision boxes. The swept snow profiles share end normals and the roof surface noise. A stripped section exposes metal coping, with sparse translucent lathed icicles at melt patches. Flat roofs carry low hatches, round extractors, gutters and a partly buried trail in local wall coordinates. Loose powder cushions remain disabled. Balcony deposits stay sparse and offset. The emissive lamp and window masks exclude snow. Snow still receives incident lighting.
- Glass reflects the live sky and a terrain panorama calculated from the height field and rock and forest masks at startup. The probe stores normals and snow cover for relighting. One village probe approximates the whole resort, so local obstructions and neighbouring façades are absent in reflections. The room shader intersects the viewing ray with the floor, ceiling and walls. Curtain and fixture depths differ. A shared hash controls occupancy and spill on the sill and balcony.
- The detail pass recognizes station shells by endpoint containment. Large high-altitude shells including the Jandri interchange get loading openings, projecting canopies and raised roof sections. Collision boxes remain unchanged at portals. Small huts near lift endpoints get a door and steps on the approach side. The packed apron samples the terrain under the lower wheel and follows the cable axis, with two worn tracks and splayed fences. The doors, steps, fences and tracks are original procedural geometry. Snow lips, chimneys, vents, balcony equipment and street props use tiled instance batches. The simplified snow and props can intersect or transition visibly at some viewpoints.

## Checks

Run from the repository root on macOS with Chrome installed.

```sh
node tools/resort/lifts.mjs
node --test tests/*.test.js
CLEAN=1 DPR=2 node tools/shots.mjs /tmp/firn9/fixed '' village,village_up,forest,time
node tools/resort/check.mjs /tmp/firn9/street --sweep
node tools/shots.mjs /tmp/firn9/ui '' ui
```

The rig check verifies every route, wheel tangent, mast attachment and sampled rope clearance. It projects the supports into the glacier-west camera. The close checker renders the street and residential façades at 3, 15 and 60 m, including all three street distances at night, plus the forest, uphill village view, a tree and the Diable tower and station. It probes wall and trunk collisions. Counts use active resort meshes and indexed triangles including instances, excluding cached shadow passes, terrain and post. The default JS measurement covers 500 steady updates per camera. Add `--sweep` to check.mjs to scan a 50 m grid of 912 village positions and measure steady updates at the highest triangle count. Spatial refreshes and camera turns can cost more. The optional --bench diagnostic isolates individual meshes and is sensitive to competing GPU workloads.

## The mountains around the resort

`tools/fetch_peaks.py data/raw` downloads IGN laser heights (5 m) and tree cover for 40 x 40 km; `tools/bake_peaks.py data/raw data/baked` turns them into
`peak_10m.u16` (ground), `far_25m.u16` (skyline) and `cover_20m.rgba` (trees, open sky, bare rock, broken ground). Every mountain in that square throws a real shadow
(`widePass` in `src/terrain-view.js`). Source: IGN, Licence Ouverte / Etalab 2.0.

## What photographs show of the houses (Wikimedia Commons, only looked at, none kept)

- Large residences: white or cream render with tall fields of brown wood or brick-red cladding between, small wooden balconies one above the other for each flat, stair towers of plain render, often one long slope or a low ridge over the whole block, stepped down along the hill.
- Chalets and hotels: plaster on the ground floor, dark brown wood above, wide eaves, a balcony across the gable, sometimes a dormer in the long slope.
- Newer groups at the edge of the resort: many small gables beside each other over one long house, dark grey metal roofs, red-brown wood.
- From above the village reads as brown and cream under white roofs, never grey.
