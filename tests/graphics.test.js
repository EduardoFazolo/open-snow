import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graphics, LEVELS, ORDER, SHARP, fitting } from '../src/graphics.js';
import { Settings } from '../src/settings.js';

const fresh = more => new Graphics(new Settings(), more);
test('every level names every choice, ultra is the full one', () => {
  const keys = Object.keys(LEVELS.ultra);
  for (const n of ORDER) assert.deepEqual(Object.keys(LEVELS[n]), keys);
  for (const k of keys) if (k !== 'limit') assert.equal(LEVELS.ultra[k], 'ultra');
  assert.deepEqual(SHARP.ultra, { canvas: 2, smooth: 2, most: Infinity, steps: [0.53, 0.56, 0.6], first: 1 }); // never one half exactly: fine bright lines then stand as a mesh of two dots
  for (const n of ORDER) assert.ok(SHARP[n].steps.every(s => s <= 0.6), 'finer than that costs and shows nothing');
});
test('automatic: measured once, then it stays', () => {
  const g = fresh({ guess: 'medium' });
  assert.equal(g.level, 'medium');
  assert.ok(g.unknown);
  g.found(9);
  assert.equal(g.level, 'ultra');
  assert.ok(!g.unknown);
  assert.ok(g.stale, 'the maps in memory are still those of the guess');
  const order = [22, 33, 40, 90].map(fitting);
  assert.deepEqual(order, ['ultra', 'high', 'medium', 'low']);
});
test('a level that is sure: nothing is measured, and what was measured before does not count', () => {
  const g = fresh({ guess: 'low', sure: 'low' });
  g.own.set('graphics.found', 'ultra');
  assert.equal(g.level, 'low');
  assert.ok(!g.unknown, 'nothing to measure');
  g.own.set('graphics.level', 'medium');
  assert.equal(g.level, 'medium', 'what he chooses counts');
});
test('only what changes is told, and own begins from the level before', async () => {
  const g = fresh({ guess: 'ultra' }), said = [];
  g.on('trees', v => said.push(v));
  g.own.set('graphics.level', 'low');
  g.own.set('graphics.level', 'low');
  await null;
  await null;
  g.own.set('graphics.level', 'own');
  assert.equal(g.get('shadows'), LEVELS.low.shadows);
  g.own.set('graphics.trees', 'high');
  assert.deepEqual(said, ['ultra', 'low', 'high']);
  g.own.set('graphics.level', 'ultra');
  assert.equal(said.at(-1), 'ultra');
});
test('a frame limit stays whatever the level', () => {
  const g = fresh();
  g.own.set('graphics.limit', 60);
  for (const n of ORDER) (g.own.set('graphics.level', n), assert.equal(g.get('limit'), 60));
});
test('a check may try a level: nothing is kept', () => {
  const g = fresh({ guess: 'ultra' });
  g.try('low');
  assert.equal(g.get('trees'), 'low');
  g.try(null);
  assert.equal(g.get('trees'), 'ultra');
  assert.equal(g.own.get('graphics.level'), 'auto');
});
