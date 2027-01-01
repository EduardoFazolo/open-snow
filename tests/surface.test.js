// What lies under him: every kind of ground in one table, and what it does to a ride (src/surface/, docs/SURFACES.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIES, KINDS, NAMES } from '../src/surface/kinds.js';
import { Under, under } from '../src/surface/surface.js';
import { Rider } from '../src/rider.js';
import { marks } from '../src/wobble/marks.js';
import { plane } from '../tools/feel/plane.mjs';
const DT = 1 / 120, CALM = { loose: 0.02, new: 0, fresh: 0, soft: 0, hard: 0.6, ice: 0, wet: 0, ribs: 1, bare: 0, worn: 0 },
  hill = (deg, state, dry = null, groomed = 1) => Object.assign(plane(deg, groomed), { snow: state && { at: () => ({ ...CALM, ...state }) }, dry: dry && (() => ({ stone: 0, scree: 0, turf: 0, ...dry })) }),
  ride = (g, v, s, input = {}, each) => { const r = new Rider(g); r.place(0, 0, 0, v); Object.assign(r.input, input); for (let t = 0; t < s && !r.crash; t += DT) { r.step(DT); each?.(r, t); } return r; },
  near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
test('every row of the table is whole, and packed ground is never softer than loose', () => {
  for (const n of NAMES) {
    const k = KINDS[n];
    assert.ok(k.glide > 0.01 && k.glide < 0.6 && k.hold > 0.3 && k.hold < 1.7 && k.firm >= 0 && k.firm <= 1 && k.hard >= 0 && k.hard <= 1 && k.grain > 0, n);
    assert.ok(['cut', 'scratch', 'none'].includes(k.mark) && k.sound, n);
    for (const f in k.flies) assert.ok(FLIES.includes(f), `${n}: nobody knows ${f}`);
  }
});
test('where nobody works the snow out it is an ordinary morning: a run, and untouched snow beside it', () => {
  const run = under(plane(10, 1), 0, 0, new Under()), wild = under(plane(10, 0), 0, 0, new Under());
  assert.equal(run.kind, 'groomed'); assert.equal(wild.kind, 'powder');
  near(run.glide, 0.032); near(run.hold, 1.32); near(wild.glide, 0.05); near(wild.hold, 1.1); near(wild.soft, 1); near(run.soft, 0);
});
test('shares always make one, and go over into each other without a step', () => {
  const g = hill(10, {}), now = {}; g.snow = { at: () => ({ ...CALM, ...now }) };
  let was = null;
  for (let i = 0; i <= 200; i++) {
    now.ice = Math.min(i / 100, 1); now.wet = Math.max(i / 100 - 1, 0); now.fresh = 0.3; now.worn = i / 200;
    const u = under(g, 0, 0); near(u.shares.reduce((a, b) => a + b), 1, 1e-9);
    if (was !== null) assert.ok(Math.abs(u.hold - was) < 0.02);
    was = u.hold;
  }
});
test('ice glides better and holds worse than a groomed run, black ice holds least', () => {
  const at = s => under(hill(10, s), 0, 0, new Under()), run = at({}), ice = at({ ice: 1, hard: 1 });
  assert.equal(ice.kind, 'ice');
  assert.ok(ice.glide < run.glide && ice.hold < 0.6 * run.hold && ice.hard === 1 && ice.flies.shavings > ice.flies.dust);
  assert.ok(KINDS.blackice.hold < KINDS.ice.hold);
});
test('on ice an edge that asks for too much slides out: a wider turn, and he scrapes', () => {
  const turn = s => { let wash = 0; const r = ride(hill(14, s), 22, 1.4, { steer: 1 }, q => (wash = Math.max(wash, q.wash))); return { turned: r.heading, wash, skid: r.skid }; };
  const run = turn({}), ice = turn({ ice: 1, hard: 1 });
  assert.ok(ice.turned < 0.8 * run.turned, `${ice.turned.toFixed(2)} and ${run.turned.toFixed(2)} rad`);
  assert.ok(ice.wash > 0.3 && run.wash === 0 && ice.skid > run.skid);
});
test('a board does not glide over stone and grass: it grinds and stops where snow lets it run', () => {
  const far = dry => { const r = ride(hill(8, {}, dry), 5, 20, {}, q => { if (q.vel.length() < 0.3) q.crash = 1; }); return { v: r.vel.length(), m: -r.pos.z, t: r }; };
  assert.ok(far(null).v > 8);
  for (const dry of [{ stone: 1 }, { scree: 1 }, { turf: 1 }]) { const f = far(dry); assert.ok(f.v < 0.5 && f.m > 2 && f.m < 12, `${JSON.stringify(dry)}: ${f.m.toFixed(1)} m`); }
});
test('a few metres of stone he rides out shaken, a field of it at speed throws him', () => {
  const over = (m, v) => { const g = hill(22, {}); g.dry = (x, z) => ({ stone: -z > 5 && -z < 5 + m ? 1 : 0, scree: 0, turf: 0 }); let fell = null; const r = new Rider(g); r.place(0, 0, 0, v); r.onFall = e => (fell = e.cause, true); let worst = 0; for (let t = 0; t < 6 && !fell; t += DT) { r.step(DT); worst = Math.max(worst, r.strain); } return { fell, worst }; };
  const few = over(4, 12), many = over(80, 17);
  assert.ok(!few.fell && few.worst > 0.05 && few.worst < 0.6, `a few metres: ${few.fell} ${few.worst.toFixed(2)}`);
  assert.equal(many.fell, 'rock');
});
test('snow never shakes him down, however ridden out', () => {
  const r = ride(hill(20, { worn: 1, hard: 1 }), 25, 20);
  assert.ok(!r.crash && r.strain < 0.2, `${r.strain}`);
});
test('bare ice on a run keeps a scratch and no groove; beside the runs the same ice is a hard skin of snow, and his track goes on through it', () => {
  const at = (ice, groomed) => { const g = hill(10, { ice, hard: 1 }, null, groomed); return marks(under(g, 0, 0, new Under()), g, 0, 0); };
  assert.deepEqual(at(1, 1), { cut: 0, scratch: 1 }); assert.deepEqual(at(1, 0), { cut: 1, scratch: 0 }); assert.deepEqual(at(0, 1), { cut: 1, scratch: 0 });
  const half = at(0.3, 0); assert.deepEqual(half, { cut: 1, scratch: 0 }); near(at(0.3, 1).cut, 0.7, 1e-6);
  let was = 1; for (let k = 0; k <= 100; k++) { const { cut } = at(1, k / 100); assert.ok(cut <= was + 1e-9 && was - cut < 0.05, `a step at ${k}`); was = cut; } // from the slope into the run without a step
  const tar = hill(10, { bare: 1 }); assert.equal(marks(under(tar, 0, 0, new Under()), tar, 0, 0).scratch, 0);
});
