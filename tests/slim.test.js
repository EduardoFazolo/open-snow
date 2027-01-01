import test from 'node:test';
import assert from 'node:assert/strict';
import { four } from '../src/slim.wgsl.js';
import { Slim } from '../src/slim.js';

const list = name => new RegExp(`${name} = array<u32, 64>\\(([^)]*)\\)`).exec(four)[1].split(',').map(v => parseInt(v));

test('the ways to part a block are those of the format', () => {
  const parts = list('PARTS'), short = list('SHORT');
  assert.equal(parts.length, 64);
  assert.equal(new Set(parts).size, 64);
  for (let i = 0; i < 64; i++) {
    assert.equal(parts[i] & 1, 0, `${i}: the first dot always belongs to the first part`);
    assert.ok((parts[i] >> short[i]) & 1, `${i}: the shorter step belongs to the second part`);
  }
});

/** A chip that only notes what becomes of its pictures. */
const chip = (...features) => {
  const gone = [], nothing = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : k === 'getMappedRange' ? () => new ArrayBuffer(16) : nothing), apply: () => nothing }),
    device = { features: new Set(features), queue: { submit() {} }, createShaderModule: () => ({}), createComputePipelineAsync: async () => nothing, createBuffer: () => nothing, createBindGroup: () => nothing, createCommandEncoder: () => nothing,
      createTexture: d => ({ ...d, packed: true }) },
    data = new Map();
  return { gone, data, backend: { device, get: m => data.get(m) }, initTexture() {} };
};
const picture = (r, o = {}) => {
  const map = { version: 1 }, t = { width: 1024, height: 1024, depthOrArrayLayers: 1, mipLevelCount: 11, format: 'rgba8unorm', dimension: '2d', sampleCount: 1, createView() {}, destroy: () => r.gone.push(t), ...o };
  r.data.set(map, { texture: t, 'view-1024-1024': 1 });
  return map;
};
globalThis.GPUTextureUsage ??= {};
globalThis.GPUBufferUsage ??= {};

test('a picture is packed once, and its old copy goes', async () => {
  const r = chip('texture-compression-bc'), s = new Slim(), map = s.take(picture(r)), other = picture(r);
  s.begin(r);
  assert.equal(s.pack(map), false, 'not before the programs are there');
  await s.ready;
  assert.equal(s.pack(s.take(map)), true);
  assert.equal(r.data.get(map).texture.format, 'bc7-rgba-unorm');
  assert.equal(r.data.get(map)['view-1024-1024'], undefined);
  assert.equal(r.gone.length, 1);
  assert.equal(s.pack(map), false);
  assert.equal(s.pack(other), false, 'nobody said it may be packed');
});

test('what cannot be packed stays as it is', async () => {
  for (const [features, o, on] of [[[], {}, true], [['texture-compression-bc'], {}, false], [['texture-compression-bc'], { width: 1022 }, true], [['texture-compression-bc'], { width: 256, height: 256 }, true], [['texture-compression-bc'], { format: 'rgba16float' }, true]]) {
    const r = chip(...features), s = new Slim(), map = s.take(picture(r, o));
    s.begin(r, on);
    await s.all();
    assert.equal(s.pack(s.take(map)), false);
    assert.equal(r.gone.length, 0);
  }
});
