import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';

// The thrown snow (src/wobble/throw.js, powder.js) on a chip that only writes down what it is asked to do.
class Buffer { constructor(o) { Object.assign(this, o); } }
class Texture { constructor(o) { Object.assign(this, o); } createView() { return this; } }
for (const [k, v] of Object.entries({ GPUBuffer: Buffer, GPUTexture: Texture })) globalThis[k] ??= v;
for (const k of ['GPUTextureUsage', 'GPUBufferUsage']) globalThis[k] ??= new Proxy({}, { get: () => 1 });
const { Powder, flown, ordered, square, aloft, lies, LYING, HANDFULS } = await import('../src/wobble/powder.js'), { Throw, shoved, shove, leaves, tongue } = await import('../src/wobble/throw.js'), W = await import('../src/wobble/powder.wgsl.js');
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const chip = () => {
  const did = [], pipe = o => ({ label: o.label, getBindGroupLayout: () => ({}) }); let now;
  const pass = { setPipeline: p => (now = p.label), setBindGroup() {}, dispatchWorkgroups: n => did.push([now, n]), draw: (corners, times) => did.push([now, times]), drawIndirect: () => did.push([now, 'listed']), end() {} }, encoder = { beginComputePass: () => pass, beginRenderPass: () => pass, clearBuffer() {}, finish() {} };
  return { did, pass, encoder, device: { queue: { writeBuffer() {}, submit() {} }, createBuffer: o => new GPUBuffer(o), createTexture: o => new GPUTexture(o), createSampler: () => ({}), createShaderModule: () => ({}), createComputePipeline: pipe, createRenderPipeline: pipe, createBindGroup: () => ({}), createCommandEncoder: () => encoder } };
};
const maps = Object.fromEntries(['nearH', 'wideH', 'nearL', 'wideL', 'skies', 'crystals'].map(k => [k, new GPUTexture({ size: [1, 1], format: 'rgba16float' })]));
const o = (at, dt = 1 / 60) => ({ dt, at, him: at, vel: V(0, 0, 0), ground: at.y, lean: [0, 0], sun: [0.6, 0.6, 0.53], sunC: [1, 1, 1], skyC: [1, 1, 1], sunny: 1, shows: 0, scale: 1, near: new THREE.Vector2(), wide: new THREE.Vector2() });
const view = (x, y, z) => ({ eye: V(x, y, z), right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1], tanX: 1.2, tanY: 0.7, w: 960, h: 540, P10: 0, P14: 0.1, depth: maps.nearH });

test('what is thrown slows down in the air, falls, and the wind takes light snow along', () => {
  const still = [0, 0, 0], up = [6, 4, 0], at = t => flown(still, up, still, t, 0.5);
  assert.ok(Math.abs(at(0.01)[0] - 0.06) < 1e-3); // it leaves as fast as it was thrown
  assert.ok(at(3)[0] < 6 * 0.5 + 1e-9); // and never gets further than the air lets it
  assert.ok(at(0.3)[1] > at(0.05)[1] && at(3)[1] < 0);
  assert.ok(flown(still, up, still, 1, 1.5)[0] > flown(still, up, still, 1, 0.2)[0]); // a heavy piece flies further
  assert.ok(flown(still, [0, 0, 0], [2, 0, 0], 1, 0.1)[0] > flown(still, [0, 0, 0], [2, 0, 0], 1, 1.5)[0]);
});

test('its way on the page ends where the chip lets it lie down', () => {
  const t = aloft([0, 0, 0], [3, 4, 0], [0, 0, 0], 0.8, () => 0), high = t => flown([0, 0, 0], [3, 4, 0], [0, 0, 0], t, 0.8)[1];
  assert.ok(high(t) < 0 && high(t * 0.6) > -0.35, String(t));
  assert.equal(aloft([0, 0, 0], [0, 50, 0], [0, 0, 0], 2, () => -1e9, 1.7), 1.7); // never longer than it is asked for
});

test('the farthest is drawn first, and two at the same distance keep their order', () => {
  const far = Float32Array.from({ length: 500 }, (_, i) => ((i * 7919) % 400) / 10), list = Uint32Array.from({ length: 500 }, (_, i) => i), out = ordered(list, 500, far, new Uint32Array(520), 20);
  for (let i = 21; i < 520; i++) assert.ok(far[out[i]] <= far[out[i - 1]] + 0.021);
  assert.equal(new Set(out.subarray(20)).size, 500);
  assert.deepEqual([...ordered([3, 1, 2], 3, [0, 5, 5, 5], [])], [3, 1, 2]);
});

test('the square of the shadow holds all of it, stands on whole points and does not breathe', () => {
  let size = 0; const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const x = 0.013 * i, lo = [x - 2 - 0.1 * Math.sin(i), -1], hi = [x + 2, 1.5], s = square(lo, hi, 128, size); size = s[2]; seen.add(size);
    for (const k of [0, 1]) assert.ok(s[k] <= lo[k] && s[k] + size >= hi[k]);
    assert.ok(Math.abs(s[0] / (size / 128) - Math.round(s[0] / (size / 128))) < 1e-6);
  }
  assert.ok(seen.size <= 2, [...seen].join());
});

test('what lies there shrinks away with the snow that comes after it and with distance, never at once', () => {
  assert.equal(lies(0, 1), 1); assert.equal(lies(LYING, 1), 0); assert.equal(lies(0, 40), 0);
  for (let n = 0; n < LYING; n += 50) assert.ok(lies(n, 1) - lies(n + 50, 1) < 0.2 && lies(n, 1) >= lies(n + 50, 1));
  for (let m = 0; m < 40; m += 0.5) assert.ok(lies(0, m) - lies(0, m + 0.5) < 0.1 && lies(0, m) >= lies(0, m + 0.5));
});

/** One second of riding over level snow of one kind, written down. tilt: the edge, yaw: how far the board is turned out of its way, nose: how far it dips. */
const ride = ({ speed = 12, tilt = 0, yaw = 0, nose = 0, soft = 0.5, depth = 0.05, seconds = 1 }) => {
  const got = { handfuls: [], clots: [] }, put = new Throw({ handful: (...a) => got.handfuls.push(a), clot: (...a) => got.clots.push(a) }, () => 0), T = V(Math.sin(yaw), -Math.sin(nose), -Math.cos(yaw)).normalize(), S0 = V(0, 1, 0).cross(T.clone().negate()).normalize();
  const S = S0.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(UP, -Math.sin(tilt)).normalize(), N = S.clone().cross(T).normalize(); if (N.y < 0) N.negate();
  let at = V(0, -depth, 0); const way = V(0, 0, -speed);
  for (let i = 0; i < seconds * 60; i++) { const next = at.clone().addScaledVector(way, 1 / 60); put.board({ at, T, S }, { at: next, T, S, N }, way, UP, 1 / 60, soft); at = next; }
  got.high = got.handfuls.length ? Math.max(...got.handfuls.map(h => h[4])) : 0; got.put = put; return got;
};
const { random } = Math, seeded = () => { let s = 7; Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9), (s >>> 8) / 16777216); };

test('a glide throws nothing on a firm run, and in deep snow only a little low down', t => {
  seeded(); t.after(() => { Math.random = random; });
  assert.equal(ride({ depth: 0.02 }).handfuls.length, 0);
  assert.equal(ride({ depth: 0.04, nose: 0.12 }).handfuls.length, 0, 'a nose that dips is no edge');
  const deep = ride({ depth: 0.2, soft: 1 }), turn = ride({ depth: 0.2, soft: 1, tilt: 0.7 });
  assert.ok(deep.handfuls.length > 0 && deep.handfuls.length * 8 < turn.handfuls.length, `${deep.handfuls.length} ${turn.handfuls.length}`);
  assert.ok(deep.high < 1.3, `${deep.high}`);
});

test('the more snow is shoved aside, the more flies and the higher: glide, carve, hard carve, hard stop', t => {
  seeded(); t.after(() => { Math.random = random; });
  const much = [{}, { tilt: 0.35 }, { tilt: 0.85 }, { tilt: 0.6, yaw: 1.4 }].map(ride);
  for (let i = 1; i < 4; i++) assert.ok(much[i].handfuls.length > much[i - 1].handfuls.length && much[i].high > much[i - 1].high, much.map(m => `${m.handfuls.length} ${m.high.toFixed(1)}`).join(', '));
  assert.ok(ride({ tilt: 0.6, soft: 1 }).handfuls.length > 1.5 * ride({ tilt: 0.6, soft: 0.4 }).handfuls.length);
  for (const h of much[3].handfuls) assert.ok(h.every(Number.isFinite));
});

test('litres follow from depth, width and speed, and a hard stop does not throw over the houses', () => {
  const even = Array(8).fill(0.05), all = shoved(even, Array(8).fill(10), 0, 0.6, 1).all;
  assert.ok(Math.abs(all - 1000 * 0.05 * 1.44 * 10) < 1, String(all)); // metres deep, wide and along, in litres
  assert.equal(shoved(even, Array(8).fill(-3), 0, 0, 1).all, 0); // an edge that is drawn away shoves nothing
  assert.ok(shove(0, 15, 0.9, 0.05, 0.5) > 4 * shove(0, 15, 0.3, 0.05, 0.5));
  assert.ok(leaves(40, 30, 1, 1).up <= 5.4 && leaves(40, 30, 1, 1).out <= 5);
  const turn = d => leaves(5, 15, 0.6, 1, d).up; assert.ok(turn(1) > 1.3 * turn(0) && leaves(40, 30, 1, 1, 1).up < 8); // a turn deep in loose snow throws a wall, and no fountain
});

test('snow breaks loose in groups, with gaps between them', () => {
  const v = Array.from({ length: 4000 }, (_, i) => tongue((i % 80) * 0.31, Math.floor(i / 80) * 0.37)), step = Array.from({ length: 200 }, (_, i) => Math.abs(tongue(i * 0.02, 3.3) - tongue(i * 0.02 + 0.02, 3.3)));
  assert.ok(Math.min(...v) < 0.1 && Math.max(...v) > 0.9 && Math.max(...step) < 0.05);
});

test('a landing throws two wings to the sides of his board, a fall goes along with him', t => {
  seeded(); t.after(() => { Math.random = random; });
  const got = [], put = new Throw({ handful: (...a) => got.push(a), clot() {} }, () => 0), less = [];
  for (let i = 0; i < 60; i++) { // one landing may be lopsided: the middle of many counts
    got.length = 0; put.splash(V(0, 0, 0), 0.34, 1, 0.25, V(0, 0, -10), V(0.6, 0.6, 0), UP, V(1, 0, 0)); const out = got.map(h => h[3]), right = out.filter(v => v > 0).length / out.length; // speed across his way
    assert.ok(got.length > 100 && out.filter(v => Math.abs(v) > 0.8).length > got.length * 0.5, `${got.length}`); less.push(Math.min(right, 1 - right));
  }
  less.sort((a, b) => a - b); assert.ok(less[30] > 0.25 && less[30] < 0.45, `${less[30]}`); // two wings, one larger than the other
  got.length = 0; put.wave(V(0, 0, 0), V(0, 0, -12), 1, 1, UP); assert.ok(got.length > 60 && got.reduce((s, h) => s + h[5], 0) / got.length < -4);
});

test('the grains fly only as long as their handful is young, and the clock starts anew when nothing is left', () => {
  const c = chip(), p = new Powder(c.device, maps), at = V(5, 2400, 5), paint = () => { c.did.length = 0; p.seen(c.pass, o(at), view(5, 2401, 9)); p.paint(c.pass); return Object.fromEntries(c.did.map(([n, k]) => [n.replace('powder ', ''), k])); };
  for (let i = 0; i < 10; i++) p.handful(5, 2400.1, 5, 0, 3, 0, 0.08, 1, 0.01, 0.1, 0.8);
  p.step(c.encoder, o(at)); p.step(c.encoder, o(at)); assert.equal(p.up, 10); { const did = paint(); assert.equal(did.flyGrains, (10 * W.GRAINS) / 64); assert.equal(did.drawGrains, 'listed'); }
  for (let i = 0; i < W.FLY * 60; i++) p.step(c.encoder, o(at));
  const later = paint(); assert.equal(later.drawGrains ?? later.flyGrains, undefined); assert.equal(later.drawHandfuls, 10); // now they lie there
  for (let i = 0; i < 61 * 10; i++) p.step(c.encoder, o(at, 0.1)); assert.equal(p.flies, false); c.did.length = 0; p.step(c.encoder, o(at)); assert.deepEqual(c.did, []); // nothing to do
  while (p.clock > 2) p.step(c.encoder, o(at, 1)); p.handful(5, 2400.1, 5, 0, 3, 0, 0.08, 1, 0.01, 0.1, 0.8); p.step(c.encoder, o(at)); assert.equal(p.up, 1);
});

test('before his eyes the crumbs are blocks of their own, far off a sheet shows them all', () => {
  const c = chip(), p = new Powder(c.device, maps), at = V(5, 2400, 5), from = d => { c.did.length = 0; p.seen(c.pass, o(at), view(5, 2400.5, 5 + d)); p.paint(c.pass); return Object.fromEntries(c.did.map(([n, k]) => [n.replace('powder ', ''), k])); };
  for (let i = 0; i < 10; i++) p.handful(5, 2400.1, 5, 0, 3, 0, 0.08, 1, 0.012, 0, 0.8);
  p.step(c.encoder, o(at)); p.step(c.encoder, o(at));
  const few = from(4); assert.ok(few.flyBits > 0 && p.some - p.down === 10); // a wave seen from a few metres is one mass, and blocks fly out of it
  for (let i = 0; i < 24; i++) p.step(c.encoder, o(at)); // until it has opened
  const near = from(1.3); assert.ok(near.flyBits > 0 && near.drawBits === 'listed'); assert.equal(p.some - p.down, 0); // never both: the same crumb would be there twice (what has come down already is a sheet that lies)
  const far = from(40); assert.equal(far.flyBits ?? far.drawBits, undefined); assert.equal(p.some - p.down, 10);
  for (let i = 0; i < 5000; i++) p.handful(5, 2400.1, 5, 0, 3, 0, 0.08, 1, 0.012, 0, 0.8);
  p.step(c.encoder, o(at)); for (let i = 0; i < 60; i++) from(1.5); assert.ok(p.coarse > 1.3 && p.coarse < 3, String(p.coarse)); // more than one can see: fewer and larger ones
});

test('a ring that is full forgets its oldest, and he may ride on for kilometres', () => {
  const c = chip(), p = new Powder(c.device, maps);
  for (let i = 0; i < 400; i++) { const at = V(i * 3, 2400, 0); for (let k = 0; k < 60; k++) p.handful(at.x, 2400.1, 0, 1, 2, 0, 0.08, 1, 0.01, 0.1, 0.8); p.step(c.encoder, o(at, 1 / 30)); }
  assert.ok(p.up > 0 && p.up <= HANDFULS && p.down <= LYING);
  const k = ((p.handfuls.next - 1 + HANDFULS) % HANDFULS) * 4; assert.ok(Math.abs(p.handfuls.s[k] + p.home.x - 399 * 3) < 0.01 && Math.abs(p.handfuls.s[k]) < 128); // counted from near by: small numbers are exact
});

test('what he has long left behind is passed over in heaps, and nothing that counts is missed by that', () => {
  const c = chip(), p = new Powder(c.device, maps), at = V(5, 2400, 5), rnd = (a => () => (a = (a * 48271) % 2147483647) / 2147483647)(7); p.height = () => 2400;
  for (let f = 0; f < 900; f++) {
    at.x += 0.25 * Math.cos(f / 150); at.z += 0.25 * Math.sin(f / 150); // round in a circle: he comes back to snow he threw before
    for (let k = f % 300 < 200 ? 30 : 1; k > 0; k--) p.handful(at.x + rnd(), at.y + 0.1, at.z + rnd(), 4 * rnd() - 2, 1 + 4 * rnd(), 4 * rnd() - 2, 0.1, 0.5, 0.01, rnd() < 0.05 ? -1 : 1, 0.2 + 0.4 * rnd());
    p.step(c.encoder, o(at, 1 / 100)); if (f % 90) continue;
    const { s, v, until, most } = p.handfuls, flying = new Set(p.flying.subarray(0, p.up)), wind = [p.f[40], 0, p.f[42]]; let up = 0, off = 0, young = 0, near = 0;
    for (let k = 0; k < most; k++) {
      const age = p.clock - s[k * 4 + 3], far = Math.hypot(s[k * 4] + p.home.x - at.x, s[k * 4 + 2] + p.home.y - at.z); if (age < W.FLY) young++; if (age < 60 && age >= until[k] && far < 15) near++;
      if (!(age < until[k]) || far >= 60) continue; up++; assert.ok(flying.has(k));
      const q = flown(s.subarray(k * 4, k * 4 + 3), v.subarray(k * 4, k * 4 + 3), wind, age, Math.floor(v[k * 4 + 3]) * 0.01); for (let i = 0; i < 3; i++) off = Math.max(off, Math.abs(q[i] - p.where[k * 3 + i]));
    }
    assert.equal(up, p.up); assert.equal(young, p.young); assert.ok(off < 2e-3, `where they are: ${off}`); assert.ok(p.down >= Math.min(near, 0.6 * LYING), `${p.down} of ${near} lie round him`);
  }
});
