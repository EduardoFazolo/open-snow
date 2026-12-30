// Which pieces of the fast map are drawn while others are still on their way (site/map/tiles.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import { ROOT } from '../site/map/gl.js';
globalThis.Worker ??= class { postMessage() {} terminate() {} }; // prettier-ignore
globalThis.location ??= { href: 'http://localhost/' };
const { Tiles } = await import('../site/map/tiles.js');

/** A land of three finenesses, one kilometre above its middle an eye that sees all of it and wants the finest. */
function land(here) {
  const index = [];
  for (let l = 0; l < 3; l++) for (let x = 0; x < 2 ** l; x++) for (let y = 0; y < 2 ** l; y++) index.push(l, x, y, 0, 100);
  const tiles = new Tiles({}, 'maps/', index, { most: 100, many: 8 });
  for (const t of tiles.all.values()) if (here(t)) t.state = 2;
  let now = 1000;
  const eye = { x: 0, y: 1000, z: 0, planes: [], dot: 1e-6, fine: 1 };
  return { tiles, eye, look: () => tiles.choose(eye, (now += 16)), at: key => tiles.all.get(key), now: () => now };
}
const area = list => list.reduce((a, t) => a + t.span ** 2, 0);

test('a piece that is missing is lent the coarser picture, and the sharp ones beside it stay', () => {
  const { look, at } = land(t => t.key !== '2/1/1'), list = look(), lent = list.filter(t => t.lent); // prettier-ignore
  assert.deepEqual(lent.map(t => t.key), ['2/1/1']); // prettier-ignore
  assert.equal(at('1/0/0').state, 2);
  assert.ok(['2/0/0', '2/1/0', '2/0/1'].every(key => list.includes(at(key))));
  assert.ok(!list.includes(at('1/0/0')));
  assert.equal(area(list), ROOT ** 2); // no hole, and nothing twice
});
test('when it comes it grows out of what stood there', () => {
  const { look, at, now } = land(t => t.key !== '2/1/1'), t = at('2/1/1'); // prettier-ignore
  look();
  t.state = 2;
  const list = look();
  assert.ok(list.includes(t) && !t.lent);
  assert.equal(t.born, now());
  look();
  assert.equal(t.born, now() - 16);
});
test('as long as none of the four is here, the coarse one is drawn whole', () => {
  const { look, at } = land(t => t.l < 2 || t.x > 1 || t.y > 1), list = look(); // prettier-ignore
  assert.ok(list.includes(at('1/0/0')) && !list.some(t => t.lent));
  assert.equal(area(list), ROOT ** 2);
});
