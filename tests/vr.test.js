import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frustum, Matrix4, PerspectiveCamera, Quaternion, Vector3, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three/webgpu';
import { enclose, place, project } from '../src/vr/lenses.js';
import { pretend } from '../tools/vr/pretend.js';
import { Pace } from '../src/pace.js';

const close = (v, want) => assert.ok(Math.abs(v - want) < 1e-7, `${v} should be ${want}`);
test('both XR depth conventions give the same reversed depth, and keep every ray', () => {
  for (const system of [WebGPUCoordinateSystem, WebGLCoordinateSystem]) {
    const eye = new PerspectiveCamera(71, 1, 0.1, 90000);
    const lens = new Matrix4().makePerspective(-0.114, 0.086, 0.12, -0.106, 0.1, 100, system);
    project(eye, lens.elements);
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const [z, d] of [[eye.near, 1], [eye.far, 0]]) {
      const p = new Vector3(x + lens.elements[8], y + lens.elements[9], -1);
      p.x /= lens.elements[0]; p.y /= lens.elements[5];
      p.multiplyScalar(z).applyMatrix4(eye.projectionMatrix);
      close(p.x, x); close(p.y, y); close(p.z, d);
      close(p.applyMatrix4(eye.projectionMatrixInverse).z / z, -1);
    }
  }
});
test('one view contains both sets of corners at real scale, also with canted displays and a turned head', () => {
  const up = new Vector3(0, 1, 0), seat = { at: new Vector3(4000, 1710, -2390), yaw: -1.3 };
  for (const tilt of [0, 0.11, -0.17]) {
    const head = new PerspectiveCamera(), position = new Vector3(-0.12, 1.63, 0.14), orientation = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 1.1);
    place(head, seat, { position, orientation });
    const eyes = [-1, 1].map(side => {
      const eye = new PerspectiveCamera(71, 1, 0.1, 90000);
      place(eye, seat, { position: new Vector3(side * 0.032, 0, 0).applyQuaternion(orientation).add(position), orientation: orientation.clone().multiply(new Quaternion().setFromAxisAngle(up, tilt * side)) });
      project(eye, new Matrix4().makePerspective(-1 + side * 0.12, 1 + side * 0.12, 1.12, -1.07, 1, 100).elements);
      return eye;
    });
    close(eyes[0].position.distanceTo(eyes[1].position), 0.064);
    enclose(head, eyes);
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(head.projectionMatrix, head.matrixWorldInverse), WebGPUCoordinateSystem, true);
    for (const eye of eyes) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [0, 1]) {
      const p = new Vector3(x, y, z).unproject(eye);
      for (const plane of frustum.planes) assert.ok(plane.distanceToPoint(p) > -1e-6);
    }
  }
});

test('the local headset gives two moving views and two tracked controllers with either binding', async () => {
  const globals = { window: new EventTarget(), location: { hostname: 'somewhere.example' }, navigator: {}, cancelAnimationFrame() {} };
  const old = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
    assert.throws(() => pretend(), /local only/);
    location.hostname = 'localhost';
    for (const gpu of [false, true]) {
      const xr = pretend({ gpu, manual: true });
      assert.equal(await xr.isSessionSupported('immersive-vr'), true);
      const s = await xr.requestSession('immersive-vr', { optionalFeatures: ['webgpu'] });
      assert.equal(s.enabledFeatures.includes('webgpu'), gpu);
      assert.equal(!!window.XRGPUBinding, gpu);
      assert.equal(s.frameRate, 72);
      s.head.position.set(0.15, 1.43, -0.19);
      s.head.orientation.setFromAxisAngle(new Vector3(0, 1, 0), 0.7);
      let calls = 0;
      s.requestAnimationFrame((time, frame) => {
        calls++;
        const [l, r] = frame.getViewerPose(s.space).views;
        const [a, b] = [l, r].map(v => new Vector3().copy(v.transform.position));
        close(a.distanceTo(b), 0.064);
        close(a.clone().lerp(b, 0.5).distanceTo(s.head.position), 0);
        assert.ok(a.z > b.z && l.projectionMatrix[8] < 0 && r.projectionMatrix[8] > 0);
        assert.deepEqual(s.inputSources.map(h => h.handedness), ['left', 'right']);
        for (const h of s.inputSources) assert.ok(frame.getPose(h.gripSpace, s.space).transform);
      });
      s.draw(0);
      s.draw(1);
      assert.equal(calls, 1);
      await s.end();
    }
  } finally {
    for (const k of Object.keys(globals)) if (old[k]) Object.defineProperty(globalThis, k, old[k]); else delete globalThis[k];
  }
});

test('a headset clock cannot settle at half speed and keeps full detail when all refreshes arrive', () => {
  for (const hz of [72, 90, 120]) {
    const p = new Pace({ steps: [0.53, 0.56, 0.6], first: 1 }), headset = 1000 / hz;
    const run = (n, factor) => {
      for (let i = 0; i < n; i++) p.took(headset * factor, { headset });
    };
    run(hz * 6, 2);
    assert.equal(p.share, 0.53);
    run(hz * 30, 1);
    assert.equal(p.share, 0.6);
    run(1, 3);
    run(hz * 2, 1);
    assert.equal(p.share, 0.6);
  }
});
