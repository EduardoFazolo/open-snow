// The ways in the streets (src/snow/ways.js): what goes in comes out where it was, under lanes that stay as they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { pack, under, crossed, CELL, ROOM, FINE, KINDS } from '../src/snow/ways.js';

const meta = { width: 1024, height: 512, step: 2, west: -300, north: 100 }, row = meta.width >> 2, top = row * (meta.height >> 2), across = (meta.width * 2) / CELL, first = (across * ((meta.height * 2) / CELL)) / 2;
/** As the ground reads them in src/snow/street.js. */
function at(map, x, z) {
  const i = Math.floor((x - meta.west) / CELL), j = Math.floor((z - meta.north) / CELL), head = map[2 * top + j * across + i], out = [];
  for (let k = 0; k < head % 256; k++) {
    const o = 2 * (top + first + Math.floor(head / 256) + k), e = [map[o], map[o + 1]], p = v => [(v & 2047) / FINE + i * CELL - ROOM + meta.west, ((v >> 11) & 2047) / FINE + j * CELL - ROOM + meta.north];
    out.push([...p(e[0]), ...p(e[1]), ...KINDS[(e[0] >> 22) | ((e[1] >> 22) << 2)]]);
  }
  return out;
}
const lanes = () => Float32Array.from({ length: 2 * top }, (_, i) => Math.sin(i));

test('a road is found again in every square it runs through, and the lanes stay as they were', () => {
  const map = under(lanes().buffer, pack([[-250, 150, 200, 260, 2, 5.5], [10, 700, 14, 700, 0, 2]], meta), meta);
  assert.deepEqual(map.subarray(0, 2 * top), lanes());
  assert.equal(map.length % (2 * row), 0);
  for (let t = 0.02; t < 1; t += 0.05) {
    const x = -250 + 450 * t, z = 150 + 110 * t, near = at(map, x, z);
    assert.equal(near.length, 1);
    const [ax, az, bx, bz, pairs, wide] = near[0], L = Math.hypot(bx - ax, bz - az);
    assert.ok(Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / L < 0.05, 'off its line');
    assert.deepEqual([pairs, wide], [2, 5.5]);
  }
  assert.deepEqual(at(map, 12, 701)[0].slice(4), [0, 2]);
  assert.equal(at(map, 500, 1000).length, 0);
  assert.ok(crossed(map, meta, -250, 150) && !crossed(map, meta, 500, 1000) && !crossed(map, meta, -1e4, 0));
});
test('without the file there are no ways, and a file for another map is refused', () => {
  const map = under(lanes().buffer, null, meta);
  assert.ok(map.subarray(2 * top).every(v => v === 0));
  assert.throws(() => under(lanes().buffer, pack([[0, 200, 30, 200, 1, 4]], meta).slice(0, -6), meta));
});
test('the real ways fit the real map', { skip: !existsSync('data/baked/terrain.json') }, () => {
  const real = JSON.parse(readFileSync('data/baked/terrain.json')), file = new Uint8Array(readFileSync('public/resort/ways.bin'));
  const map = under(new ArrayBuffer(2 * real.width * real.height / 4), file.buffer, real);
  assert.ok(map.length * 4 - (real.width * real.height) / 2 < 7e5, 'more than 0.7 MB on the graphics chip');
  assert.ok(map.every(v => v >= 0 && v < 2 ** 24 && Number.isInteger(v)));
});
