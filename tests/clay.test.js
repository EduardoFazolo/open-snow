import test from 'node:test';
import assert from 'node:assert/strict';
import { Clay, Floor, SIDE, FINE } from '../src/handsnow/clay.js';
import { Stopwatch } from './stopwatch.js';

const X = -4231.4, Z = 331.7, Y = 2315; // far from zero, as in the real mountain
const slope = (x, z) => Y + 0.2 * (x - X) + 0.03 * Math.sin(z * 9);
const make = () => new Clay(slope, { y: Y });
const top = (c, x = X, z = Z) => { const t = c.ray(x, Y + 2, z, 0, -1, 0, 4); return Y + 2 - t; };
const skins = c => [...c.dirty].map(b => { const s = c.skin(b, X, Z); return { n: s.corners, place: s.place.slice(0, 3 * s.corners), light: s.light.slice(0, 3 * s.corners), faces: s.faces.slice(0, s.count) }; });

test('untouched ground answers without a single block', () => {
  const c = make();
  assert.ok(Math.abs(top(c) - slope(X, Z)) < 0.006);
  assert.equal(c.blocks.size, 0);
});
test('more snow: a heap grows as long as he goes on, without a limit', () => {
  const c = make();
  let was = top(c);
  for (let k = 0; k < 40; k++) c.add(X, top(c) + 0.01, Z, 0.08, { seed: k });
  assert.ok(top(c) > was + 0.8, `only ${(top(c) - was).toFixed(2)} m high`);
  assert.ok(c.volume() > 12);
});
test('pulled snow stretches, there is more of it, and it stays where the hand left it', () => {
  const c = make();
  for (let k = 0; k < 6; k++) c.add(X, top(c), Z, 0.1, { seed: k });
  const h = top(c), v = c.volume();
  c.drag(X, h - 0.03, Z, 0, 0.18, 0, 0.09);
  const now = top(c);
  assert.ok(now > h + 0.13 && now < h + 0.2, `${(now - h).toFixed(3)}`);
  assert.ok(c.volume() > v);
  assert.equal(top(c), now);
});
test('pressed in, patted flat, dug out', () => {
  const c = make(), h = top(c);
  c.drag(X, h, Z, 0, -0.06, 0, 0.08);
  assert.ok(top(c) < h - 0.035);
  c.take(X + 0.4, slope(X + 0.4, Z), Z, 0.1, { seed: 3 });
  assert.ok(top(c, X + 0.4) < slope(X + 0.4, Z) - 0.06);
  const d = make();
  d.add(X, top(d), Z, 0.07);
  const p = top(d);
  for (let k = 0; k < 12; k++) d.rub(X, top(d), Z, 0.12, 0.8, 0.001);
  assert.ok(top(d) < p - 0.01);
});
test('pushing along the ground makes a hollow behind and a heap before the hands', () => {
  const c = make();
  for (let k = 0; k < 30; k++) { const z = Z + k * 0.01; c.push(X, slope(X, z), z, 0, 0, 0.01, 0.09, 0.4); }
  assert.ok(top(c, X, Z + 0.05) < slope(X, Z + 0.05) - 0.01, 'no hollow');
  assert.ok(top(c, X, Z + 0.38) > slope(X, Z + 0.38) + 0.02, 'no heap');
});
test('what hangs in the air comes down', () => {
  const c = make();
  c.add(X, slope(X, Z) + 0.3, Z, 0.05);
  const bits = c.loose();
  assert.equal(bits.length, 1);
  assert.ok(Math.abs(top(c) - slope(X, Z)) < 0.01);
});
test('a head cut off at the neck falls, however large, and nothing else does', () => {
  const c = make();
  for (let k = 0; k < 26; k++) c.add(X, top(c), Z, 0.13, { seed: k });
  const h = top(c) - slope(X, Z), cut = slope(X, Z) + h * 0.45;
  assert.ok(h > 0.6);
  assert.equal(c.loose().length, 0);
  for (let a = -0.3; a <= 0.3; a += 0.04) for (let b = -0.3; b <= 0.3; b += 0.04) c.take(X + a, cut, Z + b, 0.05);
  const bits = c.loose();
  assert.ok(bits.some(b => b.r > 0.12), JSON.stringify(bits));
  assert.ok(top(c) < cut + 0.01);
  assert.ok(top(c) > cut - 0.12, 'the foot stays');
  assert.equal(c.loose().length, 0);
});
test('a snow bridge with both feet on the ground stays', () => {
  const c = make();
  for (let k = 0; k < 14; k++) c.add(X, top(c), Z, 0.12, { seed: k });
  const h = top(c), y = slope(X, Z) + 0.12;
  for (let b = -0.3; b <= 0.3; b += 0.03) c.take(X, y, Z + b, 0.05);
  assert.equal(c.loose().filter(b => b.r > 0.02).length, 0);
  assert.ok(Math.abs(top(c) - h) < 0.01);
});
test('looking for loose snow is cheap', () => {
  const c = make();
  for (let k = 0; k < 60; k++) c.add(X + 0.4 * Math.sin(k), top(c, X + 0.4 * Math.sin(k)), Z + 0.4 * Math.cos(k * 1.7), 0.12, { seed: k });
  c.loose();
  const t = [];
  for (let k = 0; k < 20; k++) { c.add(X, top(c), Z, 0.07, { seed: k }); const a = performance.now(); c.loose(); t.push(performance.now() - a); }
  t.sort((a, b) => a - b);
  console.log('loose', t[5].toFixed(2), t[19].toFixed(2), c.blocks.size);
  assert.ok(t[5] < 6, `${t[5]} ms`);
});
test('the skin has no holes between blocks: every edge above the ground belongs to two faces', () => {
  const c = make();
  for (let k = 0; k < 8; k++) c.add(X + 0.03 * k, top(c, X + 0.03 * k), Z, 0.09, { seed: k });
  c.drag(X, top(c) - 0.02, Z, 0.02, 0.12, 0.03, 0.08);
  const edges = new Map(), id = (s, i) => [0, 1, 2].map(k => Math.round(s.place[3 * i + k] * 2e4)).join();
  for (const s of skins(c)) for (let f = 0; f < s.faces.length; f += 3) for (let e = 0; e < 3; e++) {
    const i = s.faces[f + e], j = s.faces[f + ((e + 1) % 3)], high = k => s.place[3 * k + 1] + Y > slope(X + s.place[3 * k], Z + s.place[3 * k + 2]) + 0.012;
    if (!high(i) || !high(j)) continue;
    const a = id(s, i), b = id(s, j), k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (a !== b) edges.set(k, (edges.get(k) ?? 0) + 1);
  }
  const odd = [...edges.values()].filter(n => n % 2).length;
  assert.ok(edges.size > 3000);
  assert.ok(odd / edges.size < 0.004, `${odd} of ${edges.size}`);
});
test('light: a deep hole is darker than the open snow, and its bottom lies in shade', () => {
  const c = make();
  c.sun = [0.92, 0.39, 0];
  for (let k = 0; k < 6; k++) c.take(X, slope(X, Z) - 0.04 * k, Z, 0.07, { torn: 0 });
  let low, high;
  for (const s of skins(c)) for (let i = 0; i < s.n; i++) {
    const d = s.place[3 * i + 1] + Y - slope(X + s.place[3 * i], Z + s.place[3 * i + 2]), r = Math.hypot(s.place[3 * i], s.place[3 * i + 2]);
    if (r < 0.03 && d < -0.2) low = [s.light[3 * i], s.light[3 * i + 1]];
    if (r > 0.12 && d > -0.006) high = [s.light[3 * i], s.light[3 * i + 1]];
  }
  assert.ok(low[0] < high[0] - 0.2 && low[1] < 0.1 && high[1] > 0.9, JSON.stringify([low, high]));
});
test('fast enough to follow a hand', () => {
  const c = make();
  for (let k = 0; k < 20; k++) c.add(X, top(c), Z, 0.1, { seed: k });
  const watch = new Stopwatch(), run = f => { const t = []; for (let k = 0; k < 40; k++) { watch.lap(); c.dirty.clear(); const s = performance.now(); f(k); const m = performance.now(); for (const b of c.dirty) c.skin(b, X, Z); t.push([m - s, performance.now() - m, c.dirty.size]); } t.sort((a, b) => a[0] + a[1] - b[0] - b[1]); return t[4]; }; // the quick ones: other programs on this Mac make the rest slow
  const drag = run(() => c.drag(X, top(c) - 0.03, Z, 0.002, 0.003, 0, 0.09)), add = run(k => c.add(X + 0.1, top(c, X + 0.1), Z, 0.09, { seed: k })), rub = run(() => c.rub(X, top(c), Z, 0.1, 0.5));
  for (const [n, [a, b, k]] of Object.entries({ drag, add, rub })) console.log(`${n}: ${a.toFixed(2)} ms the snow, ${b.toFixed(2)} ms its surface, ${k} blocks`);
  const slow = watch.slow(12); // the same share of all laps
  assert.ok(drag[0] + drag[1] < 25 * slow, `${(drag[0] + drag[1]).toFixed(1)} ms on a computer ${slow.toFixed(1)} times slower than a quiet Mac`);
});
test('the ground next to a heap lies in its shade, on the side away from the sun', () => {
  const c = new Clay(() => Y, { y: Y });
  c.sun = [0.8, 0.6, 0];
  for (let k = 0; k < 10; k++) c.add(X, top(c), Z, 0.1, { seed: k });
  const mid = (x, z) => { const o = c.column(Math.floor(x / 0.128), Math.floor(z / 0.128)); return o ? o[4 * 36 + 1] : 0; };
  assert.ok(mid(X - 0.35, Z) > 200 && mid(X + 0.35, Z) < 20);
});
test('a low sun throws a long shadow: whole for metres, then fading, never cut off', () => {
  const c = new Clay(() => Y, { y: Y });
  c.sun = [0.995, 0.1, 0];
  for (let k = 0; k < 14; k++) c.add(X, top(c), Z, 0.12, { seed: k });
  const high = top(c) - Y, mid = d => { const o = c.column(Math.floor((X - d) / 0.128), Math.floor(Z / 0.128)); return o ? o[4 * 36 + 1] : 0; };
  assert.ok(high > 0.85, high); // long enough to reach the end
  const s = [1, 2, 3, 4, 5.5, 6.5, 7.5, 7.95].map(mid);
  for (const v of s.slice(0, 4)) assert.ok(v > 240, s);
  for (let i = 4; i < s.length; i++) assert.ok(s[i] < s[i - 1], s);
  assert.ok(s[7] < 25, s);
});
test('measured ground answers exactly, also across two squares', () => {
  const f = new Floor(), h = (x, z) => 2300 + 0.3 * x - 0.1 * z;
  for (const i of [3, 4]) { const d = new Float32Array(SIDE * SIDE); for (let k = 0; k < SIDE; k++) for (let j = 0; j < SIDE; j++) d[j + SIDE * k] = h(i * 0.64 + j * FINE, 1.28 + k * FINE); f.put(i, 2, d); }
  for (const x of [1.95, 2.5599, 2.5601, 3]) assert.ok(Math.abs(f.height(x, 1.5) - h(x, 1.5)) < 1e-3);
  assert.ok(f.height(0, 0) < -1000);
});

test('patting takes the lumps out of a heap and leaves the heap', () => {
  const c = new Clay(() => 0), rough = () => {
    let sum = 0, n = 0;
    for (let x = -0.05; x <= 0.05; x += 0.01) for (let z = -0.05; z <= 0.05; z += 0.01) { const h = (a, b) => c.top(x + a, z + b); sum += Math.abs(h(0.024, 0) + h(-0.024, 0) + h(0, 0.024) + h(0, -0.024) - 4 * h(0, 0)); n++; }
    return sum / n;
  };
  for (let i = 0; i < 24; i++) { const a = i * 2.4, r = 0.16 * Math.sqrt(i / 24); c.add(Math.cos(a) * r, 0.12 - r * 0.5, Math.sin(a) * r, 0.055, { seed: i, lumpy: 1.7 }); }
  const before = rough(), high = c.top(0, 0);
  for (let i = 0; i < 30; i++) c.pat(0, c.top(0, 0), 0, 0.14, 0.4);
  assert.ok(rough() < before * 0.5, `${before} -> ${rough()}`);
  assert.ok(c.top(0, 0) > high * 0.6, `${high} -> ${c.top(0, 0)}`);
});

test('where worked snow goes on into the ground it never comes out into the open, also below the upper rim of a dent on a steep slope', () => {
  for (const lean of [0, 0.6, 1.2]) {
    const g = (x, z) => 100 + lean * x, c = new Clay(g, { y: 100 });
    for (let k = 0; k < 10; k++) { const x = 0.1 * Math.cos(k), z = 0.1 * Math.sin(k); c.add(x, c.top(x, z) ?? g(x, z), z, 0.07, { seed: k }); }
    for (let k = 0; k < 6; k++) { const x = -0.6 + 0.04 * k; c.take(x, g(x, 0) - 0.02, 0, 0.09); }
    let quads = 0;
    for (const b of c.blocks.values()) {
      const s = c.skin(b, 0, 0), f = s.faces, at = v => [s.place[3 * v], s.place[3 * v + 1] + c.y0, s.place[3 * v + 2]];
      for (let t = 0; t + 11 < s.count; t++) { // both sides of one piece, as `below` writes them
        const [v, w, y, , , x] = f.slice(t, t + 6);
        if ([v, w, y, v, y, x, v, y, w, v, x, y].some((u, k) => f[t + k] !== u)) continue;
        quads++;
        for (const [p, q] of [[v, x], [w, y]]) for (let u = 0.15; u < 1; u += 0.1) { const A = at(p), D = at(q); assert.ok(c.at(...A.map((a, i) => a + (D[i] - a) * u)) < 0.003); }
        t += 11;
      }
    }
    assert.ok(quads > 100);
  }
});
test('somebody bursts through: a tall heap is gone at once, a low rough rest stays, and both cores agree', () => {
  const make = () => { const c = new Clay(() => 0); for (const [y, r] of [[0.25, 0.3], [0.65, 0.22], [0.95, 0.15]]) c.add(0, y, 0, r, { seed: 4, lumpy: 0.3 }); return c; };
  const clock = c => { const t = performance.now(), gone = c.blow(0.05, 0, 0.55, { seed: 7 }); return [gone, performance.now() - t]; };
  const a = make(), b = make();
  let [gone, took] = clock(a);
  for (let i = 0; took >= 60 && i < 8; i++) took = Math.min(took, clock(make())[1]); // other programs may have been in the way: the best of a few counts
  b.blow(0.05, 0, 0.55, { seed: 7 });
  assert.ok(gone.length > 60, `${gone.length} blocks are empty`);
  assert.ok(took < 60, `${took.toFixed(1)} ms`);
  for (let x = -0.4; x < 0.41; x += 0.1) for (let z = -0.4; z < 0.41; z += 0.1) { const h = a.top(x, z); if (h !== null) assert.ok(h < 0.14, `${h} still stands`); }
  for (const [id, q] of a.blocks) assert.deepEqual(q.f, b.blocks.get(id).f);
  assert.equal(a.loose().filter(f => f.r > 0.03).length, 0);
});
