// What goes online (tools/publish.mjs): maps cut into files a plain server takes, and the page that puts them together again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { cuts, lots } from '../tools/publish.mjs';
import { strewn } from '../src/load.js';

test('packed maps are cut where a piece ends, and none is too large', () => {
  assert.equal(cuts([5, 5, 5], 15), null);
  assert.deepEqual(cuts([5, 5, 5, 9, 9, 1], 15), [3, 1, 2]);
  assert.deepEqual(cuts([15, 15], 15), [1, 1]);
  assert.throws(() => cuts([16], 15));
});

test('the walls lie in small files, neighbours together, and every square comes back byte for byte', async () => {
  const squares = [], size = []; // prettier-ignore
  let at = 0;
  for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) squares.push([x * 64 - 128, z * 64 - 640, 1, at]), (at += size[size.push(300 + ((x * 37 + z * 91) % 400)) - 1]);
  const all = Uint8Array.from({ length: at }, (_, i) => (i * 7919) >> 3),
    lot = lots(squares, size, 2600),
    lie = [],
    asked = [];
  assert.deepEqual(lot.flat().sort((a, b) => a - b), squares.map((_, i) => i)); // prettier-ignore
  const files = lot.map((l, k) => {
    let o = 0;
    assert.ok(l.reduce((n, q) => n + size[q], 0) <= 2600);
    for (const a of l) for (const b of l) assert.ok(Math.hypot(squares[a][0] - squares[b][0], squares[a][1] - squares[b][1]) < 64 * 5, 'far apart in one file');
    const z = l.map(q => gzipSync(all.subarray(squares[q][3], squares[q][3] + size[q])));
    for (const [i, q] of l.entries()) (lie[q] = [k, o, z[i].length]), (o += z[i].length);
    return Buffer.concat(z);
  });
  const read = strewn(squares, lie, k => k, { get: async k => (asked.push(k), new Response(files[k])), most: 2 }),
    whole = async q => assert.deepEqual(new Uint8Array(await read(squares[q][3], squares[q][3] + size[q])), all.slice(squares[q][3], squares[q][3] + size[q]));
  for (const q of lot.flat()) await whole(q);
  assert.equal(asked.length, lot.length, 'a neighbour does not ask again');
  await whole(lot[0][0]); // that one had to go meanwhile
  assert.equal(asked.length, lot.length + 1);
});

test('a file of the walls that did not come is asked for again, and one cut short is no wall', async () => {
  let n = 0;
  const z = gzipSync(new Uint8Array(10).fill(3)),
    read = strewn([[0, 0, 1, 40]], [[0, 0, z.length]], () => 'x', { get: async () => (n++ ? new Response(z) : new Response('', { status: 503 })) });
  await assert.rejects(read(40, 50));
  assert.deepEqual(new Uint8Array(await read(40, 50)), new Uint8Array(10).fill(3));
  await assert.rejects(read(40, 55), /cut/);
});
