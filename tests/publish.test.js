// What goes online (tools/publish.mjs): maps cut into files a plain server takes, and the page that puts them together again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { cuts, starts } from '../tools/publish.mjs';
import { strewn } from '../src/load.js';

test('packed maps are cut where a piece ends, and none is too large', () => {
  assert.equal(cuts([5, 5, 5], 15), null);
  assert.deepEqual(cuts([5, 5, 5, 9, 9, 1], 15), [3, 1, 2]);
  assert.deepEqual(cuts([15, 15], 15), [1, 1]);
  assert.throws(() => cuts([16], 15));
});

test('the walls lie in small files, no square in two of them, and come back byte for byte', async () => {
  const long = [400, 900, 100, 2600, 300, 300, 50, 1200],
    squares = []; // prettier-ignore
  let at = 0;
  for (const n of long) squares.push([0, 0, 1, at]), (at += n);
  const all = Uint8Array.from({ length: at }, (_, i) => (i * 7919) >> 3),
    begin = starts(squares, at, 1500),
    asked = [],
    get = async url => (asked.push(url), new Response(gzipSync(all.subarray(begin[url], begin[url + 1] ?? at)))),
    read = strewn(begin, k => k, { get, most: 2 });
  assert.equal(begin[0], 0);
  for (const s of begin) assert.ok(squares.some(q => q[3] === s));
  for (let i = 0; i < begin.length; i++) assert.ok((begin[i + 1] ?? at) - begin[i] <= 2600);
  for (const [i, [, , , from]] of squares.entries()) assert.deepEqual(new Uint8Array(await read(from, from + long[i])), all.slice(from, from + long[i]));
  assert.equal(asked.length, begin.length, 'a neighbour does not ask again');
  await read(0, 400); // that one had to go meanwhile
  assert.equal(asked.length, begin.length + 1);
});

test('a file of the walls that did not come is asked for again', async () => {
  let n = 0;
  const read = strewn([0], () => 'x', { get: async () => (n++ ? new Response(gzipSync(new Uint8Array(10).fill(3))) : new Response('', { status: 503 })) });
  await assert.rejects(read(0, 5));
  assert.deepEqual(new Uint8Array(await read(2, 5)), new Uint8Array([3, 3, 3]));
  await assert.rejects(read(5, 15), /cut/);
});
