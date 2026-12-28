import test from 'node:test';
import assert from 'node:assert/strict';
import { Clay, Floor, SIDE, SQUARE, FINE, B, tileOf } from '../src/handsnow/clay.js';
import { Keep, Shelf, install, marksOf, moved, openStore } from '../src/handsnow/keep.js';
import { all, pack, unpack, VERSION } from '../src/handsnow/pack.js';
import { levels, snap, values } from '../src/handsnow/steps.js';

const Y = 2304, hill = (x, z) => Y + 0.12 * x + 0.02 * Math.sin(z * 9) + 0.004 * Math.sin(x * 61) * Math.sin(z * 47);
const dice = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** Squares of ground as the game measures them. */
function measure(ground, x, z, r, height = hill) {
  const out = [];
  for (let k = Math.floor((z - r) / SQUARE); k <= (z + r) / SQUARE; k++) for (let i = Math.floor((x - r) / SQUARE); i <= (x + r) / SQUARE; i++) {
    const data = new Float32Array(SIDE * SIDE);
    for (let b = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) data[a + SIDE * b] = height(i * SQUARE + a * FINE, k * SQUARE + b * FINE);
    ground.put(i, k, data);
    out.push({ i, k, data });
  }
  return out;
}
const memory = () => { const m = new Map(); return { m, async keys() { return [...m.keys()]; }, async get(k) { return m.get(k); }, async put(k, v) { m.set(k, v); return true; }, async delete(k) { m.delete(k); }, async clear() { m.clear(); } }; };
/** Both cores of the game, without the game. */
function world(store = memory(), height = hill, { older, rise, wild, drawn = height } = {}) {
  const ground = new Floor(), ground2 = new Floor(), clay = new Clay(ground.height, { y: Y }), clay2 = new Clay(ground2.height, { y: Y }), w = { store, ground, ground2, clay, clay2, said: [] };
  const shelf = (w.shelf = new Shelf(clay2, ground2, { store, older, rise, say: m => { w.said.push(structuredClone(m)); } }));
  const both = (name, ...a) => { const r = clay[name](...a); clay2[name](...a); return r; };
  w.keep = new Keep({ clay, height, wild, send: (n, ...a) => shelf[n](...a), settle: ids => both('settle', ids), gone() {} });
  w.do = (...a) => { const r = both(...a); for (const b of clay.dirty) w.keep.touch(b); clay.dirty.clear(); clay2.dirty.clear(); return r; };
  w.know = (x, z, r = 1.6) => { for (const s of measure(ground, x, z, r, drawn)) ground2.put(s.i, s.k, s.data); };
  /** Time goes by while he stands at (x, z). */
  w.stay = async (x, z, seconds = 3) => {
    const resting = () => [...w.keep.tiles.values()].some(t => t.left); // it settles 0.4 ms of real time a step: on a busy computer that takes more steps
    for (let t = 0, more = 5000; t < seconds || (resting() && more--); t += 0.1) {
      w.keep.step(0.1, x, z);
      await new Promise(r => setImmediate(r));
      for (const from = performance.now(); w.shelf.at && performance.now() - from < 4000; ) await new Promise(r => setImmediate(r)); // by the clock: on a busy computer a count of tries was over before the packing was
      for (const m of w.said.splice(0)) { if (m.at) install(clay, ground, m), clay.dirty.clear(); w.keep.hear(m); }
    }
  };
  shelf.open();
  return w;
}
const heap = (w, x, z, n = 5, r) => { w.know(x, z, r); for (let k = 0; k < n; k++) w.do('add', x + 0.03 * k, (w.clay.top(x, z) ?? hill(x, z)) + 0.02, z, 0.09, { seed: k }); w.do('loose'); };
const cellsOf = c => new Map([...c.blocks.values()].map(b => [`${b.i},${b.j + Math.round(c.y0 / 0.128)},${b.k}`, b.f.slice()]));
const same = (a, b) => a.size === b.size && [...a].every(([n, f]) => { const g = b.get(n); return g && f.every((v, o) => v === g[o]); });

test('steps: a second time changes nothing, air stays air, snow stays snow, joined stays joined', () => {
  const R = dice(), f = Float32Array.from({ length: 4096 }, () => 0.028 * (2.2 * R() - 1.1)), g = f.slice();
  snap(g, 0.008);
  const h = g.slice();
  snap(h, 0.008);
  assert.deepEqual(h, g);
  assert.deepEqual(values(levels(g, 0.008), 0.008), g);
  for (let o = 0; o < 4096; o++) {
    assert.equal(g[o] < 0, f[o] < 0);
    assert.equal(g[o] < -0.0036, f[o] < -0.0036);
    if (Math.abs(f[o]) < 0.008) assert.ok(Math.abs(f[o] - g[o]) < 0.0004);
  }
});
test('a snowman: packed and unpacked every cell and every height is the same, in less than 150 KB', () => {
  const ground = new Floor(), c = new Clay(ground.height, { y: Y }), R = dice(), fine = measure(ground, 0, 0, 0.9), rough = [];
  for (const [r, y0] of [[0.32, 0], [0.22, 0.55], [0.15, 0.95]]) for (let k = 0; k < r ** 3 * 9000; k++) {
    const a = R() * 6.28, q = r * Math.sqrt(R()), x = Math.cos(a) * q, z = Math.sin(a) * q, y = c.top(x, z) ?? hill(x, z);
    if (y - Y < y0 + 2 * r * Math.sqrt(1 - (q / r) ** 2)) c.add(x, y + 0.01, z, 0.09, { seed: k });
  }
  c.loose();
  const blocks = [...c.blocks.values()].map(b => ({ i: b.i, j: b.j + Y / 0.128, k: b.k, l: levels(b.f, c.cell) })), marks = new Float32Array(64).fill(Y), bytes = all(pack({ blocks, fine, rough, marks }, c)), back = all(unpack(bytes, c));
  const by = new Map(back.blocks.map(b => [`${b.i},${b.j},${b.k}`, b.l]));
  console.log(`${blocks.length} blocks, ${(c.top(0, 0) - Y).toFixed(2)} m high: ${(bytes.length / 1e3).toFixed(0)} KB`);
  assert.ok(c.top(0, 0) - Y > 1.1);
  assert.ok(bytes.length < 150e3);
  assert.equal(back.blocks.length, blocks.length);
  for (const b of blocks) assert.deepEqual(by.get(`${b.i},${b.j},${b.k}`), b.l);
  fine.forEach((s, n) => assert.deepEqual(back.fine[n], s));
  assert.deepEqual(back.marks, marks);
});
test('damaged or foreign bytes are refused or read as something, never a fault', () => {
  const ground = new Floor(), c = new Clay(ground.height, { y: Y });
  const fine = measure(ground, 0, 0, 0.3);
  c.add(0, hill(0, 0), 0, 0.08);
  const bytes = all(pack({ blocks: [...c.blocks.values()].map(b => ({ ...b, l: levels(b.f, c.cell) })), fine, rough: [], marks: new Float32Array(64) }, c)), R = dice();
  assert.equal(all(unpack(new Uint8Array(3), c)), null);
  assert.equal(all(unpack(undefined, c)), null);
  const old = bytes.slice(); old[0] = VERSION + 1;
  assert.equal(all(unpack(old, c)), null);
  for (let n = 0; n < 12; n++) { const d = bytes.slice(0, n % 3 ? undefined : (bytes.length * R()) | 0); for (let k = 0; k < 9; k++) d[20 + ((R() * (d.length - 20)) | 0)] = R() * 256; try { all(unpack(d, c)); } catch (e) { assert.ok(e instanceof RangeError || e instanceof TypeError, e); } }
});
test('closing the game and coming back: the same cells, on both cores', async () => {
  const w = world();
  await w.stay(0, 0, 1);
  heap(w, 1, 1); heap(w, 4.1, 0.2); // the second lies across two places
  await w.stay(0, 0);
  const was = cellsOf(w.clay);
  assert.ok(same(was, cellsOf(w.clay2)), 'the two cores differ');
  assert.ok(w.store.m.size >= 2);
  const n = world(w.store);
  await n.stay(5000, 0, 1);
  assert.equal(n.clay.blocks.size, 0, 'nothing is read before he comes near');
  assert.equal(n.keep.ready(1, 1, 0.4), false);
  await n.stay(100, 0, 8);
  assert.ok(n.keep.ready(1, 1, 0.4));
  assert.ok(same(was, cellsOf(n.clay)) && same(was, cellsOf(n.clay2)));
  // and what he does there next is the same on both cores too, and is kept again
  heap(n, 1, 1, 3);
  await n.stay(0, 0);
  assert.ok(same(cellsOf(n.clay), cellsOf(n.clay2)));
  const m = world(w.store);
  await m.stay(0, 0, 8);
  assert.ok(same(cellsOf(m.clay), cellsOf(n.clay)));
});
test('200 shaped places: no more is held than for the few round him, and all of it comes back', async () => {
  const w = world();
  await w.stay(0, 0, 1);
  let most = 0, first = null;
  for (let n = 0; n < 200; n++) {
    const x = n * 60 + 1;
    heap(w, x, 1, 2, 0.7);
    if (!n) await w.stay(x, 1, 1.5), (first = cellsOf(w.clay));
    await w.stay(x, 1, 0.6);
    for (const c of [w.clay, w.clay2]) most = Math.max(most, c.blocks.size / first.size);
    assert.ok(w.ground.squares.size < 2e4);
  }
  await w.stay(200 * 60 + 400, 1, 6);
  assert.equal(w.clay.blocks.size + w.clay2.blocks.size + w.clay.tops.size + w.clay2.tops.size + w.clay.tiles.size, 0);
  assert.equal(w.store.m.size, w.keep.tiles.size);
  assert.ok(w.keep.tiles.size >= 200);
  console.log(`at most ${most.toFixed(1)} times as many blocks as one place has`);
  assert.ok(most < 9);
  await w.stay(1, 1, 4);
  const back = cellsOf(w.clay);
  assert.ok([...first].every(([n, f]) => back.get(n)?.every((v, o) => v === f[o])));
});
test('the ground was measured anew: it goes up with it, or it is dropped, and never hangs in the air', async () => {
  const w = world();
  await w.stay(0, 0, 1);
  heap(w, 1, 1);
  await w.stay(0, 0);
  const top = w.clay.top(1.03, 1), many = w.store.m.size;
  for (const [change, up] of [[() => 0.004, 0], [() => 0.4, 0.4], [() => -1.3, -1.3], [(x, z) => 0.25 * Math.max(0, x - 0.6), null]]) {
    const store = memory();
    for (const [k, v] of w.store.m) store.m.set(k, v);
    const n = world(store, (x, z) => hill(x, z) + change(x, z));
    await n.stay(0, 0, 8);
    if (up === null) { assert.equal(n.clay.blocks.size, 0); assert.ok(store.m.size < many); assert.ok(n.keep.ready(1, 1, 0.4)); continue; }
    assert.ok(Math.abs(n.clay.top(1.03, 1) - top - up) < 0.006, `${n.clay.top(1.03, 1) - top} instead of ${up}`);
    assert.ok(Math.abs(n.ground.height(1, 1) - hill(1, 1) - up) < 0.006);
    assert.ok(same(cellsOf(n.clay), cellsOf(n.clay2)));
  }
  const old = marksOf(tileOf(3, 3), hill);
  assert.equal(moved(old, old, [{ i: 3, j: 0, k: 3 }]), 0);
});
test('forgotten is forgotten, also while something is on its way', async () => {
  const w = world();
  await w.stay(0, 0, 1);
  heap(w, 1, 1);
  await w.stay(0, 0);
  heap(w, 1, 1, 2);
  w.keep.hurry();
  for (const t of [...w.clay.tiles.keys()]) w.clay.remove(t);
  w.keep.forget(); w.shelf.forget();
  await w.stay(0, 0, 3);
  assert.equal(w.store.m.size, 0);
  assert.equal(w.clay.blocks.size + w.clay2.blocks.size, 0);
  assert.ok(w.keep.ready(1, 1, 0.4));
});
test('no store in this browser, or a full one: it lasts until the game is closed, and nothing breaks', async () => {
  const w = world(openStore());
  await w.stay(0, 0, 1);
  heap(w, 1, 1);
  await w.stay(0, 0);
  assert.ok([...w.keep.tiles.values()].every(t => t.safe === false && !t.saving));
  const was = cellsOf(w.clay);
  await w.stay(400, 0);
  assert.equal(w.clay.blocks.size, 0);
  await w.stay(0, 0);
  assert.ok(same(was, cellsOf(w.clay)));
});

test('what was shaped under the look of the snow before stands on the drifts of this one: nothing sinks, nothing floats, and from then on it is kept here', async () => {
  const rise = (x, z, wild) => wild * (0.12 + 0.1 * Math.sin(x * 1.3) + 0.05 * Math.cos(z * 1.1)), wild = x => 0.5 + 0.5 * Math.tanh(x - 11), drawn = (x, z) => hill(x, z) + rise(x, z, wild(x));
  const before = memory(), a = world(before);
  await a.stay(11, 5, 0.3);
  heap(a, 11, 5, 9);
  a.do('take', 11.35, hill(11.35, 5), 5, 0.12);
  await a.stay(11, 5);
  const was = new Map(before.m);
  assert.ok(was.size > 0);
  const own = memory(), b = world(own, hill, { older: before, rise, wild, drawn });
  await b.stay(11, 5);
  assert.ok(b.clay.blocks.size > 0, 'it is there');
  let most = 0, seen = 0;
  for (let x = 10.6; x < 11.6; x += 0.023) for (let z = 4.7; z < 5.3; z += 0.023) for (let y = hill(x, z) - 0.1; y < hill(x, z) + 0.5; y += 0.011) {
    if (!a.clay.own(x, z) || Math.abs(a.clay.at(x, y, z)) > 0.008) continue; // the surface and what lies right under and over it
    seen++;
    most = Math.max(most, Math.abs(b.clay.at(x, y + rise(x, z, wild(x)), z) - a.clay.at(x, y, z)));
  }
  assert.ok(seen > 1000 && most < 0.004, `every column went up by its own ground: ${most} at ${seen} places`);
  assert.deepEqual([...own.m.keys()].sort(), [...was.keys()].sort(), 'it is kept here now');
  assert.deepEqual(new Map(before.m), was, 'and nothing was changed there');
  const cells = cellsOf(b.clay), c = world(own, hill, { older: before, rise: () => assert.fail('only once'), wild, drawn });
  await c.stay(11, 5);
  assert.ok(same(cells, cellsOf(c.clay)), 'the next time exactly the same comes back');
});
