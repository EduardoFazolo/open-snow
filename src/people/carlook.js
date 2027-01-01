// How the cars of the villages look (cars.js says where they are). A body is a few lines: how high its bonnet, belt and roof are, how wide it is. Out of these numbers `body` makes a skin with round corners, real
// wheel arches, panes, lamps and gaps round the doors; a new car is one more entry in BODIES. Each has its colour, some snow on the roof and salt from the road along its sides, some carry a box for the skis.
// Everything of one kind is one drawing call, and a plainer body from 38 m on; shadows, lamps and the light on the snow are one call each. Nothing is drawn where no car is.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, atan, attribute, cameraPosition, cos, cross, dFdx, dFdy, dot, exp, float, length, luminance, max, min, mix, mrt, normalGeometry, normalize, positionGeometry, positionWorld, pow, reflect, sin, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KINDS } from './cars.js';
import { carShine, carSkin, inside, lampShape } from './carmarks.js';

const { sin: sn, cos: cs, hypot, min: least, max: most, abs: size, sqrt, PI } = Math;
const NEAR = 38, FAR = 420, DARK = 260, ROOM = 26, WIDER = 90, SIZE = 20; // metres; cars drawn in full, plainly; numbers a car
const clamp = (v, a, b) => least(most(v, a), b), soft = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)), lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** What is parked in a street of the Alps: much white and grey, some dark, now and then a colour. */
const COLOURS = ['#e4e5e4', '#dcdcd8', '#a2a6aa', '#8b9095', '#5a5e64', '#3c4046', '#17181b', '#101114', '#23364f', '#1f5a86', '#7a1a1c', '#a8261f', '#3f4c42', '#8a8375', '#c9c4b8', '#2e3a46'].map(c => [1, 3, 5].reduce((a, i) => a * 256 + Math.round(255 * sqrt(lin(parseInt(c.slice(i, i + 2), 16) / 255))), 0));
const COAL = [0.014, 0.015, 0.017], TRIM = [0.03, 0.031, 0.034], RUBBER = [0.02, 0.02, 0.022], ALLOY = [0.2, 0.205, 0.215], PANE = [0.012, 0.015, 0.018], SNOW = [0.86, 0.89, 0.93];
/** What a corner belongs to: only the first kind takes the car's own colour. */
const PAINT = 0, PLAIN = 1, GLASS = 2, ROOF = 3 /* its colour too, but nothing is drawn on it */, DARK_SHINE = 4, METAL = 6, WHITE = 7;
/** What moves of its own (the fourth number of `hub`): wheels turn, snow lies thicker or thinner, a box is there or not. */
const WHEEL = 1, LIES = 2, BOX = 3;

/* ---- bodies ---- u: metres ahead of the middle between the axles, y up, x to the right. deck: bonnet, belt, tail; roof: from the foot of the windscreen to the foot of the rear window. wide: half of it */
const BODIES = [
  { ...KINDS[0], wide: 0.872, sill: 0.2, deck: [[2.05, 0.68], [1.98, 0.76], [1.62, 0.885], [1.02, 0.965], [0.2, 0.965], [-1.0, 1.0], [-1.72, 1.03], [-1.9, 1.0], [-1.98, 0.9]], roof: [[1.08, 0.96], [0.72, 1.185], [0.36, 1.375], [0.02, 1.452], [-0.6, 1.468], [-1.2, 1.42], [-1.5, 1.35], [-1.7, 1.2], [-1.84, 1.02]], front: 0.36, rear: 1.5, posts: [-0.16, -1.12], tall: 0.17 },
  { ...KINDS[1], wide: 0.925, sill: 0.27, deck: [[2.17, 0.86], [2.1, 0.95], [1.7, 1.055], [1.08, 1.115], [0.2, 1.11], [-1.0, 1.13], [-1.85, 1.15], [-2.03, 1.12], [-2.13, 0.98]], roof: [[1.14, 1.11], [0.8, 1.335], [0.44, 1.53], [0.1, 1.625], [-0.6, 1.648], [-1.35, 1.61], [-1.72, 1.55], [-1.88, 1.38], [-2.0, 1.14]], front: 0.44, rear: 1.72, posts: [-0.18, -1.2], tall: 0.2, trim: true },
  { ...KINDS[2], wide: 0.965, sill: 0.25, deck: [[2.42, 0.82], [2.35, 0.95], [2.1, 1.09], [1.78, 1.17], [0.6, 1.17], [-1.4, 1.17], [-2.38, 1.17], [-2.46, 1.15], [-2.52, 1.02]], roof: [[1.86, 1.16], [1.56, 1.46], [1.24, 1.755], [0.94, 1.9], [0.2, 1.95], [-1.4, 1.945], [-2.26, 1.92], [-2.42, 1.86], [-2.5, 1.18]], front: 1.24, rear: 2.26, posts: [0.12, -2.0], tall: 0.3, closed: 0.02 },
];
const line = (pts, u) => { // smooth between its points, seen from the front to the rear
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] > u) i++;
  const [a, b] = [pts[i], pts[i + 1]], t = clamp((a[0] - u) / (a[0] - b[0]), 0, 1), p = pts[most(i - 1, 0)], q = pts[least(i + 2, pts.length - 1)], w = a[0] - b[0], m = ((b[1] - p[1]) / (p[0] - b[0] || 1)) * w, n = ((q[1] - a[1]) / (a[0] - q[0] || 1)) * w, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * n;
};
const finish = (g, rgb, kind, hub = [0, 0, 0, 0]) => {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'hub'].includes(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count, a = new Float32Array(4 * n), h = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) a.set([...rgb, kind], 4 * i), h.set(hub, 4 * i);
  g.setAttribute('paint', new THREE.BufferAttribute(a, 4));
  if (!g.attributes.hub) g.setAttribute('hub', new THREE.BufferAttribute(h, 4));
  return g;
};
const box = (w, h, d, x, y, u, rgb, kind = PLAIN, hub) => finish(new THREE.BoxGeometry(w, h, d).translate(x, y, -u), rgb, kind, hub);
/** A lump with its sides drawn out flat (e: 1 a ball, less: more like a box), and which way each point of it really faces. */
const pebble = (size3, e, n, m) => {
  const g = new THREE.SphereGeometry(1, n, m), p = g.attributes.position, q = g.attributes.normal, grow = (v, k) => Math.sign(v) * size(v) ** k;
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], w = v.map((s, k) => grow(s, 2 - e) / size3[k]), l = hypot(...w); p.setXYZ(i, ...v.map((s, k) => grow(s, e) * size3[k])), q.setXYZ(i, ...w.map(s => s / l)); }
  return g;
};
/** Rows of points [x, y, u] along the car, drawn into a skin, both sides of it; what(i, j) gives colour and kind of a patch, or null: nothing there. thick: metres of snow at each point; crown: how high the body's edge is above it. */
function skin(rows, what, { thick, crown } = {}) {
  const N = rows.length, M = rows[0].length, dir = [];
  const at = (i, j) => rows[clamp(i, 0, N - 1)][clamp(j, 0, M - 1)];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = at(i + 1, j), b = at(i - 1, j), c = at(i, j + 1), d = at(i, j - 1), s = [a[0] - b[0], a[1] - b[1], b[2] - a[2]], t = [c[0] - d[0], c[1] - d[1], d[2] - c[2]];
    if (j === M - 1) t[0] = -size(c[0] - d[0]) || -1, t[1] = 0, t[2] = 0; // over the middle it goes on level to the other side
    const n = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]], l = hypot(...n) || 1;
    dir.push(n.map(v => v / l));
  }
  const out = new Map();
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < M - 1; j++) {
    const k = what(i, j);
    if (!k) continue;
    const [rgb, kind] = k, name = rgb.join() + kind, o = out.get(name) ?? out.set(name, { rgb, kind, p: [], n: [], h: [], x: [], have: new Map() }).get(name);
    for (const side of [1, -1]) for (const [a, b] of side > 0 ? [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] : [[0, 0], [1, 1], [0, 1], [0, 0], [1, 0], [1, 1]]) {
      const at = (i + a) * M + j + b, key = 2 * at + (side > 0);
      let k = o.have.get(key); // neighbours share their corners
      if (k === undefined) {
        const [x, y, u] = rows[i + a][j + b], n = dir[at];
        o.have.set(key, (k = o.p.length / 3)), o.p.push(x * side, y, -u), o.n.push(n[0] * side, n[1], n[2]), o.h.push(thick ? thick(i + a, j + b) : crown ? crown(i + a) : 0, 0, 0, thick ? LIES : 0);
      }
      o.x.push(k);
    }
  }
  return [...out.values()].map(({ rgb, kind, p, n, h, x }) => {
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', p, 3], ['normal', n, 3], ['hub', h, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    return finish(g.setIndex(x), rgb, kind);
  });
}
/** What carmarks.js must know of a kind. */
const marks = B => {
  const f = B.deck[0], r = B.deck.at(-1);
  return [[f[0], r[0], f[1] + 0.03, r[1] + 0.02], [B.wide, B.sill, B.tall, B.wide * (B.closed ? 0.82 : 0.56)], [B.front + 0.42, B.posts[0], B.closed ? -1.15 : B.posts[1] - 0.02, +!!B.trim], [B.base / 2, B.wheel + 0.055, B.wheel, +!!B.closed], [B.front - 0.44, line(B.deck, 0), line(B.roof, 0), B.closed ? -0.05 : -B.rear + 0.05]].map(v => new THREE.Vector4(...v));
};
/** full: near him; else the plain one. */
function body(B, full) {
  const { wide, sill, deck, roof, base, wheel } = B, first = deck[0][0], last = deck.at(-1)[0], arch = wheel + 0.055, axles = [base / 2, -base / 2], parts = [];
  const top = u => line(deck, u), over = u => line(roof, u), round = (t, end) => end + (1 - end) * sqrt(most(1 - (1 - clamp(t, 0, 1)) ** 2, 0));
  /** Half as wide as this at that place: round corners in front and behind, fullest at a third of its height, a shoulder under the panes and a hollow over the sill for the light to run along. */
  const W = u => wide * least(round((first - u) / 0.62, 0.74), round((u - last) / 0.4, 0.84)), X = (u, y) => { const h = clamp((y - sill) / (top(u) - sill), 0, 1), flank = soft(least(first - u, u - last), 0.3, 0.8); return W(u) * (h < 0.42 ? 1 - 0.05 * ((0.42 - h) / 0.42) ** 2 : 1 - 0.05 * ((h - 0.42) / 0.58) ** 2) - flank * (0.017 * soft(h, 0.74, 0.86) + 0.013 * Math.exp(-(((h - 0.26) / 0.1) ** 2))); };
  const foot = u => { const lift = 0.1 * soft(most(u - first + 0.4, last + 0.4 - u), 0, 0.4); let y = sill + lift; for (const a of axles) if (size(u - a) < arch) y = most(y, wheel + sqrt(arch * arch - (u - a) ** 2)); return y; };
  /** Seen from above nose and tail are bows, not planks; g: 1 at the side, 0 in the middle. */
  const bow = (u, g, y) => (1 - clamp(g, 0, 1) ** 2.4) * (0.11 * soft(u, first - 0.5, first) - 0.07 * soft(-u, -last - 0.35, -last)) * (1 - 0.45 * soft(y, sill + 0.22, sill + 0.5));
  const cuts = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  let us = [first, first - 0.02, first - 0.06, first - 0.14, last, last + 0.02, last + 0.08, ...cuts(first - 0.14, last + 0.08, full ? 26 : 10)];
  for (const a of axles) for (const q of full ? [-1.001, -0.999, -0.96, -0.86, -0.7, -0.45, -0.15, 0.15, 0.45, 0.7, 0.86, 0.96, 0.999, 1.001] : [-1.001, -0.999, -0.8, -0.35, 0.35, 0.8, 0.999, 1.001]) us.push(a + q * arch);
  us = [...new Set(us.map(u => +u.toFixed(4)))].sort((a, b) => b - a);
  // the lower body, from the sill up to the belt and over the bonnet; nose and tail are drawn from its two ends
  const rise = full ? [0, 0.12, 0.24, 0.36, 0.5, 0.64, 0.74, 0.82, 0.92, 1] : [0, 0.45, 1], over1 = full ? [0.985, 0.93, 0.78, 0.56, 0.3, 0] : [0.97, 0.6, 0], along = full ? [1, 0.93, 0.78, 0.56, 0.3, 0] : [1, 0.6, 0], coat = [[1, 1, 1], PAINT];
  const low = us.map(u => { const f = foot(u), y = most(top(u) - 0.045, f + 0.02), w = X(u, y); return [...rise.map(k => { const v = f + (y - f) * k; return [X(u, v), v, u]; }), ...over1.map(g => { const v = top(u) + 0.024 * (1 - g * g) - 0.013 * soft(g, 0.9, 1); return [w * g, v, u + bow(u, g, v)]; })]; });
  parts.push(...skin(low, () => coat, { crown: i => top(us[i]) }));
  for (const [i, s] of [[0, 1], [us.length - 1, -1]]) {
    const u = us[i], r = low[i], face = [along.map(g => [r[0][0] * g, r[0][1] + 0.012, u - s * 0.3]), ...rise.map((_, j) => along.map(g => [r[j][0] * g, r[j][1], u + bow(u, g, r[j][1])])), r.slice(rise.length)];
    parts.push(...skin(s > 0 ? face : face.reverse(), () => coat, { crown: () => top(u) }));
  }
  // the dark underneath, with room for the wheels
  parts.push(box(2 * wide - 0.62, 0.5, first - last - 0.3, 0, sill + 0.27, (first + last) / 2, COAL));
  // the cabin: panes with the roof on them
  const A = roof[0][0], Z = roof.at(-1)[0], cu = [...new Set([...cuts(A - 0.002, Z + 0.002, full ? 22 : 8), B.front, -B.rear, ...roof.map(p => p[0])].map(u => +clamp(u, Z + 0.002, A - 0.002).toFixed(4)))].sort((a, b) => b - a);
  const lean = (u, y) => W(u) * 0.935 - 0.022 - (y - top(u)) * (B.closed ? 0.13 : 0.4) - (B.closed ? 0 : 0.14 * (y - top(u)) ** 2), arc = ([x, y, u]) => [x, y, u + bow(u, x / W(u), y) + 0.1 * (1 - clamp(x / W(u), 0, 1) ** 2) * soft(u, B.front - 0.3, A)];
  const cab = cu.map(u => { const b = top(u), h = most(over(u), b + 0.004), rail = least(0.075, (h - b) * 0.5), v = [b, b + least(0.03, (h - b) * 0.3), h - rail, h - rail * 0.25]; return [...v.map(y => [lean(u, y), y, u]), [lean(u, h) - 0.05, h + 0.004, u], ...(full ? [0.78, 0.5, 0.25] : [0.5]).map(g => [lean(u, h) * g, h + 0.024 * (1 - g * g), u]), [0, h + 0.024, u]].map(arc); });
  const mid = i => (cu[i] + cu[i + 1]) / 2, paint = [[1, 1, 1], ROOF], pane = [PANE, GLASS], black = [COAL, PLAIN];
  parts.push(...skin(cab, (i, j) => (j === 0 ? black : j === 1 ? (mid(i) < B.posts[1] || (B.closed && mid(i) < B.closed) ? paint : pane) : j > 3 && (mid(i) > B.front || (mid(i) < -B.rear && !B.closed)) ? pane : paint)));
  // wheels: a tyre with a round shoulder, a rim with five arms
  for (const a of axles) for (const k of [-1, 1]) {
    const x = k * (wide - 0.125), hub = [wheel, -a, +(a > 0), WHEEL], turn = (pts, n, rgb, kind) => finish(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n).rotateZ((-k * PI) / 2).translate(x, wheel, -a), rgb, kind, hub);
    parts.push(turn(full ? [[wheel * 0.64, 0.085], [wheel * 0.9, 0.105], [wheel * 0.985, 0.075], [wheel, 0.04], [wheel, -0.09]] : [[wheel * 0.6, 0.095], [wheel, 0.06], [wheel, -0.09]], full ? 26 : 12, RUBBER, PLAIN));
    parts.push(turn(full ? [[0.0001, 0.03], [wheel * 0.55, 0.025], [wheel * 0.62, 0.05]] : [[0.0001, 0.09], [wheel * 0.62, 0.085]], full ? 20 : 10, full ? COAL : ALLOY.map(v => v * 0.5), full ? PLAIN : METAL));
    if (!full) continue;
    parts.push(turn([[wheel * 0.6, 0.05], [wheel * 0.61, 0.094], [wheel * 0.655, 0.096]], 24, ALLOY, METAL), turn([[0.0001, 0.088], [0.05, 0.086], [0.06, 0.05]], 12, ALLOY, METAL));
    for (let n = 0; n < 5; n++) for (const e of [-1, 1]) parts.push(finish(new THREE.BoxGeometry(0.03, wheel * 0.6, 0.02).rotateX(e * 0.1).translate(0, wheel * 0.33, e * 0.022).rotateX((n * 2 * PI) / 5).translate(x + k * 0.066, wheel, -a), ALLOY, METAL, hub));
  }
  const both = f => [-1, 1].forEach(f);
  both(k => { // mirrors on their feet
    const u = roof[0][0] - 0.3, m = pebble([0.1, 0.07, 0.055], 0.62, full ? 14 : 6, full ? 8 : 4).translate(k * (X(u, top(u) - 0.05) + 0.12), top(u) + 0.07, -u);
    parts.push(finish(m, [1, 1, 1], ROOF), box(0.1, 0.03, 0.05, k * (X(u, top(u) - 0.05) + 0.02), top(u) + 0.02, u, COAL));
  });
  if (full) {
    for (const u of [B.posts[0], B.closed ? -1.15 : B.posts[1] - 0.02]) both(k => parts.push(finish(pebble([0.014, 0.014, 0.085], 0.6, 8, 6).translate(k * (X(u, top(u) - 0.12) + 0.012), top(u) - 0.12, -u - 0.13), B.trim ? TRIM : [1, 1, 1], B.trim ? PLAIN : ROOF)));
    // wipers
    for (const x of [-0.42, 0.18]) parts.push(finish(new THREE.BoxGeometry(0.52, 0.012, 0.014).rotateZ(0.05).translate(x, over(A - 0.05) + 0.03, -(A + 0.02)), COAL, PLAIN));
  }
  // snow on the roof and the bonnet: it lies thick in the middle and runs out at the edges
  const cover = list => { const n = list.length, m = list[0].length, z = list.map((r, i) => r.map((p, j) => soft(least(i, n - 1 - i) + 0.02, 0, 1.6) * (1 - soft(1 - j / (m - 1), 0.62, 1)) * (1 + 0.2 * sn(p[2] * 5.1 + p[0] * 3.3) + 0.16 * sn(p[2] * 11.7 - p[0] * 7.1)))); return skin(list, () => [SNOW, WHITE], { thick: (i, j) => z[i][j] }); };
  const lid = (a, b, wideAt, yAt, n) => cover(cuts(a, b, n).map(u => cuts(1, 0, full ? 7 : 3).map(k => arc([k * wideAt(u), yAt(u) + 0.022 * (1 - k * k) - 0.002, u]))));
  parts.push(...lid(B.front - 0.04, -B.rear + 0.06, u => lean(u, over(u)) - 0.02, over, full ? 14 : 5), ...lid(first - 0.12, A + 0.04, u => X(u, top(u) - 0.05) - 0.05, top, full ? 8 : 3));
  // a box for the skis, on two bars with feet
  const y = over(-0.4);
  if (!B.closed) {
    const g = pebble([0.38, 0.17, 1.02], 0.5, full ? 24 : 8, full ? 12 : 5), q = g.attributes.position;
    for (let i = 0; i < q.count; i++) q.setY(i, (q.getY(i) + 0.17) * (1 - 0.3 * soft(-q.getZ(i), 0.1, 1.1)));
    parts.push(finish(g.translate(0.1, y + 0.062, 0.42), TRIM, DARK_SHINE, [0, y, 0, BOX]));
    for (const u of [0.02, -0.92]) {
      const w = lean(u, over(u));
      parts.push(box(2 * w - 0.02, 0.022, 0.045, 0, over(u) + 0.052, u, COAL, PLAIN, [0, y, 0, BOX]));
      both(k => parts.push(box(0.04, 0.08, 0.06, k * (w - 0.02), over(u) + 0.015, u, COAL, PLAIN, [0, y, 0, BOX])));
    }
  }
  return mergeGeometries(parts);
}

/** Lamps as discs, for the dark: place, which way they shine, colour, radius and strength; what: 0 in front, 1 behind, 2 hazard lights. */
const lampsOf = B => {
  const [c0, c1] = marks(B), inner = c1.x * 0.46 + 0.15, hf = c0.z - 0.14, hl = c0.w - 0.035 - c1.z / 2;
  return [-1, 1].flatMap(k => [[[k * inner, hf, -c0.x - 0.05], [k * 0.03, -0.05, -1], [1, 0.93, 0.8], 0.085, 0], [[k * (c1.w + 0.1), hl, -c0.y + 0.03], [0, 0, 1], [1, 0.012, 0.005], 0.05, 1], [[k * (inner + 0.16), hf, -c0.x + 0.1], [k * 0.5, 0, -0.85], [1, 0.36, 0.02], 0.05, 2], [[k * (c1.w + 0.12), hl + 0.03, -c0.y + 0.02], [k * 0.4, 0, 0.9], [1, 0.36, 0.02], 0.05, 2]]);
};

export class CarLook {
  meshes = [];
  /** One of each program, to be made ready before the first car comes. */
  get samples() { return [this.lists[0].full, this.shade, this.beams, this.dots].map(l => l.mesh); }
  /** t: the light and ground of this mountain (terrain-view.js); probe: the mountains round the village, for what a door mirrors (resort/panorama.js). */
  constructor(t, probe) {
    this.t = t;
    this.time = 0;
    const paint = this.#paint(probe);
    this.lists = KINDS.map((_, i) => ({ full: this.#many(body(BODIES[i], true), paint, ROOM, 2, marks(BODIES[i])), plain: this.#many(body(BODIES[i], false), paint, WIDER, 2, marks(BODIES[i])) }));
    this.shade = this.#many(new THREE.PlaneGeometry(1, 1, 14, 14).rotateX(-PI / 2), this.#shadow(), WIDER, 1);
    t.shades.add(this.meshes.pop()); // not in the scene
    this.beams = this.#many(this.#sheet(), this.#light(), 20, 1);
    this.dots = this.#many(this.#discs(), this.#lamps(), 20, 3);
    this.all = [...this.lists.flatMap(l => [l.full, l.plain]), this.shade, this.beams, this.dots];
  }
  #many(g, material, room, order, car) {
    const geo = new THREE.InstancedBufferGeometry();
    for (const k in g.attributes) geo.setAttribute(k, g.attributes[k]);
    if (g.index) geo.setIndex(g.index);
    const a = new THREE.InstancedInterleavedBuffer(new Float32Array(room * SIZE), SIZE);
    ['place', 'pose', 'old', 'dress', 'act'].forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(a, 4, 4 * i)));
    geo.instanceCount = 1;
    const mesh = new THREE.Mesh(geo, material);
    Object.assign(mesh, { frustumCulled: false, renderOrder: order, visible: false });
    Object.assign(mesh.userData, { noCast: true, car });
    this.meshes.push(mesh);
    return { mesh, geo, a, n: 0, room };
  }
  /** The car's own directions, out of its numbers. */
  #frame() {
    const place = attribute('place', 'vec4'), pose = attribute('pose', 'vec4'), old = attribute('old', 'vec4');
    const turned = yaw => { const f = normalize(vec3(sin(yaw), pose.x, cos(yaw).negate())).toVar(), up = normalize(cross(vec3(cos(yaw), pose.y, sin(yaw)), f)).toVar(), r = cross(f, up); return p => r.mul(p.x).add(up.mul(p.y)).sub(f.mul(p.z)); };
    return { place, pose, old, now: turned(place.w), was: turned(old.w), dress: attribute('dress', 'vec4'), act: attribute('act', 'vec4') };
  }
  #paint(probe) {
    const { t } = this, { place, pose, old, now, was, dress, act } = this.#frame(), hub = attribute('hub', 'vec4'), is = (v, k) => step(k - 0.5, v).mul(step(v, k + 0.5)), wheel = is(hub.w, WHEEL), lies = is(hub.w, LIES), boxed = is(hub.w, BOX), carries = dress.z.mod(2);
    // Wheels turn and steer, the body nods and leans on them.
    const roll = pose.z.negate().mul(wheel), steer = pose.w.mul(wheel).mul(hub.z), spun = v => { const c = cos(roll), s = sin(roll), w = vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))), a = cos(steer), b = sin(steer); return vec3(w.x.mul(a).sub(w.z.mul(b)), w.y, w.x.mul(b).add(w.z.mul(a))); };
    const axle = vec3(0, hub.x, hub.y).mul(wheel), p0 = positionGeometry, rides = wheel.oneMinus(), lifted = vec3(p0.x, p0.y.add(p0.z.mul(act.x).add(p0.x.mul(act.y)).mul(rides)).add(lies.mul(hub.x.mul(dress.y).sub(0.012))), p0.z);
    const there = mix(float(1), step(0.5, carries), boxed).mul(mix(float(1), step(0.02, dress.y), lies)), own = spun(lifted.sub(axle)).add(axle).add(vec3(place.x.mul(0).add(pose.w.mul(0)), 0, 0)).mul(there).toVar();
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    m.positionNode = now(own).add(place.xyz);
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(was(own).add(old.xyz))) });
    const look = attribute('paint', 'vec4'), kind = varying(look.w), n = normalize(varying(now(spun(normalGeometry)))), at = varying(p0), P = positionWorld, crown = varying(hub.x);
    const code = dress.x, coat = varying(vec3(code.div(65536).floor(), code.div(256).floor().mod(256), code.mod(256)).div(255).pow(2)), own1 = is(look.w, PAINT).add(is(look.w, ROOF)), rgb = varying(mix(look.xyz, coat, own1));
    const car = [0, 1, 2, 3, 4].map(i => uniform(new THREE.Vector4()).onObjectUpdate(({ object }, self) => void self.value.copy(object.userData.car[i])));
    // Where the eye is in the car's own directions: for a look through its panes.
    const f = now(vec3(0, 0, -1)), up = now(vec3(0, 1, 0)), r = now(vec3(1, 0, 0)), seat = cameraPosition.sub(place.xyz), eye = varying(vec3(dot(seat, r), dot(seat, up), dot(seat, f).negate()));
    m.colorNode = Fn(() => {
      const V = normalize(P.sub(cameraPosition)).toVar(), N = n.mul(dot(n, V).negate().sign()).toVar(), k = kind.toVar(), ray = reflect(V, N).toVar(), skin1 = is(k, PAINT).toVar(), glass = is(k, GLASS).toVar(), white = is(k, WHITE).toVar(), px = max(length(dFdx(at)), length(dFdy(at))).max(1e-4).toVar();
      const l = lampShape(at, crown, car[0], car[1]).toVar(), drawn = carSkin(at, rgb, crown, px, l, ...car.slice(0, 4)).toVar(), lamps = carShine(at, crown, px, l, car[0], car[1]).mul(skin1).toVar();
      const shiny = mix(is(k, ROOF).add(glass.mul(1.5)).add(is(k, DARK_SHINE)).add(is(k, METAL).mul(1.4)), drawn.w, skin1).toVar();
      // Snow runs out thin over the lacquer; what the road threw up reaches to the door handles.
      const speck = sin(at.x.mul(19).add(sin(at.z.mul(13)).mul(1.7))).mul(sin(at.z.mul(23).add(sin(at.x.mul(17)).mul(2.1)))).toVar(), fine = sin(at.x.mul(61).add(sin(at.z.mul(47)).mul(2.3))).mul(sin(at.z.mul(71).add(sin(at.x.mul(53)).mul(1.9)))), thick = smoothstep(0.04, 0.6, crown.add(speck.mul(0.13)).add(fine.mul(0.09))), own2 = mix(mix(rgb, coat, white), mix(rgb, drawn.xyz, skin1), white.oneMinus()).toVar();
      // What the road threw up: a band along the sills, and a plume behind each wheel that thins out towards the back.
      const behindOf = a => { const d = a.sub(car[3].y).add(at.z); return smoothstep(-0.25, 0.02, d).mul(smoothstep(0.85, 0.05, d)); }, high = at.y.add(sin(at.z.mul(3.1)).mul(0.05)).add(speck.mul(0.05)).add(fine.mul(0.02)), plume = max(behindOf(car[3].x), behindOf(car[3].x.negate()));
      const salt = max(smoothstep(0.78, 0.26, high).mul(0.8), smoothstep(1.05, 0.35, high).mul(plume)).mul(varying(dress.w)).mul(white.add(glass).oneMinus()).toVar();
      const base = mix(mix(own2, vec3(0.25, 0.246, 0.24), salt.mul(mix(float(0.22), float(0.6), skin1.mul(smoothstep(0.03, 0.15, shiny))))), vec3(0.86, 0.89, 0.93), white.mul(thick)).toVar();
      // What its lacquer mirrors: the sky, the mountains round the village, the lit snow at its feet.
      const lit = t.sunlit(P.xz).toVar(), lamp = varying(t.lampOnLevel(P.xz)), ground = t.ambient.add(t.sunColor.mul(t.sunDir.y.max(0)).mul(lit)).add(lamp).mul(0.62).toVar();
      const world = d => { const e = texture(probe, vec2(atan(d.x, d.z.negate()).div(2 * PI).add(0.5), d.y.div(max(0.01, length(d.xz))).add(0.42))).level(0), hill = t.ambient.add(t.sunColor.mul(max(0, dot(e.rgb.mul(2).sub(1), t.sunDir)))).mul(e.a).mul(0.8); return mix(ground, mix(min(t.skyAt(vec3(d.x, d.y.max(0.02), d.z)), t.skyLight(vec3(0, 1, 0)).mul(2.6)), hill, smoothstep(0.03, 0.25, e.a)), smoothstep(-0.06, 0.05, d.y)); };
      const facing = max(dot(N, V.negate()), 0), mirror = float(0.07).add(pow(float(1).sub(facing), 4.5).mul(0.9)).add(is(k, METAL).mul(0.1)).mul(shiny).mul(salt.mul(0.75).oneMinus()).min(0.9).toVar();
      const toSun = max(dot(ray, t.sunDir), 0), spark = pow(toSun, mix(float(900), float(4000), glass)).mul(12).add(pow(toSun, 60).mul(mix(float(0.05), float(0.004), glass))).mul(shiny.min(1)).mul(salt.oneMinus()).mul(lit).mul(step(0.0001, dot(N, t.sunDir)));
      // Behind the panes: seats, who drives, and through the other side out again.
      const post = step(at.z.add(car[2].y).abs(), 0.045).mul(step(car[1].x.mul(0.6), at.x.abs())).toVar(), room = inside(at, normalize(at.sub(eye)), car[4], car[2].y, car[1].x.mul(0.8), varying(dress.z.div(2).floor().sub(1).div(8))).toVar(), behind = room.xyz.mul(luminance(t.skyLight(vec3(0, 1, 0))).mul(0.7).add(ground.mul(0.35)).add(lamp.mul(0.5))).mul(room.w.oneMinus()).add(world(V).mul(room.w).mul(0.07)).mul(glass).mul(post.oneMinus()).mul(mirror.oneMinus());
      // Its lamps: by day two bright strips, by night they shine; brake lights are seen at any hour.
      const day = luminance(t.skyLight(vec3(0, 1, 0))), on = varying(act.w).toVar(), night = on.mod(2), wink = step(1.5, on.mod(4)), drives = step(3.5, on), burn = varying(act.z);
      const glow = vec3(1, 0.95, 0.87).mul(lamps.x.mul(night).mul(day.mul(2).add(t.lamps.mul(22))).add(lamps.y.mul(drives).mul(day.mul(3).add(t.lamps.mul(2))))).add(vec3(1, 0.022, 0.012).mul(lamps.z).mul(night.mul(day.mul(0.4).add(t.lamps.mul(1.5))).add(burn.mul(day.mul(3).add(t.lamps.mul(5)))))).add(vec3(1, 0.3, 0.02).mul(lamps.w).mul(wink).mul(day.mul(3).add(t.lamps.mul(4))));
      // Under the clear coat lie flakes: brightest where one looks straight at them, darker towards the edge, where the coat itself takes over. Tyres and black plastic stay matt.
      const lacquer = skin1.add(is(k, ROOF)).mul(shiny.min(1)).mul(salt.oneMinus()).toVar(), way = vec3(mix(float(0.88), float(0.42), lacquer), 0, -1), flakes = base.mul(mix(ground, t.skyLight(ray), smoothstep(-0.2, 0.35, ray.y))).mul(lacquer).mul(0.5);
      return t.matter(base.mul(glass.oneMinus()).mul(mix(float(1), facing.mul(0.4).add(0.35), lacquer)), N, P, flakes.add( world(ray).mul(mirror).mul(glass.mul(post).mul(-0.8).add(1)).add(t.sunColor.mul(spark)).add(behind).add(glow)), way);
    })();
    return m;
  }
  /** The shade under it and the one the sun throws: the outline of its two boxes, looked for from every dot of the snow along the sun (src/shades.js). */
  #shadow() {
    const { t } = this, { place, dress, act, old } = this.#frame(), S = t.sunDir, c = cos(place.w), s = sin(place.w), flat = S.xz.div(S.y.max(0.09)), sun = vec2(flat.x.mul(c).add(flat.y.mul(s)), flat.y.mul(c).sub(flat.x.mul(s))).negate(); // in the car's own directions: x right, y backwards
    // act: half its width, half its length, height of its belt and roof (written by show). It drives: a little round the shadow, and where it just was, the snow is painted in every picture.
    const more = length(old.xyz.sub(place.xyz)).mul(4).min(4).add(0.7), far = sun.mul(act.w), lo = min(vec2(0), far).sub(act.xy).sub(more), hi = max(vec2(0), far).add(act.xy).add(more), q = mix(lo, hi, positionGeometry.xz.add(0.5)), xz = place.xz.add(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c)))), wp = vec3(xz.x, t.groundAt(xz).add(0.03), xz.y);
    const mid = varying(place), dir = varying(sun), box = varying(act), ends = varying(vec4(lo, hi)), strong = varying(smoothstep(FAR, FAR * 0.7, length(place.xyz.sub(cameraPosition))));
    return t.shades.program(at => {
      const c = cos(mid.w), s = sin(mid.w), o = at.sub(mid.xyz).toVar(), p = vec2(o.x.mul(c).add(o.z.mul(s)), o.z.mul(c).sub(o.x.mul(s))).toVar();
      /** How much of the way from the height `from` up to `to`, towards the sun, runs through a box of this half size: 0..1, soft at its edge. */
      const through = (half, from, to) => { const d = dir.negate(), a = p.add(d.mul(from)), v = d.mul(to.sub(from)), safe = vec2(v.x.abs().max(1e-3).mul(step(0, v.x).mul(2).sub(1)), v.y.abs().max(1e-3).mul(step(0, v.y).mul(2).sub(1))), t0 = half.negate().sub(a).div(safe), t1 = half.sub(a).div(safe), i = max(min(t0.x, t1.x), min(t0.y, t1.y)).max(0), o = min(max(t0.x, t1.x), max(t0.y, t1.y)).min(1); return smoothstep(0, 0.12, o.sub(i).mul(length(v))); };
      const y = o.y.clamp(-3, 3), cast = max(through(box.xy.sub(0.04), float(0.18).sub(y).max(0), box.z.sub(y).max(0.01)), through(box.xy.mul(vec2(0.8, 0.62)), box.z.sub(y).max(0), box.w.sub(y).max(0.01))).mul(smoothstep(0.02, 0.09, S.y)), out = length(max(abs(p).sub(box.xy.sub(vec2(0.22, 0.3))), 0)), under = smoothstep(0.62, 0, out).pow(1.6).mul(0.86),
        there = step(ends.x, p.x).mul(step(ends.y, p.y)).mul(step(p.x, ends.z)).mul(step(p.y, ends.w)).mul(smoothstep(4, 2, abs(o.y)));
      return vec4(cast.mul(strong).mul(there), under.mul(strong).mul(there), there, 0);
    }, wp, THREE.DoubleSide);
  }
  /** The snow in front of its lamps. */
  #sheet() {
    const g = new THREE.PlaneGeometry(1, 1, 10, 22), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 0.5; p.setXYZ(i, 2 * p.getX(i) * (2.4 + 11 * v), 0, 3.6 - 42 * v ** 1.5); }
    return g;
  }
  #light() {
    // It multiplies what is there, as the groomers' does (groomers.js): ruts and prints under it stay, only brighter.
    const { t } = this, { place, act } = this.#frame(), c = cos(place.w), s = sin(place.w), o = positionGeometry, xz = place.xz.add(vec2(o.x.mul(c).sub(o.z.mul(s)), o.x.mul(s).add(o.z.mul(c)))), wp = vec3(xz.x, t.groundAt(xz).add(length(o.xz).mul(0.01).add(0.04)), xz.y);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    m.transparent = true;
    m.positionNode = wp.sub(wp.sub(cameraPosition).mul(0.006));
    const q = varying(o.xz), beam = x => { const z = q.y.negate().sub(2.1), side = q.x.sub(x), d = length(vec2(side, z)), a = atan(side, z.max(0.01)); return exp(a.mul(a).div(-0.17)).mul(smoothstep(0.2, 3.2, z)).div(d.mul(d).div(64).add(1)).mul(smoothstep(38, 20, d)); };
    const light = beam(0.55).add(beam(-0.55)), red = exp(dot(q.sub(vec2(0, 3.0)), q.sub(vec2(0, 3.0))).div(-1.6)).mul(0.1), night = luminance(t.skyLight(vec3(0, 1, 0))).add(luminance(varying(t.lampOnLevel(positionWorld.xz)))).add(luminance(t.sunColor).mul(t.sunDir.y.max(0))).max(0.0005);
    m.outputNode = vec4(vec3(1, 0.92, 0.78).mul(light).add(vec3(1, 0.05, 0.03).mul(red)).mul(t.lamps).mul(0.95).mul(varying(act.w.mod(2))).div(night), 1);
    m.mrtNode = mrt({ velocity: vec4(0) });
    return m;
  }
  #discs() {
    const g = new THREE.BufferGeometry(), at = [], way = [], tint = [], corner = [], which = [], idx = [];
    BODIES.forEach((B, b) => lampsOf(B).forEach(([p, d, c, r, what]) => {
      const n = hypot(...d), o = at.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) at.push(...p), way.push(...d.map(a => a / n)), tint.push(...c), corner.push(u, v, r), which.push(b, what);
      idx.push(...[0, 1, 2, 0, 2, 3].map(k => k + o));
    }));
    for (const [k, a, s] of [['position', at, 3], ['way', way, 3], ['tint', tint, 3], ['corner', corner, 3], ['which', which, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    return g.setIndex(idx);
  }
  #lamps() {
    const { t } = this, { place, now, dress, act } = this.#frame(), corner = attribute('corner', 'vec3'), way = attribute('way', 'vec3'), which = attribute('which', 'vec2'), is = (v, k) => step(float(k).sub(0.5), v).mul(step(v, float(k).add(0.5)));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
    const at = now(positionGeometry).add(place.xyz).toVar(), to = cameraPosition.sub(at).toVar(), far = length(to).toVar(), eye = to.div(far).toVar(), r = max(corner.z, far.mul(length(t.pixR)).mul(1.1)).toVar(), right = normalize(cross(vec3(0, 1, 0), eye)), up = cross(eye, right), facing = max(dot(now(way), eye), 0), on = act.w;
    const how = is(which.y, 0).mul(on.mod(2)).mul(facing.pow(4).mul(900).add(facing.mul(12))).add(is(which.y, 1).mul(on.mod(2).mul(3.5).add(act.z.mul(16))).mul(facing)).add(is(which.y, 2).mul(step(1.5, on.mod(4))).mul(70).mul(facing)).mul(is(which.x, dress.z));
    m.positionNode = at.add(right.mul(corner.x).add(up.mul(corner.y)).mul(r.mul(1.7)).mul(is(which.x, dress.z))).add(eye.mul(min(0.12, far.mul(0.1))));
    m.colorNode = vec4(varying(attribute('tint', 'vec3').mul(how.mul(corner.z.div(r).pow(2)).min(40)).mul(t.lamps).mul(exp(far.div(-6000)))).mul(smoothstep(1, 0.2, length(varying(corner.xy))).pow(2)), 1);
    m.mrtNode = mrt({ velocity: vec4(0) });
    return m;
  }
  /** Cars of this picture. sees(x, y, z, r): is such a ball in the picture. since: seconds since the last one, 0 when nothing moved. */
  show(list, eye, sees, since) {
    this.time = (this.time + since) % 1000;
    this.rested = false;
    for (const l of this.all) l.n = 0;
    const dark = this.t.lamps.value > 0.004, sun = this.t.sunDir.value;
    for (const c of list) {
      const d = hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
      if (d > FAR) continue;
      const L = this.lists[c.kind], inside = sees(c.x, c.y + 0.8, c.z, 2.8);
      if (inside) this.#write(d < NEAR && L.full.n < ROOM ? L.full : L.plain, c, since);
      if (inside || sees(c.x - (sun.x * 1.6) / most(sun.y, 0.09), c.y, c.z - (sun.z * 1.6) / most(sun.y, 0.09), 3 + 1.6 / most(sun.y, 0.09))) this.#write(this.shade, c, 0, [BODIES[c.kind].wide, c.half, BODIES[c.kind].deck[4][1], BODIES[c.kind].roof[4][1]]);
      if (!dark || !c.lit && !c.blink) continue;
      if (inside) this.#write(this.dots, c, 0, null, c.kind);
      if (c.lit && d < DARK && (inside || sees(c.x + sn(c.yaw) * 16, c.y, c.z - cs(c.yaw) * 16, 20))) this.#write(this.beams, c, 0);
    }
    for (const l of this.all) {
      l.mesh.visible = l.n > 0;
      if (!l.n) continue;
      l.geo.instanceCount = l.n;
      l.a.clearUpdateRanges(), l.a.addUpdateRange(0, l.n * SIZE), (l.a.needsUpdate = true);
    }
  }
  #write(l, c, since, act, kind) {
    if (l.n >= l.room) return;
    const o = l.n++ * SIZE, a = l.a.array, { look } = c, still = c.still, on = (c.lit ? 1 : 0) + (c.blink && (c.clock ?? 0) % 0.86 < 0.45 ? 2 : 0) + (still ? 0 : 4);
    a[o] = c.x, a[o + 1] = c.y - 0.02, a[o + 2] = c.z, a[o + 3] = c.yaw;
    a[o + 4] = c.nose, a[o + 5] = c.roll, a[o + 6] = c.spin ?? 0, a[o + 7] = c.steer ?? 0;
    a[o + 8] = c.x - (c.vx ?? 0) * since, a[o + 9] = a[o + 1] - (c.vy ?? 0) * since, a[o + 10] = c.z - (c.vz ?? 0) * since, a[o + 11] = c.yaw - (c.rate ?? 0) * since;
    a[o + 12] = COLOURS[look % COLOURS.length], a[o + 13] = still ? 0.05 + 0.13 * ((look >> 5) % 8) / 7 : ((look >> 5) % 3 ? 0 : 0.035), a[o + 14] = kind ?? +((look >> 9) % 10 < 3) + (still ? 0 : 2 * (1 + ((look >> 11) % 8))), a[o + 15] = 0.25 + 0.7 * (((look >> 13) % 16) / 15);
    if (act) a.set(act, o + 16);
    else a[o + 16] = c.dive ?? 0, a[o + 17] = c.lean ?? 0, a[o + 18] = c.brake ?? 0, a[o + 19] = on;
  }
  /** Two pictures without a step between them: nothing has moved. */
  rest() {
    if (this.rested) return;
    this.rested = true;
    for (const l of this.all) {
      if (!l.n || l === this.shade || l === this.beams || l === this.dots) continue;
      for (let o = 0; o < l.n * SIZE; o += SIZE) l.a.array.copyWithin(o + 8, o, o + 4);
      l.a.needsUpdate = true;
    }
  }
  hide() {
    for (const l of this.all) l.mesh.visible = false;
  }
}
export { body as bodyOf, BODIES };
