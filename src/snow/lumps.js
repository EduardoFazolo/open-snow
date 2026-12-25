// Lumps of snow as they lie at the foot of a slope: clods that broke off, half sunk in, with crumbs round them. Heights on a 12 m square that repeats,
// 255 = 0.3 m. Nothing in it may be round or end in a rim, or the snow looks like it is full of coins.
export function pieces(n) {
  let seed = 743641;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Smooth noise that repeats at the edge of the square, -1..1.
  const noise = cells => {
    const g = Float32Array.from({ length: cells * cells }, () => random() * 2 - 1),
      s = cells / n;
    return (x, y) => {
      const u = (((x * s) % cells) + cells) % cells,
        v = (((y * s) % cells) + cells) % cells,
        i = Math.floor(u),
        j = Math.floor(v),
        a = u - i,
        b = v - j,
        p = a * a * (3 - 2 * a),
        q = b * b * (3 - 2 * b),
        i1 = (i + 1) % cells,
        j1 = ((j + 1) % cells) * cells,
        j0 = j * cells;
      return (1 - q) * ((1 - p) * g[j0 + i] + p * g[j0 + i1]) + q * ((1 - p) * g[j1 + i] + p * g[j1 + i1]);
    };
  };
  const h = new Float32Array(n * n),
    m = n / 12; // texels in a metre
  function drop(x, y, r, high) {
    const a = random() * 6.283,
      c = Math.cos(a) / r,
      s = Math.sin(a) / r,
      long = 1 + 0.55 * random(),
      lean = 0.5 * random();
    for (let j = Math.ceil(y - r); j <= y + r; j++)
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        const u = (i - x) * c + (j - y) * s,
          v = ((i - x) * s - (j - y) * c) * long,
          d = 1 - u * u - v * v;
        if (d <= 0) continue;
        const k = (i & (n - 1)) + (j & (n - 1)) * n;
        // Half sunk in: a full round top, and a foot that runs out into the snow instead of ending in a rim.
        h[k] = Math.max(h[k], high * Math.min(1, d * (1.55 - 0.55 * d) * (1 + lean * u)));
      }
  }
  // A few big ones have broken into heaps of smaller ones, and crumbs lie round them all.
  for (let k = 0; k < 420; k++) {
    const x = random() * n,
      y = random() * n,
      r = (0.055 + 0.17 * random() ** 3) * m;
    drop(x, y, r * 1.25, (r / m) * (0.5 + 0.4 * random()));
    for (let i = 0; i < 16; i++) {
      const a = random() * 6.283,
        d = r * (0.7 + 3.4 * random() ** 1.4),
        q = r * (0.16 + 0.5 * random() ** 2) + 0.4;
      drop(x + d * Math.cos(a), y + d * Math.sin(a), q * 1.2, (q / m) * (0.4 + 0.5 * random()));
    }
  }
  // Nothing in snow is round: bend the plan, then crumble the tops.
  const bx = noise(24),
    by = noise(24),
    cx = noise(74),
    cy = noise(74),
    dx = noise(170),
    dy = noise(170),
    f = noise(128),
    e = noise(256);
  const out = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = i + 5 * bx(i, j) + 1.7 * cx(i, j) + 0.5 * dx(i, j) + n,
        y = j + 5 * by(i, j) + 1.7 * cy(i, j) + 0.5 * dy(i, j) + n,
        u = Math.floor(x),
        v = Math.floor(y),
        a = x - u,
        b = y - v,
        at = (p, q) => h[(p & (n - 1)) + (q & (n - 1)) * n],
        z = (1 - b) * ((1 - a) * at(u, v) + a * at(u + 1, v)) + b * ((1 - a) * at(u, v + 1) + a * at(u + 1, v + 1));
      out[j * n + i] = Math.max(0, Math.min(255, z * (1 + 0.16 * f(i, j) + 0.07 * e(i, j)) * (255 / 0.3)));
    }
  return out;
}
