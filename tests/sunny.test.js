import test from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/ground.js';

const flat = () => new Ground({ width: 256, height: 256, step: 2, west: 0, north: 0 }, new Float32Array(256 * 256).fill(1000), new Uint8Array(128 * 128 * 4)).pack();
const south = up => ({ x: 0, y: Math.sin(up), z: Math.cos(up) });

test('a mountain beyond the edge of the map puts the rider in shade, and only below the line over its top', () => {
  const peak = new Uint16Array(4000 * 4000).fill((1000 - 600) / 0.06),
    g = flat();
  for (let j = 2200; j < 2240; j++) peak.fill((1800 - 600) / 0.06, j * 4000, (j + 1) * 4000); // 800 m high, two kilometres south of the edge
  assert.equal(g.sunny(256, 1001, 256, south(0.3)), 1, 'without the land outside nobody knows it');
  g.around(peak, { wide: [600, 0.06], top: 4100 });
  assert.equal(g.sunny(256, 1001, 256, south(0.3)), 0);
  assert.equal(g.sunny(256, 1001, 256, south(0.6)), 1, 'a high sun comes over it');
  assert.equal(g.sunny(256, 1001, 256, { x: 0, y: 0.3, z: -0.95 }), 1, 'from the other side nothing stands in the way');
  assert.equal(g.beyond.byteLength, 500000);
});

test('what stands on the map itself still counts', () => {
  const h = new Float32Array(256 * 256).fill(1000);
  for (let j = 200; j < 210; j++) h.fill(1100, j * 256, (j + 1) * 256);
  const g = new Ground({ width: 256, height: 256, step: 2, west: 0, north: 0 }, h, new Uint8Array(128 * 128 * 4)).pack();
  assert.equal(g.sunny(256, 1001, 256, south(0.3)), 0);
  assert.equal(g.sunny(256, 1001, 450, south(0.3)), 1, 'he stands behind it');
});
