// His clothes are sewn once at the start, when he is dressed. That is enough only if sewing leaves nothing behind from what was on the sheet before.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tools/rider/headless.mjs';
import { jacket } from '../src/motion/wardrobe.js';
import { sew, seams } from '../src/motion/sewn.js';
import { dress, fabricAt } from '../src/motion/shell.js';

const sheet = () => Buffer.from(seams.image.data);

test('loading the clothes sews nothing; dressing him does, and a second time changes no byte', () => {
  assert.equal(seams.version, 0);
  assert.ok(sheet().every(b => b === 0));
  const cloths = fabricAt(0, 0).node.array, numbers = () => cloths.flatMap(v => v.toArray());
  assert.ok(numbers().every(n => n === 0 || n === 1));
  dress('own');
  const once = sheet(), fabrics = numbers();
  assert.equal(seams.version, 1);
  assert.ok(once.some(b => b > 0) && fabrics.some(n => n !== 0 && n !== 1));
  dress('own');
  assert.equal(Buffer.compare(once, sheet()), 0);
  assert.deepEqual(numbers(), fabrics);
  // something with other seams in between, then his own again
  sew({ jacket: { cut: jacket({}), fabric: 'down', pattern: { coat: { lines: [{ kind: 'zip', at: [[0.1, 0.9], [0.4, 1.4]] }], patches: [] } } } });
  assert.notEqual(Buffer.compare(once, sheet()), 0);
  dress('own');
  assert.equal(Buffer.compare(once, sheet()), 0);
});
