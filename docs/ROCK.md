# Which rock stands where, and how it looks

40 x 40 km round the resort, 20 m cells, 2000 x 2000, row 0 = north, the same grid as `cover_20m.rgba`.
Made by `tools/fetch_rock.py` (sources, 290 MB) and `tools/bake_rock.py` (30 s). Colours measured by `tools/rock_colour.py` (35 s).

## Files

| File | R | G | B | A |
|---|---|---|---|---|
| `rock_20m.rgba` | main rock x 16 + second rock | share of the main rock | loose stones or soil on top | glacier ice, August 2022 |
| `rock_layers_20m.rgba` | layer normal, east part | layer normal, south part | how far to trust the layers | kind of loose cover: 0 scree, 1 moraine or soil |

- Rock numbers: 0 granite, 1 gneiss, 2 amphibolite, 3 mica and chlorite schist, 4 shale and marl, 5 limestone, 6 dolomite / cargneule / gypsum / quartzite, 7 sandstone (flysch).
- **R of the first file must not be smoothed by the texture filter** (it is two numbers in one byte). The other channels may be.
- Ice and loose cover both high = ice under stones. Below ice and stones R still names the rock: for stones the rock uphill of them, for ice the nearest rock. Under ice this is a guess.
- Layer normal: `n = (R - 128) / 127, (G - 128) / 127`, up part = `sqrt(1 - x² - z²)`. Steepness = asin(length), and the layers fall towards that direction.
- Stones and moraine are taken away where the 5 m slopes say cliff.

## The rocks

Share = of all bare cliffs in the square. Colour = linear RGB for the game, facing the light. Dip = 20 / 50 / 80 % of the BRGM readings on that rock.

| Rock | Share | Colour (linear) | Dip | Where you know it |
|---|---|---|---|---|
| Granite | 30 % | 0.25 0.23 0.19 | 60 / 80 / 90 | lower Meije south face, Dibona, pale wedge on the Muzelle |
| Gneiss | 36 % | 0.24 0.22 0.18 | 60 / 70 / 90, mostly to the east | below Tête Moute, Diable, Pied Moutet, Meije crest, cliffs above Venosc |
| Amphibolite | 14 % | 0.24 0.22 0.18 | 30 / 60 / 90 | Belledonne side, walls south of the Vénéon |
| Schist | 7 % | 0.25 0.22 0.18 | 45 / 70 / 80 | Grandes Rousses, under Emparis |
| Shale, marl | 3 % | 0.22 0.20 0.17, darkest beds 0.17 0.16 0.15 | 45 / 60 / 80 | Lauze south side, Emparis meadows |
| Limestone | 5 % | 0.23 0.21 0.20 | 40 / 60 / 80 | Tête Moute top, Dôme de la Lauze, Bourg d'Oisans walls |
| Dolomite etc. | 2 % | 0.26 0.23 0.19 | 20 / 45 / 68 | the thin yellow band between gneiss and limestone |
| Sandstone | 3 % | 0.19 0.17 0.17 | 30 / 45 / 60, 36 of 40 to the east | Aiguilles d'Arves |

**The main finding: the rocks differ much less in colour than in structure.** Granite, gneiss, amphibolite and schist are the same warm grey within about 4 %. The same rock varies by a factor of two
from place to place (15..85 % of pixels). Amphibolite is *not* black here: it weathers pale to rust. Only shale (10 % darker), limestone (cooler, less red) and sandstone (about 20 % darker) stand out.
So give every rock the same wide spread of light and dark, and tell them apart by cracks and layers.

How sure the colours are: hue within about 3 %; brightness only within about 25 %. The photos are toned for looking at, not measuring. They were tied to old summer snow in the same pictures, **assumed** to reflect
0.55 (usual range 0.45 to 0.65). Sandstone rests on 5 photos that share no other rock.

**The game does not use these colours as they stand (25 December).** They come from aerial photos in high summer sun. Beside snow, in ground photographs and in the films, rock is far darker:
snow is 9 to 15 times brighter than sunlit rock, and 13 to 15 times brighter than the shaded rocky dome in film r9 at 240 s, which is also slightly *cooler* than the snow round it.
Ground photos and films win, because that is how it is seen from the slope. So `src/terrain-view.js` starts from grey-brown 0.067 0.054 0.041 and grey 0.056 0.055 0.053, with rust and near-black lichen between them, and
a third of the direct sun is lost to edges too small to draw. The table still tells which rock is lighter than which. The brown "rocks" in film r3 at 275 s are most likely tufts of dry grass: do not take a stone colour from them.

### Close, middle, far

Read by eye on 20 cm photos of 60 cliffs (100 m wide each) unless a source is named. A counting program was tried and thrown away: it gave the same answer for pure noise.

| Rock | 1 m | 100 m | 3 km |
|---|---|---|---|
| Granite | even salt-and-pepper grain, blocks 1 to 3 m, sharp edges; joints about 1 m apart on the Lauvitel wall [a], 6 m for one set on the Drus [b] | large smooth plates, few long straight cracks, slabs peeling parallel to the face; near ice pale and clean | palest, big plain faces, pillars |
| Gneiss | thin light and dark bands, blocks 0.3 to 1 m | steep ribs and gullies 2 to 6 m apart, running about north-south | dark, broken, many vertical lines |
| Amphibolite | dense, banded, rust on cracks | knobbly, blocks 1 to 3 m, orange-brown stains 5 to 20 m long | like gneiss, warmer |
| Schist | splits in plates of centimetres, silky | thin parallel ledges, no big faces, much grass below 2600 m | soft outline, grey-green |
| Shale, marl | flakes of millimetres to centimetres, crumbles | fine stripes 1 to 3 m, tight folds, rounded gullies with fans of dust | dark smooth slopes, few cliffs |
| Limestone | beds 10 to 20 cm (Hettangian) [c], up to 2 or 3 m (Sinemurian) [c], with dark marl between | clear even stripes every 1 to 3 m, often standing on end | striped walls |
| Dolomite etc. | rough, sugary, full of holes (cargneule) | one pale or ochre band, 10 to 50 m thick | a yellow line |
| Sandstone | beds of decimetres to metres with clay between [d] | staircase of slabs, all leaning east; steps 2 to 5 m | saw teeth: smooth on the east, steps on the west |

Lichen and grass: green-grey film and tufts are common below about 2600 m and nearly gone above 3000 m. Fresh scars and rock the ice has just left are clearly paler (Dibona, below the Meije).

**Snow on cliffs** (laser scans of steep Swiss walls [e]): no clear loss of snow up to about 70°; depth follows ledges and roughness, not angle alone. 27 pits at 50 to 65° had 0.64 m on average.
A hard cut at 50° is about 20° too low. What that means here (reasoned, not measured): ledged gneiss, sandstone steps and limestone beds hold long white lines *along the layers*; plain granite plates stay bare and hold snow only in cracks and on their tops;
shale is gentle enough to be covered whole.

## Ice

58.1 km² in August 2022, 10.7 km² of it under stones. The rock map still shows 107.5 km²: half of that ice is gone. Where the old map has ice and neither 2022 source does, the bake puts fresh moraine.
IGN's own outlines (ice *and* lasting snow, 60.2 km²) cover 90 % of the 2022 ice.

## Checked on the aerial photos

- Tête Moute and Pic du Diable: smooth brown limestone meets craggy gneiss where the map says, within one or two cells.
- Meije: pale granite below, darker broken gneiss on the crest. Muzelle: the granite wedge is visible. Dôme de la Lauze: dark layered slabs. Arves: beds lean 45° east, as Gidon writes [d].
- Pied Moutet and the cliffs above Venosc: gneiss, but half in shadow or forest, so the edge itself is not proven. Plateau d'Emparis: grass, only the cliffs below could be checked.

## Weak points

- The map is 1:50,000: edges can be 25 to 50 m off. Thin bands (dolomite!) can sit beside their real place.
- Dips in crystalline rock: only 212 readings. Round the Meije there is almost none (trust 0.07), so use a steep default there and do not show strong layering where trust is below 0.3.
- Granite has no layers. Its values in `rock_layers_20m` describe the neighbours' grain; use them for the direction of cracks at most.

## Sources and licences

| What | Whose | Licence |
|---|---|---|
| Bd Charm-50, departments 38, 05, 73, 2019 | BRGM; copy at data.cquest.org because InfoTerre was closed on 2026-12-24 | Licence Ouverte 2.0 (licence file beside the data; BRGM's own page on data.gouv.fr says "not specified", its live service says "no conditions apply"). Name "BRGM" |
| Glacier outlines 2022-08-12 | GLIMS submission 859; Rabatel and Klee 2023, Sentinel-2 | GLIMS / NSIDC, free with citation (doi 10.7265/N5V98602). The 2022 set has no licence line of its own |
| Lasting snow, aerial photos (July 2024 to July 2025), heights | IGN BD TOPO, BD ORTHO, LiDAR HD | Licence Ouverte 2.0. Name "IGN" |

[a] doctoral thesis on the Écrins since the ice age, ResearchGate 45817862. [b] Matasci et al., Drus west face, ResearchGate 320952808. [c] Géologie Alpine 48 (1972) p. 61 and 38 (1962) p. 121.
[d] M. Gidon, geol-alp.com, "Aiguilles d'Arves" and "Goléon", read in full. [e] Sommer et al. 2015, Frontiers in Earth Science 3:73; Haberkorn et al. 2017, The Cryosphere 11:585.
**[a], [b], [c] and [e] were read only as search extracts**: the archives did not answer that day. Check them before leaning on a single number.
