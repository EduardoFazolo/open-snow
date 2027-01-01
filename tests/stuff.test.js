// What everything built is made of (src/resort/stuff.js): the colours of its parts say the right material, and every layer is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { BOARD, LAYER, STUFF, named } from '../src/resort/stuff.js';
import { block } from '../src/resort/details.js';

/** The colours a file gives its parts by name. */
const colours = file => Object.fromEntries([...readFileSync(`src/resort/${file}.js`, 'utf8').matchAll(/(\w+) = \[([\d.]+), ([\d.]+), ([\d.]+)\]/g)].map(m => [m[1], m.slice(2).map(Number)]));

test('the colour of a part says what it is made of', () => {
  const want = {
    details: { timber: 'timber', dark: 'timber', snow: 'snow', zinc: 'zinc' },
    lifts: { iron: 'paint', metal: 'zinc', rubber: 'rubber', pad: 'rubber', red: 'paint', snow: 'snow', pale: 'zinc', galv: 'zinc', green: 'paint' },
    props: { snow: 'snow', black: 'rubber', steel: 'zinc', orange: 'paint', blue: 'paint', teal: 'paint', wood: 'timber' },
    street: { snow: 'snow', steel: 'paint', wood: 'timber' },
    greatroof: { steel: 'zinc', white: 'snow', wood: 'timber' },
  };
  for (const [file, parts] of Object.entries(want)) {
    const have = colours(file);
    for (const [part, stuff] of Object.entries(parts)) assert.equal(named(have[part]), stuff, `${part} in ${file}.js`);
  }
});

test('every surface has its two pictures, in the order the shader counts them, and all of them stay small', () => {
  let size = 0;
  Object.keys(STUFF).forEach((name, i) => {
    assert.equal(LAYER[name], i);
    for (const tail of ['', '_hue']) {
      const file = `public/resort/stuff/${name}${tail}.webp`;
      assert.ok(existsSync(file), file);
      size += statSync(file).size;
    }
  });
  assert.ok(size < 3.5e6, `${size} bytes`);
  const order = /^ORDER = \[(.*)\]/m.exec(readFileSync('tools/resort/stuff.py', 'utf8'))[1].replace(/[' ]/g, '').split(',');
  assert.deepEqual(order, Object.keys(STUFF));
});

test('a box says how its wood is laid and how low each corner is', () => {
  const sort = (...size) => {
    const { normal } = block(...size, 3, 5, 7, [0.2, 0.1, 0.05]).attributes;
    return Array.from({ length: normal.count }, (_, i) => Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)));
  };
  for (const [size, what] of [[[2, 0.1, 0.1], 1], [[0.1, 2, 0.1], 2], [[1, 0.9, 0.05], 3], [[0.9, 2, 0.05], 4], [[1.9, 0.24, 0.03], 3], [[0.2, 2, 0.2], 2]]) {
    const all = sort(...size);
    assert.ok(Math.abs(Math.min(...all) - what) < 1e-4, `${size}: ${Math.min(...all)}`);
    assert.ok(Math.abs(Math.max(...all) - what - 0.4) < 1e-4, `${size}: ${Math.max(...all)}`);
  }
  assert.ok(Math.abs((STUFF.boards.size / BOARD) % 1) < 1e-9 || Math.abs(((STUFF.boards.size / BOARD) % 1) - 1) < 1e-9); // whole boards in a tile
});
