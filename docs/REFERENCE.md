# Open Snow snow reference

Start with the contrast between a sunlit piste and the rider's shadow. Then give the eye something to follow across the ground. At Vallée Blanche the small, uneven cuts on the right pass quickly while the mountain behind barely moves. That combination communicates speed even when the board is out of frame.

## Footage studied

Times are player times, rounded out to the surrounding seconds. V means short sequences of decoded frames inspected in the browser. A means a separate analysis of the audio envelope in four frequency bands. No direct headphone audition was available. No media was retained, traced or used as game content.

| ID | Video and channel | Time | What to look for |
|---|---|---|---|
| B | [ASMR NO TALKING Close Up Feet in Boots Walking on Crunchy Winter Snow to Relax and Calm the Mind!](https://www.youtube.com/watch?v=M4ORWpwMG2k&t=55s) · No Talking ASMR | V 0:55–0:58, A 0:55–1:02 | Low side light, clumps stuck on the toe, displaced loose snow, blue hollows. External close-up. |
| H | [4K Virtual Winter Walk - Walking in a Snow Forest - 3.5 HRS of Crunching Snow Sound](https://www.youtube.com/watch?v=a_oqcg0hvpo&t=260s) · 4K Relaxation Channel | V 4:20–4:23, A 4:20–4:27 | Forward walking view, cool forest shade, compressed trail and raised margins. |
| O | [4K Winter Hike through Snowy Forest with Snow Crunch Sound - Scenic Trails of Canada - Part #2](https://www.youtube.com/watch?v=OIQwYWRlXOY&t=126s) · 4K Relaxation Channel | V 2:06–2:09, A 2:07–2:14 | Flat overcast light, faint relief. A dissolve crosses this interval. Use only the opening frames for colour. |
| L | [Snowboarding Les Deux Alpes - Vallée Blanche top to bottom intermediate slope](https://www.youtube.com/watch?v=eHkfa4TuBSs&t=69s) · elho | V 1:09–1:11 | Local piste POV, crossing lines, churn, sharp head shadow and distant buildings. |
| P | [GoPro RAW POV at Eagle Pass Heli](https://www.youtube.com/watch?v=p08ErTYMOh0&t=35s) · Sage Kotsenburg | V 0:35–0:38 and 1:13–1:15, A 1:13–1:20 | Following another rider, nose ploughing in and out, suspended turn plume crossing shade. |
| C | [Softboot carving on epic corduroy \| Why it's always worth it to get up early...](https://www.youtube.com/watch?v=9m-UOv-UuX0&t=140s) · The Justaride Snowboard Channel | V 0:23–0:26 and 2:20–2:22 | Lift view then external carve. Strongly blue grade, low spray even at high lean. |
| S | [POV: EPIC Snowboard Session at SUNSET🔥](https://www.youtube.com/watch?v=FTyljymlY6E&t=42s) · Ryan Purvis | V 0:42–0:45 | Downward POV in daylight, board rotates across travel, small burst at the edge. |
| G | [GoPro Snow: Sunset Perfection with Sage Kotsenburg and Sven Thorgren](https://www.youtube.com/watch?v=dSK6zSl6Ve8&t=138s) · GoPro | V 0:35–0:38 and 2:18–2:21 | Early bright shoulder, then low sun, warm ridge lips, flare and long blue-grey grooves. |
| N | [No Music, Just Mountain - Immersive ASMR Snowboarding at Night](https://www.youtube.com/watch?v=08SzmrCIoN8&t=85s) · Skrike \| Snowboarding Over 40 | V 1:25–1:28, A 1:25–1:32 | Floodlit POV, board at frame bottom, shadow swings away, ruts become legible against the lamp. |

Later seeks in L, O and S stalled or returned stale frames. Those sections are excluded. G supplies sunset and H supplies uninterrupted walking. N is a lit forest run elsewhere, so it cannot establish where lamps exist at Les Deux Alpes.

## Snow and light

**Measured display values.** Approximate 8-bit RGB from decoded browser canvas, after each author's exposure, grading and compression. Each row uses a 32 × 24 pixel mean on a 384 × 216 view, with centre (x,y) from top left, unless marked otherwise. These are image checks, never linear material inputs. A patch can mix lit and shaded grains.

| Frame | Patch | RGB | Interpretation |
|---|---|---|---|
| L 69.15 s | (190,190) | 213/215/219 | Bright with 36 codes of blue headroom. No green ≥254 in this patch. |
| L 70.83 s | (106,201) to (119,211), native 1280-wide median using scaled coordinates | 60/95/144 | Head shadow. Green 5th–95th percentile 90–99. Blue exceeds red by 84. |
| P 73.87 s | (320,190) and (190,190) | 180/175/175 and 72/87/114 | Same-frame open snow and long shadow. Blue excess only 42 in shade. |
| B 55.87 s | (60,150) | 128/145/170 | Cool broken surface beside warm glancing light. |
| O 126.83 s and H 260.88 s | (190,150) | 180/184/188 and 156/169/200 | Diffuse light can be nearly neutral or visibly cool. |
| G 35.85 s and 138.85 s | (320,150) | 253/253/237 and 208/184/157 | In the first patch 562 of 768 green values reach 254+. Later the low sun leaves markedly warmer relief. |
| N 85.90 s | (60,150) and (190,190) | 155/142/132 and 81/74/70 | Warm lit lane and dark central shadow. Forest at (60,80) falls to 19/17/15. |

P gives roughly 4.1× linear relative luminance between those patches after inverse sRGB, about two stops. L approaches 5× across adjacent moments. Do not lift all shadow to a single pastel blue. C's blue-heavy shade (~102/168/241 at 140.76 s) is an extreme. Use L as the local daylight anchor. Keep ordinary clear-day snow around 205–235 in green, fewer than 1% of snow pixels at 254+ outside glare. Let direct reflection and the solar disc clip. At sunset warm the thin faces pointing towards the sun first. Preserve cool channels in the same metre of snow.

**Build targets below are estimates** unless a frame or code measurement is specified. Distances, dimensions, camera and particle parameters lack calibrated scale. At 1920 px and 100° horizontal FOV, a front-facing pixel spans approximately 1.24 mm per metre of range. Ground foreshortening makes the along-view footprint larger. Use derivatives in both directions.

| Range | Visible structure and filtering |
|---|---|
| 0.5 m | Low boot camera or lifted board. Resolve 1–3 mm aggregates and 5–20 mm crumbs. Broken sparkling tips over soft porous clusters. Keep fines stuck to toe seams through the next swing as in B. |
| 1.5 m | A standing downward glance. Individual crystals largely unresolved. Cluster 3–12 mm pits around compression, thin crust breaks and boot walls. Aim for 2–5 green-code RMS variation after removing the local slope on a lit undisturbed patch. |
| 5 m | Lose isolated grains. Keep 1–5 cm chips, heel depressions, ridges and intermittent lines. Filter subpixel normals into roughness. |
| 20 m | Read crossing paths, lane seams, scalloped banks and wind streaks. Merge close ribs to a directional sheen. Avoid persistent white dots or uniform mottling. |

- **Glints.** Few unambiguous points survive video compression. Start with 5–25 isolated peaks per megapixel of sunlit snow, 1–2 px across at 1080p, 1–4 frames at 60 Hz during a pan. Freeze world facets when the eye stops. Use the half-vector, sky visibility and pixel coverage. Fade towards zero by 15–25 m and in deep shade.
- **Wind and crust.** Give sheltered powder broad, quiet areas. On exposed shoulders use asymmetric ripples 0.15–0.8 m apart, 5–35 mm high, elongated 3–8× along a locally varying axis. Round the windward ramp and break the lee lip. Glazed crust carries a grazing highlight across several bumps, then fractures into 2–8 cm plates under load. Restrict roughness reduction to polished patches.
- **Piste.** L has adjacent smooth and churned lanes, short bright lips and discontinuous grey cuts. Fresh corduroy should follow a groomer path in 4–6 m passes. Try 35–55 mm pitch and 4–9 mm crest-to-trough, flatten 60–100% where traffic crosses. C shows how little stripe contrast survives at speed. Pitch could not be measured. Give a clean edge a 2–5 cm incision, a slipping board a 0.3–1.2 m swept scrape with material piled on its exit side. Let older cuts intersect.
- **Prints.** Try a 29–32 × 10–12 cm sole, 0.5–2 cm sink on pack, 4–10 cm in settled snow and 12–25 cm in soft deposits. First press heel, then flatten forefoot. Keep a steep load-side wall, a slumped toe exit and a pinched arch. Leave 3–15 mm crumbs inside, collapse 20–45% of the rim in irregular sectors. Raise the rest by 10–25% of depth. Narrow tread marks survive best on firm snow. Light the sun-facing wall and let the opposite lip cast a shadow of length depth / tan(solar elevation) on level ground, limited by the cavity. Retain sky bounce on the floor. B shows disturbed snow and adhesion better than a clean finished sole impression.

## Moving snow

P at 73.87–74.80 s shows the leading rider clearing a cloud that still obscures the old line as the following nose enters it. The front is dense, with gaps and a trailing translucent veil. C barely sheds snow during a clean edge change. S shows a brief local burst as the board swings. Exact slip angle, grain size and velocity cannot be recovered.

Proposed tuning at 8–12 m/s board speed. Speeds are outward and upward relative to stationary terrain, separate from forward carry. Alpha is per visible element before overlap.

| Event | Shape and launch | Persistence |
|---|---|---|
| Carve on pack | Narrow ribbon off the loaded rear edge, 1–2 m/s out, 0.4–1.2 up. Brief connected lip 1–3 cm thick breaking into 2–12 mm chips. | Break within 40–90 ms. Most land in 0.08–0.25 s. Almost no mist. |
| Braking skid | Whole engaged edge pushes a small wedge, then a broad fan opposite slip. 2–5 m/s out, 1–3 up. Mix grains with 1–5 cm plates. | 0.2–0.6 s ballistic flight, 0.4–0.9 s fine wake. Pulse with edge chatter. |
| Powder turn | Bow wave at nose, sheet curls outside knee, tail breaks into lobes. 2–6 m/s out, 2–5 up. 1–7 cm clods and unresolved dust. | 0.3–0.9 s clods, 0.8–2 s veil. Briefly obscure 50–85% of the background through the core. |
| Boot | Heel pushes a low ring, then toe carries some crumbs forward and sheds others behind. 3–20 mm pieces, 0.2–0.8 m/s sideways, 0.3–1.4 up. | 0.06–0.28 s flight. Leave a few grains on the rim until another contact. |

Use gravity near 9.81 m/s² for clods, alpha 0.7–1, tumble and settle. For fines render 8–35 cm density patches at alpha 0.025–0.10, grow 2–4× and advect towards local wind over 0.3–0.7 s. Start drift at 0.5–2 m/s in exposed areas, near zero in shelter. Feed intermittent streamers 2–15 cm above ridge crests. Increase fine radiance 2–4× within 15° of looking into sunlight, shadow the dense centre and soften depth intersections. Wind speed and scattering are design assumptions.

## Camera

- L shows a stable distant horizon and very fast near-field flow. S includes arms, nose and a moving shadow when looking down. Start at 95–105° horizontal walking and 105–115° riding, about 63–73° and 73–83° vertical at 16:9. Keep geometry stable through speed changes. Place eyes 1.62–1.72 m above the compressed walking surface and 1.25–1.55 m over the board depending on flexion.
- H suggests roughly 1.7–1.9 contacts/s from repeated audio bursts. Start with ±18–25 mm vertical per step, ±15–25 mm lateral per full stride, ±0.3–0.7° roll. Let the head settle 60–100 ms after loading. Vary timing ±5% with depth. Stabilize gaze independently. Riding should retain 2–6° slow bank, 0.1–0.35° irregular 7–16 Hz vibration on hard pack and a 1–2° damped landing impulse over 0.2–0.4 s. Reduce vibration 70% in powder.
- P retains both bright and shaded patches through a turn. Meter the central ground and horizon, exclude tiny highlights. Try 0.2–0.4 s time constant entering sun, 0.6–1.1 s entering shade, ±0.7 EV travel. Hold white balance for 3–8 s across a shadow. Keep daylight whites within ~10 codes between channels on L-like terrain. Preserve lamp warmth at night.
- Use velocity blur equivalent to 1/250–1/500 s in sun and 1/60–1/120 s at night, cap at 8–14 px at 1080p. Keep the horizon crisp. Allow a 2–6 px halo on hot lamp cores, broad veiling glare only near the sun as in G. Try ≤1 code RMS daylight noise and 2–4 in night shadows. Exact lens, stabilization, shutter, sensor noise, exposure and white balance were unavailable.

## Sound

Browser analysis of B, H, O, P and N used 2048-point FFTs at roughly 50 ms intervals, summing power in bins 2–11, 12–42, 43–127 and 128–359. At 48 kHz these approximate 47–281 Hz, 281–1008 Hz, 1–3 kHz and 3–8.4 kHz. Treat levels as relative within each upload. Wind, mic processing, edits and clothing cannot be isolated.

H has upper-mid peaks at 260.32, 260.70, 261.51, 263.17, 263.70, 264.15, 264.78 and 265.92 s among others. The spacing suggests a walking pulse with multiple events per foot. B has a cluster at 58.02–58.18 s followed by another accent at 58.57. At 58.18 the four bands read roughly −33/−27/−32/−47 dB against −40/−45/−52/−52 at 55.04. P at 74.78 is bass-heavy (−28/−39/−47/−56). N at 85.21 has much more upper-mid energy relative to bass (−32/−30/−33/−42).

**Suggested sound design**, with timing relative to one heel strike. Phase labels and pitch bands are hypotheses, not isolated recordings.

| Phase | Time | Character |
|---|---|---|
| Heel | 0–45 ms | Muted 80–220 Hz impact and a short brittle tick on crust. |
| Compression | 30–180 ms | Dense overlapping 250–1000 Hz crunch, broadening with sink and weight. |
| Loaded sole | 100–300 ms | Intermittent 1–3 kHz friction squeak or several 2–6 kHz cracks. Avoid a fixed musical pitch. |
| Toe release | 350–550 ms | Quieter 0.7–4 kHz scrape and 50–120 ms crumb tail, possibly overlapping the other heel. |

Cold dry pack should squeak more under twist. Deep powder softens the onset, extends the low compression by 80–150 ms and attenuates highs 4–8 dB. Crust snaps in 2–4 irregular transients before the softer collapse. Firm travelled snow shortens the sink and emphasizes sole drag. Tie each change to contact pressure and slip.

For the board, keep a continuous speed-driven low rush, add a narrow loaded-edge hiss, open 1–5 kHz by 6–10 dB on skid, then muffle it as the nose submerges. Drop contact sound in air while retaining wind. Between steps keep a sparse wind bed 18–30 dB below nearby impacts, varying slowly with shelter. Avoid filling every pause. Quiet alpine ambience and temperature-specific pitch were not independently verified.

## Ranked comparison with Open Snow

Ran `node tools/shots.mjs /tmp/open-snow-ref '' ride,ui,time` unchanged. Twelve views, zero console problems. Carve, skid and air reported 30, 28 and 42 km/h. All three are chase views. The fixed 08:42 rider-eye shot is the closest ground-level comparison. No walk sequence, floodlit piste or moving first-person ride was captured. Median RGB in x 180–1299, y 675–899 of the 1512 × 982 JPEGs was 179/189/207 for carve, 183/193/210 for skid and 169/186/212 for the 16.4 h glacier. These mixed regions include tracks or riders, and lighting differs from L.

The checkout changed during review. The captures precede the switch from 4 cm tracks and two spray classes to 2 cm GPU tracks, walking, groove shadows and three spray classes. I re-read terrain-view.js and spray.js after those changes. The ranking describes the captured baseline. Items already addressed in code are verification targets for a new render.

| Rank | Tell and evidence | Concrete change or acceptance test |
|---|---|---|
| 1 | The entire rider floats ahead of the eye in all ride views. The follow offset starts at 4.3 m. | Add a board POV at 1.25–1.55 m, about 110° horizontal. Verify nose, forearm and shadow agree when looking down as in S. |
| 2 | Vast smooth blue foreground in ui_ride and carve loses all speed cues. L has worn lanes even in bright light. | Seed older crossing cuts and 0.3–1.2 m scrape patches across 20–40% of busy pistes. Keep some uninterrupted lanes. |
| 3 | The glacier foreground stays uniformly pale while the distant range approaches white. | Match a sun/shadow pair in one exposure. Aim for 4–5× linear luminance separation, sun green 205–235, shade 85–145. Test under comparable light before changing gain. |
| 4 | The carve leaves a broad dark painted stripe. The captured shader shaded depth without displacing the surface. | Check the new displaced grid at grazing angles. Resolve a 2–5 cm cut with ≤1 cm local spacing or analytic edge coverage. Reduce depth-only darkening once self-shadow is present. |
| 5 | Carve and skid show scattered round puffs disconnected from the edge. | Keep the new particle classes. Link neighbouring emissions for 40–90 ms into a thin broken sheet. Limit clean-cut rise to ~7 cm and allow braking fans up to ~45 cm. |
| 6 | In shade the ground is almost blank, while the dawn foreground looks evenly mottled. | Separate aggregate normals from broad relief. Target 2–5 codes local RMS at 1.5 m in light, then filter individual grains away by 5 m. Verify at native scale against the 0.67 render scale. |
| 7 | Corduroy phase comes from world position dotted with a changing slope direction. The 83.776 rad/m cosine gives 75 mm spacing and can turn discontinuously. | Bake continuous across-pass coordinates, start at 45 mm pitch, fade below two pixels per period and erase under traffic. |
| 8 | The unbroken smooth crest at 16.4 h lacks wind lips. The shader uses one fixed wind orientation. | Bend the wind axis over 10–40 m, displace exposed lee lips 5–35 mm, leave sheltered hollows quiet. |
| 9 | The older plume is uniformly lit. New fine particles still drift with a constant world acceleration. | Verify a 0.8–2 s translucent wake crossing the P-like shadow boundary. Couple drift to local 0.5–2 m/s wind and limit backlight gain to 2–4×. |
| 10 | The original 4 cm grid could barely describe a boot. Even the new 2 cm grid undersamples the ~29 mm tread period. | Add ≤5 mm near-field tread detail, collapse 20–45% of rims and keep 3–15 mm crumbs. Check heel and toe contact separately. |
| 11 | Sparkle cells change in powers of two and survive towards 90 m. This risks popping in motion. | Blend adjacent scales, anchor facets in world space and test 5–25 peaks/MP with zero idle flicker and a 25 m cutoff. |
| 12 | The chase FOV expands from 56° to 72.8° vertical. Ground contact has little effect on gaze. | Hold POV FOV within ±2°. Drive 0.1–0.35° vibration by surface load. Retain the new walker's 21 mm bob and 17 mm sway as starting values. |
| 13 | The 21 h village has luminous windows but little warm spill across the blue snow. | At existing light sources add 3–8 m falloff pools, contact shadows and restrained halos. In a lit lane test N-like 155/142/132 snow. Keep unlit mountain terrain dark. |
| 14 | Nine terrain visibility probes cannot see glare or a filling plume. A fixed saturation multiplier of 1.22 can exaggerate twilight blue. | Add image luminance percentiles, asymmetric 0.3/0.9 s adaptation and a 3–8 s white-balance hold. Check clipping below 1% on ordinary piste snow. |
| 15 | Temporal upscaling alone gives no controlled shutter response. A still cannot establish shake or ghosting. | Test a 60 Hz lateral pass with 1/320 s equivalent blur in sun. Keep near streaks under 8 px and reject history on newly revealed spray and track edges. |

For the next review, record the same short route from eye height in sun, across shade and under flat sky. Stop, look back at the cut, then walk across it. Compare the paired light patches, print silhouette, wake persistence and step timing before tuning the colour grade.
