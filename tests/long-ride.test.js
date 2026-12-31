// Long rides are laid out, packed and read by a worker (src/replay/long.js). What comes out must be what the page itself made, byte for byte, and whatever goes wrong there no ride may be lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { Quaternion, Vector3 } from 'three';
import { encodeRide, decodeRide } from '../src/replay/format.js';
import { Recorder } from '../src/replay/recorder.js';
import { long, crew } from '../src/replay/long.js';
import { jobs, filed } from '../src/replay/long-work.js';
import { Rider } from '../src/rider.js';

const here = `const { parentPort } = require('node:worker_threads');
globalThis.postMessage = (m, move) => parentPort.postMessage(m, move);
globalThis.onmessage = null;
const early = [];
parentPort.on('message', data => (globalThis.onmessage ? onmessage({ data }) : early.push(data)));
import(${JSON.stringify(new URL('../src/replay/long-worker.js', import.meta.url).href)}).then(() => early.forEach(data => onmessage({ data })));`;
let came = 0,
  gone = 0;
/** The real worker file on a thread of node, with the few names a browser gives it. */
const thread = () => {
  const t = new Worker(here, { eval: true }), w = { postMessage: (m, move) => t.postMessage(m, move), terminate: () => (gone++, t.terminate()) };
  came++;
  t.on('message', data => w.onmessage({ data }));
  t.on('error', e => w.onerror(e));
  return w;
};
/** The game's own recorder, fed with a different value in every place, falls, steps and landings. */
function riding(frames, seconds = 10800) {
  const r = new Recorder(seconds),
    n = k => Math.sin(i * 12.9898 + k * 78.233),
    spot = new Float64Array(71),
    play = { rider: new Rider(), at: new Vector3(), prev: new Vector3(), cam: { position: new Vector3(), quaternion: new Quaternion(), fov: 71 }, acc: 0, first: false, steps: [], figure: { ragdoll: { active: false }, save: out => out.set(spot) } };
  let i = 0;
  const more = many => {
    for (const end = i + many; i < end; i++) {
      play.at.set(i / 9, 2000 + n(1), n(2));
      play.rider.pos.copy(play.at);
      play.cam.quaternion.set(n(8), n(9), n(10), 1).normalize();
      play.rider.grounded = i % 50 > 5;
      play.rider.edge = n(3);
      play.figure.ragdoll.active = i % 900 > 800;
      for (let c = 0; c < 71; c++) spot[c] = n(c) * 0.9;
      play.steps = i % 20 === 3 ? [{ type: 'step', side: i & 1, x: n(5), y: 2, z: -0, depth: 0.1, bare: false }] : [];
      if (i % 40 === 7) r.event('land', { impact: i, off: n(6), saved: undefined });
      if (i % 900 === 801) r.event('crash', 9 + n(7));
      r.record(play, 10, i ? 1 / 60 : 0);
    }
  };
  more(frames);
  return { r, more };
}
const same = (a, b) => assert.ok(Buffer.from(a).equals(Buffer.from(b)), 'byte for byte'),
  meta = { date: 'then', name: 'x', run: 'Crêtes' },
  quiet = async f => {
    const warn = console.warn, said = [];
    console.warn = (...a) => said.push(a.join(' '));
    try { await f(said); } finally { console.warn = warn; }
  };
/** What saving made of a ride before there was a worker. */
const before = r => {
  const ride = r.snapshot(meta);
  return encodeRide({ ...ride, name: ride.name, date: ride.date, run: ride.run, film: false });
};

for (const [name, frames, seconds] of [['ten minutes', 36000], ['a full ring, in the middle of a page', 31000, 400]])
  test(`the file from the worker is the file of the page: ${name}`, () => quiet(async said => {
    crew.make = thread;
    came = gone = 0;
    const { r, more } = riding(frames, seconds), was = before(r), ride = r.snapshot(meta), asked = long('file', r.state(), meta), laid = long('laid', r.state(), meta);
    more(777); // he rides on
    const { row, bytes } = await asked;
    same(bytes, was);
    assert.deepEqual(row, { name: 'x', date: 'then', duration: ride.duration, run: 'Crêtes', film: false });
    assert.deepEqual(await laid, ride);
    const read = await long('read', bytes);
    assert.deepEqual(read, decodeRide(was));
    assert.equal(Object.getPrototypeOf(read.tracks), null);
    assert.equal(bytes.byteLength, was.byteLength, 'the bytes he gave are still his');
    same((await long('give', bytes)).bytes, encodeRide(decodeRide(was)));
    const { name, ...nameless } = ride;
    const brought = await long('bring', encodeRide(nameless), 'From outside');
    assert.equal(brought.row.name, 'From outside');
    same(brought.bytes, filed({ ...decodeRide(encodeRide(nameless)), name: 'From outside' }).bytes);
    assert.equal(came, 5);
    assert.equal(gone, 5, 'and every worker went home');
    assert.deepEqual(said, []);
  }));
test('the film in the game opens as before, opaque tracks too', () => quiet(async said => {
  crew.make = thread;
  for (const id of ['demo']) {
    const file = new Uint8Array(readFileSync(new URL(`../public/films/${id}.firn`, import.meta.url))).buffer;
    assert.deepEqual(await long('read', file), decodeRide(file));
  }
  assert.deepEqual(said, []);
}));
test('no worker, a broken one, one that cannot be told: the page does it, and with the ride as it was', () => quiet(async said => {
  const { r, more } = riding(20000), was = before(r);
  let told;
  const kinds = [
    () => { throw Error('none here'); },
    () => { const w = { postMessage: () => setImmediate(() => w.onerror({ message: 'did not load' })), terminate() {} }; return w; },
    () => { const w = { postMessage: () => setImmediate(() => w.onmessage({ data: { error: 'out of memory' } })), terminate() {} }; return w; },
    () => ({ postMessage() { told = true; throw Error('could not be cloned'); }, terminate() {} }),
  ];
  const states = kinds.map(() => r.state());
  more(500);
  for (const [i, make] of kinds.entries()) {
    crew.make = make;
    same((await long('file', states[i], meta)).bytes, was);
  }
  assert.ok(told);
  assert.equal(said.length, kinds.length);
}));
test('a damaged file is refused in the same words', () => quiet(async () => {
  crew.make = thread;
  const bad = before(riding(20000).r).slice(0, -1);
  assert.throws(() => decodeRide(bad), /Invalid Snow Trip Simulator ride/);
  await assert.rejects(long('read', bad), /Invalid Snow Trip Simulator ride/);
}));
test('a short ride asks no worker', async () => {
  crew.make = () => assert.fail('a worker for a few seconds');
  const { r } = riding(300);
  same((await long('file', r.state(), meta)).bytes, before(r));
  assert.throws(() => jobs.file(new Recorder().state()), /Ride for a moment first/);
});
test('he closes the page while it is saved: it is written at once, whole, and only once', async () => {
  const on = {}, puts = [], log = [];
  globalThis.addEventListener = (n, f) => (on[n] = f);
  globalThis.removeEventListener = (n, f) => on[n] === f && delete on[n];
  globalThis.indexedDB = {
    open() {
      const req = {};
      req.result = { transaction: () => { const tx = { objectStore: n => ({ put: (v, k) => void puts.push([n, v, k]) }), commit: () => log.push('committed') }; setImmediate(() => tx.oncomplete()); return tx; } };
      setImmediate(() => req.onsuccess());
      return req;
    },
  };
  const { saveRidden, saveRide } = await import('../src/replay/store.js');
  await saveRide(riding(10).r.snapshot()); // the store is open by now, as when he looks at the list
  puts.length = 0;
  const { r, more } = riding(20000), was = before(r);
  let answer;
  crew.make = () => { const w = { postMessage: ([job, args]) => (answer = () => w.onmessage({ data: { done: jobs[job](...args) } })), terminate() {} }; return w; };
  const saved = saveRidden(r, meta);
  more(300);
  let asked = 0;
  on.beforeunload({ type: 'beforeunload', preventDefault: () => asked++ });
  on.pagehide({ type: 'pagehide' });
  await null, await null, await null, await null;
  assert.equal(asked, 1);
  assert.equal(puts.length, 2, 'its line and its bytes, before the page is gone');
  assert.equal(log.length, 1);
  same(puts[1][1], was);
  answer(); // he stayed after all
  const id = await saved;
  assert.deepEqual([...new Set(puts.map(([n, v, k]) => k ?? v.id))], [id], 'one ride, not two');
  assert.deepEqual(on, {}, 'and nobody asks him afterwards');
});
