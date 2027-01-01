// What everything built is made of (src/resort/stuff.js): the colours of its parts say the right material, and every layer is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { LAYER, STUFF, named } from '../src/resort/stuff.js';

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
