import test from 'node:test';
import assert from 'node:assert/strict';
import { footOf } from '../src/trees/foot.js';
// The feet of trees as photographs show them (src/trees/foot.js). Over many trees, for every one has some luck of its own.
const many = (o, what) => { let s = 0; for (let i = 0; i < 200; i++) s += footOf({ load: 0.8, loose: 0.25, luck: (i + 0.5) / 200, ...o })[what]; return s / 200; };
const spruce = { height: 18, crown: 2.6, low: 0.4, trunk: 0.25, roof: 1 }, larch = { height: 18, crown: 2.8, low: 2.4, trunk: 0.25, roof: 0.2 }, young = { height: 2.5, crown: 0.9, low: 0.05, trunk: 0.05, roof: 1 };
test('only boughs that come down to the snow leave a hollow', () => {
  assert.ok(many(spruce, 'under') > 0.12, 'a spruce with low boughs has one');
  assert.ok(many({ ...spruce, low: 6 }, 'under') < 0.001, 'the same tree with a bare foot has none');
  assert.ok(many(larch, 'under') < 0.01, 'a bare larch neither');
  assert.ok(many(larch, 'gap') < 0.2, 'round its trunk is no more than a hand of air');
});
test('snow leans against the uphill side, the more the steeper', () => {
  assert.equal(many({ ...larch, steep: 0 }, 'ramp'), 0);
  assert.ok(many({ ...larch, steep: 0.5 }, 'ramp') > 0.1 && many({ ...larch, steep: 3 }, 'ramp') < 0.5);
});
test('small laden trees stand on a mound, bare ones and tall ones do not', () => {
  assert.ok(many(young, 'mound') > 0.1);
  assert.ok(many({ ...young, load: 0.1 }, 'mound') < 0.01);
  assert.ok(many(spruce, 'mound') < 0.001);
});
test('the wind digs where no wood stops it', () => assert.ok(many({ ...larch, shelter: 0 }, 'blown') > 0.4 && many({ ...larch, shelter: 1 }, 'blown') < 0.001));
test('nothing goes deeper than the snow lies', () => {
  for (const kind of [spruce, larch, young]) for (const steep of [0, 0.4, 2]) for (const loose of [undefined, 0, 0.5]) for (let luck = 0; luck < 1; luck += 0.01) {
    const f = footOf({ ...kind, steep, loose, load: 1, luck }), down = f.gap + f.under + f.ramp * 0.6 + f.blown * 0.13; // the shares are those of #wells in forest.js
    assert.ok(Object.values(f).every(Number.isFinite) && down < 1.15 && f.mound < 0.5, `${JSON.stringify(f)}`);
  }
});
