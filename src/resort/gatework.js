// Draws the entrances of gates.js: posts and arms, ropes, the dark doorway of a closed station, and the signs with the lifts' names. Two drawing calls for all
// lifts together, none far from one. What stands in a hall is part of the hall's own mesh (hallwork.js); only its sign is here.
import * as THREE from 'three/webgpu';
import { attribute, normalLocal, normalize, positionWorld, texture, uv, varying, vec3 } from 'three/tsl';
import { block, join } from './details.js';
import { built } from './stuff.js';
import { rod } from './lifts.js';
import { ARM, POST, hallSign } from './gates.js';
import { lettering } from './lettering.js';

const GALV = [0.24, 0.25, 0.25],
  CAP = [0.36, 0.37, 0.37],
  ROPE = [0.03, 0.032, 0.036],
  DARK = [0.012, 0.013, 0.015],
  FRAME = [0.16, 0.17, 0.175],
  FAR = 420;
function pieces(g, ground) {
  const out = [], turnedBox = (x, y, z, yaw, w, h, d, rgb, dx = 0, dz = 0) => out.push(block(w, h, d, dx, h / 2, dz, rgb).rotateY(-yaw).translate(x, y, z)); // prettier-ignore
  for (const [x, z, yaw, j] of g.posts) {
    const y = ground.height(x, z);
    for (const [w, a, b, d, , , rgb] of POST) turnedBox(x, y + a, z, yaw, 2 * w, b - a, 2 * d, rgb);
    for (const s of [-1, 1]) if (j + (s - 1) / 2 >= 0 && j + (s - 1) / 2 < g.files) turnedBox(x, y + ARM[1], z, yaw, 2 * ARM[0], ARM[2] - ARM[1], 2 * ARM[3], ARM[6], s * ARM[4], ARM[5]);
  }
  for (const [i, [a, b]] of g.ropes.entries()) {
    const ya = ground.height(...a), yb = ground.height(...b), mid = [(a[0] + b[0]) / 2, (ya + yb) / 2 + 0.86, (a[1] + b[1]) / 2]; // prettier-ignore
    for (const [p, y] of i % (g.ropes.length / 2) ? [[b, yb]] : [[a, ya], [b, yb]]) out.push(rod([p[0], y - 0.3, p[1]], [p[0], y + 1.02, p[1]], 0.022, GALV)); // prettier-ignore
    out.push(rod([a[0], ya + 0.95, a[1]], mid, 0.013, ROPE), rod(mid, [b[0], yb + 0.95, b[1]], 0.013, ROPE));
  }
  const { a, b, high, h, w, yaw } = g.sign;
  const top = Math.max(ground.height(...a), ground.height(...b)) + high;
  for (const p of [a, b]) out.push(rod([p[0], ground.height(...p) - 0.4, p[1]], [p[0], top + h, p[1]], 0.045, GALV));
  turnedBox((a[0] + b[0]) / 2, top, (a[1] + b[1]) / 2, yaw, Math.hypot(a[0] - b[0], a[1] - b[1]), h, 0.05, CAP);
  g.plate = { x: (a[0] + b[0]) / 2, y: top + h / 2, z: (a[1] + b[1]) / 2, yaw, w, h, off: 0.032 };
  if (g.door) {
    const { x, z, N, half, y, high } = g.door, turn = Math.atan2(N[0], -N[1]);
    turnedBox(x + N[0] * 0.03, y - 0.5, z + N[1] * 0.03, turn, 2 * half, high + 0.5, 0.02, DARK);
    for (const s of [-1, 1]) turnedBox(x + N[0] * 0.07, y - 0.5, z + N[1] * 0.07, turn, 0.14, high + 0.6, 0.18, FRAME, s * (half + 0.05));
    turnedBox(x + N[0] * 0.07, y + high, z + N[1] * 0.07, turn, 2 * half + 0.24, 0.16, 0.18, FRAME);
  }
  return join(out.map(o => (o.index ? o.toNonIndexed() : o)));
}

export function gatework(resort, basic) {
  const { list } = resort.gates, { ground, t } = resort, own = list.filter(g => !g.hall).sort((a, b) => a.x - b.x), parts = own.map(g => pieces(g, ground)); // prettier-ignore
  const boards = [...own.map(g => ({ ...g.plate, name: g.name })), ...resort.halls.map(h => {
    const { u, v, y, w, h: tall } = hallSign(h), [x, z] = h.place(u, v);
    return { x, y, z, w, h: tall, yaw: Math.atan2(h.out[0], -h.out[1]), off: 0.03, name: h.lift.name, back: true };
  })].sort((a, b) => a.x - b.x); // prettier-ignore
  const finish = attribute('finish', 'vec3'), ranges = [], byName = [...new Set(boards.map(b => b.name))]; // prettier-ignore
  const show = (name, mesh, ranges) => {
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.userData.spots = ranges;
    resort.group.add(mesh);
    resort.seldom.push(mesh);
    resort.batches.push(p => {
      const near = ranges.filter(o => Math.hypot(o.x - p.x, o.z - p.z) < FAR);
      mesh.visible = near.length > 0 || !!mesh.userData.held; // held: src/warm.js
      mesh.userData.spots = near;
      if (near.length) mesh.geometry.setDrawRange(near[0].from, near.at(-1).to - near[0].from);
    });
    return mesh;
  };
  if (parts.length) {
    let from = 0;
    for (const [i, g] of own.entries()) ranges.push({ x: g.x, y: ground.height(g.x, g.z), z: g.z, span: 16, from, to: (from += parts[i].attributes.position.count) });
    show('gates', new THREE.Mesh(join(parts), basic(t, built(t, resort.maps, { rgb: finish }))), ranges);
  }
  // All names on one sheet, each once: plain dark letters on white.
  const ROW = 64, WIDE = 512, down = Math.ceil(byName.length / 2), at = [], P = [], N = [], U = [], where = []; // prettier-ignore
  const sheet = lettering([], (2 * WIDE) / (ROW * down), '#e9eae8', '#1b2733', x => {
    x.fillStyle = '#1b2733';
    for (const [i, name] of byName.entries()) {
      const c = i % 2, r = Math.floor(i / 2); // prettier-ignore
      x.font = 'bold 44px sans-serif';
      const wide = x.measureText(name).width, k = Math.min(1, (WIDE - 24) / wide); // prettier-ignore
      x.save();
      x.translate((c + 0.5) * WIDE, (r + 0.54) * ROW);
      x.scale(k, k);
      x.fillText(name, 0, 0);
      x.restore();
      at.push({ u: (c + 0.5) / 2, v: 1 - (r + 0.5) / down, wide: wide * k });
    }
  }, ROW * down); // prettier-ignore
  for (const b of boards) {
    const c = at[byName.indexOf(b.name)], n = [Math.sin(b.yaw), -Math.cos(b.yaw)], s = [n[1], -n[0]], from = P.length / 3; // prettier-ignore
    // the letters keep their shape: the sheet is cut as wide as the board asks, or the board is as wide as its name
    const w = Math.min(b.w, (b.h * WIDE) / ROW), need = (c.wide + 30) / ROW, h = Math.min(b.h, w / need), half = (w / h) * ROW / 2 / (2 * WIDE); // prettier-ignore
    const quad = (front, w, h, du, dv, cu, cv) => {
      const o = front ? b.off : -b.off, k = front ? 1 : -1; // prettier-ignore
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { // prettier-ignore
        P.push(b.x + n[0] * o + s[0] * i * k * w / 2, b.y + (j * h) / 2, b.z + n[1] * o + s[1] * i * k * w / 2);
        N.push(n[0] * k, 0, n[1] * k);
        U.push(cu + i * du, cv + j * dv);
      }
    }; // prettier-ignore
    quad(true, w, h, Math.min(half, 0.249), 0.48 / down, c.u, c.v);
    if (b.back) quad(false, w, h, 0.001, 0.001, c.u - 0.246, c.v + 0.46 / down);
    where.push({ x: b.x, y: b.y, z: b.z, span: b.w, from, to: P.length / 3 });
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); // prettier-ignore
  const signs = show('gate signs', new THREE.Mesh(g, basic(t, t.shade(texture(sheet, uv()).rgb, normalize(varying(normalLocal)), positionWorld, vec3(0)))), where);
  signs.userData.noCast = true;
}
