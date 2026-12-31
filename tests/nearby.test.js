// A small chip has the 2 m heights only round the eye: there every number must be the one the mountain has, and further off the 4 m map must come close to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/ground.js';
import { Nearby, REACH, SIDE, half } from '../src/nearby.js';

globalThis.GPUTextureUsage ??= { TEXTURE_BINDING: 4, COPY_DST: 2 };
const W = 5000, H = 3400, step = 2, west = -3000, north = -5000; // prettier-ignore
const data = new Float32Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) data[j * W + i] = 2000 + 300 * Math.sin(i / 410) * Math.cos(j / 330) + 20 * Math.sin(i / 23 + j / 41) + 0.4 * Math.sin(i * 1.7) * Math.cos(j * 1.3);
const ground = new Ground({ width: W, height: H, step, west, north }, data, null).pack();

// a chip that only keeps what it is sent
const chip = () => {
  const c = {
    sent: 0,
    createTexture: ({ size: [w, h] }) => ((c.w = w), (c.all = new Uint16Array(w * h)), {}),
    queue: {
      writeTexture({ origin: [x, y] = [0, 0] }, data, { bytesPerRow }, [w, h]) {
        c.sent++;
        for (let r = 0; r < h; r++) c.all.set(data.subarray((r * bytesPerRow) / 2, (r * bytesPerRow) / 2 + w), (y + r) * c.w + x);
      },
    },
  };
  return c;
};
/** What the program finds for the point i, j of the 2 m map, or of the 4 m map. */
const read = (c, near, i, j, fine) => {
  let a = i >> 6, b = j >> 6, wide = c.w / 68; // prettier-ignore
  if (fine) {
    const n = (b % SIDE) * SIDE + (a % SIDE);
    (a = n % wide), (b = near.eye.w + Math.floor(n / wide));
  }
  const o = b * 68 * c.w + a * 68;
  return c.all[o + 67] / 16 + (c.all[o + ((j & 63) + 1) * c.w + (i & 63) + 1] * c.all[o + c.w + 67]) / 1048560;
};

test('round the eye the chip has every number of the 2 m map, wherever he rides', () => {
  const c = chip(), near = new Nearby(c, ground, {}); // prettier-ignore
  let x = 900, z = -2100, most = 0; // prettier-ignore
  near.follow(x, z);
  assert.equal(near.eye.z, REACH, 'after a jump all is there at once');
  for (let n = 0; n < 900; n++) {
    const before = c.sent;
    near.follow((x += 2.2), (z += 0.9)); // 140 km/h
    most = Math.max(most, c.sent - before);
    assert.equal(near.eye.z, REACH);
    if (n % 60) continue;
    for (let k = 0; k < 400; k++) {
      const way = Math.random() * 7, far = Math.random() * REACH, i = Math.floor((x + Math.cos(way) * far - west) / 2), j = Math.floor((z + Math.sin(way) * far - north) / 2); // prettier-ignore
      if (i >= 0 && j >= 0 && i < W && j < H) assert.equal(read(c, near, i, j, true), ground.at(i, j));
    }
  }
  assert.ok(most <= 48, `${most} tiles with one picture`);
  near.follow(-2900, -4900); // another corner of the mountain
  assert.equal(near.eye.z, REACH);
  assert.equal(read(c, near, 20, 30, true), ground.at(20, 30));
});

test('a camera that flies faster than the tiles come sees them only as far as they are there', () => {
  const near = new Nearby(chip(), ground, {}); // prettier-ignore
  near.follow(-2000, -4000);
  let least = Infinity;
  for (let n = 0; n < 60; n++) {
    near.follow(-2000 + n * 120, -4000 + n * 60);
    least = Math.min(least, near.eye.z);
    for (const { i, j } of near.missing) assert.ok(Math.hypot((i + 0.5) * 128 + west - near.eye.x, (j + 0.5) * 128 + north - near.eye.y) > near.eye.z);
  }
  assert.ok(least >= 600 && least < REACH, `${least}`);
});

test('the 4 m map gives crests back what its wider points take', () => {
  const { tiles, tw, w, h } = half(ground), wide = new Ground({ width: w, height: h, step: 4, west, north }, null, null); // prettier-ignore
  Object.assign(wide, { tiles, tw });
  let off = 0, n = 0; // prettier-ignore
  for (let k = 0; k < 20000; k++) {
    const x = west + 20 + Math.random() * (W * 2 - 40), z = north + 20 + Math.random() * (H * 2 - 40), a = ground.height(x, z), b = wide.height(x, z); // prettier-ignore
    (off += (a - b) ** 2), n++;
    assert.ok(Math.abs(a - b) < 0.45);
  }
  assert.ok(Math.sqrt(off / n) < 0.12, `${Math.sqrt(off / n)}`);
});
