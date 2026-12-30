// The fast map takes its air and its woods from the same numbers as the game: Hakuba once lay in fog up to its summits there, with brown woods, while the game showed clear air over grey ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const both = readdirSync(new URL('../mountains/', import.meta.url))
  .filter(id => existsSync(new URL(`../public/maps/${id}/map.json`, import.meta.url)))
  .map(id => [id, read(`mountains/${id}/mountain.json`), read(`public/maps/${id}/map.json`)]);
test('the mist of the valleys lies as high as in the game', () => {
  assert.ok(both.length >= 10);
  // the rule of `air` in src/mountain.js, which only knows the mountain of its own page
  for (const [id, m, map] of both) assert.equal(map.low, 1290 + Math.min(m.treeline - 2000, (m.foot ?? Infinity) - 1670), `${id}: run tools/map/about.py`);
});
test('woods that stand bare in winter are named, and only they', () => {
  for (const [id, m, map] of both) assert.equal(!!map.twigs, ['low', 'high'].some(k => m.woods?.[k]?.[3] > 0), `${id}: run tools/map/about.py`);
});
