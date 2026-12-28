import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTS, blame, costs } from '../src/flight.js';

const names = [...FACTS, 'cloth', 'snow maps'], at = n => names.indexOf(n),
  picture = (more = {}) => { const r = names.map(() => 0); for (const [k, v] of Object.entries({ gap: 8, js: 4, chip: 6, sharp: 0.5, cloth: 0.4, 'snow maps': 0.3, ...more })) r[at(k)] = v; return r; },
  ride = strange => ({ names, rows: Array.from({ length: 600 }, (_, i) => picture(strange[i])) });

test('a late picture is told with what was different in it, the dearest cause first', () => {
  const b = blame(ride({ 100: { gap: 33, js: 28, cloth: 22 }, 300: { gap: 16, js: 12, 'snow maps': 8 }, 450: { gap: 16, chip: 15, 'wide map': 1 }, 500: { gap: 5000 } }));
  assert.equal(b.late.length, 3, 'a page that lay in the background is not a late picture');
  assert.deepEqual(b.causes.map(c => c[0]), ['page: cloth', 'page: snow maps', 'chip: wide map']);
  assert.equal(b.causes[0][1], 25);
  assert.equal(b.mid, 8);
});
test('an even ride has nothing to tell', () => assert.deepEqual(blame(ride({})).causes, []));
test('what a thing costs is the difference between the pictures with it and those without', () => {
  const some = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [i * 10, { 'wide map': 1, chip: 7.5, js: 4.25 }])), [[name, chip, js, share]] = costs(ride(some));
  assert.equal(name, 'wide map');
  assert.ok(Math.abs(chip - 1.5) < 1e-9 && Math.abs(js - 0.25) < 1e-9 && Math.abs(share - 0.1) < 1e-9);
});
