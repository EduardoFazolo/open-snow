# Snow Trip Simulator rider

The walk uses statistics derived from six CMU recordings.

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

[CMU terms](https://mocap.cs.cmu.edu/) allow research and inclusion in commercial products and prohibit direct resale of the data, including converted data. The [FAQ](https://mocap.cs.cmu.edu/faqs.php) permits copying, modification and redistribution. CMU requests acknowledgement and a citation if publishing results.

Build tools are Blender 5.2 (GPL), Python (PSF), NumPy (BSD-3-Clause), Pillow (MIT-CMU) and Node.js (MIT). The runtime uses the project's three.js (MIT). The viewer uses Vite (MIT), Puppeteer Core (Apache-2.0) and a local Google Chrome installation. None of these tools is packaged in the asset files.

## Fabric scans

[Poly Haven](https://polyhaven.com/license) publishes these photographs and maps under CC0 1.0. Photography by colormass, processing by Rico Cilliers. The bake uses diffuse and OpenGL normals, recoloured for this outfit. Nominal repeats from the source dimensions are [Stretch Poplin](https://polyhaven.com/a/stretch_poplin) at 291 × 281 mm on the shell, [Bi Stretch](https://polyhaven.com/a/bi_stretch) at 265 × 264 mm on the trousers and [Scuba Suede](https://polyhaven.com/a/scuba_suede) at 285 × 279 mm on the glove backs. The panel dimensions approximate a 470 mm sleeve circumference, 1180 mm jacket circumference, 590 mm trouser circumference and 278 mm glove circumference. Taper, small trim pieces and joint compression locally change that scale.

For the bake, put the six 1k JPEGs in a folder. Name each pair `<asset>_diff.jpg` and `<asset>_nor_gl.jpg`, using the three linked asset IDs. Pass that folder to `maps.py`. The RGB channels of `weave.png` hold the separate high-frequency diffuse residuals. A single repeating sample restores them at close range, with linear contrast gain of 2.25 on trousers and 1.48 elsewhere on the centred residual. Jacket and sleeve roughness are 0.86 and 0.87. The sleeve narrows across its width by up to 15% between wrist and shoulder. The trousers use 0.96 roughness. A fine diagonal welt crosses the front of the knee panel. A wider sleeve blend and shallower inner folds spread compression around the elbow. The normals are filtered into the garment atlas. Elbow and knee compression is biased to the inside of each bend. A 64 mm occlusion bake limits how much of the neutral pose remains on the moving shell.

## Runtime

Figure starts fetching assets in its constructor. Await `play.figure.load()` before dismissing the loading screen. Play supplies world translation, heading, slope and flips. Keep the current scene attachment, camera and shadow calls. The 1.56 m board runs along Z with its nose at negative Z. Both boots stay fixed to the deck, 57.6 cm apart. Knees use separate bend directions and hip heights. Edge, speed, skid, tuck, impact and spin drive the pelvis, shoulders and hands. During flight the board rolls with the feet and the rider draws the nose up and across the flight path.

The rider uses one indexed Mesh and two MeshStandardNodeMaterial variants sharing textures. It draws once per pass. The complete palette, including fingertips, boots, skis and poles, has `DRAWN` bones in `src/motion/skeleton.js`. The packed corner and triangle counts come from `shell.bin`. The cuffs, trouser lining, camera and ski gear are added at load. The binary begins with three little-endian uint32 values for vertex count, end of equipment indices and end of body indices. Each vertex holds 12 float32 values for XYZ, normal XYZ, UV, baked visibility, two bone indices and the second bone's weight. The remaining data is a uint16 triangle list.

Two 1024-square atlases store sRGB dye and linear tangent normals. A 512-square atlas carries linear roughness (G) and metalness (B). All three use trilinear mip filtering with 4× anisotropy. A separate 512 × 2560 sRGB print maps the original layered ridge design, scratches and edge snow in deck coordinates. The deck uses a Fresnel clear-coat approximation. The visor, steel and deck sample the live sky by world reflection direction. Local terrain sun visibility attenuates the visor and shifts its reflection toward blue in shade. The visor blends into an original cylindrical ridge and snow apron near the horizon. The ridge is illustrative and does not sample the local terrain. The game supplies the radiance lookup through `game.terrain.skyAt`. Hosts can set `figure.skyAt` before the first shader build, as the isolated viewer does. Snow on the knees, cuffs and boot uppers is baked. Pocket welts follow sampled cloth profiles and share their joint weights. Compression folds are sculpted across the knee and elbow weight gradients. They compress and fan out with the joint. The single teeth of the zip and the sewn-on cords were taken off (`tools/rider/threads.py`): at riding distance they broke up into black dots. The hood lip turns inward and the helmet has a separate liner. Each glove has four curved finger stalls and an opposed thumb, with wrist rotation driven by gait or balance. Bones 18–25 pivot the four finger stalls on each glove individually. The thumbs remain with the palm. Bones 26–27 carry the high part of each snowboard boot around the ankle in foot coordinates. The tongue takes only part of the shin's turn. A sharp switch to the shin stretched the laces and subjected the upper to the trouser cut.

### Fitting the shell

`tools/rider/model.py` makes the shell in metres. The yoke runs from the collar over each shoulder. The inside edge of the sleeve cap lies under it, so the join stays covered as an arm goes up. Broad offsets over the shoulder blades, spine, chest and hips give shape under the moving folds. The knee projects in front, the calf behind and to the inside. The moving nets and the mesh share the `COAT` and `LEG` sections in `cloth.js`. The bake gets them from `pose.mjs` along with the stance. The top closes under the neck with two rings of its own. Keep the number of shades in the bake in step with the sections. The sleeve and hood still have separate inner and outer shapes. Update their `SLEEVE` and `BAG` nets with the cut. The pocket and seam of a trouser leg already follow the cloth in `sewn.js`. A second raised strip used to stick out at the knee.

The hood turns under at the shoulder blades. Its top folds back inside the bag, and only the front of that opening is held against the neck. The collar dips directly under the chin. Its drawcord stops sit on that same surface. The gaiter runs from inside the jacket, over the nose and cheeks, under the lens. Head parts share the lateral offset of the neck joint, including the optional helmet camera. Keep `HELMET` in `wardrobe.js` aligned with the crown in `model.py`. The camera foot and the snow fields in `caked.js` use that same centre and height.

The shell and the lower rubber edge follow one brow line. The vents are openings in the shell with an inset lip and a dark floor. The glass, rim and foam follow one curved perimeter around the bridge of the nose. Lens depth is a function of height and angle, independent of the height at which the rim cuts the glass. Tying depth to the distance from the rim bent the reflected horizon up at the bridge.

From below, the whole turned edge must share the same net as the trousers. Only the inner ring stays with the shin. From above, check both soft boots in bindings and the upper strap and liner on ski boots. When the rider has no board, keep the volume under his trousers with his shin too. Following a missing binding once pulled a point of cloth out past the side of the leg.

For the fixed poses, depth pictures and comparison with photographs, see [Measuring a model](MODELS.md). Check the game in sun and shade afterwards. The plain views leave out fine folds and the snow on him.

## Motion study and joint curves

I inspected successive frames of [Justaride’s softboot turns, 2:20–2:23](https://www.youtube.com/watch?v=9m-UOv-UuX0&t=140s). The rider rises briefly between edges. One hand trails low while the board moves across under the torso. In [Snowboard Addiction’s jump lesson, 0:24–0:31](https://www.youtube.com/watch?v=okIzkg4fplA&t=24s), the hips sink before the lip and the arms open as both legs extend. The following freeze frame is excluded from timing. The stop, aerial grab and landing curves are design choices.

### How the body moves (`src/motion/`)

Nobody poses the bones directly. Every movement (`ride.js`, `walk.js`, `sit.js`, the getting up in `fall.js`) fills in a *wish*: where hips, chest, head, hands, feet and board would like to be. One system, `carrier.js`, takes each joint there from where it is, with the speed it has. While a wish moves the way a body could, the joint follows it exactly. What no body could do (another movement begins, a landing in switch, a grab that is let go halfway) stays behind as a gap that a critically damped pull closes, with a limit on speed and push per joint. This is inertialization (David Bollo, GDC 2018; Daniel Holden's public articles on springs and dead blending) with human limits. So any movement joins any other at any moment and no transition is written anywhere.

`skeleton.js` is the one body all parts share: 17 segments with sizes, masses and joint limits. The jacket was modelled on one stiff trunk; at load its weights are spread over hem, belly and chest (bone 28), so the back bends in two places and the waist is no hinge. Knees are one angle about the line from hip to ankle and the neck works from the chest, so there is no pose in which a joint flips over.

Riding: `balance` in `body.js` gives the lean from the force across the board. The hips are then placed so that the weight of trunk, arms and legs stands over the loaded edge along that force. Pelvis and back share the bend, the chest stays taller than the legs, the head stays level with the world and looks down the line. A filter with the body's own inertia (`#sag` in `figure.js`) keeps the body moving while the snow pushes the board up or stops it: bumps and landings are absorbed by the legs, a hard landing deeper than a soft one. In the air the hips keep their flight and the board is drawn up; flips turn about the middle of the body. Riding switch is the same wish seen in a mirror. A snowboard boot holds the shin (24 degrees over the toes, then it gives a little): the carrier brings knee and hips back over the feet, which keeps the knees out of the snow in hard toe turns.

Partial trouble: `figure.knock({ part, impulse, point })` for a push that is no fall (trunks do it by themselves while riding past), `rider.stumble` and `stumbleSide` for a landing being saved, and any shoulder that comes near the snow puts its hand on it. `figure.pose({ board, head, state, t }, dt)` shows a measured moment of a film with the head as a firm target (`stance.js`).

### Falls

`ragdoll.js` is the physics: 17 rigid bodies, XPBD on a fixed 1/960 s clock, human joint limits, muscles with limited strength, snow that gives way and drags, trees and walls. `fall.js` is the will in it: reach for the snow, guard the head, go limp after a hard hit, bring the board round below the body, then sit up over the rear hand (lying on the back) or push up over the knees (face down). After a hard crash the first push fails. The body leaves furrows in the snow (`plough`). At that moment the carrier adopts the body exactly as it lies and moves, so there is no cut.

`figure.fall({ vel, spin, contact })` starts one from the motion of that instant. `figure.ragdoll` has `active`, `phase` (fall, slide, rest, rise), `center`, `velocity`, `heading`, `slide`, `hurry` (0..1, get up faster) and `steer` (`{ head: { p, q }, hips, board, strength }`, to follow a recorded fall). `figure.onContact` gets `{ point, normal, force, speed, part, material }` for each new hit; it reuses its objects. `figure.save(row, at)` and `figure.show(row, at, dt, time)` write and show the whole body as `Figure.size` numbers.

### The wardrobe

`wardrobe.js` holds everything he can wear, as numbers. `figure.outfit(o)` takes a name from `OUTFITS` (`own` everyday, `film` the rider of the helmet films, `baggy`, `slim`, `puffy`) or an outfit made up on the spot; what it leaves out is the everyday one's. Open the game with `?wear=puffy` to see one. Film rides switch by themselves.

```js
figure.outfit({
  jacket: { cut: jacket({ long: 0.13, wide: 0.02, sleeve: 0.016 }), fabric: 'shell', main: '#5d6b3c', lining: '#22241f' },
  trousers: { cut: trousers({ wide: 0.045, seat: 0.05 }), fabric: 'denim', main: '#c2b59a' },
  gloves: { fabric: 'leather', main: '#8a5a2e' }, head: { helmet: '#23262b' },
});
```

- **A cut** changes the one sewn model at heights along each section (metres). The fine model and the coarse nets go through the same `cut`, so a new shape moves by itself. The jacket keeps clear of whatever the trousers are wider and lower (`tubes` in `cloth.js`).
- **A fabric** is one line in `FABRICS`: weave, shine, soft pile, depth of the folds, filled tubes, how sharply it creases (`crisp`), how much light it throws back (`sheen`), how hard the seams pull (`sewn`), how much sun shines through (`thin`), stiffness, weight, how much snow sticks. Any fabric goes on any garment.
- **Gloves** hang on no net. `GLOVE` in `wardrobe.js` is their sewing pattern, back and palm laid flat in metres; an outfit brings its own with `gloves: { pattern: { back, palm } }`. `onGlove` in `sewn.js` gives every corner its place on the sheet of seams (the empty columns beside the sleeves, twice as large) and the depth of its creases, deepest at the joints. The same `relief` in `shell.js` draws them, so any fabric works on a glove. `slim` on the gloves is how many metres the fingers and thumb go in (0.0035 unless the outfit says otherwise; more for a thin glove, 0 for a thick one).
- **Limp or firm**: `stiff` below 1 lets a cloth fall onto him instead of standing round him like a tube (twill has 0.35); the two lowest rows of a net stay firmer, as a hem sewn double does. `spare` in a cut is how much more cloth there is than leg, so trousers bag at the knee; `stack` is as much again in the lowest quarter, where it gathers on the boot. `knee` cuts them closer round knee and calf, `hem` wider over the boot: without these a leg in the air is a tube, with too much of them (14 and 13 mm) it is a bell with a pinched calf. The hem lies on the back of the binding and the tongue of the boot (the last tube of the legs, on the bones of the bindings). Limp cloth is squeezed everywhere, so give it a low `crisp` (twill 0.00095): below 0.0016 the folds get rounder too. With sharp folds and pile (`fuzz`) on top, limp twill looked like a tarp with pale ridges.
- **Edges**: `thick` in a fabric is how far hem, cuffs, collar, hood and trouser ends stand out where they are turned in and sewn. `edges.js` finds the open ends of the model all the way round, rolls them once when the outfit is put on and tilts their light, so a ride pays nothing for it. It also gives the trousers an inside: every new corner keeps the light of the one it was copied from, or it would move with another fold and tear open.
- **A sewing pattern** is a list of lines (seam, stitch, zip) and patches (pockets) at a height and a turn round him: `SHELL_JACKET` and `CARGO` in `wardrobe.js`. A garment with its own `pattern` gets other seams and pockets, no model and no picture needed.
- **Colours** are a dye for each painted field on each part (`FIELDS` gives them plain names).
- **Cost:** a new one is a few lines and no download. Only what he wears is built; the picture reads two small tables, whatever is in them.
- Something with a shape of its own (a long coat, bibs, another helmet) needs its own model; movement, fabrics and snow then work on it as they are.

`tests/wardrobe.test.js` rides and falls in every outfit and in every fabric, tight and huge. `OUTFIT=puffy node tools/rider/close.mjs ...` takes pictures of one; with `AIM=6 UP=0.42 NEAR=1.1 BARE=1` it looks at a knee and leaves the snow off. The view `knees` aims down from his eye with the outer cloth visible. Use `first` for the actual first-person picture and `WEAR=skis` to put him on skis. `outfit.js` keeps what is no cloth: the white board, the camera on the helmet, the closed cuffs.

### Clothes

What riders look like in motion (Steep's trailers; the reference films show only gloves, trouser legs and board): a crouched jacket opens at the hem like a bell and rides up over the thighs, wide trousers bunch over the boots, cloth is smooth on the wind side and creased on the lee side, sleeves crease only while the elbow is bent. Snow sits in lumps round bindings, cuffs and on the deck, never as an even tint.

`cloth.js` simulates one coarse net for each trouser leg, each sleeve, the jacket and its hood (880 points, 4600 threads) on a fixed 1/120 s clock in the world. Each tick moves half of the pieces, by a step of 1/60 s, so every picture costs the same (0.17 ms instead of 0.28); the picture blends between the last two steps. `seen` is where the points are at the moment of the picture: use it, not `x`, for anything that measures speed from picture to picture; `drawn` is how far off his shape the picture shows them, and the tests judge that. A thread is held at 1.6 times its cloth; what that draws into the body comes out by 2 cm a step (legs 4), or one point thrown out alone makes a spike for one picture. Every point has a `goal`, the place the bare skinned shape has for it. `press` on a piece says how firmly the wind lays it on the side it blows on (the legs have 1.4, the rest 0.12), so knee and shin show through. Threads resist stretching and hardly resist being squeezed, the pieces are cut a little too long and wide, and gravity, the wind of the ride (pressure in front, suction and flapping behind, air blown in at the open end) and the snow act on them. Points leave limbs along the radius, or along the trunk over a raised thigh, and stay within `free(y)` of the goal. Seen from the body no point moves faster than 6 m/s, so a pose that changes at once cannot make it leap. Nothing is random and nothing reads a clock: the same ride gives the same cloth. A jump in place or time (`fresh`, no time passed, more than 0.25 s) lets it hang for 24 unseen steps first. The hood is sewn on round the neck and loose behind it, with back and helmet in its way; its columns meet in front, where nobody sees the join.

`shell.js` hangs the fine model on the nets: a float texture holds how far each point is off its goal, and every corner reads it through a cubic curve in `positionNode`, before the shadow pass and with last frame's texture for the motion vectors. A second texture holds how much the cloth is squeezed along, around and askew. It chooses among four families of folds (rings, long pleats, two diagonals), so folds come in the bent elbow and go when the arm is straight. They move the outline, the light and the shade.

What makes it cloth and not clay is made in `sewn.js`, once, from numbers. The folds are short bent creases with a sharp crest and one steep side, not waves. A second picture holds crumple, which stays in a crisp fabric even when nothing squeezes it. `sew(outfit)` draws the sewing pattern on the nets as a sheet of distances (3 to 4 mm a point): from it `relief` in `shell.js` makes the groove of a seam, the double row of stitches 5 mm beside it, the small puckers across it, raised pockets and the tape and teeth of a zip. A line thinner than a pixel becomes as wide as one and as much fainter, or it would crawl. From riding distance the fine creases melt together; the folds that are left are drawn up to twice as strong (`far`), or he would look smooth again. Woven cloth throws back a part of what a smooth skin does (`gloss` in `figure.js`): with the full amount all colours lay under a pale film of sky. With the sun on the other side a thin cloth (`thin`) glows in its own colour (`through`): the lining always, his outer side only at the hems and in the hood, because elsewhere he himself is in the way.

The everyday trousers add 10 mm at the thigh, 5 mm around the knee and 12 mm at the hem. Their net has 13 % spare length and 33 % over the soft boot, so it bunches there. Over a ski boot the extra gathering is smaller. His seat is round and lies inside the body the jacket hangs on (the tubes of the coat); a jacket is cut closer there (`back`). As a wide box it pushed the jacket out like a tail in every deep crouch. Where trousers and seat run under the jacket the picture draws them 35 mm further away (`tucked`), so none of their folds shows through it.

### Snow on him

`caked.js` lays small fields over him: the points of the cloth nets, and grids over deck, boots, gloves, helmet and seat. Each knows how thick its snow is (up to about 1 cm) and how damp it is. Snow comes on where a field is pressed into the snow, most where that side looks down into it or into the way he goes, five times less on a groomed run; from powder the ride throws up; from thrown snow (`pelt(point, velocity, litres, radius)`); from falling snow (`snowfall`, 0..1). Some patches take a lot and others almost none (`own`). It leaves in pieces when the part under it is jerked, about two thirds of it while he gets up (`shaking`), wears off in the wind, and melts over minutes into dark damp cloth. `onShed` is told of every piece (`{ point, velocity, normal, size, count, wet }`, one object used again). No chance, no clock: the same ride leaves the same snow. The deck stays bare under the boots.

`shell.js` reads the two fields straight from the simulation, in red and green at full precision. Strain only needs the current net too. The two displacement maps trade their arrays once per frame before the new pose goes in. That keeps the last drawn pose intact for motion, even if the simulation takes several steps.

The shader turns thickness into lumps of five sizes, from 11 cm down to 3 mm, each size turned another way because the shared noise lies in straight rows. Thin snow keeps to a few spots, thick snow closes over the cloth, dust thins out between. The big lumps stand off the cloth for real and change the outline.

`thin.bin` holds the same model with fewer triangles (about 48 000 on a board beyond `figure.fine`, 2.3 m, and 32 000 for the shadow). It uses the same corners, only the list of triangles differs. After thinning, each of the six lists is put in groups of up to 64 corners and 96 triangles. Nearby triangles reuse the bones and cloth read for the same corner. The groups cost nothing at load time and still draw in one pass. Bake it again with `node tools/rider/thin.mjs` after any change of `shell.bin`, `outfit.js` or the shape of the nets; one list serves every outfit.

After grouping the shadow triangles, the bake joins rigid corners with identical positions, bones and weights within each range. The sun sees a silhouette, so the two sides of a painted seam can share a corner here. The index order of each triangle stays the same. Leave cloth and gloves out of this step because their cut can change with the outfit.

The sun camera writes a solid red silhouette into a single 8-bit channel at 1024 × 1024. The ground and the frames in between sample only that channel. Keep all six levels, down to 32 × 32. The override explicitly disables blending. A material can pass its transparency to the override, and blending by source alpha would need a component that this output lacks.

The ski bindings and the blocks under each boot are identical at both distances. The two lists share those corners. Including the camera, bindings, boots, skis and poles, both sports together use 65,381 corners. Each draw can address them with 16-bit indices. The loader falls back to 32 bits for a larger rig. The fit test checks the limit on all three skis.

After the cut, keep eight floats for the position, normal and UV. Shade and the rig in the file have already been used. Each joint index fits in a byte. An explicitly strided `uint8x4` keeps four of them in one word on WebGPU. A plain integer attribute is widened to four words by three.js r188. All four weights stay at full precision. The four vertex buffers together take 88 bytes per corner.

Every corner of the surface buffer has nine floats, weave (3), shade (1), `net` (column, row, how much it follows, width of a column), `pleat` (the horizontal fold coordinate on the laid-out cloth, or a glove code). Above the upper arm the sleeve cap slopes in and the grid no longer closes along the back of the arm. Follow the original UV across the cap. The cloth grid still determines movement and caught snow. The three colour channels share the same shade multiplier, applied after the snow. The third number of weave is the part of him (`PARTS` in `wardrobe.js`) plus a half where the cloth is woven.

### Checks

`tests/motion.test.js` throws thousands of random changes at the body (real rides, walking, lifts, falls, at 30 to 120 frames a second) and watches the speed and push of every joint, joint limits, gaps, slipping boots and hands in the snow. The long rides are in `tests/rides1` to `rides4.test.js`, four parts side by side; the watching itself is `tools/rider/watch.mjs`. `RUNS=400 PRINT=1 node --test tests/motion.test.js tests/rides*.test.js` for a long run with numbers, `ONLY=<run> AT=<second>` to look at one moment. The same runs watch the clothes: never inside him for long, never torn, no leap from frame to frame. `tests/caked.test.js` watches the snow. `tools/rider/close.mjs` takes sharp stills of the clothes from close by. `tools/rider/film.mjs` makes clips and frame sheets in the real game.

The shell uses the terrain’s `skyLight` for diffuse irradiance and the existing directional key for direct light. The isolated viewer retains its studio hemisphere. The exposed steel bevel runs out 0.50–0.59 mm over a 0.75 mm rise. The dark sidewall meets it at that height. The sky reflection on steel is reduced to 13%. The tip rises 57 mm above the running surface. A low sun still projects the raised tips and binding highbacks beyond the legs. Cubic profile interpolation and denser circumferential rings smooth the close-up cloth. The hem bone follows pelvis and belly; the cloth net does the rest. A folded return joins the exact shell edge to a ring embedded in the pelvis, blending from the hem bone to the pelvis bone.

## Helmet view and walking

Play already calls `headless()`, `eye()` and `updateWalk()`. The interior material uses `ahead` to show sleeves, gloves and the board while riding. As he looks down, the rest of the body comes in from below. If he looks down faster than this slide, `cuffRoom` projects both boot tops against the lower edge of the frame. The trousers must meet the taller ski liner by the time it comes into sight. In the full list of triangles the boots and arms come before the legs and trunk. Only once the trunk is completely out of sight can the draw end before it, at `userData.trunk`. In a fall the draw can also start at `userData.arms` if the board is hidden. On skis the poles belong with his hands, so keep the first group. The draw range excludes the head, hood and collar in first person and the board and bindings on foot. The shadow override always includes the head.

On foot V shows him from behind (`foot` in `src/chase.js`); then `figure.outside` draws him whole, head included.

### How he walks since 26 December 2026

`src/walker.js` decides where each boot stands or flies, `src/motion/walk.js` derives everything above from the two feet: how far they are apart turns hips, shoulders and arms, the boot that stands takes the weight. The recorded curves below are no longer played for him; they remain the measure for angles and for the people on the runs. A boot stands where it really came down, at most 2 cm beside its print. `tools/rider/feet.mjs` prints all of it.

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

The shell and its bones are direct children of the same group. The mesh itself and every inverse rest matrix are identity. In `src/motion/palette.js`, blend the bones' **local** matrices and apply the result to both position and normal. The three weights at the back and fingertips are the most a vertex can have. The fourth stays zero, including on skis. If this changes, change the blend too. The previous path applied the parent transform to each joint, rounded to float32 and undid it at every corner. Even with rider and camera moving together, millimetres got lost far from the origin.

The main pass requests `mrt({ output, velocity })`. The first shadow or colour draw each frame records both poses alongside the cloth grids. When `NodeBuilder.needsPreviousData()` asks for motion, skin `positionPrevious` with the preceding pose. Three.js applies the previous camera and object transforms. Keep the built-in velocity output. A static world-position override would lose joint motion.

The WebGPU check in `tools/rider/view.html` renders the shadow override and a two-target velocity pass in four consecutive animation frames. It checks every joint against its current matrix and against the preceding draw, including when both passes run in one frame. Then, with the camera fixed, it reads the second attachment while only the head moves. The motion must point right, stop, reverse and stop again. The first-person stand-in uses the same position node and palette as the rider.

## Rebuild and verify

Run from the repository root with Node available to Blender for the occlusion bake. Keep the steps in this order. The last one rebuilds both the riders and the people walking in the village. A change only to the cut or nets still needs the lighter lists and the people.

```sh
bash tools/turn.sh blender -b --factory-startup -t 2 --python-exit-code 1 -P tools/rider/model.py
python3 tools/rider/threads.py
node tools/rider/glovebake.mjs
node tools/rider/thin.mjs
node tools/rider/people.mjs
npm test
```

`threads.py` needs NumPy and SciPy. It removes tiny disconnected threads and collapsed edges of rigid caps, then packs only referenced corners in their original order, preserving draw boundaries and the continuous run of indices for each boot. `glovebake.mjs` replaces the temporary gloves. A geometry change does not need new fabric scans. To replace the scans too, use `python3 tools/rider/maps.py "$SCANS"` as above.

Use `tools/rider/close.mjs` with a running local game to check the full and riding lists. Keep a separate folder for each set of stills.

```sh
DPR=2 STILLS=shots/near bash tools/turn.sh node tools/rider/close.mjs "$PORT" shots/rider.jpg 'gentle:2:rear,turns40:2.1:side,onoff:2.3:chest'
WEAR=skis DPR=2 STILLS=shots/boots bash tools/turn.sh node tools/rider/close.mjs "$PORT" shots/boots.jpg 'turns40:2.1:rear,turns40:2.1:knees'
```

The gait check saves eight phases for each surface and the repeated powder route. Add `--debug` to isolate the snow, raised rider, boots and remaining clothing after the turn. The detail viewer saves the board, binding, glove, palm and helmet alongside full poses.

At the held grab the four skinned finger surfaces came within 1.2–2.8 mm of the bevel between the bindings with the first rig. The 5,000-iteration Node loops for pose, world matrices and skeleton (including Walker stepping on foot) each averaged below 0.03 ms per update on the development machine. These exclude rendering and terrain shader displacement. Other programs shared the GPU during captures, so the 1.2 ms GPU budget remains unverified.
