import test from 'node:test';
import assert from 'node:assert/strict';
import { code, edgeCode, edgeRoom, room, sizes } from '../src/smooth.js';

test('the smoothing fits every chip', () => {
  const bytes = { C: h => (h ? 8 : 16), f32: () => 4, 'vec2<f32>': () => 8, 'atomic<u32>': () => 4 };
  for (const half of [true, false])
    for (const kind of sizes) {
      const asked = [...code(half, kind).matchAll(/var<workgroup> \w+: array<([\w<>]+), (\d+)>/g)].reduce((sum, [, what, n]) => sum + bytes[what](half) * n, 0);
      assert.equal(room(half, kind), asked, 'counted as the program asks');
    }
  assert.ok(room(false, sizes.at(-1)) <= 16384, 'the small square runs on every chip');
  assert.ok(room(true, sizes[0]) <= 16384);
});

test('the edge step has room on every chip', () => {
  const bytes = { 'vec4<H>': h => (h ? 8 : 16), f32: () => 4, 'vec2<H>': h => (h ? 4 : 8) };
  for (const half of [true, false])
    for (const kind of sizes) {
      const asked = [...edgeCode(half, kind).matchAll(/var<workgroup> \w+: array<([\w<>]+), (\d+)>/g)].reduce((sum, [, what, n]) => sum + bytes[what](half) * n, 0);
      assert.equal(edgeRoom(half, kind), asked, 'counted as the program asks');
      assert.ok(asked <= 16384);
    }
});
