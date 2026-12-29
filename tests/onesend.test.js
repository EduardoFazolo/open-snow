import test from 'node:test';
import assert from 'node:assert/strict';
import { oneSend } from '../src/onesend.js';

/** A chip that does what it is told, in order: buffers of bytes, work that notes what it saw. */
const chip = () => {
  const seen = [], sent = [];
  const queue = {
    submit(work) { sent.push(work.length); for (const w of work) for (const f of w) f(); },
    writeBuffer(to, at, data, from = 0, size) {
      const unit = data.BYTES_PER_ELEMENT ?? 1, all = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
      to.set(all.subarray(from * unit, size === undefined ? undefined : (from + size) * unit), at);
    },
    writeTexture(to, data) { to[0] = data[0]; },
    onSubmittedWorkDone: async () => {},
  };
  const device = {
    queue,
    createBuffer: ({ size }) => new Uint8Array(size),
    createCommandEncoder: () => { const w = []; return { look: b => w.push(() => seen.push(b[0])), copyBufferToBuffer: (a, i, b, j, n) => w.push(() => b.set(a.subarray(i, i + n), j)), finish: () => w }; },
  };
  const look = b => { const e = device.createCommandEncoder(); e.look(b); queue.submit([e.finish()]); };
  return { device, queue, seen, sent, look };
};

test('each piece of work sees what was written before it, and all goes in one sending', async () => {
  const { device, queue, seen, sent, look } = chip(), b = new Uint8Array(8);
  oneSend(device);
  for (const v of [1, 2, 3]) queue.writeBuffer(b, 0, new Uint8Array([v, 0, 0, 0])), look(b);
  queue.writeBuffer(b, 0, new Uint8Array([4, 0, 0, 0]));
  assert.deepEqual(sent, []);
  await null;
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(b[0], 4);
  assert.equal(sent.length, 1);
  look(b);
  await null;
  assert.deepEqual(seen, [1, 2, 3, 4]);
});

test('an empty sending says: now', () => {
  const { device, queue, seen, look } = chip(), b = new Uint8Array([5]);
  oneSend(device);
  look(b);
  assert.deepEqual(seen, []);
  queue.submit([]);
  assert.deepEqual(seen, [5]);
});

test('a phone gets no more than so many pieces at a time, in the same order', async () => {
  const { device, queue, seen, sent, look } = chip(), b = new Uint8Array(4);
  oneSend(device, 3);
  for (const v of [1, 2, 3, 4, 5, 6, 7]) queue.writeBuffer(b, 0, new Uint8Array([v, 0, 0, 0])), look(b);
  await null;
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(Math.max(...sent) <= 3, sent.join(' '));
});

test('parts of lists, counted in their own numbers as the browser does', async () => {
  const { device, queue, look } = chip(), b = new Uint8Array(16), f = new Float32Array([0, 1.5, 2.5, 3.5]);
  oneSend(device);
  look(b);
  queue.writeBuffer(b, 4, f, 1, 2);
  queue.writeBuffer(b, 12, f.buffer, 12, 4);
  await null;
  assert.deepEqual([...new Float32Array(b.buffer)], [0, 1.5, 2.5, 3.5]);
});

test('maps, large lists and more than there is room for keep their place too', async () => {
  const { device, queue, seen, look } = chip(), t = new Uint8Array(1), large = new Uint8Array(1 << 19), b = new Uint8Array(1 << 18);
  oneSend(device);
  look(t);
  queue.writeTexture(t, new Uint8Array([7]));
  look(t);
  look(large);
  queue.writeBuffer(large, 0, new Uint8Array(1 << 19).fill(9));
  look(large);
  for (let v = 1; v < 12; v++) queue.writeBuffer(b, 0, new Uint8Array(1 << 18).fill(v)), look(b);
  await null;
  assert.deepEqual(seen, [0, 7, 0, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});
