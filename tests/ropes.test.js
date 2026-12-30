// A survey from the air takes the ropes of a lift for trees (tools/mountain/ropes.py): none may stand under it, and no real wood may go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const has = spawnSync('python3', ['-c', 'import numpy']).status === 0;
test('ropes of lifts are no trees', { skip: has ? false : 'python3 without numpy' }, () => {
  const r = spawnSync('python3', ['tools/check/ropes_rules.py'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { ropes, tree, under, cut, rails } = JSON.parse(r.stdout);
  assert.equal(ropes[1], ropes[0], 'every piece of rope over open snow goes');
  assert.equal(tree, false, 'a real tree beside the lift stays');
  assert.equal(under, 0, 'a wood far below a cable car stays');
  assert.deepEqual(cut, [-5, 5], 'under a gondola every cell of 2 m goes whose middle is nearer than 7 m');
  assert.equal(rails, 0);
});
