// The pieces of the fast map as one file and back (tools/map/tiles.mjs).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unwrap, wrap } from '../tools/map/tiles.mjs';

test('all pieces of a map come back as they were, and always as the same bytes', () => {
  const at = mkdtempSync(join(tmpdir(), 'tiles-')), a = join(at, 'a'), b = join(at, 'b'); // prettier-ignore
  mkdirSync(join(a, 't/3'), { recursive: true });
  const had = { 'tiles.json': '{"index":[]}', 'tall.bin': 'tall', 't/3/1_2.bin': 'a tile', 't/3/10_2.bin': '' };
  for (const f in had) writeFileSync(join(a, f), had[f]);
  writeFileSync(join(a, 'map.json'), 'lies in git');
  writeFileSync(join(a, 't/which'), 'the mark');
  const one = wrap(a);
  assert.equal(unwrap(one, b), 4);
  for (const f in had) assert.equal(readFileSync(join(b, f), 'utf8'), had[f]);
  assert.throws(() => readFileSync(join(b, 'map.json')));
  assert.ok(wrap(b).equals(one));
  rmSync(at, { recursive: true });
});
test('nothing is written outside of the map', () => {
  const head = Buffer.from(JSON.stringify([['t/../../out', 1]])), long = Buffer.alloc(4); // prettier-ignore
  long.writeUInt32LE(head.length);
  assert.throws(() => unwrap(Buffer.concat([long, head, Buffer.from('x')]), join(tmpdir(), 'never')), /does not belong/);
});
