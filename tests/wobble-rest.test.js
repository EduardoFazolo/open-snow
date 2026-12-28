import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
// What the snow of src/wobble/ does not do when nobody can see it. The graphics chip is played by a book that writes down what it is asked for.
for (const k of ['GPUTextureUsage', 'GPUBufferUsage']) globalThis[k] ??= new Proxy({}, { get: () => 1 });
for (const k of ['GPUBuffer', 'GPUTexture']) globalThis[k] ??= class { constructor(o) { Object.assign(this, { width: o.size?.[0], height: o.size?.[1], ...o }); } createView() { return this; } destroy() {} };
const { Field } = await import('../src/wobble/field.js'), { Rects } = await import('../src/wobble/job.js');
const chip = () => {
  const done = [], pipe = o => ({ label: o.label, getBindGroupLayout: () => 0 });
  const pass = { setPipeline(p) { this.now = p.label; }, setBindGroup() {}, dispatchWorkgroups() { done.push(this.now); }, draw(n, k) { done.push(this.now + ' ' + k); }, end() {} };
  const device = { createBuffer: o => new GPUBuffer(o), createTexture: o => new GPUTexture(o), createSampler: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}), createComputePipeline: pipe, createRenderPipeline: pipe, queue: { writeBuffer() {}, writeTexture() {}, submit() {} },
    createCommandEncoder: () => ({ beginComputePass: () => pass, beginRenderPass: o => (done.push('pass ' + o.label), pass), finish() {} }) };
  return { done, pass, device };
};

test('sliding snow rests while time stands still, and afterwards slides exactly as long as if nobody had stopped it', () => {
  const ride = stops => {
    const { done, pass, device } = chip(), rects = new Rects(device), renderer = { compute() {}, backend: { device, createStorageAttribute() {}, get: () => ({ buffer: new GPUBuffer({}) }) } };
    const f = new Field(renderer, rects, null, { size: 16, n: 512, m: 256, every: 2, move: 8, fine: true }), sun = [0.6, 0.8, 0], work = [];
    Object.assign(f, { corner: { value: new THREE.Vector2() }, wide: { value: 0 } }); // the mountain under it plays no part
    const step = (dt, pushes = []) => { done.length = 0; f.step(pass, 0, 0, pushes, sun, dt); rects.send(); return done.map(s => s.replace('wobble ', '')); };
    step(1 / 60);
    const press = i => [{ kind: 2, a: [i * 0.1, 2400, 0], b: [i * 0.1 + 0.1, 2400, 0], radius: 0.2 }];
    for (let i = 0; i < 5; i++) work.push(step(1 / 60, press(i)));
    for (let k = 0; k < stops; k++) assert.deepEqual(step(0), [], 'the chip has nothing to do');
    for (let i = 0; i < 40; i++) work.push(step(1 / 60));
    assert.deepEqual(work.at(-1), []); // and then it lies still
    return work;
  };
  const one = ride(0);
  assert.ok(one.filter(w => w.includes('slumping')).length > 15);
  assert.deepEqual(ride(300), one);
});

test('the wall beside a stop slides too, however large the bank before the board: else it is a staircase of single cells', () => {
  const { done, pass, device } = chip(), rects = new Rects(device), renderer = { compute() {}, backend: { device, createStorageAttribute() {}, get: () => ({ buffer: new GPUBuffer({}) }) } };
  const f = new Field(renderer, rects, null, { size: 16, n: 2048, m: 1024, every: 8, move: 32, fine: true });
  Object.assign(f, { corner: { value: new THREE.Vector2() }, wide: { value: 0 } });
  const lies = { aT: [1, 0, 0], aS: [0, 0, 1], bT: [1, 0, 0], bS: [0, 0, 1] };
  for (let i = 0; i < 10; i++) {
    done.length = 0; const way = { a: [0, 2400, i * 0.1], b: [0, 2400, i * 0.1 + 0.1], ...lies };
    f.step(pass, 0, 0, [{ kind: 6, ...way, much: 0.45, was: 0.45, radius: 1 }, { kind: 1, ...way }], [0.6, 0.8, 0], 1 / 60); rects.send();
    assert.ok(done.includes('pressing') || done.includes('wobble pressing'));
    assert.ok(done.some(s => s.endsWith('slumping')), 'picture ' + i);
  }
});
