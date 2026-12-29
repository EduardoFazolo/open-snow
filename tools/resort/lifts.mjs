import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera } from 'three/webgpu';
import { Ground } from '../../src/ground.js';
import { rig } from '../../src/resort/rope.js';
import { baked } from '../mountain/here.mjs';
const read = name => fs.readFileSync(baked(name));
const ground = new Ground(JSON.parse(read('terrain.json')), new Float32Array(new Uint8Array(read('height_2m.f32')).buffer));
const camera = new PerspectiveCamera(60, 1512 / 982, 0.1, 90000);
camera.position.set(3300, ground.height(3300, 300) + 25, 300);
camera.lookAt(-9000, 2300, 600);
camera.updateMatrixWorld();
const { lifts } = JSON.parse(read('resort.json'));
let measured = 0;
assert.equal(lifts.length, 55);
let ends = 0,
  masts = 0,
  surface = 0;
for (const l of lifts) {
  const r = rig(l, ground);
  assert(r.ride.len > 0 && Number.isFinite(r.ride.len));
  if (!r.paths) {
    assert(['magic_carpet', 'funicular'].includes(l.kind));
    surface++;
    continue;
  }
  for (const pts of [...r.paths.map(p => p.p), ...r.turns]) {
    for (let i = 1; i < pts.length; i++)
      for (let j = 0; j <= 12; j++) {
        const p = pts[i - 1].clone().lerp(pts[i], j / 12);
        assert(p.y > ground.height(p.x, p.z), l.name + ' buried rope ' + p.toArray());
      }
  }
  if (l.heads) {
    // drawn exactly where the laser saw them
    measured += r.masts.length;
    assert.equal(l.heads.length, l.pts.length);
    assert.equal(l.sag.length, l.pts.length - 1);
    r.masts.forEach((m, i) => assert(Math.hypot(...m.center.toArray().map((v, k) => v - l.heads[i + 1][k])) < 0.01, l.name));
  }
  ends += r.ends.length;
  masts += r.masts.length;
  for (const [i, m] of r.ends.entries()) {
    const k = i ? -1 : 0;
    assert.deepEqual(m.p, l.pts.at(k));
    for (const j of [0, 1]) assert(r.turns[i].at(j ? -1 : 0).distanceTo(r.paths[j].p.at(k)) < 1e-6, l.name);
  }
  for (const m of [r.ends[0], ...r.masts, r.ends[1]]) {
    assert(Math.abs(m.s.length() - 1) < 1e-6);
    assert(m.center.y > ground.height(m.p[0], m.p[2]));
    for (const j of [0, 1]) {
      const attachment = m.saddles?.[j][4] ?? m.center.clone().addScaledVector(m.s, j ? -m.gauge : m.gauge);
      assert(
        r.paths[j].p.some(p => p.distanceTo(attachment) < 1e-6),
        l.name,
      );
    }
    const screen = m.center.clone().project(camera);
    if (screen.z < 1 && screen.x > -0.76 && screen.x < -0.48 && Math.abs(screen.y - 0.2) < 0.035)
      console.log(l.name, Math.round((1 + screen.x) * 1512), Math.round((1 - screen.y) * 982));
  }
}
console.log({ lifts: lifts.length, surface, ends, masts, measured });
