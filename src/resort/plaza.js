// The two buildings that stand in the middle of the picture on the way down from Crêtes: the old terminal under its great slanted roof with the chalet in
// front, and the gondola hall behind the restaurant. Ground plans from the survey, heights and colours from film r9 at 829, 836 and 841 s (its own 4K frames).
// The surveyed shells here are taken away by `gone` in tools/resort/looks.json. Altitudes are metres above the sea.
const pale = [0.62, 0.6, 0.54],
  grey = [0.2, 0.205, 0.19],
  black = [0.012, 0.014, 0.017],
  snow = [0.86, 0.88, 0.91],
  blue = [0.011, 0.045, 0.085],
  wood = [0.13, 0.058, 0.024],
  dark = [0.05, 0.028, 0.016];
/** kit: the building blocks and finishes of summit.js. H: height of the snow. Gives back finished pieces. */
export function plaza({ box, prism, slab, place, windowAt, gableHut, CONCRETE, SNOW, UPRIGHT, LEVEL }, H) {
  const out = [];
  {
    // Gondola hall: a black glazed box, 25 by 9.5 m, white frames round both open ends, held clear of the ground. Local x runs along it, +z faces the run.
    const lo = 2190.7,
      hi = 2194.6,
      mid = (lo + hi) / 2,
      p = [box(24.4, hi - lo, 9.1, 0, mid, 0, black), box(24.9, 0.18, 9.7, 0, hi, 0, [0.03, 0.032, 0.035])];
    for (let i = -7; i <= 7; i++) p.push(box(0.09, hi - lo, 0.1, i * 1.6, mid, 4.58, [0.045, 0.048, 0.052]));
    p.push(box(24.4, 0.1, 0.1, 0, lo + 1.3, 4.58, [0.045, 0.048, 0.052]));
    for (const x of [-12.4, 9, 12.4])
      p.push(
        box(0.4, hi - lo + 0.3, 0.45, x, mid, 4.65, pale),
        ...(x === 9
          ? []
          : [
              box(0.4, hi - lo + 0.3, 0.45, x, mid, -4.65, pale),
              box(0.42, 0.4, 9.6, x, lo, 0, pale),
              box(0.42, 0.3, 9.6, x, hi, 0, pale),
            ]),
      );
    for (const x of [-3.9, 6.5]) for (const z of [-3, 3]) p.push(box(0.9, 8, 0.9, x, lo - 4, z, grey, CONCRETE));
    p.push(box(9, 5, 6, -6.5, lo - 2.9, -1.2, grey, CONCRETE));
    out.push(place(p, -4391.25, -411.25, -0.391, 0.92));
  }
  {
    // the way in under it: a flat snowy roof with a pale edge over dark glass
    const p = [
      box(13.2, 1, 7.4, 0, 2192.1, 0, pale),
      box(13, 0.25, 7.2, 0, 2192.7, 0, snow, SNOW),
      box(11.6, 5, 6, 0, 2189.2, -0.2, black),
    ];
    for (let i = -3; i <= 3; i++) p.push(box(0.16, 5, 0.16, i * 1.9, 2189.2, 2.9, [0.25, 0.25, 0.24]));
    out.push(place(p, -4388.2, -388.45, -0.391, 0.92));
  }
  {
    // Garage half buried in the slope: grey walls, a flat roof with a pale edge, one yellow door. Local x along the front wall from its lower corner.
    const plan = [
        [-4420.4, -399.2],
        [-4399.9, -390.6],
        [-4393, -394.6],
        [-4382.3, -403],
        [-4402.7, -419.4],
        [-4410.3, -422.5],
      ],
      top = 2187;
    out.push(slab(plan, 2177, top, grey, CONCRETE), slab(plan, top, top + 0.14, snow, SNOW));
    const p = [
      box(22.4, 0.32, 0.4, 11.1, top + 0.05, 0.1, pale),
      box(4.4, 3.9, 0.12, 2.9, 2182.6, 0.1, [0.6, 0.32, 0.06], UPRIGHT),
      box(4.2, 0.5, 0.1, 2.9, 2185.2, 0.1, black),
      box(0.7, 2, 0.12, 7.4, 2184.3, 0.08, black),
      box(0.7, 2, 0.12, 8.8, 2184.3, 0.08, black),
    ];
    out.push(place(p, -4420.4, -399.2, -0.387, 0.922));
  }
  {
    // Low front of the terminal: snow, a dark blue edge, a white band, one long dark row of windows between pale posts.
    const L = 31.6,
      m = L / 2,
      D = 13,
      p = [
        box(L, 0.4, D, m, 2198.1, -D / 2, snow, SNOW),
        box(L + 0.3, 1.35, D + 0.3, m, 2197.25, -D / 2, blue),
        box(L + 0.1, 0.95, D + 0.1, m, 2196.1, -D / 2, [0.7, 0.68, 0.6]),
        box(L - 1.2, 3.4, D - 1.4, m, 2194, -D / 2, black),
        box(L - 0.9, 4, D - 1.1, m, 2190.7, -D / 2, [0.3, 0.3, 0.28], CONCRETE),
      ];
    for (let x = 0.3; x < L; x += 2.05) p.push(box(0.14, 3.3, 0.16, x, 2194, -0.35, [0.42, 0.42, 0.39]));
    for (const z of [-3.5, -7]) p.push(box(0.2, 5, 0.2, 0.2, 2193.4, z, [0.36, 0.34, 0.3]));
    // a white wall leans against the back corner
    p.push(
      prism(
        [
          [-2.4, 2188],
          [0, 2188],
          [0, 2197.6],
          [-0.5, 2197.6],
        ],
        0.5,
        -D - 0.2,
        [0.72, 0.71, 0.66],
      ),
    );
    out.push(place(p, -4244.4, -296.4, -0.0697, 0.9976));
  }
  {
    // Chalet on the edge of the slope, 60 m nearer than the terminal: plastered foot, larch above, a balcony along the side, thick snow on the roof.
    const g = 2203,
      p = gableHut({
        w: 4.7,
        l: 9.4,
        base: g + 1.3,
        eave: 2206.1,
        ridge: 2207.4,
        over: 0.7,
        wall: wood,
        style: LEVEL,
        trim: dark,
        drift: 0.28,
      });
    p.push(box(4.9, 5, 9.6, 0, g - 1.1, 0, [0.6, 0.5, 0.38], CONCRETE));
    p.push(box(1, 0.14, 9.4, -2.85, g + 1.45, 0, dark), box(0.08, 0.95, 9.4, -3.3, g + 2, 0, [0.21, 0.085, 0.028], UPRIGHT));
    p.push(box(4.7, 0.14, 0.9, 0, g + 1.45, 5.1, dark), box(4.7, 0.9, 0.08, 0, g + 1.95, 5.5, [0.11, 0.05, 0.022], UPRIGHT));
    for (const z of [-4.6, -1.5, 1.5, 4.6]) p.push(box(0.14, 2.1, 0.14, -3.25, g + 2.5, z, wood));
    for (const z of [-3, 0, 3]) p.push(box(0.08, 1.2, 1.3, -2.38, g + 2.7, z, black));
    p.push(...windowAt(1.3, 1.1, -1.1, g + 2.6, 4.74, dark, 2), ...windowAt(1.3, 1.1, 1.1, g + 2.6, 4.74, dark, 2));
    out.push(place(p, -4247.6, -240.2, 0.381, 0.925));
  }
  {
    // ticket hut lower down, its roof turned to the run
    const g = H(-4270.5, -247),
      p = gableHut({
        w: 3.2,
        l: 3.8,
        base: g - 1.5,
        eave: g + 1.9,
        ridge: g + 2.9,
        over: 0.45,
        wall: [0.1, 0.05, 0.026],
        style: UPRIGHT,
        trim: dark,
        drift: 0.3,
      });
    p.push(...windowAt(1.1, 0.8, 0, g + 1.3, 1.92, dark, 1));
    out.push(place(p, -4270.5, -247, -0.93, -0.37));
  }
  return out;
}
