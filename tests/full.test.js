// The disk is full: nothing may be lost while the game is open, he must be told in words, and what found no room is written down as soon as there is some.
import test from 'node:test';
import assert from 'node:assert/strict';

let full = false;
const stores = new Map(); // the least of a browser's store that ours use
const later = f => setImmediate(f);
globalThis.indexedDB = {
  open(name) {
    const req = {}, fresh = !stores.has(name), db = stores.get(name) ?? {};
    stores.set(name, db);
    req.result = {
      createObjectStore: (n, { keyPath } = {}) => (db[n] = { m: new Map(), keyPath }),
      transaction(names, mode) {
        const tx = { error: null }, todo = [], ask = f => { const r = {}; todo.push(() => (r.result = f())); return r; };
        let wrote = false;
        tx.objectStore = n => {
          const { m, keyPath } = db[n];
          return {
            put: (v, k = v[keyPath]) => ((wrote = true), ask(() => (m.set(k, structuredClone(v)), k))),
            get: k => ask(() => m.get(k)), getAll: () => ask(() => [...m.values()]), getAllKeys: () => ask(() => [...m.keys()]), delete: k => ask(() => void m.delete(k)), clear: () => ask(() => m.clear()),
          };
        };
        later(() => {
          if (wrote && full) return (tx.error = Object.assign(new Error(''), { name: 'QuotaExceededError' })), tx.onabort?.(); // as Chrome says it: without a word
          for (const f of todo) f();
          tx.oncomplete?.();
        });
        return tx;
      },
    };
    later(() => (fresh && req.onupgradeneeded?.(), req.onsuccess()));
    return req;
  },
};
const rides = await import('../src/replay/store.js'), runs = await import('../src/ghost/store.js'), { openStore, Keep, Shelf } = await import('../src/handsnow/keep.js'), { Trim } = await import('../src/handsnow/trim.js');

test('a ride that finds no room says so in words, and can be saved once there is some', async () => {
  const ride = { name: 'x', duration: 0, tracks: { position: { hz: 60, values: [1, 2, 3] } }, events: [] };
  full = true;
  await assert.rejects(rides.saveRide(ride), /No room left to save this ride/);
  assert.equal((await rides.listRides()).length, 0, 'no line in the list without its ride');
  full = false;
  assert.equal((await rides.loadRide(await rides.saveRide(ride))).name, 'x');
});
test('a run says whether it is written down', async () => {
  const run = { id: 'a', bytes: new Uint8Array(3) };
  full = true;
  assert.equal(await runs.keep(run), false);
  full = false;
  assert.equal(await runs.keep(run), true);
  assert.equal((await runs.all()).length, 1);
});
test('shaped snow that found no room is tried again, the newest of it, and then is safe', async () => {
  const store = openStore('snow-test');
  full = true;
  assert.equal(await store.put(1, 'old'), false);
  assert.equal(await store.put(1, 'new'), false);
  assert.equal(await store.put(2, 'two'), false);
  assert.deepEqual(await store.again(), [1, 2]);
  assert.equal(await store.get(1), 'new', 'still there while the game is open');
  full = false;
  assert.deepEqual(await store.again(), []);
  assert.deepEqual([...stores.get('snow-test').places.m], [[1, 'new'], [2, 'two']]);
});
test('he hears of it, and once a minute it is tried again until there is room', async () => {
  const sent = [], store = openStore('snow-test-2'), shelf = new Shelf({}, {}, { store, say: m => keep.hear(m) });
  let told = 0;
  const keep = new Keep({ clay: { blocks: new Map(), tiles: new Map() }, height: () => 0, send: n => (sent.push(n), shelf[n]()), settle() {}, gone() {}, unsaved: () => told++ }),
    stay = async s => { for (let t = 0; t < s; t += 0.5) keep.step(0.5, 0, 0), await new Promise(r => setImmediate(r)); await new Promise(r => setTimeout(r, 20)); };
  keep.tiles.set(7, { n: 7, state: 'here', touched: new Set(), bytes: 0, saving: true });
  full = true;
  keep.hear({ kept: 7, bytes: 3, safe: await store.put(7, 'abc') });
  assert.equal(told, 1);
  await stay(30);
  assert.equal(sent.length, 0, 'not before a minute is over');
  await stay(40);
  assert.equal(sent.length, 1);
  assert.equal(keep.tiles.get(7).safe, false);
  full = false;
  await stay(70);
  assert.equal(sent.length, 2);
  assert.equal(keep.tiles.get(7).safe, true);
  await stay(200);
  assert.equal(sent.length, 2, 'and then it rests');
  assert.equal(stores.get('snow-test-2').places.m.get(7), 'abc');
});
test('stones and twigs too', async () => {
  const store = openStore('things-test'), trim = new Trim({ clay: { own: () => false }, ready: () => true, floor: () => 0, height: () => 0, store }), rest = () => new Promise(r => setTimeout(r, 20));
  let told = 0;
  trim.unsaved = () => told++;
  full = true;
  trim.put('stone', { x: 0, y: 0, z: 0 }, [0, 1, 0]);
  trim.pass(1.1);
  await rest();
  assert.equal(told, 1);
  full = false;
  trim.pass(59);
  await rest();
  assert.equal(stores.get('things-test').places.m.size, 0);
  trim.pass(2);
  await rest();
  assert.equal(stores.get('things-test').places.m.get(0).length, 1);
});
