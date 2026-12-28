// Pictures only the graphics chip reads are let go once it has them (letGo in src/graphics.js), checked with three.js's own bookkeeping of textures and a chip that writes down what it is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Texture } from 'three/webgpu';
import Textures from '../node_modules/three/src/renderers/common/Textures.js';
import { letGo } from '../src/graphics.js';

const chip = () => {
  const told = [], data = new WeakMap(), note = (what, o) => told.push([what, o?.image?.width, o?.image?.closed, o?.levels]);
  const backend = { get: o => data.get(o) ?? (data.set(o, {}), data.get(o)), createDefaultTexture: () => note('empty'), createTexture: (t, o) => note('make', o), updateTexture: (t, o) => note('send', o), generateMipmaps: () => note('halve') };
  return { told, all: new Textures({ info: undefined }, backend, { createTexture() {}, updateTexture() {} }) };
};
const picture = () => ({ width: 64, height: 32, closed: false, close() { Object.assign(this, { closed: true, width: 0, height: 0 }); } });

test('the picture goes when the chip has it, not before, and its size stays', () => {
  const { told, all } = chip(), map = letGo(new Texture()), image = picture();
  all.updateTexture(map); // asked for before the picture is here
  assert.deepEqual(told.splice(0), [['empty', undefined, undefined, undefined]]);
  Object.assign(map, { image, needsUpdate: true });
  assert.equal(image.closed, false);
  all.updateTexture(map);
  assert.deepEqual(told.splice(0), [['make', 64, false, 7], ['send', 64, false, 7], ['halve', undefined, undefined, undefined]]);
  assert.equal(image.closed, true);
  assert.deepEqual([map.image.width, map.image.height], [64, 32]);
});

test('asked to send it again, nothing empty is sent; a new picture is', () => {
  const { told, all } = chip(), map = letGo(new Texture(picture())), warn = console.warn;
  map.needsUpdate = true;
  all.updateTexture(map);
  told.length = 0;
  let said = 0;
  console.warn = () => said++;
  try {
    map.needsUpdate = true;
    all.updateTexture(map);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual([told.length, said], [0, 1]);
  const image = picture();
  Object.assign(map, { image, needsUpdate: true });
  all.updateTexture(map);
  assert.deepEqual(told.map(t => t[0]), ['send', 'halve']);
  assert.equal(image.closed, true);
});
