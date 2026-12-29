import test from 'node:test';
import assert from 'node:assert/strict';
import { Traces, PRINTS, TRACK, HOLLOW } from '../src/snow/traces.js';
import { HIS } from '../src/wobble/trail.js';
// A run 40 m wide along z = 0 and another along z = 90, calm snow between and beyond, all of it falling towards larger z.
const run = z => Math.max(0, Math.min(1, (22 - Math.min(Math.abs(z), Math.abs(z - 90))) / 4));
const ground = { surface: (x, z, k) => (k === 0 ? run(z) : 0), sample: (x, z) => ({ y: -0.3 * z, gx: 0, gz: -0.3 }), firm: () => 0 };
const all = (t, reach = 60) => { const out = []; for (let j = -8; j <= 12; j++) for (let i = -reach; i <= reach; i++) out.push(...t.at(i, j)); return out; };
const kind = d => (d[13] <= -HOLLOW ? 'hollow' : d[13] <= -TRACK ? 'track' : d[13] <= -PRINTS ? 'prints' : 'none');
const masts = Array.from({ length: 60 }, (_, i) => ({ p: [i * 47 - 1400, 0, 45] }));

test('footprints lead from what stands there to the run, and nobody walked where nothing stands', () => {
  const lines = all(new Traces(ground, { masts })).filter(d => kind(d) === 'prints');
  assert.ok(lines.length > 8 && lines.length < 60, `${lines.length} lines at 60 pylons`);
  for (const d of lines) {
    assert.ok(masts.some(m => Math.hypot(m.p[0] - d[0], m.p[2] - d[1]) < 1.1), 'begins at a pylon');
    assert.ok(run(d[d.length - 11]) > 0.5, 'ends on the run');
  }
  assert.equal(all(new Traces(ground, {})).filter(d => kind(d) === 'prints').length, 0);
});

test('an old ski track goes down from one run to the next, and there are few of them', () => {
  const lines = all(new Traces(ground, {})).filter(d => kind(d) === 'track');
  assert.ok(lines.length > 0 && lines.length < 30, `${lines.length} tracks in 2.9 km`);
  for (const d of lines) assert.ok(run(d[1]) < 0.6 && d[1] < 45 && d[d.length - 11] > 60);
});

test('the wind digs only where no machine drives, and the marks are the same each time', () => {
  const t = new Traces(ground, { poles: [[5, 0, 40], [5, 0, 0]] }), a = all(t);
  assert.equal(a.filter(d => kind(d) === 'hollow').length, 1);
  assert.deepEqual(all(t), a);
});

test('no trace is ever taken for his own trail', () => { // both are strokes of one list, told apart by one number: a hollow round a pole once came out as a straight cut
  const poles = Array.from({ length: 400 }, (_, i) => [i * 3.7, 0, i * 5.3]), seeds = all(new Traces(ground, { poles })).map(d => d[13]);
  assert.ok(seeds.some(s => s <= -HOLLOW)); for (const s of seeds) assert.ok(s > HIS);
});
