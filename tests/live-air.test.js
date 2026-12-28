import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';

// The air of the thrown snow (src/wobble/powder.js) on a chip that only writes down what it is asked to do.
class Buffer { constructor(o) { Object.assign(this, o); } }
class Texture { constructor(o) { Object.assign(this, o); } createView() { return this; } }
Object.assign(globalThis, { GPUBuffer: Buffer, GPUTexture: Texture, GPUTextureUsage: { TEXTURE_BINDING: 4, STORAGE_BINDING: 8 }, GPUBufferUsage: { COPY_DST: 8, STORAGE: 128, UNIFORM: 64, INDIRECT: 256 } });
const { Powder } = await import('../src/wobble/powder.js'), W = await import('../src/wobble/powder.wgsl.js');
const chip = () => {
  const did = [], pipe = o => ({ label: o.label, getBindGroupLayout: () => ({}) });
  let now;
  const pass = { setPipeline: p => (now = p.label), setBindGroup() {}, dispatchWorkgroups: (...n) => did.push([now, 'all', ...n]), dispatchWorkgroupsIndirect: b => did.push([now, 'listed', b]), end() {} };
  const encoder = { beginComputePass: () => pass, finish() {}, clearBuffer: (b, at, n) => did.push(['clear', b, at, n]) };
  return { did, encoder, device: { queue: { writeBuffer() {}, submit() {} }, createBuffer: o => new Buffer(o), createTexture: o => new Texture(o), createSampler: () => ({}), createShaderModule: () => ({}), createComputePipeline: pipe, createRenderPipeline: pipe, createBindGroup: () => ({}), createCommandEncoder: () => encoder } };
};
const maps = Object.fromEntries(['nearH', 'wideH', 'nearL', 'wideL', 'skies', 'crystals'].map(k => [k, new Texture({})]));
const V = (x, y, z) => new THREE.Vector3(x, y, z), o = (at, vel = V(0, 0, 0)) => ({ dt: 1 / 60, at, vel, ground: at.y, lean: [0.2, -0.1], sun: [0, 1, 0], sunC: [1, 1, 1], skyC: [1, 1, 1], scale: 1, near: new THREE.Vector2(), wide: new THREE.Vector2(), height: () => 0 });
const row = (p, i) => [...p.f.slice((W.HEAD + W.MOST * 3 + i) * 4, (W.HEAD + W.MOST * 3 + i) * 4 + 3)];

test('the air works from its list, light and shade over the whole box', () => {
  const c = chip(), p = new Powder(c.device, maps), at = V(5, 2400, 5);
  c.did.length = 0; p.push(at, at, 0.4, V(1, 1, 0), 1, 0.5); p.step(c.encoder, o(at));
  const listed = c.did.filter(d => d[1] === 'listed'), all = c.did.filter(d => d[1] === 'all').map(d => d[0].replace('powder ', ''));
  assert.equal(listed.length, 18); // eight times the pressure, ten other steps
  assert.ok(listed.every(d => d[2] === p.live.groups));
  assert.deepEqual(all, ['awake', 'asked', 'lighting', 'cast']);
  assert.deepEqual(c.did[0].slice(1), [p.live.list, 0, 4]); // counted from nothing in every picture
  for (const [name] of listed) assert.ok(W[name.replace('powder ', '')].includes(`min(list[0], ${W.ALL}u)`), name); // no step goes past the box, whatever the count says
  assert.ok(W.asked.includes(`min(list[0], ${W.ALL}u)`));
});

test('air that nothing stirs follows the breeze by the rule of the solver, and starts anew', () => {
  const c = chip(), p = new Powder(c.device, maps), at = V(5, 2400, 5), go = (q, vel) => { p.push(q, q, 0.4, V(1, 1, 0), 1, 0.5); p.step(c.encoder, o(q, vel)); };
  p.gust = 2;
  for (let i = 0; i < 900; i++) go(at);
  const pull = 1 - Math.exp(-(0.4 + 0.25 * 2) / 60), brake = Math.exp(-W.DRAG / 60), b = 0.93 * 2 * 0.8, rest = (b * pull * brake) / (1 - (1 - pull) * brake);
  assert.ok(Math.abs(row(p, 0)[0] - rest) < 1e-3, `${row(p, 0)[0]} ${rest}`);
  for (let i = 0; i < 60; i++) { const q = V(5 + i * 0.5, 2400, 5); go(q, V(30, 0, 0)); } // at speed he always rides into new air
  assert.ok(row(p, 0)[0] > rest * 1.1 && row(p, 0)[0] < b);
  for (const i of [0, 1, 2]) assert.ok(row(p, i).every(Number.isFinite));
  assert.ok(row(p, 1).every(v => Math.abs(v) < 0.75 * b * 1.1)); // never further than one turn of the noise
  p.quiet = 99; p.step(c.encoder, o(at)); go(at);
  assert.ok(Math.abs(row(p, 0)[0] - b * brake) < 1e-3);
});
