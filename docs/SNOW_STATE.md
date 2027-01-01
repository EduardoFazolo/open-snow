# What kind of snow lies where

The rule is `src/snow/state.js`. This page says what it copies from the world and where each number comes from. **[n]** is a source below; **(own)** is our own setting, chosen to fit play or taken from common experience, not measured.

## The kinds

Loose is how far one goes through; hard, ice and wet run from 0 to 1 as in `state.at(x, z)`. Depths, hold and sound are (own) unless marked.

| Kind | Where and when | Density, kg/m³ | Boot / board goes in | Edge and glide | Sound and look |
|---|---|---|---|---|---|
| New powder | everywhere while it snows and a day after; more high up | 50 to 70 when it falls in calm [1]; generally 30 to 300 [2] | all of it: 5 to 45 cm / 8 to 40 cm | swims, slows: cold new snow glides worst, friction up to 0.035 against 0.005 on hard old snow [3] | muffled; white, matt, single sparks |
| Settled | off the runs, some days old, shade and north slopes | 200 to 300 [1] | 10 to 25 / 12 to 25 cm | soft hold | low hush; even, faint sheen |
| Wind-pressed, scoured crest | above 2000 m, ribs and brows towards the north-west | 350 to 400 [1] | 0 to 5 / 0 to 3 cm | uneven, partly icy | dry rattle; dull, small ripples |
| Loaded lee | behind the same crests | between new and pressed | 20 to 35 / as powder | soft | muffled; smooth pillows |
| Sun crust | steep slopes to the south, melted by day, frozen at night | grows with every melt [4] | 4 to 7 cm, breaks | the edge breaks through | crunch; shiny skin |
| Groomed, morning | runs until about 10:00 | 330 to 490 [5], also 430 to 660 [5] | 1.6 / 0.4 to 2 cm | best hold, fast | fine even hiss; ribs |
| Ridden out | same runs in the afternoon | as above, heaps looser | 1 to 5 cm in heaps | changes every few metres: loose snow pushed to the sides and into small piles, hard or icy between [6] | hiss and thuds; cut up |
| Scraped, sliding ice | steep busy pitches from noon; sunny beginner slopes at night and before 10:30 [6, 7] | up to 917, ice [5] | 0.3 / 0 to 1 cm | side hold a third less, glide a third easier | loud, dry scratch; grey-blue, glossy |
| Slush | below 2000 m on slopes towards the sun, about 12:30 to 15:30 | very wet snow 700 to 800 [1] | 2 to 6 cm | holds, slows: friction 0.10 wet and fine against 0.06 dry and coarse [8] | wet swish; darker, glassy |
| Trodden | up to 5 m beside streets, 5 m round houses | as wind-pressed | 1 to 4 cm | – | creaks in the cold; dull, uneven |
| Side street | driven on, never bare | as a groomed run and more | 0.5 cm | tyres: 0.40 on snow, 0.08 on ice [9] | squeaks; polished lanes |
| Black ice | pavements and corners where melt water stood; evening to morning, longest in shade; clear nights worst [10] | 917 | 0 | as ice | nothing, that is the danger; dark, only a glint |
| Salted road | the ploughed streets | – | 0 | a base grinds; tyres 1.02 wet [9] | dull tread; black, wet |

## Why it changes

- **Air.** The climate sheet of the station with the number of Huez, the resort across the valley (1989 to 2025): December -4.5 °C at night, +2.8 °C by day [11]. We take 1860 m for it (own reading of the number) and 6.5 °C less every 1000 m: at 1650 m from -3 to +4, at 3200 m from -13 to -6.
- **Sun.** Mountains hide it: five hours of 24 December are looked up for every 8 m. The snow follows the sun by 45 minutes, loses 3 °C to the clear sky and gains up to 9 °C from full sun (own). Crust needs melt water first, then frost [4]; in deep winter even south slopes can stay without one on a cold day [12]. North and east stay free longest [12].
- **Frost.** What melted freezes from about 16:15. Night frost makes runs hard in the morning, sun softens them from mid-morning [7]. The skis have broken the skin by 10:30 (own).
- **Use.** Skis scrape where a run is busy (`Traffic`) and steeper than about 15 degrees, from 10:30 to 15:30 (own). Groomers work at night; the weather of the twelve hours after them decides how firm it gets [13].
- **Wind.** It carries snow from crests into lees and breaks the crystals, so they pack harder [14]. North-west wind (own), stronger with height.
- **Settling.** Light new snow sinks quickest; a foot of the lightest can be a few inches the next day [15]. We let it go to a third in 24 hours (own). At 2.5 cm an hour it can therefore never lie deeper than 60 cm in the valley.
- **Salt** melts ice down to about -9 °C [16]; we let its use fade from -5 to -9 (own).

## How the numbers run

`fallen` only grows. New snow lying loose is a total for each use: left alone, run, salted road, trodden. Each settles or is worked away at its own pace, `d/dt = fall - k · snow`, so the snow since a clearing is `total now - total then · exp(-what k added up to)`: a cleared square remembers two numbers, no depths. Clock and play drive it alike: an hour of the clock, or 86 seconds of play. 1.75 cm a minute: the road is white after one and a half, 8 cm after five, half a metre off the runs after thirty. Sun, ice, wet and ribs follow from the hour, so any hour can be turned to at once. A turn of more than twelve hours in one picture counts as turning back.

## What the machines and the ground's shader need

- `state.clear(x, z, wide, 'plough' | 'salt' | 'groom' | 'tread')` every metre or two. Plough: 4 mm stay, grey film. Salt: melts what is thinner than 3 cm, takes the ice, wet. Groom: ribs, ice tilled in, heaps gone. Tread: a third stays. The last 16384 squares of 4 m are kept.
- Without machines runs are groomed at night and roads come clear some hours after the snowfall, out of sight and evenly.
- `state.field`: 128 x 128 squares of 8 m, wrapped, `data` RGBA: root of (new loose snow / 0.64 m), ice, wet, ribs. Send it when `version` has changed. On a square with a road it speaks of the road.
- `state.kinds`: the same squares, four bytes that hardly change with the hour: how much of the day's riding a square takes, one that is free, how glazed its crust is by now, how far the day was where hands have shaped it. `state.worn(x, z)` answers with the first, times how far the day is. `state.at(x, z)` also says `worn` (0..1, how ridden out the run is just there) and `crust` (0..1, off the runs: the skin sun by day and frost by night have drawn over the snow, gone by half past ten); src/surface/ makes the feel and the sound of it.

## Not known, or left out

Hardness of a run in newtons and a table for boots on ice were not found in open sources; hold on ice is tuned by riding. No rain, no snow guns, no wind that changes, no glacier ice showing.

## Sources

1 [Densities after Paterson](https://www.sciencelearn.org.nz/resources/1391-snow-and-ice-density) · 2 [UBC, new snow](https://www.eoas.ubc.ca/courses/atsc113/snow/met_concepts/07-met_concepts/07b-newly-fallen-snow-density/) · 3 Budde and Himes 2017, as cited in a [thesis on ski friction, KIT](https://publikationen.bibliothek.kit.edu/1000172164/153587108) · 4 [Melt and refreezing, Himalaya](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/S0022143021001015) · 5 [Mössner and others, snow for skiing](https://www.cambridge.org/core/journals/journal-of-glaciology/article/measurement-of-mechanical-properties-of-snow-for-simulation-of-skiing/00DD7880EF30BFB651D61146B3EFC3FA) (also names Nachbauer 1996, Federolf 2006) · 6 [UBC, surface of a run](https://www.eoas.ubc.ca/courses/atsc113/snow/met_concepts/07-met_concepts/07op-piste-snow-sfc-conditions/) · 7 [Tremblant, spring grooming](https://blogue.tremblant.ca/inside-spring-grooming/) · 8 [Friction on dry and wet snow](https://link.springer.com/article/10.1007/s11249-016-0719-2) · 9 [Lund, tyres on snow and ice](https://lup.lub.lu.se/search/files/4590032/8627412.pdf) · 10 [Roadway icing, Washington](https://atmos.uw.edu/~cliff/Roadway3.html) · 11 [Météo-France, 38191002](https://object.files.data.gouv.fr/meteofrance/data/synchro_ftp/REF_STATION/FICHECLIM_38191002.pdf) · 12 [UBC, slopes and sun](https://www.eoas.ubc.ca/courses/atsc113/snow/met_concepts/07-met_concepts/07h-aspect-effects/) · 13 [UBC, preparing runs](https://www.eoas.ubc.ca/courses/atsc113/snow/met_concepts/07-met_concepts/07mn-optimal-ski-pistes/) · 14 [Avalanche Canada, slabs](https://avalanche.ca/blogs/what-is-a-slab) · 15 [avalanche.org, settlement](https://avalanche.org/avalanche-encyclopedia/settlement/) · 16 [Black ice, safety sheet](https://ehs.okstate.edu/site-files/documents/black_ice_poster.pdf)
Only 5 and 13 were read in full text; the others through search extracts. The [snow classification](https://unesdoc.unesco.org/ark:/48223/pf0000186462) (Fierz 2009: hardness by fist, four fingers, finger, pencil, knife) and the [SLF handbook on runs](https://www.slf.ch/en/publications/slope-preparation-and-grooming/) give the names; the free part of the handbook is its table of contents only.
