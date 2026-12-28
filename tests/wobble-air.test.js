import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
// What the snow of src/wobble/ does not do when nobody can see it. The graphics chip is played by a book that writes down what it is asked for.
for (const k of ['GPUTextureUsage', 'GPUBufferUsage']) globalThis[k] ??= new Proxy({}, { get: () => 1 });
for (const k of ['GPUBuffer', 'GPUTexture']) globalThis[k] ??= class { constructor(o) { Object.assign(this, { width: o.size?.[0], height: o.size?.[1], ...o }); } createView() { return this; } destroy() {} };
const { WobbleSnow } = await import('../src/wobble/game.js'), { Flakes } = await import('../src/wobble/flakes.js');
const chip = () => {
  const done = [], pipe = o => ({ label: o.label, getBindGroupLayout: () => 0 });
  const pass = { setPipeline(p) { this.now = p.label; }, setBindGroup() {}, dispatchWorkgroups() { done.push(this.now); }, draw(n, k) { done.push(this.now + ' ' + k); }, end() {} };
  const device = { createBuffer: o => new GPUBuffer(o), createTexture: o => new GPUTexture(o), createSampler: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}), createComputePipeline: pipe, createRenderPipeline: pipe, queue: { writeBuffer() {}, writeTexture() {}, submit() {} },
    createCommandEncoder: () => ({ beginComputePass: () => pass, beginRenderPass: o => (done.push('pass ' + o.label), pass), finish() {} }) };
  return { done, pass, device };
};

test('from high up no empty picture of the air is drawn, and it is back as soon as something flies there', () => {
  const { done, device } = chip(), wind = { gust: 0, flakes: 0.02, snowing: 0, carried: 0, fell: 0 }, flakes = new Flakes(device, {}, wind), cam = new THREE.PerspectiveCamera(71, 1.7, 0.1, 9e4), texture = new GPUTexture({ size: [64, 32], format: 'depth32float' });
  const at = new THREE.Vector3(0, 2000, 0), ring = new THREE.Vector2(), snow = { o: { dt: 1 / 60, time: 0, at, ground: 2000, near: ring, wide: ring, sun: [0, 1, 0], sunC: [1, 1, 1], skyC: [1, 1, 1], snowing: 0, scale: 1 }, layers: [flakes], cam, device, none: texture, share: 1, shutter: { value: 0.2 }, aa: {}, picture: {},
    renderer: { backend: { get: () => ({ texture }) }, getDrawingBufferSize: v => v.set(64, 32) }, view: { renderTarget: { depthTexture: {}, textures: [{}] } } };
  const look = up => { cam.position.set(0, 2000 + up, 0); cam.updateMatrixWorld(); done.length = 0; WobbleSnow.prototype.air.call(snow); return [...done]; };
  assert.deepEqual(look(2), ['wobble flakes', 'pass air drawn', 'wobble flakes drawn 600']);
  const shown = snow.picture.value;
  assert.deepEqual(look(300), []);
  assert.notEqual(snow.picture.value, shown); // nothing old stays over the picture
  assert.deepEqual(look(2), ['wobble flakes', 'pass air drawn', 'wobble flakes drawn 600']);
});

test('from the last sun into the night the camera only ever draws the snow darker, and by day it keeps out of it', async () => {
  const { dusk } = await import('../src/wobble/lights.js');
  for (const el of [60, 20, 5, -8.4, -30]) assert.equal(dusk(el)[1], 0, `${el}`);
  for (let el = 5; el > -8.4; el -= 0.1) assert.ok(dusk(el - 0.1)[0] <= dusk(el)[0], el.toFixed(1));
});
