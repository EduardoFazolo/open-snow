// The programs of the last start (src/programs.js, src/kept.js): handed over only for exactly the same words, and never in the way of a start.
import test from 'node:test';
import assert from 'node:assert/strict';
import { early } from '../src/programs.js';
import { begin, done } from '../src/kept.js';

const thing = kind => Object.assign(new (class {})(), { get [Symbol.toStringTag]() { return kind; } });
class Chip {
  asked = [];
  constructor(bad = () => false) { this.bad = bad; }
  createShaderModule({ code }) { return Object.assign(thing('GPUShaderModule'), { words: code }); }
  createBindGroupLayout(d) { return Object.assign(thing('GPUBindGroupLayout'), { d }); }
  createPipelineLayout(d) { return Object.assign(thing('GPUPipelineLayout'), { d }); }
  async #make(d) { this.asked.push(d.compute.module.words); if (this.bad(d)) throw Error('broken'); return { d, words: d.compute.module.words }; }
  createComputePipelineAsync(d) { return this.#make(d); }
  createRenderPipelineAsync(d) { return this.#make(d); }
  createComputePipeline(d) { this.asked.push('at once ' + d.compute.module.words); return { d }; }
  createRenderPipeline(d) { return this.createComputePipeline(d); }
}
const ask = (chip, code, how = 'Async', count = 1) => {
  const group = chip.createBindGroupLayout({ label: String(Math.random()), entries: [{ binding: 0, visibility: 4, buffer: {} }] });
  return chip['createComputePipeline' + how]({ label: String(Math.random()), layout: chip.createPipelineLayout({ bindGroupLayouts: [group] }), compute: { module: chip.createShaderModule({ code }), entryPoint: 'main', constants: { count } } });
};
/** One start that asks for these; what it leaves behind. */
const start = async (codes, last, chip = new Chip()) => {
  const e = early(chip, last), got = [];
  e.rest();
  for (const c of codes) got.push(await ask(chip, c));
  return { chip, got, keep: JSON.parse(JSON.stringify(e.end())) };
};

test('the second start has them ready, each made once, and nothing new to keep', async () => {
  const a = await start(['one', 'two']), b = await start(['one', 'two'], a.keep);
  assert.deepEqual(b.chip.asked.sort(), ['one', 'two']);
  assert.deepEqual(b.got.map(p => p.words), ['one', 'two']);
  assert.equal(b.got[0].d.compute.constants.count, 1);
  assert.equal(b.keep, null);
  assert.equal(Object.getPrototypeOf(b.chip), Chip.prototype, 'the chip is itself again');
});
test('one letter or one number changed: made anew, and the old one is forgotten', async () => {
  const a = await start(['one', 'two']), b = await start(['one', 'two!'], a.keep);
  assert.deepEqual(b.got.map(p => p.words), ['one', 'two!']);
  assert.deepEqual(b.keep.codes, ['one', 'two!']);
  const chip = new Chip(), e = early(chip, a.keep);
  assert.equal((await ask(chip, 'one', 'Async', 2)).d.compute.constants.count, 2);
  e.end();
});
test('what is asked for at once is handed over when it is ready, else made', async () => {
  const a = await start(['one']), chip = new Chip(), e = early(chip, a.keep);
  await new Promise(r => setTimeout(r, 5));
  assert.equal(ask(chip, 'one', '').words, 'one');
  ask(chip, 'new', '');
  assert.deepEqual(chip.asked, ['one', 'at once new']);
  e.end();
});
test('one that breaks ahead is asked for again, and its owner hears why', async () => {
  const a = await start(['one']);
  let n = 0;
  const b = await start(['one'], a.keep, new Chip(() => n++ === 0));
  assert.equal(b.got[0].words, 'one');
  await assert.rejects(start(['one'], a.keep, new Chip(() => true)), /broken/);
});
test('a layout nobody has seen is left alone', async () => {
  const chip = new Chip(), e = early(chip);
  await chip.createComputePipelineAsync({ layout: thing('GPUPipelineLayout'), compute: { module: chip.createShaderModule({ code: 'x' }) } });
  assert.deepEqual(e.end().programs, []);
});
test('others may put their own in front and take it away with delete', async () => {
  const chip = new Chip(), e = early(chip), make = chip.createComputePipelineAsync;
  chip.createComputePipelineAsync = d => make.call(chip, d);
  delete chip.createComputePipelineAsync;
  await ask(chip, 'one');
  assert.equal(e.end().programs.length, 1);
});

const box = () => {
  const all = new Map(), words = new Map();
  return {
    store: { getItem: k => words.get(k) ?? null, setItem: (k, v) => words.set(k, v), removeItem: k => words.delete(k) },
    caches: { open: async () => ({ match: async k => all.get(k)?.clone(), put: async (k, r) => void all.set(k, r), delete: async k => all.delete(k) }) },
  };
};
test('kept from start to start, but not after one that never came to its end', async () => {
  const { store, caches } = box(), given = async maps => 'those of the game for ' + maps;
  assert.equal(await begin(2, store, caches), null, 'no file with the game');
  await done(null, 2, store, caches);
  assert.equal(await begin(2, store, caches, given), 'those of the game for 2');
  await done({ programs: ['a'], codes: [] }, 2, store, caches);
  assert.deepEqual((await begin(2, store, caches)).programs, ['a']);
  assert.equal(await begin(2, store, caches, given), null, 'the last one hung');
  await done(null, 2, store, caches);
  assert.deepEqual((await begin(2, store, caches)).programs, ['a']);
  await done(null, 2, store, caches);
  assert.equal(await begin(1, store, caches, given), 'those of the game for 1', 'smaller maps, other programs');
});
test('a browser that keeps nothing only means that nothing is there', async () => {
  const no = () => { throw Error('SecurityError'); };
  for (const o of [{}, { store: { getItem: no, setItem: no, removeItem: no }, caches: { open: no } }, { store: box().store, caches: { open: async () => ({ match: no, put: no }) } }]) {
    assert.equal(await begin(2, o.store ?? null, o.caches ?? null), null);
    await done({ programs: [] }, 2, o.store ?? null, o.caches ?? null);
  }
});
