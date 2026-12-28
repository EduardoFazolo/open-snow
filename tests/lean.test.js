import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { REVISION } from 'three';
import { leanBindings, leanNumbers } from '../src/lean.js';

test('src/lean.js was read against this version of three.js', () => assert.equal(REVISION, '188', 'look at every part of src/lean.js again, then change the number there and here'));

test('nobody shifts, turns or repeats a map by its matrix: no program asks for it any more', () => {
  for (const f of readdirSync('src', { recursive: true }).filter(f => f.endsWith('.js')))
    for (const [n, line] of readFileSync('src/' + f, 'utf8').split('\n').entries())
      assert.ok(!/(?<!this)\.(repeat|offset)\.(set|copy|x|y)\b\s*[(=]|\.matrixAutoUpdate = false.*[tT]exture|updateMatrix = true/.test(line), `src/${f}:${n + 1} ${line.trim().slice(0, 120)}`);
});

const group = () => ({ updateType: 'object', version: 1 }),
  map = (g, texture) => ({ groupNode: g, isSampler: true, isSampledTexture: true, texture, textureNode: { value: texture }, version: texture.version }),
  setup = () => {
    const long = [], sent = [];
    const b = {
      backend: { updateBinding: q => sent.push(q) },
      attributes: { get: a => ({ generation: a.generation ?? 1 }) },
      textures: { needsMipmaps: t => !!t.small },
      data: new Map(),
      get(t) { return this.data.get(t) ?? (this.data.set(t, {}), this.data.get(t)); },
      _update: q => { long.push(q); for (const k of q.bindings) if (k.texture) (k.texture = k.textureNode.value), (k.version = k.texture.version); },
    };
    leanBindings(b);
    return { b, long, sent };
  };

test('a thing goes the long way only when one of its maps or lists has changed', () => {
  const { b, long, sent } = setup(), g = group(), t = { version: 3 }, m = map(g, t), list = { groupNode: g, isStorageBuffer: true, attribute: { version: 1 } };
  let fresh = false;
  const numbers = { groupNode: g, isUniformBuffer: true, update: () => fresh, updateRanges: [1], clearUpdateRanges() { this.updateRanges.length = 0; } }, q = { bindings: [m, list, numbers] };
  b._update(q); assert.equal(long.length, 1, 'the first time');
  b._update(q); assert.equal(long.length, 1); assert.equal(sent.length, 0); assert.equal(numbers.updateRanges.length, 0);
  fresh = true; b._update(q); assert.deepEqual([long.length, sent.length], [1, 1], 'new numbers are sent, nothing else');
  t.version++; b._update(q); assert.equal(long.length, 2, 'a map was filled again');
  m.textureNode.value = { version: 4 }; b._update(q); assert.equal(long.length, 3, 'another map');
  list.attribute.version++; b._update(q); assert.equal(long.length, 4, 'a list was written');
  list.attribute = { version: 2 }; b._update(q); assert.equal(long.length, 5, 'another list');
  list.attribute.generation = 2; b._update(q); assert.equal(long.length, 6, 'the list was made anew on the chip');
  b._update(q); assert.equal(long.length, 6);
});

test('a map the chip has just written gets its smaller copies', () => {
  const { b, long } = setup(), g = group(), t = { version: 0, isStorageTexture: true, mipmapsAutoUpdate: true, small: true }, q = { bindings: [map(g, t)] };
  b._update(q); assert.equal(long.length, 0);
  b.get(t).needsMipmap = true; b._update(q); assert.equal(long.length, 1);
  t.small = false; b._update(q); assert.equal(long.length, 1, 'it has none');
  q.bindings[0].store = true; b._update(q); assert.equal(long.length, 2, 'whoever writes it says so');
});

test('what a whole step shares is looked at once in it', () => {
  const { b, long } = setup(), g = { updateType: 'render', version: 1 }, q = { bindings: [{ groupNode: g, isUniformBuffer: true }] };
  b._update(q); b._update(q); assert.equal(long.length, 1);
  g.version++; b._update(q); assert.equal(long.length, 2);
});

test('numbers are set once a step, once a picture, or for every thing', () => {
  const seen = { render: 0, frame: 0, object: 0 }, f = { renderId: 1, frameId: 1, updateNode() { assert.fail('the long way'); } };
  leanNumbers(f);
  const nodes = Object.keys(seen).map(k => ({ getUpdateType: () => k, updateReference() { return this; }, update: () => void seen[k]++ })), all = () => nodes.forEach(n => f.updateNode(n));
  all(); all(); f.renderId++; all(); f.renderId++; f.frameId++; all();
  assert.deepEqual(seen, { render: 3, frame: 2, object: 4 });
});
