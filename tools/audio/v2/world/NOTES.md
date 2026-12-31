# Snow Trip Simulator · mountain ambience

All audio comes from new OpenAI Sound generations. Reference camera recordings were analysed locally for dynamics and spectral balance only. No samples of them entered a prompt, render or export.

## Mix

Use the suggested dB trims in the manifest after equal-power interpolation. Keep only one altitude air bed dominant. Start valley at −12 dB, slope at −11 and summit at −9. Interpolate toward night air at −17 after dusk. The exposed crest can carry ridge wind at −5 and drift at −15 during blowing snow. In calm weather use soft wind at −12. In the trees reduce exposed wind by 10–16 dB and bring sheltered spruce up to −10. Fade toward canopy wind at −9 as weather rises. Offset the two forest playheads independently.

Crossfade helmet air through 20, 45 and 80 km/h at −12, −6 and 0 dB. Ease it out below walking speed. Reduce weather by 3–6 dB at speed. Give the board transient priority. Keep village day, evening and night mutually exclusive at −7, −10 and −14. Open chairs at −6 retain outdoor air. In a gondola use −8 and attenuate outdoors by 15–20 dB. Crossfade the terminal at −5 only near the station. Trigger rollers from tower crossings, never on a timer. Keep distant events sparse and avoid extra long reverbs on already distant sources.

## Production and checks

Run `python3 build.py` from this directory to add missing exports with local source pairs. Explicit asset names force a rebuild. Requires numpy, scipy, soundfile, pyloudnorm and FFmpeg with libopus. Run `python3 check.py` to check the decoded banks. The raw directory holds original paired WAV and signed DAT exports locally. Per-render JSON preserves the prompt and timed sections. The manifest uses seconds in decoded 48 kHz audio. Each mono bank has 100 ms between edits.

Beds use 56-second windows from two 62-second recordings with 8-second equal-power overlaps, including the wrap. The slow helmet recording had two isolated excessive transients, removed with overlaps. Low-frequency filtering, stereo balance, slow envelope adjustment and peak control precede constrained VBR encoding. Selection favours quiet boundaries and clear transients. Selection indices in measurements.json are zero-based recording and slot pairs.

Listening review used short mono excerpts of the decoded beds and event families, including checks on the distant calls, mechanical creaks and snow. Measurements cover the full decoded files except the sampled spectral windows. No claim of verified species, absence of incidental syllables or music, or subjective realism. Audition village and voice recordings for stray words before release. Forest day isolates diffuse movement from the two canopy recordings, so it shares material with forest wind. Branch snow has ten source falls and four staggered, speed-adjusted two-fall combinations (recording index 2). The corresponding interrupted requests could not be confirmed and were not repeated.

The chairlift cable recordings were almost mono, so separate chair_air recordings provide outdoor width. Extra recordings at index 2 use chair_flex for chair creaks, powder_shift for settling and far_voices_extra for laughter. Repetitive calls and hard mechanical knocks were culled. Use similarity.py to check pairs inside each bank.

The least convincing details in spot checks were the sustained chair groans, the thin distant whoops and the limited granular detail of wind drift. Keep creaks very low and infrequent. Avoid triggering similar calls together. Keep drift below the main wind.

## Decoded measurements

AC is maximum absolute normalized mono autocorrelation from one second onward. LR is channel correlation. Seam is the boundary step divided by RMS sample step. Swing is P90 minus P10 of mono 50 ms RMS. Bands are energy below 400 Hz and above 3500 Hz relative to total, using sampled Hann windows. True peak uses 4× oversampling.

|Bed|LUFS|dBTP|AC|LR|Seam|Swing dB|Low dB|High dB|Max DC|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|air_summit|-25.990|-7.753|0.036|0.479|0.716|9.543|-0.370|-24.180|2.62e-05|
|air_slope|-25.990|-6.690|0.040|0.409|1.243|8.784|-3.892|-26.550|1.54e-05|
|air_valley|-26.000|-7.251|0.044|0.460|0.721|8.637|-1.328|-24.670|1.76e-05|
|air_night|-25.990|-10.982|0.095|0.377|0.592|9.154|-2.651|-26.145|3.05e-06|
|wind_soft|-25.990|-6.582|0.032|0.400|0.261|8.957|-2.427|-23.830|1.57e-05|
|wind_ridge|-25.990|-9.334|0.022|0.422|0.599|11.305|-0.787|-24.988|2.62e-05|
|wind_drift|-25.990|-5.855|0.038|0.387|0.796|11.154|-2.748|-23.855|1.73e-05|
|rush_slow|-25.990|-6.392|0.035|0.605|1.570|10.121|-0.301|-28.222|1.92e-05|
|rush_mid|-25.990|-6.270|0.033|0.417|0.403|17.780|-0.106|-30.168|5.56e-05|
|rush_fast|-25.990|-6.665|0.031|0.459|0.114|17.454|-0.041|-40.130|7.47e-06|
|village_day|-25.990|-6.351|0.029|0.425|0.339|8.706|-0.882|-25.011|2.46e-06|
|forest_wind|-25.990|-8.190|0.030|0.453|0.548|8.885|-0.903|-24.553|1.77e-05|
|forest_day|-26.000|-8.403|0.027|0.449|0.422|8.537|-1.644|-33.816|3.51e-05|
|village_evening|-26.000|-8.426|0.042|0.416|0.222|9.418|-0.545|-22.906|2.55e-05|
|village_night|-26.000|-7.508|0.036|0.483|1.035|8.987|-0.222|-31.352|2.31e-05|
|chairlift_ride|-26.000|-6.767|0.026|0.640|0.859|9.381|-0.507|-26.438|7.16e-06|
|gondola_ride|-26.000|-6.626|0.059|0.582|0.910|17.429|-0.037|-38.874|1.88e-05|
|station_hum|-25.990|-6.680|0.142|0.412|0.608|8.719|-0.180|-26.115|1.31e-05|

## Generation ledger

The two perspectives used sheltered location microphones and a wider documentary perspective. Source descriptions below are prompt excerpts.

- air_night0 · removed · Still moonless alpine winter night outdoors, warm darkness, gentle deep valley air with minute textures, always alive. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_night1 · removed · Still moonless alpine winter night outdoors, warm darkness, gentle deep valley air with minute textures, always alive. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_slope0 · removed · Open mid mountain snowy piste, soft rounded air washing across undulating white bowls, sheltered little eddies. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_slope1 · removed · Open mid mountain snowy piste, soft rounded air washing across undulating white bowls, sheltered little eddies. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_summit0 · removed · Exposed glacier summit at 3000 metres, immense empty horizon, thin moving air over distant ice cliffs, broad low swells like a mountain breathing. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_summit1 · removed · Exposed glacier summit at 3000 metres, immense empty horizon, thin moving air over distant ice cliffs, broad low swells like a mountain breathing. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_valley0 · removed · Deep alpine valley floor, remote meltwater river and barely perceptible life miles away behind banks of snow. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- air_valley1 · removed · Deep alpine valley floor, remote meltwater river and barely perceptible life miles away behind banks of snow. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- avalanche_blast_far0 · removed · extremely remote avalanche control charge miles away, muffled dull boom with long rolling mountain reflections fading out. Different isolated takes with clean silence between each.
- avalanche_blast_far1 · removed · extremely remote avalanche control charge miles away, muffled dull boom with long rolling mountain reflections fading out. Different isolated takes with clean silence between each.
- branch_snow0 · removed · soft clump of powder snow sliding off spruce bough and tumbling into powder with a soft puff
- cabin_door0 · removed · ski gondola sliding doors moving on rubber guides and latching with padded clunk. Different isolated takes with clean silence between each.
- cabin_door1 · removed · ski gondola sliding doors moving on rubber guides and latching with padded clunk. Different isolated takes with clean silence between each.
- chair_air0 · removed · Wind slipping between the open safety rail and empty seats beside the listener high above a quiet snowy bowl on a moving ski chair, spacious outdoor side reflections and drifting soft eddies, truly wide stereo spaced pair. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- chair_air1 · removed · Wind slipping between the open safety rail and empty seats beside the listener high above a quiet snowy bowl on a moving ski chair, spacious outdoor side reflections and drifting soft eddies, truly wide stereo spaced pair. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- chair_creak0 · removed · short metal ski chair suspension joint creaking gently under weight. Different isolated takes with clean silence between each.
- chair_creak1 · removed · short metal ski chair suspension joint creaking gently under weight. Different isolated takes with clean silence between each.
- chair_flex0 · removed · a sustained soft squeaky groan of a loaded steel suspension bushing flexing gradually as an open chair rocks, faint slow friction rising and falling, no knocks or impacts. Different isolated takes with clean silence between each.
- chairlift_ride0 · removed · Riding high on an open ski chairlift between towers, steady steel rope hum through seat and soft moving air with slight metal flex. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- chairlift_ride1 · removed · Riding high on an open ski chairlift between towers, steady steel rope hum through seat and soft moving air with slight metal flex. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- chough0 · removed · wild alpine yellow billed chough in flight, one or two liquid high rolling whistles echoing off distant rock face. Different isolated takes with clean silence between each.
- chough1 · removed · wild alpine yellow billed chough in flight, one or two liquid high rolling whistles echoing off distant rock face. Different isolated takes with clean silence between each.
- church_bell0 · removed · single soft distant village church bell toll across snowy valley trailing into silence. Different isolated takes with clean silence between each.
- church_bell1 · removed · single soft distant village church bell toll across snowy valley trailing into silence. Different isolated takes with clean silence between each.
- dog_far0 · removed · very distant dog bark beyond chalets with open air reflections. Different isolated takes with clean silence between each.
- dog_far1 · removed · very distant dog bark beyond chalets with open air reflections. Different isolated takes with clean silence between each.
- far_voices0 · removed · distant happy wordless whoop or laugh from skiers across snowy valley, tiny and reverberant. Different isolated takes with clean silence between each.
- far_voices1 · removed · distant happy wordless whoop or laugh from skiers across snowy valley, tiny and reverberant. Different isolated takes with clean silence between each.
- far_voices_extra0 · removed · a brief spontaneous burst of friendly wordless human chuckles from several adults heard 70 metres away behind a snowy ridge, faint diffuse outdoor reflections, no yelling or whistles. Different isolated takes with clean silence between each.
- flag_flap0 · removed · fabric piste flag rippling in a breeze for several seconds then settling. Different isolated takes with clean silence between each.
- flag_flap1 · removed · fabric piste flag rippling in a breeze for several seconds then settling. Different isolated takes with clean silence between each.
- forest_wind0 · removed · Wind pouring through high spruce crowns in waves, soft soughing needles overhead, snow deadened below. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- forest_wind1 · removed · Wind pouring through high spruce crowns in waves, soft soughing needles overhead, snow deadened below. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- gondola_ride0 · removed · Inside sealed ski gondola cabin gliding between pylons, muted exterior air and gentle cable vibration transmitted through plastic shell and rubber seals. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- gondola_ride1 · removed · Inside sealed ski gondola cabin gliding between pylons, muted exterior air and gentle cable vibration transmitted through plastic shell and rubber seals. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- groomer_far0 · removed · very distant snow groomer slowly working at night, deep muffled diesel and faint track clatter beyond hill. Different isolated takes with clean silence between each.
- groomer_far1 · removed · very distant snow groomer slowly working at night, deep muffled diesel and faint track clatter beyond hill. Different isolated takes with clean silence between each.
- gust0 · removed · rounded alpine wind gust swelling up, curling past then dying away over snow. Different isolated takes with clean silence between each.
- gust1 · removed · rounded alpine wind gust swelling up, curling past then dying away over snow. Different isolated takes with clean silence between each.
- powder_shift0 · removed · small patch of loose powder settling under its own weight with a velvety muffled crumple, low airy whuff and a brief granular cascade of fine snow crystals. Gentle diffuse texture lasting one second. No hard impacts, pops, footsteps or equipment. Different isolated takes with clean silence between each.
- pylon_pass0 · removed · ski chairlift crossing a tower wheel train heard on the chair, approaching low rolling rubber thuds through seat then receding. Different isolated takes with clean silence between each.
- pylon_pass1 · removed · ski chairlift crossing a tower wheel train heard on the chair, approaching low rolling rubber thuds through seat then receding. Different isolated takes with clean silence between each.
- raven0 · removed · common raven giving a low hoarse croaking call far overhead in mountain air. Different isolated takes with clean silence between each.
- raven1 · removed · common raven giving a low hoarse croaking call far overhead in mountain air. Different isolated takes with clean silence between each.
- rope_tick0 · removed · loose cord tapping a thin metal piste pole in wind, brief hollow tick. Different isolated takes with clean silence between each.
- rope_tick1 · removed · loose cord tapping a thin metal piste pole in wind, brief hollow tick. Different isolated takes with clean silence between each.
- rush_fast0 · removed · Binaural air ONLY around padded ears inside a vented ski helmet gliding at 80 km/h, exhilarating powerful bassy pressure surges and fast turbulent air, comfortable rounded top end. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- rush_fast1 · removed · Binaural air ONLY around padded ears inside a vented ski helmet gliding at 80 km/h, exhilarating powerful bassy pressure surges and fast turbulent air, comfortable rounded top end. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- rush_mid0 · removed · Binaural air ONLY around padded ears inside a vented ski helmet gliding at 45 km/h, enveloping soft full-bodied air buffeting in uneven waves. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- rush_mid1 · removed · Binaural air ONLY around padded ears inside a vented ski helmet gliding at 45 km/h, enveloping soft full-bodied air buffeting in uneven waves. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- rush_slow0 · removed · Binaural air ONLY around padded ears inside a vented ski helmet gliding at 20 km/h, light silky eddies and gentle cushioned flutter. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- rush_slow1 · removed · Binaural air ONLY around padded ears inside a vented ski helmet gliding at 20 km/h, light silky eddies and gentle cushioned flutter. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- sheave_clack0 · removed · chairlift grip crossing a steel tower roller bank heard from snowy ground thirty metres below, muted series of overhead clacks. Different isolated takes with clean silence between each.
- sheave_clack1 · removed · chairlift grip crossing a steel tower roller bank heard from snowy ground thirty metres below, muted series of overhead clacks. Different isolated takes with clean silence between each.
- shovel0 · removed · one shovel scraping snow on cobbles and tossing it onto soft bank outdoors. Different isolated takes with clean silence between each.
- shovel1 · removed · one shovel scraping snow on cobbles and tossing it onto soft bank outdoors. Different isolated takes with clean silence between each.
- skier_pass0 · removed · other skier sweeping past listener on packed powder then receding, soft edge swish with natural Doppler. Different isolated takes with clean silence between each.
- skier_pass1 · removed · other skier sweeping past listener on packed powder then receding, soft edge swish with natural Doppler. Different isolated takes with clean silence between each.
- snow_settle0 · removed · gentle muted settling tick and whump of snowpack. Different isolated takes with clean silence between each.
- snow_settle1 · removed · gentle muted settling tick and whump of snowpack. Different isolated takes with clean silence between each.
- station_hum0 · removed · Outside mountain ski lift terminal, big electric haul motor under heavy rubber wheels and soft revolving bearings heard from across snow. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- station_hum1 · removed · Outside mountain ski lift terminal, big electric haul motor under heavy rubber wheels and soft revolving bearings heard from across snow. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- tree_creak0 · removed · snow loaded spruce trunk bending with a woody creak in the cold
- tree_creak1 · removed · snow loaded spruce trunk bending with a woody creak in the cold
- village_day0 · removed · Distant Alpine ski village square in daylight, diffuse indistinct human babble far terrace, tiny shuffles, shoveling and doors softened by snow, nobody close. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- village_day1 · removed · Distant Alpine ski village square in daylight, diffuse indistinct human babble far terrace, tiny shuffles, shoveling and doors softened by snow, nobody close. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- village_evening0 · removed · Snowy alpine chalet lane at dusk, sparse warm diffuse terrace murmur and faint cutlery clinks and laughter behind thick windows. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- village_evening1 · removed · Snowy alpine chalet lane at dusk, sparse warm diffuse terrace murmur and faint cutlery clinks and laughter behind thick windows. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- village_night0 · removed · Deserted village in deep snow late at night, soft building ventilation and very remote snowcat tractor rumbling across valley. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- village_night1 · removed · Deserted village in deep snow late at night, soft building ventilation and very remote snowcat tractor rumbling across valley. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- wind_drift0 · removed · Ground perspective of fine grains of spindrift sliding across packed snow in soft sheets of wind. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- wind_drift1 · removed · Ground perspective of fine grains of spindrift sliding across packed snow in soft sheets of wind. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- wind_ridge0 · removed · Strong powerful wind rolling over a snowy crest with soft distant hollow howl, deep and rounded. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- wind_ridge1 · removed · Strong powerful wind rolling over a snowy crest with soft distant hollow howl, deep and rounded. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- wind_soft0 · removed · Gentle alpine breeze curling over smooth powder banks in slow irregular billows. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
- wind_soft1 · removed · Gentle alpine breeze curling over smooth powder banks in slow irregular billows. Continuous uninterrupted subtle evolving texture, no identifiable incidents, irregular slow dynamics, no foreground, no pulse, no gear or ski contact.
