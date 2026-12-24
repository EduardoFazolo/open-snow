// Numbers of one posed ride without a browser. node tools/rider/quick.mjs [turn|stop|jump|walk]
globalThis.self ??= globalThis;
globalThis.fetch = () => new Promise(() => {});
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const THREE = await import('three/webgpu'), { Figure } = await import('../../src/figure.js'), { Rider } = await import('../../src/rider.js');
const ground = { normal: (x, z, n) => n.set(0, 1, 0), height: () => 0, sample: () => ({ y: 0, gx: 0, gz: 0 }), surface: (x, z, k) => +!k };
const fig = new Figure(), r = new Rider(ground), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), name = process.argv[2] ?? 'turn';
r.place(0, 0, 0, name === 'stop' ? 8 : 12);
for (let i = -55; i < 150; i++) {
  const t = i / 60;
  if (name === 'turn') r.input.steer = t < 0.32 ? -0.8 : t < 1.65 ? 0.82 : -0.63;
  if (name === 'stop') r.input.brake = +(t > 0.1);
  if (name === 'jump') r.input.jump = t > -0.17 && t < 0.4;
  r.step(1 / 120); r.step(1 / 120);
  fig.update(r, r.pos, q.setFromAxisAngle(Y, -r.heading - r.slip), 1 / 60, t);
  if (i < 0 || i % 10) continue;
  const b = fig.bones, f = v => v.toArray().map(x => x.toFixed(2)).join(' ');
  const knee = k => (new THREE.Vector3(0, 1, 0).applyQuaternion(b[3 + 2 * k].quaternion).angleTo(new THREE.Vector3(0, 1, 0).applyQuaternion(b[4 + 2 * k].quaternion)) * 57.3).toFixed(0);
  const e = u => new THREE.Vector3(0, 1, 0).applyQuaternion(b[u].quaternion).x;
  console.log(t.toFixed(2), 'hips', f(b[13].position), 'head', f(b[15].position), 'knee', knee(0), knee(1), 'tilt p/c', (Math.asin(e(13)) * 57.3).toFixed(0), (Math.asin(e(14)) * 57.3).toFixed(0), 'give', fig.state.give.toFixed(2), 'bank', fig.ride.channels.inclination.toFixed(2), 'edge', r.edge.toFixed(2));
}
let t0 = performance.now();
for (let i = 0; i < 6000; i++) fig.update(r, r.pos, q, 1 / 60, i / 60);
console.log('ms per frame', ((performance.now() - t0) / 6000).toFixed(4));
