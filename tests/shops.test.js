// The shops along the avenue (src/resort/shops.js) and the light they throw on the snow (tools/resort/spill.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAYS, shop } from '../src/resort/shops.js';
import { occupied, street } from '../src/resort/architecture.js';

test('a shop is one shop over all its panes, most are lit, and every kind occurs', () => {
  const seen = [0, 0, 0, 0];
  let lit = 0, n = 0;
  for (let s = 1; s < 400; s++) for (let g = 0; g < 6; g++) {
    const seed = s / 401, all = Array.from({ length: BAYS }, (_, i) => shop(seed, g * BAYS + i));
    all.forEach(o => assert.deepEqual(o, all[0]));
    seen[all[0].what]++, (lit += all[0].lit), n++;
    assert.equal(occupied(seed, g * BAYS, 0, 1), all[0].lit);
  }
  assert.ok(lit / n > 0.78 && lit / n < 0.94, `${lit / n} lit`);
  seen.forEach((k, i) => assert.ok(k / n > 0.05, `kind ${i} almost never occurs`));
  assert.equal(occupied(0.4, 5, 1, 1), occupied(0.4, 5, 1)); // upstairs people live as before
});
test('shops look out on the avenue, not away from it', () => {
  assert.ok(street(-5890, -700, -1) && !street(-5890, -700, 1) && !street(-5700, -700, -1));
});
test('the light on the snow: white before shops, warm elsewhere, black at the border', () => {
  const map = readFileSync('mountains/les-2-alpes/town/spill.rg8'), W = 1024, H = 2048, at = (x, z) => 2 * (Math.floor((x + 6656) / 1.5) + W * Math.floor((z + 2048) / 1.5));
  assert.equal(map.length, W * H * 2);
  let warm = 0, white = 0;
  for (let i = 0; i < map.length; i += 2) (warm += map[i] > 60), (white += map[i + 1] > 60);
  assert.ok(warm > 3000 && white > 1000, `${warm} ${white}`);
  for (let i = 0; i < W; i++) assert.equal(map[2 * i] + map[2 * i + 1] + map[2 * (i + W * (H - 1))], 0);
  // The ski shops the map knows by name (tools/resort/houses.py) shine white onto the snow before their doors.
  const sport = JSON.parse(readFileSync('data/baked/resort.json')).signs.filter(q => /sport|ski/i.test(q[0]) && q[2] > -2000 && q[2] < 1000);
  const shine = sport.filter(([, x, z, , c, s]) => [2, 3, 4].some(d => map[at(x - s * d, z + c * d) + 1] > 60));
  assert.ok(sport.length > 15 && shine.length > 0.6 * sport.length, `${shine.length} of ${sport.length}`);
});
test('what the map says is sold there goes before the dice', () => {
  const code = 1 + 4 + 5 * 1; // first shop a restaurant, second skis
  for (const wing of [1, 5, 9]) for (let b = 0; b < 9; b++) {
    const k = Math.floor((b + wing) / BAYS) - Math.floor(wing / BAYS), what = shop(0.3, b + wing, code, wing).what;
    assert.equal(what, k === 0 ? 3 : k === 1 ? 0 : shop(0.3, b + wing).what);
  }
});
