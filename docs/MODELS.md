# Measuring a model

An outline can be right from the front and quite wrong in the round. Keep the cameras still, pose the same model each time, and measure again after changing just the worst part. Look at the pictures in the game too.

## One measurement

At the project root, with Node and the packages of the game, Blender 5 on the path (or set `BLENDER`), Python 3.11+, NumPy and OpenCV, set `REF` to a folder of your own photographs with a `fitting.json` as below. Keep the pictures and the history outside git. Use a fresh history for a different model, set of references or measuring method.

```sh
python3 tools/looks/check.py
python3 tools/looks/measure.py tools/looks/rider.json start --refs "$REF" --out shots/looks
# Make one change, rebuild the model and all the lists made from it, then
python3 tools/looks/measure.py tools/looks/rider.json shoulder --refs "$REF" --out shots/looks --restore
```

The check starts Blender through `tools/turn.sh`. No browser. Each numbered folder has a plain picture, a binary silhouette, 16-bit camera depth in mm (0 outside), and an error picture for every view. Orange means too much material, blue too little, grey outside a measured region or a good fit. `score.json` gives the fit of the landmarks, signed differences at every station, mean absolute error in mm by region and by view, and the mesh checks. A region out of sight is null. `history.jsonl` gives the verdicts in order and the last accepted folder has the best model in `saved/`.

A hand edit stays in place on rejection unless you give `--restore`. This flag puts **every file in the model's save list** back to the best copy. Work in a checkout where those files are yours to change.

A good measurement can still fail on a ride. Run the same command with a new label and `--veto 'what went wrong'` to record the reason and restore the previous accepted version. The last accepted model must still be in place. A veto keeps the pictures and numbers of both versions in the history.

## A run by itself

The inspector chooses the worst part, measures again and keeps or undoes the attempt. The rider has a local builder for the jacket and trouser profiles. Use the same model, references and output directory as the starting measurement above. This changes the working copy and requires SciPy plus the [rider build tools](RIDER.md#rebuild-and-verify).

```sh
python3 tools/looks/measure.py tools/looks/rider.json fit --refs "$REF" --out shots/looks \
  --rounds 4 --regions shoulder chest back waist thigh knee calf --try python3 tools/looks/adjust.py
```

The rider builder takes the median signed error of the poses for each station and averages nearby stations. It changes the selected profile by at most 4 mm, less on later steps, then rebuilds the mesh, hands, riding lists and other people. Both legs share a cut. To measure both, repeat the same stations and photographs for the other side, using `right` on `otherShin` or `otherThigh`, and `otherBoot` on `otherFoot`. The builder gives them equal weight. Measure the shoulders upwards at offsets from the neck, the chest and back at successive heights in side view, and half widths at successive heights for the waist and legs. Both the bake and the simulated cloth read the same two tables in `src/motion/cloth.js`. Keep the arrays `COAT` and `LEG` as literal JSON there. A step can move the front of the coat without moving its back. It cannot add a missing panel, change which parts join, or invent a boot or a helmet. Make those changes in the model and measure them in the same history.

For another model, put its own trusted command after `--try`. The builder gets `LOOKS_REGION` (largest weighted error among the allowed regions, all by default), `LOOKS_BEST` (absolute path of the best folder, including the sample errors) and `LOOKS_ROUND` (from zero). Try one adjustment of that part and rebuild its files. Touch only files in `save`. An automated run needs a measured, byte-identical starting point. It restores those files after any rejection or failed builder. It stops at the requested number of rounds, the model's own cap, a score at or below `target`, or `patience` consecutive misses. The history includes rejected pictures. Inspect the result before committing.

For the rider, an improvement must reach 0.1 mm overall. A view more than 1 mm worse or a region more than 3 mm worse vetoes it. The score averages the visible errors with the weights of the parts, then the views with their own weights. The checks also count open edges after welding seams, inconsistent winding, inverted faces, thin spikes, back-facing pixels, windows in the outline, crossings of forbidden pairs, vertices and triangles. Garments are open at the ends, and one can see between the arm and the body. Check increases against the same pose before the edit. The crossing count leaves out neighbouring faces that share a point, even along a material cut such as the rim of the goggles. There is no general test for how cloth ought to fold or which small gaps ought to close.

## Fitting photographs

Use long views square to the part. On each photo mark known points of the skeleton or measured object. Give each rigid link its own coordinates. A leaning shin and a tilted head can then be measured independently. OpenCV fits translation, roll and one scale from `[horizontal mm, vertical mm, pixel x, pixel y]` marks. Up is positive on the object and down in the photo. Use three or more independent points when possible. `flip` mirrors the horizontal axis. Check the reported residual and discard foreshortened views. Two marks set the scale but cannot test the lens. Body measurements help set the scale independently of the width being measured.

Here is the shape of a reference file for one part of a model, with invented marks. Provide profiles covering all regions named in the model's weights.

```json
{
  "photos": {
    "straight": {
      "file": "front.png",
      "landmarks": [[0,0,420,700], [0,400,420,300], [50,400,470,300]],
      "tolerance": 12
    }
  },
  "profiles": [
    {
      "region": "knee", "frame": "shin", "parts": ["left"],
      "plane": "zy", "edge": "width", "stations": [340,444,8],
      "range": [-130,131], "photos": ["straight"], "rest": [260,560]
    }
  ]
}
```

Use an alpha cutout, dark clothing against a light background (`threshold` defaults to 195), or an `outline` polygon in pixels for a partly obscured panel. Check annotated edges against the photograph. The two letters of `plane` name horizontal and vertical in the local frame. The inspector samples every millimetre of the half-open `range` across each station (first, last, step), taking the median over photos. `width` and `height` compare half the span, `left`, `right`, `bottom` and `top` compare one edge. `bilateral` averages symmetric stations. `clip` is a list such as `[["x",-150,150]]` in local mm. `rest` bounds the original height along a link so that a thigh folded back over the calf does not measure as part of it. `surface` such as `["x",-1]` limits the paint to one side.

For a symmetric rigid part that sits off its joint, add `"centre": "span"` to a bilateral profile. The midline then runs halfway between the part's extremities along the sampling axis. The score lists that offset in mm. A helmet whose neck pivot is off to one side otherwise loses the outer stations on its narrower side. This leaves its height and width unchanged. Use the joint itself for articulated parts like the shoulders.

The same stations cut actual posed triangles in the link frame. Depth projects the visible surface back into that frame for each camera. This compares local proportions and curves even where there is no photograph of the exact pose. It cannot recover depth hidden in a photograph. Remeasure a suspect part against another view.

## A different model

Copy `tools/looks/rider.json`. It names the exporter, files, cameras, poses, reference book, forbidden crossings, weights and limits. The exporter gets two arguments, the model file and an empty working directory. It supplies the following there.

* `mesh.json` has `count`, `triangles` (budgets), `parts` (index zero is background) and `poses`. Each pose has a `name`, `frames` (named local-to-world rigid 4×4 matrices in column order) and `views` (each with `name`, `eye`, `aim`, `up` and vertical `fov` in degrees). Coordinates are metres, Y up. For several levels of detail set `full` to the number of full triangles and use half-open triangle ranges `first`, `end` per view.
* For each pose, `name.v` holds seven little-endian float32 values per vertex (position, normal, ambient visibility), `name.t` three uint32 indices per triangle and `name.id` one uint8 part number per triangle. Optional `rest.y` holds one float32 bind height in metres per vertex.

Blender casts the first visible hit with its CPU BVH and intersects the named pairs of parts. The rider exporter uses the game's cuts, joints and coarse cloth, the riding list at four metres and the headless list through his eyes. Fine wrinkles, snow, live light, reflections and the fragment cuts close to the eye need the game. Use `tools/rider/close.mjs` for those, then check the moving picture and speed as in the project instructions.
