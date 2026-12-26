// How people are built: everybody keeps one of these, found from their own number (look). Everything they wear and hold grows with them, in one piece, so feet stay on
// the snow, hands on the poles and boots in the bindings. broad: metres of cloth and body added all round (less than nothing: slimmer), and a little width with it.
export const TALL = 1.7; // metres from the snow to the top of the helmet at size 1, upright
const BUILDS = [
  { height: 1.58, broad: -0.01 },
  { height: 1.66, broad: 0.024 },
  { height: 1.72, broad: 0 },
  { height: 1.78, broad: 0.012 },
  { height: 1.84, broad: -0.014 },
  { height: 1.9, broad: 0.02 },
  { height: 1.5, broad: -0.014 }, // an older child
  { height: 1.75, broad: 0.034 },
];
const CHILD = -0.008, SMALL = 0.86, STEP = 0.004, LEAST = -0.016;
export const mixed = n => { let h = Math.imul(n + 1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0; }; // the same number always gives the same, neighbours nothing alike
/** The size of a grown person. chance: 0..1, two with the same build are not quite the same. */
export const sizeOf = (look, chance) => (BUILDS[mixed(look) % BUILDS.length].height / TALL) * (0.985 + 0.03 * chance);
/** How broad, in steps of STEP metres from LEAST: 0..15, for the picture. */
export const broadOf = p => Math.round(((p.size < SMALL ? CHILD : BUILDS[mixed(p.look) % BUILDS.length].broad) - LEAST) / STEP);
export const metres = k => (typeof k === 'number' ? k * STEP + LEAST : k.mul(STEP).add(LEAST)); // a number, or one of the shader
