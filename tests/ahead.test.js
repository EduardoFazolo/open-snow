// Programs made side by side before their owner is (src/ahead.js): nothing may be missed, nothing made twice, and a broken or silent chip must not stop the start.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.self ??= globalThis;
for (const k of ['GPUBuffer', 'GPUTexture']) globalThis[k] ??= class {};
for (const k of ['GPUTextureUsage', 'GPUBufferUsage']) globalThis[k] ??= new Proxy({}, { get: () => 1 });
const { ahead } = await import('../src/ahead.js');

class Device {
  asked = [];
  atOnce = [];
  modules = 0;
  constructor(answer = d => Promise.resolve({ d })) { this.answer = answer; }
  createShaderModule(d) { this.modules++; return { code: d.code }; }
  createComputePipelineAsync(d) { this.asked.push(d.label); return this.answer(d); }
  createRenderPipelineAsync(d) { this.asked.push(d.label); return this.answer(d); }
  createComputePipeline(d) { this.atOnce.push(d.label); return { d }; }
  createRenderPipeline(d) { this.atOnce.push(d.label); return { d }; }
  createBuffer() { return {}; }
}
const compute = (device, label, code = label) => device.createComputePipeline({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code }), entryPoint: 'main' } });
class Thing {
  constructor({ backend: { device } }) {
    this.room = device.createBuffer({ size: 4 });
    this.one = compute(device, 'one'); this.two = compute(device, 'two'); this.again = compute(device, 'one');
    this.group = device.createBindGroup?.({ layout: this.one.getBindGroupLayout?.(0) });
    this.drawn = device.createRenderPipeline({ label: 'drawn', vertex: { module: device.createShaderModule({ code: 'v' }) } });
  }
}
const renderer = device => ({ backend: { device } });

test('every program is asked for once, side by side, and handed over', async () => {
  const d = new Device(), t = await ahead(renderer(d), Thing);
  assert.deepEqual(d.asked, ['one', 'two', 'drawn']);
  assert.deepEqual(d.atOnce, []);
  assert.equal(d.modules, 3);
  assert.equal(t.one.d.label, 'one'); assert.equal(t.two.d.label, 'two'); assert.equal(t.drawn.d.label, 'drawn');
  assert.ok(!Object.keys(d).some(k => k.startsWith('create')), 'the chip is itself again');
});
test('a broken program is made as before, the others stay ready', async () => {
  const d = new Device(d => (d.label === 'two' ? Promise.reject(Error('broken')) : Promise.resolve({ d })));
  await ahead(renderer(d), Thing);
  assert.deepEqual(d.atOnce, ['two']);
});
test('a chip that never answers holds the start up only for a while', async () => {
  const d = new Device(d => (d.label === 'one' ? Promise.resolve({ d }) : new Promise(() => {})));
  await ahead(renderer(d), Thing, 30);
  assert.deepEqual(d.atOnce, ['two', 'drawn']);
});
test('a constructor that cannot be run for show still runs for good, and its own faults come out', async t => {
  t.mock.method(console, 'warn', () => {});
  let times = 0;
  const d = new Device();
  class Shy { constructor({ backend }) { if (!times++) throw Error('no'); this.p = compute(backend.device, 'one'); } }
  assert.ok((await ahead(renderer(d), Shy)).p);
  assert.deepEqual(d.atOnce, ['one']);
  class Bad { constructor() { throw Error('really'); } }
  await assert.rejects(ahead(renderer(d), Bad), /really/);
  assert.ok(!Object.keys(d).some(k => k.startsWith('create')));
});
test('the snow itself: its constructor runs for show to the end, and asks for all its programs', async t => {
  const said = t.mock.method(console, 'warn', () => {}), d = new Device(), { WobbleSnow } = await import('../src/wobble/game.js');
  await ahead(renderer(d), WobbleSnow).catch(() => {}); // for good it needs a real chip
  assert.equal(said.mock.callCount(), 0);
  for (const l of ['crystals', 'clods', 'wobble sky', 'wobble pressing', 'powder drawHandfuls', 'powder drawGrains', 'powder drawClots', 'wobble veils', 'wobble flakes', 'stars paint', 'glints paint', 'sun peek']) assert.ok(d.asked.includes(l), l);
  assert.ok(d.asked.length >= 55, String(d.asked.length));
});
