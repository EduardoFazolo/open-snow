import * as THREE from 'three/webgpu';
// The two buildings that stand in the middle of the picture on the way down from Crêtes: the old terminal under its great slanted roof with the chalet in
// front, and the gondola hall behind the restaurant. Ground plans from the survey, heights and colours from film r9 at 829, 836 and 841 s (its own 4K frames).
// Restaurant, hall, lift station and huts: solved together from five frames between 915 and 945 s and three surveyed points, most corners within a pixel.
// The surveyed shells here are taken away by `gone` in tools/resort/looks.json. Altitudes are metres above the sea.
const pale = [0.62, 0.6, 0.54],
  grey = [0.2, 0.205, 0.19],
  black = [0.012, 0.014, 0.017],
  snow = [0.86, 0.88, 0.91],
  blue = [0.011, 0.045, 0.085],
  wood = [0.155, 0.097, 0.058],
  dark = [0.065, 0.038, 0.023];
/** kit: the building blocks and finishes of summit.js. H: height of the snow. Gives back finished pieces, and boards with lettering:
    { text, at: [x, y, z] middle, to: [x, z] the way the text runs, w, h, back, ink }. */
export function plaza(kit, H) {
  const { box, prism, slab, place, windowAt, gableHut, CONCRETE, SNOW, UPRIGHT, LEVEL } = kit,
    out = [],
    signs = [];
  restaurant(kit, H, out, signs);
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
  station(kit, out);
  return { parts: out, signs };
}

const U = [0.8958, 0.4444], // along the front of the restaurant, from its low end up the slope
  OUT = [-0.4444, 0.8958], // towards the run
  timber = [0.15, 0.094, 0.056],
  rail = [0.14, 0.084, 0.048];
/** The restaurant in its own axes: x along the front, y altitude, z towards the run; the origin is the outer corner of the deck. */
function restaurant({ box, bar, dress, prism, slab, place, windowAt, gableHut, CONCRETE, SNOW, UPRIGHT, LEVEL }, H, out, signs) {
  const world = (x, z) => [-4401.4 + U[0] * x + OUT[0] * z, -350.9 + U[1] * x + OUT[1] * z],
    put = (p, x = 0, z = 0, d = OUT) => out.push(place(p, ...world(x, z), ...d)),
    round = (r0, r1, h, x, y, z, rgb, style, n = 8) =>
      dress(new THREE.CylinderGeometry(r1, r0, h, n).rotateY(Math.PI / n).translate(x, y, z), rgb, style);
  const F = 2187.6; // deck floor
  {
    // low wing with the sun deck on it
    const p = [
      box(20.5, 6.6, 11.4, 10.55, F - 3.35, -6.4, timber, LEVEL),
      box(21.3, 0.22, 12.3, 10.4, F - 0.08, -6.1, dark),
      box(20.6, 0.06, 11, 10.5, F + 0.07, -6.4, snow, SNOW),
      box(21, 1.02, 0.07, 10.4, F + 0.56, 0, rail, UPRIGHT),
      box(21.1, 0.09, 0.16, 10.4, F + 1.1, 0, dark),
      box(0.07, 1.02, 12, -0.15, F + 0.56, -6, rail, UPRIGHT),
      box(0.16, 0.09, 12, -0.15, F + 1.1, -6, dark),
      box(20.6, 0.12, 0.14, 10.3, F + 2.05, -0.25, dark),
      box(20.6, 0.05, 0.14, 10.3, F + 2.13, -0.25, snow, SNOW),
      box(0.14, 0.12, 11.8, 0, F + 2.05, -6.1, dark),
    ];
    for (let x = 0; x <= 20.6; x += 1.71) p.push(box(0.11, 2.1, 0.11, x, F + 1.05, -0.25, dark));
    for (let x = 1; x < 20.5; x += 2.4) p.push(box(0.15, 0.55, 0.75, x, F - 0.42, -0.35, dark));
    put(p);
  }
  {
    // five glass huts in front, snow heaped on their roofs
    const p = [];
    for (let i = 0; i < 5; i++) {
      const x = 7.4 + 2.93 * i,
        z = 1.9 - 0.2 * i;
      p.push(round(1.22, 1.22, 4, x, 2183.9, z, black), round(1.3, 1.3, 0.12, x, 2185.86, z, [0.03, 0.03, 0.03]));
      p.push(round(1.42, 1.2, 0.3, x, 2186.02, z, snow, SNOW, 12), round(1.2, 0.12, 0.88, x, 2186.6, z, snow, SNOW, 12));
      for (const a of [-1.2, -0.39, 0.39, 1.2, 1.97])
        p.push(
          bar(
            [x + Math.sin(a) * 1.22, 2183.4, z + Math.cos(a) * 1.22],
            [x + Math.sin(a) * 1.22, 2185.8, z + Math.cos(a) * 1.22],
            Math.abs(a) < 1 ? 0.1 : 0.05,
            Math.abs(a) < 1 ? [0.7, 0.68, 0.62] : [0.06, 0.06, 0.06],
            4,
          ),
        );
    }
    put(p);
  }
  {
    // the chalet behind it: gable to the run
    const f = -12.6,
      p = gableHut({
        w: 15.1,
        l: 19.4,
        base: 2181,
        eave: 2189.5,
        ridge: 2192.35,
        over: 0.9,
        wall: timber,
        style: LEVEL,
        trim: dark,
        drift: 0.42,
      }).map(g => g.translate(13.9, 0, f - 9.7));
    p.push(
      box(9.2, 0.16, 1.3, 17.6, F, f + 0.65, dark),
      box(11.6, 0.09, 0.1, 16.7, F + 1.25, f + 1.25, rail),
      box(11.6, 0.07, 0.08, 16.7, F + 0.7, f + 1.25, rail),
      box(11.6, 0.1, 0.12, 16.7, F + 0.16, f + 1.25, snow, SNOW),
      box(5.9, 1, 0.09, 14.25, 2190.5, f + 0.06, black),
      box(5.4, 2.2, 0.08, 18.2, 2186.1, f + 0.05, [0.03, 0.022, 0.016]),
    );
    for (let x = 11; x <= 22.5; x += 1.15)
      p.push(
        box(0.12, 1.25, 0.12, x, F + 0.62, f + 1.25, rail),
        bar([x, F - 0.1, f + 1.2], [x, F - 0.85, f + 0.1], 0.07, rail, 4),
      );
    for (const [x, w, n] of [
      [9.2, 1.5, 2],
      [12.4, 1.3, 2],
      [15.7, 2, 2],
      [19, 1.6, 2],
    ])
      p.push(...windowAt(w, 1.7, x, F + 1.25, f + 0.05, dark, n));
    for (const x of [13, 14.25]) p.push(...windowAt(0.55, 0.75, x, 2191.65, f + 0.05, dark, 1));
    // chimneys with their caps of snow
    for (const [x, z, y] of [
      [11.2, -24, 2192.3],
      [17.5, -27, 2191.6],
    ])
      p.push(box(0.8, 1.8, 0.8, x, y, z, [0.2, 0.19, 0.17], CONCRETE), box(1.05, 0.28, 1.05, x, y + 1.02, z, snow, SNOW));
    put(p);
    signs.push({
      text: 'Chalet Belle Étoile',
      at: [...world(14.25, f + 0.13)].toSpliced(1, 0, 2190.5),
      to: U,
      w: 5.6,
      h: 0.8,
      back: '#0c0c0c',
      ink: '#d8d2c0',
    });
  }
  // wing at the back, its gable looks up the slope
  put(
    gableHut({
      w: 7.4,
      l: 9.5,
      base: 2182,
      eave: 2188.85,
      ridge: 2190.6,
      over: 0.7,
      wall: timber,
      style: LEVEL,
      trim: dark,
      drift: 0.42,
    }),
    20.3,
    -28.4,
    U,
  );
  {
    // bar under a low snowy roof, the glass drum on its post, the dark way in beside it
    const plan = k => [
        [20.9, k],
        [22.8, -0.4 + k],
        [26.5 + k, -6.3],
        [25.5, -10.5],
        [20.9, -10.5],
      ],
      p = [
        slab(plan(-0.6), 2181.5, 2186, [0.075, 0.036, 0.018], LEVEL),
        slab(plan(0.15), 2186, 2186.18, dark),
        slab(plan(0.05), 2186.18, 2186.55, snow, SNOW),
      ];
    p.push(box(1.9, 0.75, 0.1, 21.9, 2185.1, -0.72, black));
    p.push(
      round(1.35, 1.35, 2.5, 26.8, 2187.25, -9.4, black, undefined, 14),
      round(1.45, 1.45, 0.14, 26.8, 2188.5, -9.4, [0.1, 0.1, 0.1], undefined, 14),
      round(1.4, 1.1, 0.24, 26.8, 2188.68, -9.4, snow, SNOW, 14),
      round(1.45, 1.45, 0.12, 26.8, 2186, -9.4, [0.1, 0.1, 0.1], undefined, 14),
    );
    p.push(
      bar([26.1, 2183.8, -8.6], [26.1, 2186, -8.6], 0.09, [0.1, 0.1, 0.1], 6),
      box(5, 3.4, 8, 26.6, 2185.3, -16, black),
      box(5.4, 0.22, 8.4, 26.6, 2187.1, -16, snow, SNOW),
    );
    // timber fence round the terrace
    for (const [a, b] of [
      [27, 38.6],
      [39.9, 47.6],
    ]) {
      const L = b - a,
        y = H(...world((a + b) / 2, -5));
      p.push(
        box(L, 1.1, 0.08, (a + b) / 2, y + 0.55, -5, rail, UPRIGHT),
        box(L + 0.1, 0.09, 0.2, (a + b) / 2, y + 1.13, -5, dark),
      );
      for (let x = a; x <= b + 0.01; x += L / Math.round(L / 1.9)) p.push(box(0.16, 1.25, 0.16, x, y + 0.6, -5, dark));
    }
    // Two young spruces in long planters, one on either side of the gate: tips from film r3 (706, 712 and 718 s).
    const frame = [0.25, 0.122, 0.05],
      slat = [0.05, 0.026, 0.017],
      dice = k => Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
    for (const [x, z, h, m] of [
      [47.2, -3.75, 3.9, -3.95],
      [47.5, -9.7, 3.4, -9.75],
    ]) {
      const y = H(...world(x, z));
      p.push(
        box(1.5, 1.35, 2.9, x - 0.2, y + 0.35, m, frame, LEVEL),
        box(1.62, 0.09, 3.02, x - 0.2, y + 1.05, m, frame),
        box(1.36, 0.06, 2.76, x - 0.2, y + 1.08, m, snow, SNOW),
        round(0.07, 0.015, h, x, y + 1 + h / 2, z, [0.045, 0.032, 0.022]),
      );
      // boughs in rings, each with twigs to both sides; the upper ones point up
      for (let k = 0; k < 11; k++)
        for (let i = 0; i < 7; i++) {
          const n = k * 7 + i + x * 10,
            f = k / 11,
            long = (1.3 * (1 - f) + 0.16) * (0.65 + 0.6 * dice(n)),
            turn = ((i + dice(n + 0.3) * 0.8 + k * 0.4) / 7) * Math.PI * 2,
            up = 0.12 + 0.75 * f + 0.3 * dice(n + 0.7),
            from = y + 1.15 + f * h * 0.94;
          for (const [off, size, at] of [
            [0, 1, 0],
            [0.75, 0.55, 0.3],
            [-0.75, 0.55, 0.42],
          ]) {
            const l = long * size,
              green = 0.7 + 0.6 * dice(n + off);
            p.push(
              dress(
                new THREE.ConeGeometry(0.075 + 0.05 * size, l, 4, 1, true)
                  .rotateZ(-Math.PI / 2)
                  .translate(l / 2, 0, 0)
                  .rotateY(off)
                  .translate(long * at, 0, 0)
                  .rotateZ(up)
                  .rotateY(turn)
                  .translate(x, from, z),
                [0.062 * green, 0.074 * green, 0.032 * green],
              ),
            );
          }
        }
    }
    put(p);
  }
  {
    // Gate of the terrace, and the timber panels that run out from it beside the ski racks: film r3 at 706, 712 and 718 s. The gable's top and both its eaves
    // meet within 0.15 m from all three.
    const p = [],
      frame = [0.25, 0.122, 0.05],
      slat = [0.085, 0.046, 0.032],
      old = [0.1, 0.078, 0.064],
      x = 46.9,
      z = -6.74,
      L = 2.3,
      W = 2.6,
      g = H(...world(x, z)),
      ridge = g + 4.75,
      eave = g + 3.05,
      at = (w, d) => ridge + d - (w / W) * (ridge - eave);
    // open on both sides, its ridge along x, so that the gable looks out over the snow; each side stands on one stout pillar with curved braces
    for (const k of [-1, 1]) {
      const sheet = (a, b, lo, hi, from, long, rgb, style) =>
        p.push(
          prism(
            [
              [k * a, at(a, lo)],
              [k * b, at(b, lo)],
              [k * b, at(b, hi)],
              [k * a, at(a, hi)],
            ],
            long,
            from,
            rgb,
            style,
          )
            .rotateY(Math.PI / 2)
            .translate(x, 0, z),
        );
      sheet(0, W, 0, 0.1, -L / 2, L, old, LEVEL);
      // the wind left only patches of snow on it
      if (k > 0)
        for (const [a, b, from, long] of [
          [0.25, 1.1, -1.1, 1.5],
          [0.9, 1.75, -1.1, 1.15],
          [1.6, 2.5, -1, 1.7],
        ])
          sheet(a, b, 0.1, 0.13, from, long, snow, SNOW);
      for (const i of [-1, 1]) sheet(0, W + 0.04, -0.17, 0.03, i * (L / 2 + 0.03) - 0.03, 0.06, old);
      const post = z + k * 1.45;
      p.push(
        box(0.3, 3.4, 0.3, x, g + 1, post, frame, UPRIGHT),
        box(0.42, 0.16, 0.42, x, g + 1.35, post, frame),
        box(0.18, 0.2, 2.3, x, eave - 0.1, z + k * 1.25, frame),
        bar([x, g + 1.9, post], [x, eave - 0.1, post + k * 0.85], 0.075, frame, 4),
        bar([x, eave - 0.3, post], [x, eave + 0.55, post - k * 0.4], 0.12, frame, 4),
        bar([x, eave + 0.55, post - k * 0.4], [x, ridge - 0.25, z], 0.12, frame, 4),
        bar([x - 0.95, eave + 0.1, post], [x, g + 2, post], 0.075, frame, 4),
        bar([x + 0.95, eave + 0.1, post], [x, g + 2, post], 0.075, frame, 4),
      );
    }
    const panels = [
      [49.05, -2.2],
      [48.95, -0.1],
      [48.8, 1.95],
      [48.4, 4],
      [47.8, 6],
    ];
    for (let i = 1; i < panels.length; i++) {
      const [a, b] = [panels[i - 1], panels[i]],
        y = [a, b].map(q => H(...world(...q)) - 0.02),
        on = (u, h) => [a[0] + (b[0] - a[0]) * u, y[0] + (y[1] - y[0]) * u + h, a[1] + (b[1] - a[1]) * u],
        turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
      for (const u of [0.03, 0.97]) {
        const [X, Y, Z] = on(u, 0.45);
        p.push(box(0.11, 1.2, 0.11, X, Y, Z, frame));
      }
      for (const h of [0.2, 0.97]) p.push(bar(on(0.03, h), on(0.97, h), 0.06, frame, 4));
      for (let k = 0; k < 11; k++) {
        const [X, Y, Z] = on(0.1 + k * 0.08, 0.58);
        p.push(dress(new THREE.BoxGeometry(0.035, 0.74, 0.145).rotateY(turn).translate(X, Y, Z), slat));
      }
    }
    put(p);
  }
  {
    // Gondola hall behind: a black glazed box, 28 by 7 m, with white frames at both ends, held clear of the ground
    const lo = 2192.7,
      hi = 2195.9,
      mid = (lo + hi) / 2,
      D = 7,
      ink = [0.045, 0.048, 0.052],
      p = [
        box(27.6, hi - lo, D, 0, mid, 0, black),
        box(28, 0.2, D + 0.4, 0, hi, 0, [0.03, 0.032, 0.035]),
        box(26, 0.1, D - 0.6, -0.4, hi + 0.14, 0, snow, SNOW),
      ];
    for (let x = -13; x < 12.6; x += 1.45)
      p.push(
        box(0.08, hi - lo, 0.1, x, mid, D / 2 + 0.03, ink),
        bar([x, lo, D / 2 + 0.05], [x + 1.45, hi, D / 2 + 0.05], 0.035, ink, 4),
      );
    for (const x of [-13.9, 13.9])
      p.push(
        box(0.4, 0.42, D + 0.6, x, lo, 0, pale),
        box(0.4, 0.36, D + 0.6, x, hi, 0, pale),
        ...[-1, 1].map(k => box(0.4, hi - lo + 0.3, 0.45, x, mid, (k * D) / 2, pale)),
      );
    for (const x of [-9, 8]) for (const z of [-2, 2]) p.push(box(0.9, 8, 0.9, x, lo - 4, z, grey, CONCRETE));
    p.push(box(12, 5, 5, -5, lo - 2.9, -0.8, grey, CONCRETE));
    put(p, -9.3, -45.4);
    signs.push({
      text: 'BELLE ÉTOILE',
      at: [...world(-17.2, -41.75)].toSpliced(1, 0, 2193.5),
      to: U,
      w: 5,
      h: 0.8,
      ink: '#e4e2dc',
    });
  }
  {
    // The snow in front of the wing is piled up a metre over the survey: huts and deck chairs stand on it.
    const nx = 24,
      nz = 12,
      g = new THREE.PlaneGeometry(1, 1, nx, nz),
      q = g.attributes.position,
      e = t => {
        const k = Math.min(Math.max(t, 0), 1);
        return k * k * (3 - 2 * k);
      };
    for (let i = 0; i < q.count; i++) {
      const x = -1 + 30 * (q.getX(i) + 0.5),
        z = 10 - 12 * (q.getY(i) + 0.5),
        [X, Z] = world(x, z),
        y = H(X, Z),
        k = e((x + 1) / 5) * e((29 - x) / 9) * e((10 - z) / 6);
      q.setXYZ(i, x, y - 0.12 + (Math.max(2183.65 - y, 0) + 0.12) * k + 0.05 * Math.sin(x * 1.7) * Math.sin(z * 1.3 + x) * k, z);
    }
    put([dress(g, snow, SNOW)]);
  }
}
/** Lower station of the Thuit Crêtes chair, and the two huts by the terminal. */
function station({ box, prism, place, windowAt, gableHut, UPRIGHT, SNOW }, out) {
  const cream = [0.66, 0.64, 0.57],
    p = [
      prism(
        [
          [-6, 2193.5],
          [3.9, 2193.3],
          [3.2, 2196.3],
          [-5.1, 2196.3],
        ],
        4.2,
        -2.1,
        cream,
      ),
      box(8.6, 0.16, 4.2, -0.9, 2196.36, 0, snow, SNOW),
    ];
  for (const x of [-4.6, -3.5, -0.8, 0.3, 1.4, 2.5]) p.push(box(0.98, 1.6, 0.1, x, 2195, 2.1, black));
  p.push(
    box(0.8, 4.8, 1, -5, 2191.2, 0, [0.12, 0.13, 0.14]),
    box(0.9, 4.8, 1.2, 2.6, 2191.2, 0, [0.12, 0.13, 0.14]),
    box(6, 1.1, 2.6, -1.3, 2192.4, 0, [0.07, 0.075, 0.08]),
  );
  p.push(box(3.9, 5.4, 4, 5.8, 2190, -0.4, [0.032, 0.022, 0.017], UPRIGHT), box(4.3, 0.36, 4.4, 5.8, 2192.85, -0.4, snow, SNOW));
  out.push(place(p, -4238.4, -346.4, -0.85, 0.52));
  // The one behind the restaurant, where the chair from the village ends: a white barrel, two thirds of it glass, on two legs, with its platform.
  const q = [
    box(8.8, 2.4, 3.6, 13.2, 2194.4, 0, cream),
    box(8, 0.5, 2.6, 13.2, 2195.75, 0, cream),
    box(7.8, 0.12, 2.5, 13.2, 2196.06, 0, snow, SNOW),
    box(14, 0.3, 4.6, 15.6, 2192.2, 0, [0.3, 0.31, 0.31]),
    box(13.6, 0.12, 4.4, 15.6, 2192.42, 0, snow, SNOW),
    box(0.9, 6, 1.1, 10.6, 2189.5, 0, [0.4, 0.4, 0.38]),
    box(0.9, 6, 1.1, 15.4, 2189.5, 0, [0.12, 0.13, 0.14]),
  ];
  for (let x = 11.6; x < 17.4; x += 1.15) q.push(box(1.02, 1.9, 0.1, x, 2194.6, 1.82, black));
  out.push(place(q, -4370.8, -413.9, 0, 1));
  // the open end of the terminal: two posts under the tip of its roof, and the dark way in
  const e = [box(5.2, 6, 9, 5.6, 2192, -5.5, black)];
  for (const x of [1.6, 3]) e.push(box(0.42, 7.4, 0.42, x, 2192.6, -0.4, [0.4, 0.38, 0.34]));
  out.push(place(e, -4247.1, -328.3, -0.94, 0.35));
  const brown = gableHut({
    w: 6.4,
    l: 6,
    base: 2189,
    eave: 2192.3,
    ridge: 2193.75,
    over: 0.85,
    wall: [0.085, 0.062, 0.044],
    style: UPRIGHT,
    trim: dark,
    drift: 0.34,
  });
  brown.push(
    box(1.7, 2, 0.1, 0.4, 2191.5, 3.04, [0.42, 0.41, 0.38]),
    box(1.9, 0.6, 0.1, -0.2, 2193, 3.04, [0.6, 0.36, 0.03]),
    box(0.5, 1, 0.08, -2, 2191.5, 3.04, [0.5, 0.49, 0.45]),
  );
  out.push(place(brown, -4258, -304.4, -0.94, 0.35));
  const small = gableHut({
    w: 3.8,
    l: 4.4,
    base: 2189,
    eave: 2192,
    ridge: 2192.95,
    over: 0.4,
    wall: [0.01, 0.05, 0.14],
    style: UPRIGHT,
    trim: [0.3, 0.32, 0.34],
    drift: 0.3,
  });
  small.push(...windowAt(1.3, 1.1, 0.5, 2191.6, 2.24, [0.5, 0.5, 0.48], 2));
  out.push(place(small, -4261.2, -310.1, -0.94, 0.35));
}
