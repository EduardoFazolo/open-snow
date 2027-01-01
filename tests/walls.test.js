// Steep rock with a shape of its own (src/walls.js): the rider feels the very surface the chip draws, across the borders of the squares too, and nothing but the first piece of every square is ever asked for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { Walls, mend, fill, mark } from '../src/walls.js';

const S = 64, T = 260, size = S * S + T * T * 2;
const hill = (x, z) => 8 + 1.2 * Math.sin(x / 9) * Math.cos(z / 7) + 0.01 * x;
/** The start of a square as the bake writes it: where rock stands (every metre), then its height over the ground (every 25 cm, two spots over the edge). */
const square = (X, Z) => {
  const b = new ArrayBuffer(size), mask = new Uint8Array(b, 0, S * S), a = new Int16Array(b, S * S, T * T);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) mask[j * S + i] = X + i < 40 ? 255 : 0;
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) a[j * T + i] = Math.round(hill(X + (i - 1.5) / 4, Z + (j - 1.5) / 4) / 0.002);
  return b;
};
/** A chip that only remembers what is written into its pictures. */
const chip = () => ({
  maps: [],
  createTexture({ size: [n], format }) { const bytes = format === 'rg8unorm' ? 2 : 1, t = { n, bytes, data: new Uint8Array(n * n * bytes) }; return this.maps.push(t), t; },
  get queue() { return { writeTexture: ({ texture: t, origin: [x, y] }, a, { offset = 0, bytesPerRow }, [w, h]) => { const from = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let j = 0; j < h; j++) t.data.set(from.subarray(offset + j * bytesPerRow, offset + j * bytesPerRow + w * t.bytes), ((y + j) * t.n + x) * t.bytes); } }; },
});
const world = async () => {
  const squares = [], device = chip(), asked = [], focus = { value: new THREE.Vector2(10, 20) };
  for (let x = -512; x < 512; x += S) for (let z = -512; z < 512; z += S) squares.push([x, z, 1, squares.length * 5e5]);
  const walls = new Walls({ square: S, touch: T, squares }, async (a, b) => (asked.push(b - a), square(...squares[a / 5e5])), focus, device);
  const come = async () => { for (let i = 0; i < 200; i++) { walls.update(); await new Promise(setImmediate); } };
  await come();
  return { walls, device, asked, focus, come };
};
/** What `wallRise` works out on the chip, from the same picture. */
const rise = ({ maps: [{ n, data }] }, x, z) => {
  const at = (i, j) => { const o = (((j % n) + n) % n * n + (((i % n) + n) % n)) * 2, v = data[o] + 256 * data[o + 1]; return (v > 32767 ? v - 65536 : v) * 0.002; },
    w = f => [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (3 * (1 - f) ** 3 - 6 * (1 - f) ** 2 + 4) / 6, f ** 3 / 6],
    u = x * 4 - 0.5, v = z * 4 - 0.5, i = Math.floor(u), j = Math.floor(v), a = w(u - i), b = w(v - j);
  let h = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) h += at(i - 1 + c, j - 1 + r) * a[c] * b[r];
  return h;
};

test('he feels the rock that is drawn, to the millimetre, also where two squares meet', async () => {
  const { walls, device, asked, focus, come } = await world();
  assert.equal(walls.waiting, 0);
  assert.ok(asked.every(n => n === size), 'only the first piece of a square');
  const look = () => {
    let worst = 0;
    for (let k = 0; k < 4000; k++) {
      const x = focus.value.x + ((k * 0.618) % 1 - 0.5) * 360, z = focus.value.y + ((k * 0.414) % 1 - 0.5) * 360, s = { y: 0, gx: 0, gz: 0 }, t = { y: 0, gx: 0, gz: 0 };
      walls.touch(x, z, s), walls.touch(x + 0.01, z, t);
      worst = Math.max(worst, Math.abs(s.y - rise(device, x, z)));
      assert.ok(Math.abs(s.y - hill(x, z)) < 0.01, `${x} ${z}: ${s.y} for ${hill(x, z)}`);
      assert.ok(Math.abs((t.y - s.y) / 0.01 - s.gx) < 0.02, 'its slope');
    }
    assert.ok(worst < 1e-6, `${worst}`);
  };
  look();
  assert.ok(walls.share(-20, 3) === 1 && walls.share(60, 3) <= 1.01 / 255);
  // Further on the same places of the picture hold other squares: it wraps round.
  Object.assign(focus.value, { x: 250, y: -230 });
  await come();
  look();
  assert.equal(walls.waiting, 0);
});
test('single thorns and holes go, true edges and slopes stay as they are', () => {
  const n = 40, a = new Int16Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = i * 60 + (j > 20 ? 1500 : 0); // a slope of 26 degrees with a step of three metres in it
  const b = a.slice();
  b[10 * n + 10] -= 2000, b[30 * n + 22] += 1500;
  mend(b, n);
  for (let k = 0; k < a.length; k++) assert.ok(Math.abs(b[k] - a[k]) <= (k === 10 * n + 10 || k === 30 * n + 22 ? 331 : 0), `${k}`);
});
test('close to the slope a lone spot of 30 cm goes, a ledge as high stays, and high on the rock nothing of that size is touched', () => {
  const n = 40, a = new Int16Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = (i > 12 ? 150 : 0) + (i > 24 ? 1500 : 0) + (j > 20 && i < 13 ? -150 : 0); // two ledges of 30 cm that cross, and a wall of three metres
  const b = a.slice(), lone = [10 * n + 6, 30 * n + 18], high = 10 * n + 32;
  (b[lone[0]] -= 145), (b[lone[1]] += 145), (b[high] += 145);
  mend(b, n);
  for (let k = 0; k < a.length; k++) assert.ok(k === high ? b[k] === a[k] + 145 : Math.abs(b[k] - a[k]) <= (lone.includes(k) ? 15 : 0), `${k}: ${a[k]} ${b[k]}`);
});
test('the map of rock says wherever a height stands within three metres, and leaves the shares of rock alone', () => {
  const S = 16, n = S * 4 + 4, a = new Int16Array(n * n), mask = new Uint8Array(S * S);
  a[(2 + 5 * 4 + 1) * n + 2 + 9 * 4 + 3] = -40; // one height, in metre 9 east and 5 south
  mask[5 * S + 9] = 200;
  mark(a, n, mask, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) assert.equal(mask[j * S + i], i === 9 && j === 5 ? 200 : Math.abs(i - 9) <= 3 && Math.abs(j - 5) <= 3 ? 1 : 0, `${i} ${j}`);
});
test('a hole the bake left where the laser saw nothing gets a skin, also over the edge of a square, and a real pit stays', () => {
  const S = 16, n = S * 4 + 4, a = new Int16Array(n * n), mask = new Uint8Array(S * S).fill(255), long = Math.hypot(1, 0.5), deep = Math.round((-1.6 * long) / 0.002); // under a slope of 27 degrees
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = 200 + i * 2;
  const was = a.slice(), hole = (i, j) => (i >= 20 && i < 31 && j >= 20 && j < 28) || (i < 7 && j >= 40 && j < 50), pit = (i, j) => i >= 45 && i < 55 && j >= 20 && j < 30;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (hole(i, j)) a[j * n + i] = deep; else if (pit(i, j)) a[j * n + i] = -500;
  fill(a, n, mask, S, () => long);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i;
    if (pit(i, j)) assert.equal(a[o], -500);
    else assert.ok(Math.abs(a[o] - was[o]) < 15, `${i} ${j}: ${a[o]} for ${was[o]}`); // 3 cm
  }
});
