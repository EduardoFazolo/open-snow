// All shapes of the forest are copies of one store, so the ball round them is the same too. It is measured once and shared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.fetch = async u => new Response(readFileSync(new URL((u.startsWith('/mountains/') ? '..' : '../public') + u, import.meta.url)));
globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024 });
const THREE = await import('three/webgpu'), measure = THREE.BufferGeometry.prototype.computeBoundingSphere;

test('the shapes of the forest share one ball, and it is the one each would have measured for itself', async () => {
  let times = 0;
  THREE.BufferGeometry.prototype.computeBoundingSphere = function () {
    times++;
    return measure.call(this);
  };
  try {
    const { shapes } = await import('../src/trees/library.js'), many = Array.from({ length: 5 }, shapes);
    assert.equal(times, 1);
    const own = new THREE.BufferGeometry().setAttribute('position', many[0].getAttribute('position'));
    measure.call(own);
    assert.ok(own.boundingSphere.radius > 0);
    for (const g of many) assert.deepEqual(g.boundingSphere, own.boundingSphere);
  } finally {
    THREE.BufferGeometry.prototype.computeBoundingSphere = measure;
  }
});
