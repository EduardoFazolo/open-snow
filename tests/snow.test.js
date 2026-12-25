// The groomer in tools/snow.py must never again invent a bank, hang snow over a cliff or dig into the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const has = spawnSync('python3', ['-c', 'import numpy, scipy']).status === 0;
test('groomed snow follows the survey', { skip: has ? false : 'python3 without numpy and scipy' }, () => {
  const r = spawnSync('python3', ['tools/check/snow_rules.py'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { even, cliff, track } = JSON.parse(r.stdout);
  for (const [n, f] of Object.entries({ even, cliff, track }))
    for (const k of ['banks', 'hanging', 'dug']) assert.equal(f[k], 0, `${n}: ${k} ${f[k]} ha`);
  assert.ok(even.step < 0.12, `two runs side by side on an even slope: a step of ${even.step} per metre`);
  assert.ok(cliff.most < 4.5, `snow at the cliff ${cliff.most} m deep`);
  assert.ok(Math.abs(track.tilt) < 0.06, `a track cut into the hill tilts ${track.tilt}`);
});
