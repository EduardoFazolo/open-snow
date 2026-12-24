# Open Snow rider

The rider, clothing, gear, board graphic, visor panorama and riding animation are original. The walk uses statistics derived from six CMU recordings. No raw clips, performer likenesses, brands or external meshes are distributed.

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

[CMU terms](https://mocap.cs.cmu.edu/) allow research and inclusion in commercial products and prohibit direct resale of the data, including converted data. The [FAQ](https://mocap.cs.cmu.edu/faqs.php) permits copying, modification and redistribution. CMU requests acknowledgement and a citation if publishing results.

Build tools are Blender 5.2 (GPL), Python (PSF), NumPy (BSD-3-Clause), Pillow (MIT-CMU) and Node.js (MIT). The runtime uses the project's three.js (MIT). The viewer uses Vite (MIT), Puppeteer Core (Apache-2.0) and a local Google Chrome installation. None of these tools is packaged in the asset files.

## Fabric scans

[Poly Haven](https://polyhaven.com/license) publishes these photographs and maps under CC0 1.0. Photography by colormass, processing by Rico Cilliers. The bake uses diffuse and OpenGL normals, recoloured for this outfit. Nominal repeats from the source dimensions are [Stretch Poplin](https://polyhaven.com/a/stretch_poplin) at 291 × 281 mm on the shell, [Bi Stretch](https://polyhaven.com/a/bi_stretch) at 265 × 264 mm on the trousers and [Scuba Suede](https://polyhaven.com/a/scuba_suede) at 285 × 279 mm on the glove backs. The panel dimensions approximate a 470 mm sleeve circumference, 1180 mm jacket circumference, 590 mm trouser circumference and 278 mm glove circumference. Taper, small trim pieces and joint compression locally change that scale.

For the bake, keep the six 1k JPEGs outside the repository. Name each pair `<asset>_diff.jpg` and `<asset>_nor_gl.jpg`, using the three linked asset IDs. Pass that folder to `maps.py`. The RGB channels of `weave.png` hold the separate high-frequency diffuse residuals. A single repeating sample restores them at close range, with linear contrast gain of 2.25 on trousers and 1.48 elsewhere on the centred residual. Jacket and sleeve roughness are 0.86 and 0.87. The sleeve narrows across its width by up to 15% between wrist and shoulder. The trousers use 0.96 roughness. A fine diagonal welt crosses the front of the knee panel. A wider sleeve blend and shallower inner folds spread compression around the elbow. The normals are filtered into the garment atlas. Elbow and knee compression is biased to the inside of each bend. A 64 mm occlusion bake limits how much of the neutral pose remains on the moving shell.

## Runtime

Figure starts fetching assets in its constructor. Await `play.figure.load()` before dismissing the loading screen. Play supplies world translation, heading, slope and flips. Keep the current scene attachment, camera and shadow calls. The 1.56 m board runs along Z with its nose at negative Z. Both boots stay fixed to the deck, 57.6 cm apart. Knees use separate bend directions and hip heights. Edge, speed, skid, tuck, impact and spin drive the pelvis, shoulders and hands. During flight the board rolls with the feet and the rider draws the nose up and across the flight path.

The rider uses one indexed SkinnedMesh with 65,413 vertices, 110,936 triangles, 28 bones and two MeshStandardNodeMaterial variants sharing textures. It draws once per pass. The complete asset set is 6,664,558 bytes. Estimated resident geometry and mipmapped textures total 28.3 MB before driver overhead. The binary begins with three little-endian uint32 values for vertex count, end of equipment indices and end of body indices. Each vertex holds 12 float32 values for XYZ, normal XYZ, UV, baked visibility, two bone indices and the second bone's weight. The remaining data is a uint16 triangle list.

Two 1024-square atlases store sRGB dye and linear tangent normals. A 512-square atlas carries linear roughness (G) and metalness (B). All three use trilinear mip filtering with 4× anisotropy. A separate 512 × 2560 sRGB print maps the original layered ridge design, scratches and edge snow in deck coordinates. The deck uses a Fresnel clear-coat approximation. The visor, steel and deck sample the live sky by world reflection direction. Local terrain sun visibility attenuates the visor and shifts its reflection toward blue in shade. The visor blends into an original cylindrical ridge and snow apron near the horizon. The ridge is illustrative and does not sample the local terrain. The game supplies the radiance lookup through `game.terrain.skyAt`. Hosts can set `figure.skyAt` before the first shader build, as the isolated viewer does. Snow on the knees, cuffs and boot uppers is baked. Seam cords and pocket welts follow sampled cloth profiles and share their joint weights. Compression folds are sculpted across the knee and elbow weight gradients. They compress and fan out with the joint. The jacket centre zip has 188 individual teeth. The hood lip turns inward and the helmet has a separate liner. Each glove has four curved finger stalls and an opposed thumb, with wrist rotation driven by gait or balance. Bones 18–25 pivot the four finger stalls on each glove individually. The thumbs remain with the palm. Bones 26–27 move loose fabric between ankle and knee. Their third weights come from bind height at load time, so the first-person mask still classifies each trouser by its shin and thigh. Neither the cloth nor the hands have a collision solver. Deep compression can still cause intersections at the hem.

## Motion study and joint curves

I inspected successive frames of [Justaride’s softboot turns, 2:20–2:23](https://www.youtube.com/watch?v=9m-UOv-UuX0&t=140s). The rider rises briefly between edges. One hand trails low while the board moves across under the torso. In [Snowboard Addiction’s jump lesson, 0:24–0:31](https://www.youtube.com/watch?v=okIzkg4fplA&t=24s), the hips sink before the lip and the arms open as both legs extend. The following freeze frame is excluded from timing. Both videos were visual references only. No footage or motion data is distributed. The stop, aerial grab and landing curves are design choices.

The rig projects velocity change per second minus gravity across the board, including sideslip. The target is atan(a/9.81). Deck roll is independent of the body's inclination. The pelvis is positioned relative to the contact rail in the inclined frame. The distance to the ankle follows the law of cosines for the requested knee bend, with each knee bending toward its own boot toe. The upper body responds to steering before the filtered edge changes sign. Arm targets have separate damped responses.

On the flat test slope, the table independently measures acceleration from successive Rider velocities. Inclination is measured from the support point to a mass estimate using 52% trunk, 8% head, 10% hands as a proxy for the arms, 20% thighs and 10% lower legs. The support point moves from the deck centre to the rail by 19° of roll. This is a rig estimate. It excludes equipment mass. Positive angles indicate toeside. No inclination is reported in flight.

The 12 turn samples agree within 2° after rounding. For the full 60 Hz trace run `ALL_FRAMES=1 node tools/rider/angles.mjs`. At 0.50 s Rider's grip limit changes the target from −33° to +20° in a frame. The pose limits angular travel to 8 rad/s and reaches −24° on that frame. The mismatch exceeds 3° through 0.62 s and briefly again at 1.67–1.70 s. The underlying point mass has no rotational inertia. Pose measurements alone cannot settle how quickly a real rider could change edges here.

The table samples the resulting skeleton in degrees, rounded to the nearest degree. Run `node tools/rider/angles.mjs` to regenerate it. Times in seconds match the side and rear sheets, read left to right. Each pair is front/rear. Ankle measures shin tilt toward the toes in the boot frame. Knee and elbow measure bend from straight. Thigh measures inclination from the surface normal. Hip measures the 3D angle between thigh and torso. Shoulder and head yaw are projected about local up, from facing the toes toward the nose. Spine twist is shoulder yaw minus pelvis yaw. These are rig measurements, with no anatomical calibration. In particular the rear shin can reach 70° in the grab.

The turn begins on heels, changes to toes at 0.32 s and returns toward heels at 1.65 s. The stop starts at 8 m/s and applies full brake at 0.10 s. The jump releases at 0.40 s, draws up through 0.83 s and lands between 1.17 and 1.33 s. Each run uses a flat piste, 120 Hz physics and 60 Hz pose updates. Cameras follow travel yaw and rider translation, including height. The walking inspection restores the helmet in the viewer only.

| Run | s | a (m/s²) | atan(a/g) | Inclination | Deck | Ankle | Knee | Thigh | Hip | Spine | Shoulders | Elbow | Head |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| turn | 0.00 | -13.82 | -55 | -54 | -45 | 4/11 | 60/66 | 99/99 | 66/55 | 11 | 18 | 62/50 | 89 |
| turn | 0.23 | -13.87 | -55 | -53 | -46 | 7/15 | 67/74 | 103/104 | 72/61 | 13 | 20 | 36/50 | 91 |
| turn | 0.47 | -7.54 | -38 | -36 | -29 | -11/0 | 23/37 | 62/65 | 40/38 | 11 | 20 | 74/45 | 76 |
| turn | 0.70 | 9.03 | 43 | 41 | 43 | 12/16 | 21/20 | 39/43 | 17/15 | 6 | 14 | 65/60 | 68 |
| turn | 0.93 | 11.59 | 50 | 48 | 55 | 7/14 | 24/28 | 43/44 | 18/20 | 4 | 11 | 74/78 | 57 |
| turn | 1.17 | 12.12 | 51 | 50 | 57 | 10/19 | 34/41 | 40/39 | 27/27 | 5 | 12 | 74/89 | 55 |
| turn | 1.40 | 11.93 | 51 | 50 | 59 | 9/14 | 34/35 | 39/42 | 26/25 | 4 | 11 | 74/92 | 57 |
| turn | 1.63 | 11.55 | 50 | 49 | 58 | 8/8 | 30/25 | 40/46 | 21/21 | 3 | 10 | 74/79 | 63 |
| turn | 1.87 | -2.91 | -17 | -15 | -9 | 0/1 | 27/24 | 36/34 | 28/22 | 20 | 30 | 44/78 | 92 |
| turn | 2.10 | -5.79 | -31 | -29 | -24 | 2/7 | 42/46 | 63/62 | 47/40 | 21 | 30 | 40/59 | 92 |
| turn | 2.33 | -6.65 | -34 | -33 | -28 | 6/11 | 53/56 | 74/73 | 58/49 | 20 | 29 | 39/60 | 91 |
| turn | 2.57 | -6.76 | -35 | -33 | -28 | 4/8 | 50/50 | 72/70 | 55/45 | 16 | 24 | 49/48 | 89 |
| stop | 0.00 | 0.00 | 0 | 1 | 0 | 12/16 | 31/31 | 22/20 | 30/24 | 16 | 26 | 43/46 | 83 |
| stop | 0.17 | 4.11 | 23 | 22 | 24 | 11/21 | 20/25 | 23/26 | 22/11 | 16 | 37 | 54/74 | 93 |
| stop | 0.33 | 5.41 | 29 | 28 | 40 | 13/23 | 50/49 | 19/25 | 39/22 | 21 | 51 | 62/86 | 123 |
| stop | 0.50 | 5.57 | 30 | 30 | 43 | 16/24 | 61/56 | 19/26 | 48/25 | 23 | 58 | 61/75 | 141 |
| stop | 0.67 | 5.53 | 29 | 29 | 43 | 19/28 | 69/63 | 20/25 | 54/29 | 24 | 60 | 61/62 | 146 |
| stop | 0.83 | 5.45 | 29 | 29 | 43 | 21/29 | 73/65 | 20/25 | 57/31 | 24 | 59 | 61/66 | 148 |
| stop | 1.00 | 5.31 | 28 | 29 | 42 | 23/32 | 76/69 | 22/24 | 61/36 | 23 | 58 | 61/75 | 149 |
| stop | 1.17 | 4.79 | 26 | 27 | 39 | 25/33 | 78/71 | 23/23 | 63/40 | 22 | 52 | 62/82 | 142 |
| stop | 1.33 | 3.57 | 20 | 21 | 30 | 22/25 | 61/53 | 18/21 | 50/32 | 23 | 46 | 63/74 | 125 |
| stop | 1.50 | 0.00 | 0 | 1 | 6 | 16/17 | 48/40 | 27/24 | 41/28 | 25 | 41 | 47/48 | 107 |
| stop | 1.67 | 0.00 | 0 | 0 | 1 | 14/14 | 36/28 | 23/20 | 33/22 | 20 | 31 | 44/43 | 94 |
| stop | 1.83 | 0.00 | 0 | 1 | 0 | 13/12 | 32/24 | 21/18 | 29/20 | 17 | 27 | 43/43 | 87 |
| jump | 0.00 | 0.00 | 0 | 1 | 0 | 14/23 | 39/46 | 28/26 | 38/32 | 16 | 27 | 43/51 | 83 |
| jump | 0.17 | 0.00 | 0 | 1 | 0 | 18/30 | 51/61 | 37/33 | 50/43 | 21 | 32 | 43/77 | 85 |
| jump | 0.33 | 0.00 | 0 | 1 | 0 | 23/35 | 63/73 | 44/39 | 61/52 | 20 | 32 | 43/77 | 86 |
| jump | 0.50 | 0.00 | — | — | 0 | 21/25 | 44/50 | 29/27 | 40/35 | 18 | 29 | 94/73 | 86 |
| jump | 0.67 | 0.00 | — | — | -4 | 38/56 | 113/106 | 79/53 | 106/90 | 7 | 8 | 99/19 | 85 |
| jump | 0.83 | 0.00 | — | — | -6 | 35/66 | 123/119 | 94/58 | 138/115 | -11 | -13 | 91/40 | 84 |
| jump | 1.00 | 0.00 | — | — | -6 | 37/70 | 125/119 | 93/56 | 140/116 | -13 | -15 | 85/48 | 85 |
| jump | 1.17 | 0.00 | — | — | -1 | 23/24 | 57/51 | 38/26 | 76/61 | 10 | 16 | 64/69 | 86 |
| jump | 1.33 | 0.00 | 0 | 2 | 0 | 18/23 | 44/44 | 28/25 | 42/33 | 20 | 31 | 43/83 | 86 |
| jump | 1.50 | 0.00 | 0 | 0 | 0 | 31/39 | 82/87 | 52/51 | 72/65 | 17 | 28 | 46/64 | 86 |
| jump | 1.67 | 0.00 | 0 | 2 | 0 | 23/30 | 61/64 | 39/38 | 63/54 | 16 | 27 | 57/79 | 84 |
| jump | 1.83 | 0.00 | 0 | 1 | 0 | 13/17 | 34/33 | 23/21 | 36/27 | 15 | 27 | 43/59 | 84 |

Full braking briefly unloads the legs. As sideslip builds, the deck reaches about 43.5° and the rider sinks with load changes and small vibration. The stop follows Rider's return to zero slip at rest. A jump starts with the hips shifting toward the tail. On release the nose lifts, the rear knee stays soft and the arms open unevenly. Landing starts with ankle motion over 45 ms. Knee compression starts after 25 ms, peaks by 145 ms and releases through 440 ms with a small rebound. The torso follows a damped hinge. The board has no independent tail flex or tail contact constraint.

The shell uses the terrain’s `skyLight` for diffuse irradiance and the existing directional key for direct light. The isolated viewer retains its studio hemisphere. The exposed steel bevel runs out 0.50–0.59 mm over a 0.75 mm rise. The dark sidewall meets it at that height. The sky reflection on steel is reduced to 13%. The tip rises 57 mm above the running surface. A low sun still projects the raised tips and binding highbacks beyond the legs. Cubic profile interpolation and denser circumferential rings smooth the close-up cloth. The hood follows delayed torso yaw and wind pressure. The gathered hem follows the pelvis more closely in a tuck. A folded return joins the exact shell edge to a ring embedded in the pelvis, blending from the hem bone to the pelvis bone. The trouser inserts ripple with separate phases.

## Helmet view and walking

Play already calls `headless()`, `eye()` and `updateWalk()`. The interior material keeps the `ahead` uniform. When looking ahead in goggles, it discards the entire interior body, including hands and legs. Walking and looking down restore the full outfit below the collar. The draw range excludes the head, hood and collar in first person and the board and bindings on foot. The shadow override always includes the head.

### Walk derivation and limits

The six [CMU 07 walk conversions](https://github.com/adventuring/mocap/tree/f80c3e254b375ed1ce5aa47cdcf62c46fb52a7cf/CMU/7.walk) are 07_01, 02, 03, 06, 07 and 08. Horizontal displacement over duration gives 1.345, 1.311, 1.005, 1.225, 1.315 and 1.354 m/s respectively, assuming centimetres and 120 Hz. The BVH reader skips the calibration row, follows the declared rotation orders and uses the subject's fixed segment offsets. The right ankle's maximum forward excursion defines cycle zero. Seven complete strides pass the duration filter.

The original CMU ASF endpoint timed out. The converted skeleton gives 33° of knee flexion at the forward ankle extremum and about 47° during loading. Its low hip and altered limb proportions make its leg trajectories unsuitable here. The reducer retains only pelvic tilt and yaw, abdomen and chest yaw, arm swing and lateral motion. The mean and first standardized stride variation mode are filtered and reduced from 128 to 32 samples. The mode varies continuously during playback.

#### Clinical reference

The five-percent samples in `src/body.js` interpolate published phase landmarks for ordinary adult walking. Intermediate values are estimates. Positive angles indicate hip flexion relative to the pelvis, knee flexion and ankle dorsiflexion. A periodic cubic interpolant joins the samples.

* [Kinesiology of Walking, chapter 15, figure 15-15](https://clinicalgate.com/2015/03/18/kinesiology-of-walking/) places hip flexion at 30° at contact, extension at 10° before toe-off and hip flexion near zero at toe-off. Knee flexion rises from 5° to 15–20° in loading, approaches extension around 35%, passes 35° at toe-off and reaches 60° by 73%. Ankle dorsiflexion reaches 10° before a 15–20° plantar flexion peak.
* [Normal and pathologic gait, figure 5-1](https://musculoskeletalkey.com/normal-and-pathologic-gait/) gives knee landmarks of 0°, 18°, 5°, 40° and 60°, a hip arc from 35° flexion to 10° extension and ankle extremes of 10° dorsiflexion and 20° plantar flexion. [Zhang et al., table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC7160724/#tab1) report 16°, 5° and 67° for the first three knee extrema in the 1.3 m/s Winter/Li row. The chosen swing peak is near 71%, with extension already underway at 75%.
* [The Human Pelvis, figure 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC5545133/) reports typical list excursions of 6–11° and observed rotation excursions of 4–16.8°. The conversion's 13° list peaks near heel strike, so the replacement starts level and drops the free side by 4°. Posed yaw spans 12.2–14.6° across eight firm strides.
* Chapter 15 gives about 7–9° total shoulder girdle rotation, 25° arm extension and 10° flexion, and 20–45° elbow flexion. The CMU shoulder mean spans 10.9°, so the rig scales its amplitude to 74% while preserving timing. The resulting strides span 6.4–10.3°. Arm swing reaches 24.4° back and 14.6° forward. The converted elbow's 38–65° becomes 21–39°. Abdomen yaw stays within 4.4° of forward. The chapter's 3–5° per direction for lumbar motion is only a scale check because an absolute abdomen yaw and an intervertebral angle use different frames. The variation mode was checked against the resulting excursions, without fitting a population distribution.

Walker supplies the 20 cm print spacing and terrain normals. The sole rolls about a planted heel or toe. In swing the ankle blends toward the clinical leg arc. Boot pitch reduces plantar flexion, and powder adds lateral clearance, flexion and a delayed release. Both leg links scale equally to reconcile the target bend with contact and pelvis height. The level firm run uses factors of 0.926–1.011. The 0.92–1.08 fit limits can leave residual error on uneven terrain. The head follows Walker's separate camera motion.

Run from the repository root with the six BVH files in an external directory. The first command rewrites the generated section of `src/body.js` and saves the raw means outside the project.

```sh
out=/tmp/open-snow-r10b-motion
python3 tools/rider/derive.py /tmp/open-snow-cmu8
node tools/rider/sanity.mjs
node tools/rider/sequences.mjs "$out" walk powder
python3 tools/rider/compare.py /tmp/open-snow-cmu8 "$out"
CLEAN=1 DPR=2 node tools/shots.mjs "$out" '' walk
```

The sanity check resamples each complete right stride at 1% intervals after two seconds of warmup at 120 Hz. Eight strides per surface passed. Firm knee flexion averaged about 5.6° at contact, 18° under load, 5.5° in late stance and 61.4° in swing. Hip excursion was 38–40°. The largest angular step across both surfaces was 4.59°. Estimated centre-of-mass excursion relative to changing snow depth was 37.8–38.7 mm on firm snow and 42.8–46.3 mm in powder. The plot compares phase means to the specified targets. It measures fit to the animation inputs and does not establish accuracy on new subjects.

The powder regression required two passes on the same route, followed by a stop and a half turn. An unprinted rest position inherited the full previous sink (about 18 cm). An old footprint exposed a triangular strip of the buried right sole while the rim poked through the left upper. The isolated boots showed both shapes against the snow and neither when raised clear. New rest contacts without a corresponding print now sink at most 36 mm. Recorded moving contacts still use Walker depth. The boot shaft turns with the shin above the tongue while the lugged sole stays on the foot transform.

Play supplies the board orientation including slip. Figure uses signed slip for uphill edge pressure, knee flexion and shoulder rotation toward travel. The board sits about 13 mm into the reference piste at the loaded rail, with extra penetration in softer snow. This estimates the groove from surface type and lean. There is no GPU track-depth readback, so prior crossings and irregular snow can change the visible contact.

## Motion vectors

The main pass requests `mrt({ output, velocity })`. In three.js 0.188, `NodeBuilder.needsPreviousData()` detects that attachment. In `src/nodes/accessors/Skinning.js` inside three, the first skeleton update in each animation frame copies the old matrices before updating the bone texture. Lines 288–290 skin `positionPrevious` with the previous matrices and inverse bind transform. VelocityNode then uses the previous camera and object transforms. Keep the built-in velocity output. A static world-position override would lose joint motion.

The WebGPU check renders the shadow override and a two-target velocity pass in four consecutive animation frames. It verifies that all 28 matrices in the previous palette equal the preceding draw's current palette and that the pose changed. Multiple synchronous draws in a single animation frame reuse a pose. This check covers the animation inputs to velocity, without measuring temporal reconstruction quality.

## Rebuild and verify

Run from the repository root with Node available to Blender for the occlusion bake.

```sh
python3 tools/rider/maps.py /tmp/r9scan.4ft4af
blender -b --factory-startup -t 2 --python-exit-code 1 -P tools/rider/model.py
node tools/rider/motion.mjs
node tools/rider/angles.mjs
node tools/rider/sequences.mjs /tmp/open-snow-r11-motion turn stop jump
node tools/rider/verify.mjs /tmp/open-snow-rider-final
node tools/rider/sanity.mjs
node tools/rider/gait.mjs /tmp/open-snow-gait
node --test tests/*.test.js
CLEAN=1 DPR=2 node tools/shots.mjs /tmp/open-snow-r11-motion '' pov,walk,ride
```

The gait check saves eight in-game phases for each surface and the repeated powder route. Add `--debug` to isolate the snow, raised rider, boots and remaining clothing after the turn. The detail viewer saves the board, binding, glove, palm and helmet alongside full poses.

The 200 ms sliding-window check measured at least 29 mm of movement in a wrist or the pelvis in each sampled run. Peak stop roll was 43.50° and landing compression above 0.38 lasted 250 ms. The CPU check also covers 540 riding frames, 2,880 walking frames on tilted surfaces, a stopped half turn and 15 planar rail contacts including both braking directions. The 37 loaded contacts had less than 0.01 mm drift at the active heel or toe pivot in CPU transforms. At the held grab the four skinned finger surfaces came within 1.2–2.8 mm of the bevel between the bindings. This measures proximity and cannot rule out local intersections. The 5,000-iteration Node loops for pose, world matrices and skeleton (including Walker stepping on foot) each averaged below 0.03 ms per update on the development machine. These exclude rendering and terrain shader displacement. Other programs shared the GPU during captures, so the 1.2 ms GPU budget remains unverified.
