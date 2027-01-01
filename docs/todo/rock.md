# Rock and bare ground: what is left

- **Loose stones at some 50 m look a little peppery.** Every scree field; look at `-2601:-906`, heading 170, 12:00, from 30 to 60 m.
- **A row of tiny dark dots in the snow beside a wall**, one to three dots wide each, along a crease of the 25 cm mesh (`src/walls.js`): `861:-977`, heading 80, 12:00, eyes 32 degrees down. Not looked into; it lies in the snow beside steep rock only.
- **Loose stones beside rock end as a pavement where the snow closes over them.** Each rising its own way out of it, scattered towards the closed snow, looked right but cost 3 % at `4838:365`, heading 164, 14:00, because more ground is then painted dot by dot: left out.
- **The physics do not know how far drawn rock stands out of the ground away from walls** (`Dry.rise` in `src/dry/rock.js` can tell it, nobody asks yet).
- **Only one mountain has baked walls** (docs/WALLS.md). On the others steep rock is the old paint on the plain ground.
- **Not run on the last state:** `nearing.mjs`, `edges.mjs`, `pops.mjs` and `flicker.mjs` at rocky places.
