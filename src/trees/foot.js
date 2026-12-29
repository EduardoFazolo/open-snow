/** What the snow does at the foot of a tree, in metres. Plain numbers out of plain numbers: what a tree is and where it stands decides, never its name, so a new species or another mountain needs nothing here.
    A crown that keeps the snow off leaves a hollow, but only where its boughs come down to the snow; a bare trunk stands in the snow with a gap no wider than a hand. On a slope snow leans against the uphill side
    and the trunk shows lower down on the other. A small laden tree stands on a mound: what falls off it stays there. Where no wood stops the wind it scoops the side it comes from and leaves a tail behind.
      crown   how far the boughs reach, low: how high above the snow they begin, trunk: half its thickness
      roof    how much of the sky the crown shuts out, needles and all: 0 a bare tree, 1 a spruce
      load    snow it carries, 0 to 1; loose: how deep the loose snow lies there; steep: metres down a metre; shelter: how closed the wood is round it, 0 to 1; luck: 0 to 1, its own */
const step = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export function footOf({ height, crown, low, trunk, roof, load, loose = 0.2, steep = 0, shelter = 0, luck = 0.5 }) {
  const lot = k => (luck * k) % 1, // more than one number of its own
    deep = 0.65 + Math.min(loose * 1.7, 0.6), skirt = 1 - step(0.35, 2.2, low), // skirt: boughs that rest on the snow or nearly
    small = 1 - step(3, 8, height), heaped = small * step(0.25, 0.8, load) * skirt * (0.45 + 0.55 * step(0.25, 0.6, lot(7.3))), blown = (1 - shelter) * (0.35 + 0.65 * lot(3.7));
  return {
    under: roof * skirt * (1 - heaped) * deep * (0.16 + 0.2 * lot(5.1)) * step(0.4, 1.6, crown), // how deep the hollow under the boughs is
    gap: (0.07 + 0.09 * lot(9.1)) * deep * (1 - 0.8 * heaped), // and the gap round the trunk
    ramp: Math.min(steep, 0.8) * (0.2 + 0.4 * lot(11.3)) * deep * (1 - 0.7 * heaped), // how much higher it lies against the trunk uphill
    mound: heaped * (0.12 + 0.045 * Math.min(height, 6)) * (0.7 + 0.6 * lot(13.9)),
    blown: blown * deep * (1 - 0.6 * heaped),
    shade: roof * (0.3 + 0.7 * skirt), // how much of the sky is gone under it
    wide: Math.min(trunk + 0.35 + skirt * 0.3 * crown, 1.4), // what stands in the way of the wind near the snow
  };
}
