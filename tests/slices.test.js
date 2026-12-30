// Large maps go to the graphics chip in pieces. What arrives must be what was sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inSlices } from '../src/slices.js';

globalThis.GPUBufferUsage ??= { COPY_DST: 8 };
// A chip that only remembers.
function chip() {
  const calls = [],
    queue = {
      writeTexture(to, data, { offset = 0, bytesPerRow }, size) {
        const [w, h] = size.width === undefined ? size : [size.width, size.height],
          [x, y] = to.origin ?? [0, 0],
          src = new Uint8Array(data.buffer, data.byteOffset + offset);
        calls.push(data.byteLength);
        for (let r = 0; r < h; r++) to.texture.bytes.set(src.subarray(r * bytesPerRow, r * bytesPerRow + w * to.texture.per), (y + r) * to.texture.line + x * to.texture.per);
      },
      writeBuffer(b, at, data, from, size) {
        calls.push(size);
        b.bytes.set(new Uint8Array(data, from, size), at);
      },
      submit() {},
    },
    device = { queue, createBuffer: o => ({ o, bytes: new Uint8Array(o.size), getMappedRange: () => 'own', unmap() {} }) };
  inSlices(device);
  return { device, calls };
}
const noise = n => Uint8Array.from({ length: n }, (_, i) => (i * 2654435761) >>> 24);

for (const [name, w, h, per, pad, lead] of [
  ['one byte a point', 3000, 3001, 1, 0, 0],
  ['four bytes, rows padded, inside a larger array', 1111, 1500, 4, 52, 128],
])
  test(`a map in pieces: ${name}`, () => {
    const { device, calls } = chip(),
      row = w * per + pad,
      all = noise(lead + row * h),
      data = new Uint8Array(all.buffer, lead, row * h - pad), // the last row needs no padding
      texture = { format: 'r8unorm', per, line: w * per, bytes: new Uint8Array(w * per * h) };
    device.queue.writeTexture({ texture }, data, { bytesPerRow: row }, { width: w, height: h });
    assert.ok(calls.length > 1 && calls.every(n => n <= 4 << 20));
    for (let r = 0; r < h; r++) assert.ok(Buffer.from(texture.bytes.subarray(r * w * per, (r + 1) * w * per)).equals(Buffer.from(data.subarray(r * row, r * row + w * per))), `row ${r}`);
  });
test('a buffer in pieces, and one of zeros not at all', () => {
  const { device, calls } = chip(),
    size = (9 << 20) + 12,
    data = noise(size),
    b = device.createBuffer({ size, usage: 32, mappedAtCreation: true });
  assert.equal(b.o.usage, 40);
  assert.equal(b.o.mappedAtCreation, false);
  new Uint8Array(b.getMappedRange()).set(data);
  b.unmap();
  assert.equal(calls.length, 3);
  assert.ok(Buffer.from(b.bytes).equals(Buffer.from(data)));
  const z = device.createBuffer({ size, usage: 32, mappedAtCreation: true });
  z.getMappedRange();
  z.unmap();
  assert.equal(calls.length, 3);
  assert.equal(device.createBuffer({ size: 64, usage: 32, mappedAtCreation: true }).getMappedRange(), 'own');
});

test('a large list into a buffer that is there: in pieces, counted in its own numbers', () => {
  const { device, calls } = chip(), many = (9 << 20) / 4, list = new Float32Array(new ArrayBuffer(4 * (many + 7)), 8, many + 5).map((_, i) => i * 0.5),
    b = { bytes: new Uint8Array(4 * many + 64) };
  device.queue.writeBuffer(b, 16, list, 3, many);
  assert.ok(calls.length === 3 && calls.every(n => n <= 4 << 20));
  assert.deepEqual(new Float32Array(b.bytes.buffer, 16, many), list.subarray(3, 3 + many));
  const bytes = noise((5 << 20) + 8);
  device.queue.writeBuffer(b, 0, bytes.buffer);
  assert.ok(calls.length === 5 && Buffer.from(b.bytes.buffer, 0, bytes.length).equals(Buffer.from(bytes)));
});

test('a new buffer of three.js, filled right after it is made: zeros are not sent, and later they are', () => {
  const { device, calls } = chip(), size = 13 << 20, list = new Uint32Array(size / 4), b = device.createBuffer({ size, usage: 40 });
  list[(6 << 20) / 4] = 5;
  device.queue.writeBuffer(b, 0, list, 0, list.length);
  assert.equal(calls.length, 1);
  assert.deepEqual(new Uint32Array(b.bytes.buffer), list);
  list[(6 << 20) / 4] = 0;
  device.queue.writeBuffer(b, 0, list, 0, list.length);
  assert.equal(calls.length, 5);
  assert.ok(b.bytes.every(v => v === 0));
});
