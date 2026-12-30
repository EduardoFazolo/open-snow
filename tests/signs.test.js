// A run has the colour that is on its sign: in America a blue run is what Europe calls red. The game, the map and the list of resorts ask the same table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { COLOURS, SIGNS, signs } from '../src/signs.js';
const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
test('every land has its colours, and an unknown one those of Europe', () => {
  assert.equal(signs('US').intermediate, 'blue');
  assert.equal(signs('JP').intermediate, 'red');
  assert.equal(signs('CH').intermediate, 'red');
  assert.equal(signs('XX'), SIGNS.europe);
  for (const s of Object.values(SIGNS)) for (const c of Object.values(s)) assert.ok(COLOURS.includes(c));
});
test('no map shows a colour its land does not have', () => {
  for (const id of readdirSync(new URL('../mountains/', import.meta.url))) {
    if (!existsSync(new URL(`../public/maps/${id}/map.json`, import.meta.url))) continue;
    const has = new Set([...Object.values(signs(read(`mountains/${id}/mountain.json`).country)), 'free']);
    for (const r of read(`public/maps/${id}/map.json`).runs) assert.ok(has.has(r.level), `${id}: ${r.name} is ${r.level}`);
  }
});
