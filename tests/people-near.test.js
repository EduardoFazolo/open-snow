import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DataUtils } from 'three';
import { Near, MOST } from '../src/people/near.js';
import { Bodies } from '../src/people/bodies.js';
import { sizeOf, broadOf, metres, TALL } from '../src/people/build.js';

const read = f => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, { toHalfFloat, fromHalfFloat } = DataUtils;
const bytes = read('public/people/people.bin'), size = new Uint32Array(bytes, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))), base = 4 + size;
const village = new Bodies(read('public/people/street.bin'), toHalfFloat, fromHalfFloat), first = head.bodies[0].poses, make = () => new Near(head.near, bytes, base, village, first);
const row = (a, b = a) => 1 + 64 * (a + 64 * b), numbers = (rest, w) => Float32Array.from([0, 0, 0, 0, 0, 0, 0, 0, rest, 0.5, 1, w]);
const point = (m, b, x, y, z) => [0, 1, 2].map(r => m[12 * b + 4 * r] * x + m[12 * b + 4 * r + 1] * y + m[12 * b + 4 * r + 2] * z + m[12 * b + 4 * r + 3]);

test('many builds, each kept: 1.5 to 1.92 m, slim and broad', () => {
  const all = Array.from({ length: 4000 }, (_, i) => ({ look: i * 251, size: sizeOf(i * 251, (i % 10) / 10) })), tall = all.map(p => p.size * TALL), broad = new Set(all.map(broadOf));
  assert.ok(Math.min(...tall) > 1.47 && Math.min(...tall) < 1.52 && Math.max(...tall) > 1.88 && Math.max(...tall) < 1.94);
  assert.ok(broad.size >= 4 && [...broad].every(k => Number.isInteger(k) && k >= 0 && k < 16));
  assert.ok(metres(Math.min(...broad)) < -0.01 && metres(Math.max(...broad)) > 0.03);
  assert.equal(sizeOf(77, 0.5), sizeOf(77, 0.5));
});
test('the fine body stands where the coarse one does: feet on the snow, in every pose at rest', () => {
  const n = make(), o = head.near, a = new Int16Array(bytes, base + o.places, 8 * o.corners), c = new Uint8Array(bytes, base + o.looks, 12 * o.corners);
  for (const ski of [false, true]) for (const pose of [first - 3, first - 2, first + village.stand.free, first + village.stand.free + 3]) {
    const m = n.bones[ski ? 'ski' : 'board'].subarray(420 * pose, 420 * pose + 420);
    let low = 9, high = 0;
    for (let i = 0; i < o.corners; i++) {
      if (c[12 * i + 8] !== 4 && c[12 * i + 8] !== 5) continue; // boots, helmet
      let y = 0;
      for (let k = 0; k < 4; k++) if (c[12 * i + 4 + k]) y += (c[12 * i + 4 + k] / 255) * point(m, c[12 * i + k], ...[0, 1, 2].map(q => (a[8 * i + q] / 32767) * o.reach))[1];
      (low = Math.min(low, y)), (high = Math.max(high, y));
    }
    assert.ok(low > -0.03 && low < 0.09, `${ski} ${pose}: ${low}`);
    assert.ok(high > 1.5 && high < 1.8, `${high}`);
  }
});
test('who stands is never quite still, his boots are, and no two move together', () => {
  const n = make(), who = [11, 12, 13, 14].map(look => ({ p: { look, ski: false }, w: 1 })), nose = who.map(() => []), a = numbers(1, row(first - 3, first - 2));
  let boots = 0, jump = 0, last = null;
  for (let i = 0; i < 60 * 40; i++) {
    n.time += 1 / 60;
    who.forEach((q, k) => n.pose(k, q, a, 0, head.turn, village.head.walk, 1 / 60));
    const map = n.map.image.data, now = who.map((_, k) => point(map.subarray(420 * k, 420 * k + 420), 15, 0.2, 0, 0)), foot = point(map, 1, 0, 0, 0);
    if (last) boots = Math.max(boots, Math.hypot(...foot.map((v, j) => v - last.foot[j]))), now.forEach((v, k) => (jump = Math.max(jump, Math.hypot(...v.map((x, j) => x - last.now[k][j])))));
    now.forEach((v, k) => nose[k].push(v[0] + v[2])), (last = { now, foot });
  }
  assert.ok(boots < 1e-6, `${boots}`);
  assert.ok(jump < 0.012, `${jump} m a picture`);
  for (const l of nose) assert.ok(Math.max(...l) - Math.min(...l) > 0.05);
  const even = l => { const m = l.reduce((s, v) => s + v, 0) / l.length, d = l.map(v => v - m), e = Math.hypot(...d); return d.map(v => v / e); }, flat = nose.map(even);
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) assert.ok(flat[i].reduce((s, v, k) => s + v * flat[j][k], 0) < 0.8, `${i} and ${j} move together`);
});
test('planted poles stay in the hand and in the snow', () => {
  const n = make(), q = { p: { look: 5, ski: true }, w: 1 }, a = numbers(1, row(first - 3));
  let hand = 0, tip = 0;
  const lone = n.bones.ski.subarray(420 * (first - 3), 420 * (first - 2)), at = (m, i) => { const p = point(m, 31 + i, 0, 0, 0), e = point(m, 31 + i, 0, -1, 0), t = p[1] / (p[1] - e[1]); return p.map((v, k) => v + (e[k] - v) * t); };
  for (let i = 0; i < 600; i++) {
    n.time += 0.1, n.pose(0, q, a, 0, head.turn, village.head.walk, 0.1);
    const m = n.map.image.data;
    for (const i of [0, 1]) {
      hand = Math.max(hand, Math.hypot(...point(m, 11 + i, 0, -0.075, 0).map((v, k) => v - point(m, 31 + i, 0, 0, 0)[k])));
      tip = Math.max(tip, Math.hypot(...at(m, i).map((v, k) => v - at(lone, i)[k])));
    }
  }
  assert.ok(hand < 0.004 && tip < 0.004, `${hand} ${tip}`);
});
test('only the nearest dozen, and nobody changes at once', () => {
  const n = make(), others = [];
  n.begin(0);
  for (let i = 0; i < 20; i++) n.add({ look: i }, 1 + i * 0.4);
  const l = n.chosen(p => others.push(p));
  assert.ok(l.length <= MOST && l.length + others.length === 20);
  assert.ok(l.at(-1).w < 0.2 && l[0].w === 1);
  assert.ok(l.every((o, i) => !i || o.w <= l[i - 1].w));
});
test('riding skiers: poles from the fists back and down, hips over the boots and not on a chair behind them', () => {
  const n = make();
  for (let pose = 0; pose <= head.turn; pose++) {
    const m = n.bones.ski.subarray(420 * pose, 420 * pose + 420), hips = point(m, 13, 0, 0, 0), boots = [1, 2].map(b => point(m, b, 0, 0, 0));
    for (const i of [0, 1]) {
      const top = point(m, 31 + i, 0, 0, 0), tip = point(m, 31 + i, 0, -1.1, 0), fist = point(m, 11 + i, 0, -0.075, 0);
      assert.ok(Math.hypot(...top.map((v, k) => v - fist[k])) < 0.01, `pose ${pose}: pole ${i} is not in the hand`);
      assert.ok(tip[2] - top[2] > 0.5 && tip[1] < 0.75 * top[1] && tip[1] > -0.05 && Math.abs(tip[0] - top[0]) < 0.35, `pose ${pose}: pole ${i} from ${top.map(v => v.toFixed(2))} to ${tip.map(v => v.toFixed(2))}`);
    }
    assert.ok(hips[2] - (boots[0][2] + boots[1][2]) / 2 < 0.3 && Math.hypot(hips[0], hips[1]) > 0.8, `pose ${pose}: hips ${hips.map(v => v.toFixed(2))}`);
  }
});
