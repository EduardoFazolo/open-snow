// The squares of the fast map put together for the web (tools/map/join.mjs) and taken apart in the page (site/map/lots.js).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import test from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { opener } from '../site/map/lots.js';
import { join, lots } from '../tools/map/join.mjs';
const { Tiles } = await import('../site/map/tiles.js');

const squares = []; // three levels of a land
for (let l = 0; l < 5; l++) for (let x = 0; x < 2 ** l; x++) for (let y = 0; y < 2 ** l; y++) squares.push([l, x, y, 900 + ((x * 37 + y * 91 + l * 13) % 400)]);
const slow = b => new Response(new ReadableStream({ async start(c) { for (let i = 0; i < b.length; i += 700) { c.enqueue(new Uint8Array(b.subarray(i, i + 700))); await null; } c.close(); } })); // prettier-ignore

test('every square lies in one file, and those that are asked for together lie together', () => {
  const views = []; // whoever looks sees four quarters of a square of level 3
  for (let k = 0; k < 5; k++) for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) views.push(squares.flatMap(([l, a, b], i) => (l === 4 && a >> 1 === x && b >> 1 === y ? [i] : [])));
  const lot = lots(squares, views, { most: 100 });
  assert.equal(lot.length, 100);
  assert.deepEqual(lot.flat().sort((a, b) => a - b), squares.map((_, i) => i)); // prettier-ignore
  const file = []; lot.forEach((l, k) => l.forEach(i => (file[i] = k))); // prettier-ignore
  const files = views.reduce((n, v) => n + new Set(v.map(i => file[i])).size, 0) / views.length;
  assert.ok(files < 1.3, `four that are always seen together lie in ${files} files`);
  assert.ok(lots(squares, views, { most: 1, large: 5000 }).every(l => l.reduce((n, i) => n + squares[i][3], 0) <= 5000));
});
test('a file of several squares is fetched once and gives each of them as soon as it is there', async () => {
  const parts = [3000, 1, 2500].map((n, k) => new Uint8Array(n).fill(k + 1)),
    sizes = new Uint8Array(new Uint32Array(parts.map(p => p.length)).buffer),
    whole = Buffer.concat([sizes, ...parts]);
  let asked = 0;
  const piece = opener({ get: async () => (asked++, slow(whole)) }),
    got = await Promise.all([2, 0, 1].map(k => piece('a', 3, k)));
  [2, 0, 1].forEach((k, i) => assert.deepEqual(new Uint8Array(got[i]), parts[k]));
  await piece('a', 3, 0);
  assert.equal(asked, 1);
});
test('a file that did not come whole is asked for again, and what had come of it stands', async () => {
  const whole = Buffer.concat([new Uint8Array(new Uint32Array([1000, 1000]).buffer), new Uint8Array(1000).fill(1), new Uint8Array(1000).fill(2)]);
  let asked = 0;
  const piece = opener({ get: async () => (asked++ ? slow(whole) : slow(whole.subarray(0, 1500))) }),
    first = piece('a', 2, 0), second = piece('a', 2, 1); // prettier-ignore
  assert.equal(new Uint8Array(await first)[0], 1);
  await assert.rejects(second, /cut off/);
  assert.equal(new Uint8Array(await piece('a', 2, 1))[999], 2);
  assert.equal(asked, 2);
  await assert.rejects(opener({ get: async () => new Response('', { status: 404 }) })('b', 1, 0), /404/);
});
test('a map joined for the web tells the page where every square lies, and all come back byte for byte', async () => {
  const at = mkdtempSync(path(tmpdir(), 'join-')), from = path(at, 'a'), to = path(at, 'b'); // prettier-ignore
  const bytes = ([l, x, y, n]) => new Uint8Array(n).map((_, i) => (i * 7 + l * 31 + x * 5 + y) & 255),
    index = squares.flatMap(([l, x, y]) => [l, x, y, 0, 100]),
    first = Buffer.from(bytes(squares[0])),
    head = deflateRawSync(JSON.stringify({ about: { name: 'x' }, stamp: 'old', index, tiles: ['0/0/0', first.length] })),
    long = Buffer.alloc(4);
  long.writeUInt32LE(head.length);
  for (const q of squares) mkdirSync(path(from, `t/${q[0]}`), { recursive: true }), writeFileSync(path(from, `t/${q[0]}/${q[1]}_${q[2]}.bin`), bytes(q));
  for (const n of ['tall.bin', 'wide.bin']) writeFileSync(path(from, n), Buffer.concat([long, head, first]));
  writeFileSync(path(from, 'map.json'), JSON.stringify({ runs: [{ pts: [[0, 50, 0], [900, 20, 900]] }], view: { x: 0, z: 0, d: 5000, a: 0 } })); // prettier-ignore
  assert.equal(await join(from, to, 40), readdirSync(path(to, 't')).length);
  assert.ok(readdirSync(path(to, 't')).length <= 40);
  const b = readFileSync(path(to, 'tall.bin')), n = 4 + b.readUInt32LE(0), told = JSON.parse(inflateRawSync(b.subarray(4, n))); // prettier-ignore
  assert.ok(b.subarray(n).equals(first), 'the first squares are as they were');
  assert.notEqual(told.stamp, 'old');
  const tiles = new Tiles({}, 'maps/', told.index, { most: 1, many: 1, lots: told.lots }),
    piece = opener({ keep: 99, get: async k => slow(readFileSync(path(to, `t/${k}.bin`))) });
  for (const q of squares) {
    const { lot } = tiles.all.get(q.slice(0, 3).join('/'));
    assert.deepEqual(new Uint8Array(await piece(lot.file, lot.many, lot.which)), bytes(q));
  }
  rmSync(at, { recursive: true });
});
test('files on their way take one place on the line each, and give it back, also for a square that came with the first parcel', () => {
  const index = squares.slice(0, 5).flatMap(([l, x, y]) => [l, x, y, 0, 100]),
    tiles = new Tiles({}, 'maps/', index, { most: 9, many: 1, lots: [1, 4] }),
    eye = { x: 0, y: 1000, z: 0, planes: [], dot: 1e-6, fine: 1 }, all = [...tiles.all.values()]; // prettier-ignore
  tiles.give('0/0/0', new ArrayBuffer(1));
  const come = key => tiles.worker.onmessage({ data: { key } });
  come('0/0/0');
  all[0].state = 2;
  tiles.choose(eye, 1000);
  assert.ok(all.slice(1).every(t => t.state === 1), 'all four lie in one file');
  assert.equal(tiles.busy, 1);
  for (const t of all.slice(1)) come(t.key);
  assert.equal(tiles.busy, 0);
  all[0].state = 0; // let go, and asked for again
  tiles.choose(eye, 2000);
  assert.equal(tiles.busy, 1);
  come('0/0/0');
  assert.equal(tiles.busy, 0);
});
