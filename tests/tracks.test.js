import test from 'node:test';
import assert from 'node:assert/strict';
import { Tracks } from '../src/tracks.js';

test('without drawn tracks there are no maps, and what is pressed is forgotten without asking the chip', () => {
  const t = new Tracks(false);
  t.add(1, 2, 0, 0.1, 0.1, 0.1, 1);
  t.farJobs.push([]);
  t.flush(null, 1, 2);
  assert.deepEqual([t.jobs.length, t.farJobs.length], [0, 0]);
  assert.ok(!t.depth && !t.far && !Object.values(t).some(v => v?.isComputeNode));
  const all = new Tracks();
  assert.ok(all.depth && all.read && all.far && all.farRead && all.pressPass);
});
