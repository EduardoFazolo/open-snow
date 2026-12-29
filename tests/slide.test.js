import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { carries, front, inBox, lasts, lays, leaves, tongueAt, whole } from '../src/wobble/slide.js';
import { Throw } from '../src/wobble/throw.js';
import { Trail } from '../src/wobble/trail.js';
// Snow he shoves together on a steep hill does not stay there as a mound: it breaks away and runs down, comes to rest, and lies there again when he comes back.
const steep = (x, z) => 2000 + 0.6 * z, S = { x: 3, z: -2, dx: 0, dz: -1, half: 1.4, reach: 7, thick: 0.1, seed: 12.5 };
/** Somebody who stops on a hill as steep as this: the slides that broke away, and what was thrown. */
function stop(slope, soft = 1, brake = 8) {
  const height = (x, z) => 2000 + slope * z, sent = [], powder = { handful: (...v) => sent.push(v), clot: (...v) => sent.push(v) }, t = new Throw(powder, height), N = new Vector3(0, 1, slope * -1).normalize(), G = N.clone(), out = [];
  for (let i = 0, x = 0, v = 11; i < 240; i++, v = Math.max(0, v - brake / 60)) { x += v / 60; const s = t.slides({ at: new Vector3(x, height(x, 0), 0), T: new Vector3(0.5, 0, 0.87).normalize() }, new Vector3(v, 0, 0), G, 1 / 60, soft, v > 0 ? 0.22 : 0.05); if (s) out.push({ ...s, at: i / 60 }); }
  return { out, sent };
}
test('on a steep hill a stop sets off slides that run down it, on a gentle one nothing moves', () => {
  const { out, sent } = stop(0.6); assert.ok(out.length >= 2 && out.length < 9, `${out.length} slides`); assert.ok(sent.length > 100);
  for (const s of out) { assert.ok(whole(s)); assert.ok(s.dz < -0.6 && s.dx >= 0, 'down the hill, and on the way he was going'); assert.ok(s.reach > 1.2 && s.reach < 20); }
  assert.ok(Math.max(...out.map(s => s.reach)) > 3); assert.equal(stop(0.1).out.length, 0);
});
test('it sets off with his speed at once, is ahead of the board while he brakes, dies out, and stays where it is', () => {
  let last = 0, before = Infinity; for (let t = 1 / 60; t < 6; t += 1 / 60) { const d = front(7, t); assert.ok(d >= last); assert.ok(d - last <= before + 1e-9, 'never from slow to fast'); before = d - last; last = d; }
  assert.equal(last, 7); assert.ok(front(7, 0.1) > 0.6); assert.ok(Math.abs(front(7, lasts(7)) - 7) < 1e-9); assert.ok(lasts(7) < 2);
  for (const v of [3, 6, 12]) for (let t = 0.05; t < 0.6; t += 0.05) assert.ok(front(v, t, leaves(v, v)) > v * t - 2 * t * t, `ahead of somebody who brakes from ${v} m/s`);
  for (let x = -1.4; x <= 1.4; x += 0.1) assert.ok(tongueAt(S, x) >= 0 && tongueAt(S, x) <= S.reach);
});
test('the snow does not wait until he stands: the first goes as he begins to brake, and when he stands nearly all has run', () => { // chance has a hand in every stop, so many are counted together
  for (const [brake, now, soon] of [[4, 0.9, 0.97], [8, 0.7, 0.84]]) {
    const stands = 11 / brake, run = [0, 0, 0]; let all = 0;
    for (let k = 0; k < 60; k++) { const { out } = stop(0.6, 1, brake); assert.ok(out[0].at < 0.2, `the first after ${out[0].at} s`); assert.ok(out.at(-1).at < stands, 'none sets off after he stands'); for (const s of out) { all += s.reach; [0, 0.3, 1].forEach((late, i) => { run[i] += front(s.reach, stands + late - s.at, s.fast); }); } }
    const share = run.map(r => r / all); assert.ok(share[0] > now && share[1] > soon && share[2] > 0.99, `braking ${brake} m/s2: ${share.map(v => v.toFixed(2))} has run as he stands, 0.3 s and 1 s later`);
  }
});
test('where the hill ends it ends too', () => {
  assert.equal(carries(steep, 0, 0, 0, -1, 9), 9); assert.ok(carries(() => 2000, 0, 0, 0, -1, 9) < 5); assert.ok(carries((x, z) => (z > -4 ? 0.6 * z : -2.4), 0, 0, 0, -1, 20) < 12);
});
test('laid strip by strip it covers the same as laid in one go', () => {
  const one = lays(S, 0, S.reach).box, some = [0, 1.5, 3, 5].map((a, i, l) => lays(S, a, l[i + 1] ?? S.reach).box), all = some.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  one.forEach((v, i) => assert.ok(Math.abs(v - all[i]) < 1e-9)); assert.ok(inBox(S, [2, -7, 4, -6])); assert.ok(!inBox(S, [2, 4, 4, 6])); assert.ok(!inBox(S, [8, -7, 9, -6]));
});
test('his trail keeps it: found where it lies, thinner with the weather, and there again after closing the game', () => {
  const t = new Trail({ height: steep }); t.slid(S); const box = [0, -12, 6, 0], [a] = t.ranIn(box, 0); assert.equal(a.push.kind, 7); assert.equal(a.push.old, S.reach); assert.ok(Math.abs(a.push.much - S.thick) < 1e-9);
  assert.equal(t.ranIn([50, 50, 60, 60], 0).length, 0); assert.ok((t.ranIn(box, 0.4)[0]?.push.much ?? 0) < S.thick);
  assert.equal(t.note.ran.length, 1); t.note.ran[0].slice(0, 8).forEach((v, i) => assert.ok(Math.abs(v - [S.x, S.z, S.dx, S.dz, S.half, S.reach, S.thick, S.seed][i]) < 0.001)); 
  const ride = u => { for (let i = 0; i < 200; i++) u.add([i * 0.2, steep(i * 0.2, 0), 0], [1, 0, 0], [0, 0, 1], 0, 0, 0.3); u.lift(); }; ride(t); t.slid({ ...S, x: 9 });
  const note = structuredClone(t.note), blocks = new Map([...t.blocks.keys()].map(k => [k, t.saved(k)])), u = new Trail({ height: steep }); u.slid({ ...S, x: 20 }); const had = u.restore(note, blocks);
  assert.ok(had > 0); assert.deepEqual(u.ran.map(s => s.x), [3, 9, 20]); assert.ok(u.ran[2].at >= had, 'those of today lie on top of the old ones'); t.clear(); assert.equal(t.ranIn(box, 0).length, 0);
});
