// What the ground is asked about pavements and trodden paths, as the game itself sets it: `ground.trod` once gave back a piece of shader, because a helper of the same name in TerrainView hid the function it meant.
// Every start took four seconds longer and no walker found a path; the tests asked the function directly and saw nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { TerrainView } from '../src/terrain-view.js';
import { Sky } from '../src/sky.js';
import { under, pack, heaps, inside, trodden, walks } from '../src/snow/ways.js';
import { roads, onto } from '../src/people/street.js';
import { points, read as lampfile } from '../src/resort/lampfile.js';
import { dice, read } from './street.town.js';

const real = existsSync('data/baked/roads_4m.rg8') && existsSync('data/baked/terrain.json');
test('the ground says in numbers how deep a place lies in a pavement or a trodden path', () => {
  const meta = { width: 1024, height: 1024, step: 2, west: -1000, north: -1000 }, none = n => new Uint8Array(n);
  // A bare road, to the south of it the path behind the bank, to the north a pavement.
  const map = under(new ArrayBuffer((meta.width * meta.height) / 2), pack([[-250, 300, 200, 300, 2, 7.5, 1], [-250, 308, 200, 308, 0, 2, 0], [-250, 292, 200, 292, 0, 2.5, 1]], meta), meta);
  const ground = { low: { data: new Float32Array(16), w: 4, h: 4 }, jumps: [], tiles: none(16), tw: 2, th: 4, control: none(16), fold() {} };
  new TerrainView(new THREE.PerspectiveCamera(), meta, ground, { far: new Uint16Array(16), peak: new Uint16Array(16), cover: none(16), rock10: none(16), stone: none(16), crags: none(16), cragIdx: none(16) }, new Sky().at(10), { wobble: { look: { maps: {} } } }, new THREE.Texture(), map, none(16));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.06, `${a} for ${b}`);
  near(ground.trod(0, 308), 1), near(ground.trod(0, 310), -1), near(ground.paved(0, 292), 1.25);
  assert.equal(ground.trod(0, 300), -1 * Math.max(1, -inside(map, meta, 0, 300).path)); // on the road itself: no path
  assert.equal(ground.trod(500, 900), -99), assert.equal(ground.paved(500, 900), -99), assert.equal(ground.trod(-1e5, 0), -99), assert.equal(ground.paved(-1e5, 0), -99);
});
test('asked quickly the ways lie where they lie asked slowly, to the last digit, and thousands of their points on trodden paths', { skip: !real }, () => {
  const meta = JSON.parse(readFileSync('data/baked/terrain.json')), map = under(read('data/baked/lanes_8m.f32'), new Uint8Array(read('mountains/les-2-alpes/town/ways.bin')), meta), quick = walks(map, meta), rnd = dice(4), stone = (x, z) => inside(map, meta, x, z).stone;
  const { lines } = roads({ data: new Uint8Array(read('data/baked/roads_4m.rg8')), w: 4500, h: 4000, west: meta.west, north: meta.north }, points(lampfile(read('mountains/les-2-alpes/town/lamps.bin')))), copy = () => lines.map(l => ({ ...l, x: l.x.slice(), z: l.z.slice() }));
  let wrong = 0, found = 0;
  for (let i = 0; i < 1e5; i++) {
    const l = lines[i % lines.length], j = (i * 7919) % l.n, x = l.x[j] + 40 * (rnd() - 0.5), z = l.z[j] + 40 * (rnd() - 0.5), t = trodden(map, meta, x, z);
    if (!Object.is(quick.paved(x, z), stone(x, z)) || !Object.is(quick.trod(x, z), t)) wrong++;
    if (t > 0) found++;
  }
  assert.equal(wrong, 0), assert.ok(found > 1000, `${found}`);
  const a = copy(), b = copy(); let on = 0;
  onto(a, stone, (x, z) => trodden(map, meta, x, z)), onto(b, quick.paved, quick.trod);
  a.forEach((l, i) => { assert.deepEqual(b[i].x, l.x), assert.deepEqual(b[i].z, l.z), assert.deepEqual(b[i].firm, l.firm); for (const k of l.firm ?? []) on += k === 2; });
  assert.ok(on > 8000, `${on}`);
});
test('the plough leaves its heaps beside a street, never on it, on a path or out in deep snow', () => {
  const meta = { width: 1024, height: 1024, step: 2, west: -1000, north: -1000 };
  // A pressed street 4 m wide; far to the south a footpath, to the north a bare road.
  const map = under(new ArrayBuffer((meta.width * meta.height) / 2), pack([[-250, 300, 200, 300, 1, 4, 0], [-250, 340, 200, 340, 0, 2, 0], [-250, 260, 200, 260, 2, 7.5, 1], [0, 300, 0, 330, 0, 2, 0]], meta), meta), at = (x, z) => heaps(map, meta, x, z);
  assert.ok(at(-100, 303) && at(-100, 297), 'on both sides of the street');
  assert.ok(!at(-100, 300), 'in the middle of it');
  assert.ok(!at(-100, 308), 'six metres from it');
  assert.ok(!at(-100, 340) && !at(-100, 342), 'on and beside the footpath');
  assert.ok(!at(0, 303), 'where a footpath comes in');
  assert.ok(!at(-100, 265), 'beside the bare road, which has banks');
  assert.ok(!at(-100, 380), 'in deep snow');
});
