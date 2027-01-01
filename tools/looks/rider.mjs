// Give the inspector the very same cut, joint transforms and coarse cloth as the game. No browser or graphics chip.
import { readFileSync, writeFileSync } from 'node:fs';
import { THREE, Figure, Rider, Walker, orient } from '../rider/headless.mjs';
import { geometry, skier } from '../../src/figure.js';
import { SHEET } from '../../src/motion/cloth.js';
import { slope, skier as onSkis } from '../feel/skis.mjs';

const [, , model, out] = process.argv, config = JSON.parse(readFileSync(model)), bytes = readFileSync(config.mesh),
  shell = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), [count] = new Uint32Array(shell, 0, 1),
  thin = readFileSync(config.thin), board = geometry(shell, config.outfit, new Uint32Array(thin.buffer, thin.byteOffset, thin.length / 4), true), skis = skier(board), { position, normal, skinIndex, skinWeight, uv, net, color, weave } = board.attributes,
  V = THREE.Vector3, forward = new V(1, 0, 0), up = new V(0, 1, 0), M = THREE.Matrix4;
const save = (name, values) => writeFileSync(out + '/' + name, Buffer.from(values.buffer, values.byteOffset, values.byteLength));

function pose({ name, angle, speed, ticks, steer, tuck }) {
  const g = slope(angle), f = new Figure(), dt = 1 / 120, q = new THREE.Quaternion();
  f.dress.cloth.wear(config.outfit);
  // Normally the mesh switches the nets with the boots. A headless figure
  // has no mesh, so the ski pose would still hang over snowboard bindings.
  f.dress.cloth.boots(name === 'ski');
  if (name === 'stand' || name === 'walk') {
    const w = new Walker(g);
    w.place(0, 0, 0);
    w.input.y = speed;
    f.bare = true;
    for (let i = 0; i < ticks; i++) w.step(dt), f.updateWalk(w, dt, i * dt);
    return [f, new V(0, 0, -1)];
  }
  const r = name === 'ski' ? onSkis(g, speed) : new Rider(g);
  r.place(0, 0, 0, speed);
  Object.assign(r.input, { steer, tuck });
  for (let i = 0; i < ticks; i++) r.step(dt), f.update(r, r.pos, orient(r, q), dt, i * dt);
  return [f, r.vel.clone().setY(0).normalize()];
}

// The cubic B-spline in shell.js, without the GPU's four bilinear fetches. Leave out microfolds and caked snow.
function clothAt(sheet, i, out) {
  const x = net.getX(i) - 0.5, y = net.getY(i) - 0.5, part = Math.abs(net.getZ(i));
  out.set(0, 0, 0);
  if (part < 0.001) return out;
  const weights = f => [(1 - f) ** 3 / 6, 2 / 3 - f * f * (1 - f / 2), 2 / 3 - (1 - f) ** 2 * (1 + f) / 2, f ** 3 / 6];
  const a = Math.floor(x), b = Math.floor(y), u = weights(x - a), v = weights(y - b);
  for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
    const s = 4 * (THREE.MathUtils.clamp(b + j - 1, 0, SHEET.height - 1) * SHEET.width + THREE.MathUtils.clamp(a + k - 1, 0, SHEET.width - 1)), w = v[j] * u[k] * part;
    out.x += sheet[s] * w; out.y += sheet[s + 1] * w; out.z += sheet[s + 2] * w;
  }
  return out;
}

// A boot is one run of corners, including the tongue on the shin (as in skier).
const boots = [1, 2].map(b => {
  let first = Infinity, last = -1;
  for (let i = 0; i < board.userData.skis.first; i++) if (skinIndex.getX(i) === b) first = Math.min(first, i), last = i;
  return [first, last];
});
function piece(i, at, gear, body) {
  const b = skinIndex.getX(i), tile = Math.floor(uv.getX(i) * 4) + 4 * Math.floor(uv.getY(i) * 4), part = Math.floor(weave.getZ(i)), y = position.getY(i);
  if (at < gear) return 'gear';
  if (at >= body) {
    if (b === 15) return tile === 7 ? 'lens' : tile === 5 ? 'helmet' : tile === 1 || tile === 0 && y < -0.07 ? 'mask' : 'strap';
    return b === 17 ? 'hood' : 'collar';
  }
  const shoe = boots.findIndex(([a, b]) => i >= a && i <= b);
  if (shoe >= 0) return shoe ? 'otherBoot' : 'boot';
  if (part === 4) return b === 1 ? 'boot' : 'otherBoot';
  if (part === 3) return 'glove';
  if (part === 2) {
    if (b === 13) return 'seat';
    return b === 3 ? 'left' : 'right';
  }
  return b === 7 || b === 9 ? 'sleeve' : 'coat';
}

save('rest.y', Float32Array.from({ length: position.count }, (_, i) => position.getY(i)));
const poses = [], parts = ['background'];
for (const plan of config.poses) {
  const { name } = plan, [f, travel] = pose(plan), g = f.skiing ? skis : board;
  f.root.updateMatrixWorld(true);
  const matrices = f.bones.map(b => b.matrixWorld), vertices = new Float32Array(position.count * 7);
  const p = new V(), n = new V(), d = new V(), m = new M();
  for (let i = 0; i < position.count; i++) {
    m.elements.fill(0);
    for (let j = 0; j < 4; j++) {
      const w = skinWeight.getComponent(i, j);
      if (!w) continue;
      const a = matrices[skinIndex.getComponent(i, j)].elements;
      for (let k = 0; k < 16; k++) m.elements[k] += w * a[k];
    }
    p.fromBufferAttribute(position, i).applyMatrix4(m).add(clothAt(f.dress.cloth.sheet, i, d).applyQuaternion(f.root.quaternion));
    n.fromBufferAttribute(normal, i).transformDirection(m);
    p.toArray(vertices, 7 * i);
    n.toArray(vertices, 7 * i + 3);
    vertices[7 * i + 6] = color.getX(i);
  }
  // Views from four metres actually use the second list. Fit sections on the full shell only.
  const levels = [];
  let total = 0;
  for (const [first, gear, body, head] of g.userData.runs.slice(0, 2)) {
    const start = f.bare ? gear : first, triangles = g.index.array.subarray(start, head), groups = new Uint8Array(triangles.length / 3);
    for (let j = 0; j < triangles.length; j += 3) {
      const part = piece(triangles[j], j + start, gear, body);
      if (!parts.includes(part)) parts.push(part);
      groups[j / 3] = parts.indexOf(part);
    }
    levels.push({ first: total, end: total + groups.length, neck: total + (body - start) / 3, triangles, groups });
    total += groups.length;
  }
  const triangles = new Uint32Array(total * 3), groups = new Uint8Array(total);
  for (const level of levels) {
    triangles.set(level.triangles, level.first * 3);
    groups.set(level.groups, level.first);
  }
  save(name + '.v', vertices);
  save(name + '.t', triangles);
  save(name + '.id', groups);
  const frame = i => new M().extractRotation(matrices[i]).setPosition(new V().setFromMatrixPosition(matrices[i])).toArray();
  const frames = Object.fromEntries(Object.entries(config.frames).map(([key, i]) => [key, frame(i)]));
  const face = forward.clone().applyQuaternion(f.world[14].q).setY(0).normalize(), centre = f.world[13].p.clone().lerp(f.world[15].p, 0.45).lerp(f.root.position, 0.28);
  const views = config.views.map(({ name, yaw, distance, fov, rise = 0, level = 0 }) => {
    let aim = centre.clone(), eye, top = up;
    if (name === 'eyes') {
      eye = f.eye(new V());
      aim = f.world[3].p.clone().lerp(f.world[5].p, 0.5).addScaledVector(face, 0.15);
      top = face;
    } else {
      const dir = name === 'chase' ? travel.clone().negate() : face.clone().applyAxisAngle(up, yaw * Math.PI / 180);
      eye = aim.clone().addScaledVector(dir, distance).addScaledVector(up, rise);
    }
    return { name, fov, aim: aim.toArray(), eye: eye.toArray(), up: top.toArray(), first: levels[level].first, end: name === 'eyes' ? levels[level].neck : levels[level].end };
  });
  poses.push({ name, frames, views, full: levels[0].end });
}
const triangles = (bytes.length - 12 - count * 48) / 6;
writeFileSync(out + '/mesh.json', JSON.stringify({ count, triangles, parts, poses }));
