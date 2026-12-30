import { middle } from '../lay.js';
// What a heaped sky is made of, as plain numbers: the round lobes of a cloud, and where each cloud stands. The sea and the way lobes make a cloud are those of cloud-lab by Lovis Odin (MIT, see LICENSE.cloud-lab).
export const boxes = {
  // span in kilometres of the lab, middle: height of the box's centre over the cloud's foot
  heaped: { span: [11.6, 7.5, 11.6], middle: 2 },
  sea: { span: [24, 7, 24], middle: 1.3 },
};
export const LOBES = 320; // at most, of one form
export function dice(seed) {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let v = Math.imul(n ^ (n >>> 15), 1 | n);
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
const recipes = {
  // A wide bank: a level base of cells side by side along a wandering line, each with a dome of its own height that narrows upwards, so nothing ever stands on a stalk.
  heaped({ puff, rand, jitter }) {
    const cells = 7 + Math.floor(rand() * 4),
      bow = jitter(0.5),
      peak = jitter(1.9),
      broad = 1.5 + rand() * 1.4,
      lean = 0.12 + rand() * 0.2;
    for (let i = 0; i < cells; i++) {
      const u = (i + 0.5) / cells - 0.5,
        x = u * 6.6 + jitter(0.35),
        z = bow * (x * x * 0.12 - 0.6) + jitter(1.15),
        r = (1.25 - 1.1 * Math.abs(u)) * (0.8 + rand() * 0.45),
        high = (0.55 + 2 * Math.exp(-(((x - peak) / broad) ** 2))) * (0.5 + rand() * 0.6);
      puff(x, 0.32, z, r * 1.6, 0.55, r * 1.25, 0.2);
      const steps = 1 + Math.ceil(high / 0.7);
      for (let k = 0; k < steps; k++) {
        const t = k / steps,
          w = r * (1 - 0.48 * t * t) * (0.9 + rand() * 0.2),
          y = 0.35 + t * high,
          [cx, cz] = [x + lean * y + jitter(0.16), z + jitter(0.16)];
        puff(cx, y, cz, w, Math.max(0.5, (high / steps) * 1.05), w * 0.95, 0.16);
        for (let n = 0; n < 5; n++) {
          const a = rand() * Math.PI * 2,
            b = w * (0.3 + rand() * 0.3);
          puff(cx + Math.cos(a) * w * 0.78, y + (rand() - 0.25) * 0.55, cz + Math.sin(a) * w * 0.78, b * 1.15, b * 0.85, b, 0.08);
        }
      }
    }
    for (let i = 0; i < 10; i++) {
      const a = rand() * Math.PI * 2,
        b = 0.35 + 0.45 * rand();
      puff(3.3 * Math.cos(a) + jitter(0.5), 0.15 + rand() * 0.35, 1.9 * Math.sin(a) + jitter(0.4), b * 1.5, 0.3 * b, b, 0.12);
    }
  },
  sea({ puff, rand, jitter }) {
    // The long swell is worked out in the shader; these heads break through it.
    for (let i = 0; i < 138; i++) {
      const x = jitter(12),
        z = jitter(12),
        r = 0.34 + rand() * 1.42,
        h = 0.52 + rand() ** 3 * 1.74;
      puff(x, 1.05, z, r, h, r, 0.21);
      puff(x + 0.59, 1.08 + h * 0.35, z + 0.34, r * 0.61, h * 0.59, r * 0.6);
    }
  },
};
/** The lobes of one form, eight numbers each: place, how softly it joins the others, size. */
export function lobes(kind, seed) {
  const rand = dice(seed),
    out = new Float32Array(LOBES * 8);
  let n = 0;
  recipes[kind]({ rand, jitter: a => (2 * rand() - 1) * a, puff: (x, y, z, a, b, c, k = 0.095) => out.set([x, y, z, k, a, b, c, 0], 8 * n++) });
  return { out, n };
}
const LONG = 4.1; // how far a heaped cloud reaches from its middle, in kilometres of the lab
export const CLEAR = 256; // points across of the map that says how far the next run is
/** What of a mountain the clouds must know: the middle of its runs, how high they go and how low, how high the ground of its valleys lies, and how far the next run is from everywhere (`wide` metres, round the middle of the maps). */
export function lie(ground, data, wide) {
  const { x, z } = middle(ground, data),
    all = data.pistes?.filter(p => !p.kind || p.kind === 'downhill') ?? [],
    P = all.flatMap(p => p.pts.filter((_, i) => i % 4 === 0 || i === p.pts.length - 1)),
    near = P.length ? P : [[x, z]],
    rise = near.map(p => ground.height(p[0], p[1])).sort((a, b) => a - b),
    land = Array.from({ length: 6400 }, (_, i) => ground.height(((i % 80) - 39.5) * 400, (Math.floor(i / 80) - 39.5) * 400)).sort((a, b) => a - b);
  return { here: [x, z], low: rise[Math.floor(rise.length / 100)], top: rise.at(-1), valleys: land[640], clear: apart(near, wide) };
}
/** How many metres it is from every point of a square map to the nearest of some places: each point asks its neighbours which place is theirs, once down and once up. */
export function apart(places, wide, n = CLEAR) {
  const own = new Int32Array(n * n).fill(-1),
    cell = wide / n,
    at = i => (i + 0.5) * cell - wide / 2,
    far = (i, x, z) => Math.hypot(places[i][0] - at(x), places[i][1] - at(z)),
    ask = (x, z, a, b) => {
      if (a < 0 || b < 0 || a >= n || b >= n) return;
      const theirs = own[a + b * n], mine = own[x + z * n];
      if (theirs >= 0 && theirs !== mine && (mine < 0 || far(theirs, x, z) < far(mine, x, z))) own[x + z * n] = theirs;
    };
  places.forEach(([x, z], i) => {
    const [a, b] = [x, z].map(v => Math.min(Math.max(Math.floor((v + wide / 2) / cell), 0), n - 1)), k = a + b * n;
    if (own[k] < 0 || far(i, a, b) < far(own[k], a, b)) own[k] = i;
  });
  for (const way of [1, -1])
    for (let j = 0; j < n; j++) {
      const z = way > 0 ? j : n - 1 - j;
      for (let x = 0; x < n; x++) for (let k = -1; k < 2; k++) ask(x, z, x + k, z - way);
      for (let x = 0; x < n; x++) ask(x, z, x - 1, z);
      for (let x = n - 1; x >= 0; x--) ask(x, z, x + 1, z);
    }
  return Float32Array.from(own, (i, k) => (i < 0 ? 1e6 : far(i, k % n, Math.floor(k / n))));
}
/** Where the clouds stand: a few great ones all round, far enough away to be seen whole, smaller ones between them, scraps in groups. At the start none stands before the noon sun.
 * here: the middle of the runs. scale: metres in a kilometre of the lab. foot: height of the level bases. */
export function strew({ here, wide, scale, foot, seed = 5, great = 9, middling = 20, small = 60 }) {
  const rand = dice(seed),
    all = [],
    gap = (a, b) => Math.hypot(...[0, 1].map(i => { const d = a[i] - b[i]; return d - wide * Math.round(d / wide); })),
    put = (at, k, near) => {
      const r = LONG * scale * k,
        [x, z] = [at[0] - here[0], at[1] - here[1]],
        far = Math.hypot(x, z);
      if (all.some(c => gap(c.at, at) < (c.r + r) * near)) return false;
      // None stands before a great one, seen from the runs: together they look like one cloud on a stalk.
      const turn = Math.atan2(x, z);
      if (k > 0.3 && all.some(c => { const d = Math.atan2(c.at[0] - here[0], c.at[1] - here[1]) - turn, o = Math.hypot(c.at[0] - here[0], c.at[1] - here[1]); return c.k > 0.3 && Math.min(far, o) < 9000 && Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < (c.r / o + r / far) * 0.62; })) return false;
      if (z > 0 && Math.abs(x) < z * 0.9 && far < 9500 + r && far > 1200 && k > 0.2) return false; // south of the runs: his sun
      const a = rand() * Math.PI * 2;
      all.push({ at, r, k, foot: foot - 20 + rand() * 260, turn: a, form: all.length % 4, flip: rand() < 0.5 ? -1 : 1, own: [rand(), rand(), rand()] });
      return true;
    },
    round = (a, r) => [here[0] + Math.cos(a) * r, here[1] + Math.sin(a) * r];
  for (let i = 0; i < great; i++) for (let n = 0; n < 9; n++) if (put(round(((i + 0.5 + (rand() - 0.5) * 0.7) / great) * Math.PI * 2, 10500 + rand() * 5500), 0.78 + rand() * 0.27, 0.62)) break;
  for (let i = 0; i < middling; i++) for (let n = 0; n < 9; n++) if (put(round(rand() * Math.PI * 2, 4800 + rand() * 12000), 0.36 + rand() * 0.28, 0.55)) break;
  for (let i = 0; i < small; i++)
    for (let n = 0; n < 9; n++) {
      const by = rand() < 0.65 ? all[Math.floor(rand() * Math.min(all.length, great + middling))] : null,
        a = rand() * Math.PI * 2;
      if (put(by ? [by.at[0] + Math.cos(a) * by.r * (1 + rand() * 0.9), by.at[1] + Math.sin(a) * by.r * (1 + rand() * 0.9)] : round(a, 1500 + rand() * 15000), 0.18 + rand() ** 2 * 0.17, 0.45)) break; // smaller ones, or flatter ones, are two cells of the field high: white bars with ruled edges before the dark foot of a great one
    }
  return all;
}
/** The sea's heads: squares of them side by side, each turned another way. */
export function quilt({ wide, scale, foot }) {
  const n = Math.round(wide / (scale * 21.5)),
    all = [];
  for (let i = 0; i < n * n; i++) {
    const turn = ((i * 7 + (i / n) * 3) & 3) * (Math.PI / 2);
    all.push({ at: [((i % n) + 0.5) * (wide / n) - wide / 2, (Math.floor(i / n) + 0.5) * (wide / n) - wide / 2], r: 12.4 * scale, k: 1, foot, turn, form: (i * 3 + Math.floor(i / n)) % 4, flip: i & 1 ? -1 : 1, own: [0, 0, 0] });
  }
  return all;
}
/** For the chip: twelve numbers a cloud, and for each square of the sky the clouds that reach into it (counted from 1, 0 ends the list). */
export function packed(all, { wide, tiles, reach }) {
  const clouds = new Float32Array(all.length * 12),
    lists = new Uint32Array(tiles * tiles * reach),
    side = wide / tiles;
  let lost = 0;
  all.forEach((c, i) => clouds.set([...c.at, c.foot, c.k, Math.cos(c.turn), Math.sin(c.turn), c.form, c.flip, ...c.own, 0], i * 12));
  for (let t = 0; t < tiles * tiles; t++) {
    const mid = [((t % tiles) + 0.5) * side - wide / 2, (Math.floor(t / tiles) + 0.5) * side - wide / 2];
    let n = 0;
    all.forEach((c, i) => {
      const d = [0, 1].map(k => { const o = Math.abs(mid[k] - c.at[k]); return Math.max(Math.min(o, wide - o) - side / 2, 0); });
      if (Math.hypot(...d) > c.r * 1.42) return;
      if (n < reach) lists[t * reach + n++] = i + 1;
      else lost++;
    });
  }
  return { clouds, lists, lost };
}
