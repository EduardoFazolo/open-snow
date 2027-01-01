// The skier on a sheet of pictures, drawn without a browser or graphics chip: for poses and timing. His own shape (no cloth moving), flat light, his shadow where the sun throws it.
//   node tools/rider/skisheet.mjs <scene> <view> <out.png> [from] [every] [how many]      scenes: see SCENES below; views: behind, side, front, close, eyes, top
import { readFileSync, writeFileSync } from 'node:fs';
import { THREE, Figure, orient } from './headless.mjs';
import { png } from './sketch.mjs';
import { geometry, skier as onSkis } from '../../src/figure.js';
import { dyes, PARTS } from '../../src/motion/wardrobe.js';
import { bent, lens as eyesOn } from '../../src/motion/ski.js';
import { slope, skier } from '../feel/skis.mjs';

const beat = (t, long) => Math.sign(Math.sin((2 * Math.PI * t) / long));
/** What lies under him, how fast he comes, what he does. */
export const SCENES = {
  long: { deg: 16, v: 15, keys: (r, t) => { r.input.steer = beat(t, 3.4); r.input.tuck = 1; } },
  turns: { deg: 16, v: 11, keys: (r, t) => (r.input.steer = beat(t, 2.8)) },
  short: { deg: 24, v: 8, keys: (r, t) => (r.input.steer = beat(t, 1.4)) },
  slow: { deg: 9, v: 4, keys: (r, t) => (r.input.steer = 0.7 * beat(t, 3.6)) },
  straight: { deg: 10, v: 9, keys: () => {} },
  tuck: { deg: 18, v: 18, keys: (r, t) => (r.input.tuck = t > 0.6 ? 1 : 0) },
  stop: { deg: 15, v: 14, keys: (r, t) => (r.input.brake = t > 0.6 ? 1 : 0) },
  plough: { deg: 8, v: 4, keys: (r, t) => (r.input.brake = t > 0.6 ? 0.6 : 0) },
  skate: { deg: 1, v: 3.5, keys: r => (r.input.tuck = 1) },
  pole: { deg: 0, v: 0, keys: r => (r.input.tuck = 1) },
  across: { deg: 25, v: 0, heading: 1.45, keys: () => {} },
  halt: { deg: 22, v: 6, keys: (r, t) => (r.input.brake = t > 0.3 && t < 3 ? 1 : 0) }, // to a stop on a steep hill, he stands there, and off again
  offsteep: { deg: 22, v: 0, heading: 1.45, game: [[1, p => p.strap()]] },
  onsteep: { deg: 22, v: 0, heading: 1.45, afoot: true, game: [[1, p => p.strap()]] },
  stand: { deg: 6, v: 0, heading: 1.45, keys: () => {} },
  jump: { deg: 16, v: 14, keys: (r, t) => (r.input.jump = t > 0.4 && t < 0.9) },
  grab: { deg: 16, v: 16, keys: (r, t) => { r.input.jump = t > 0.4 && t < 1; if (!r.grounded) { if (!r.high) (r.high = true), (r.vel.y += 5); r.input.jump = r.air > 0.15; r.input.grab = process.env.KIND || 'mute'; } } }, // KIND=indy: another one
  fall: { deg: 16, v: 13, falls: { cause: 'edge', spin: [2.5, 0, 1.5] }, keys: (r, t) => (r.input.steer = beat(t, 2.8)) },
  crash: { deg: 20, v: 19, falls: { cause: 'speed', spin: [-1, 1, 5] }, keys: () => {} },
  slip: { deg: 8, v: 5, falls: { cause: 'edge', spin: [-2, 0, 0] }, keys: () => {} },
  back: { deg: 14, v: 9, keys: (r, t) => { if (t < 0.02) { r.about = Math.PI; } } },
  // the game itself, with its keys: [s, what happens]
  off: { deg: 8, v: 0, heading: 1.45, game: [[1, p => p.strap()]] },
  on: { deg: 8, v: 0, heading: 1.45, afoot: true, game: [[1, p => p.strap()]] },
  flat: { deg: 0, v: 0, afoot: true, game: [[1, p => p.strap()], [4.5, p => p.strap()]] },
  wheel: { deg: 8, v: 0, heading: 1.45, game: [[1, p => p.wear('walk')], [2.5, p => p.wear('skis')]] },
  slides: { deg: 6, v: 3.6, game: [[0.4, p => p.strap()]] }, // he asks for it while he still glides
  walk: { deg: 4, v: 0, afoot: true, game: [[0.6, p => (p.input.keys = new Set(['KeyW']))]] },
  run: { deg: 4, v: 0, afoot: true, game: [[0.6, p => (p.input.keys = new Set(['KeyW', 'ShiftLeft']))]] },
  schuss: { deg: 8, v: 12, game: [[0.5, p => (p.input.keys = new Set(['KeyW']))]] },
  chair: { deg: 0, v: 0, seat: 'chair_lift', keys: () => {} },
  cabin: { deg: 0, v: 0, seat: 'gondola', cabin: { stand: true }, keys: () => {} },
  bench: { deg: 0, v: 0, seat: 'gondola', cabin: { stand: false }, keys: () => {} },
};
/** The game without a browser on a hill, skis on or beside him. */
export async function game({ deg, v = 0, heading = 0, afoot }) {
  globalThis.addEventListener ??= () => {};
  Object.assign(document, { addEventListener() {}, pointerLockElement: null });
  const { Play } = await import('../../src/play.js'), { CRAFTS } = await import('../../src/crafts/index.js'), hill = slope(deg), resort = { trees: new Float32Array(0), boxes: [], bg: new Map(), cellAt: () => null, collide: () => 0, data: { lifts: [] }, strands: [], masts: [], pressed: null },
    play = new Play(hill, {}, new THREE.PerspectiveCamera(71, 16 / 9), { addEventListener() {} }, resort);
  play.figure.ahead = { value: 0 }; // what the game shows of himself through his own eyes is seen here too
  play.hands.loads = []; play.rider.mount(CRAFTS.skis); play.start(0, 0, heading, v); play.update(0);
  if (afoot) play.wear('walk'), (play.walker.yaw = play.walker.body = heading);
  return { play, hill };
}
const file = readFileSync(new URL('../../public/rider/shell.bin', import.meta.url)), g = geometry(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 'own', null, true), s = onSkis(g);
const P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, UV = g.attributes.uv, slot = g.attributes.weave, N = P.count;
const [first, gearEnd, bodyEnd, headEnd] = s.userData.runs[0], F = s.index.array.subarray(first, headEnd);
const PAINT = [[48, 59, 70], [80, 95, 107], [59, 66, 73], [233, 96, 37], [232, 95, 36], [231, 228, 217], [88, 99, 107], [28, 48, 68], [53, 49, 47], [72, 89, 87], [188, 148, 102], [53, 47, 47], [150, 70, 40], [135, 87, 66], [255, 188, 76], [34, 45, 57]];
const dye = dyes('own', true), lin = c => (c / 255) ** 2.2;
const color = i => { const t = Math.floor(UV.getX(i) * 4) + 4 * Math.floor(UV.getY(i) * 4), k = dye[16 * Math.floor(slot.getZ(i) + 0.01) + t]; return PAINT[t].map((c, j) => lin(c) * k[j]); };
const at = new Float32Array(3 * N), px = new Float32Array(3 * N), M = [];

export function draw(fig, cam, w, h, { eyes = false, height }) {
  fig.root.updateMatrixWorld(true);
  fig.bones.forEach((b, i) => (M[i] = b.matrixWorld.elements));
  cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const e = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, sun = new THREE.Vector3(0.5, 0.75, 0.42).normalize();
  const depth = new Float32Array(w * h).fill(1e9), out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set([150 + (y * 40) / h, 178 + (y * 30) / h, 212], 3 * (y * w + x));
  for (let i = 0; i < N; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    let X = 0, Y = 0, Z = 0;
    for (let k = 0; k < 4; k++) { const q = W.getComponent(i, k); if (!q) continue; const o = M[I.getComponent(i, k)]; X += q * (o[0] * x + o[4] * y + o[8] * z + o[12]); Y += q * (o[1] * x + o[5] * y + o[9] * z + o[13]); Z += q * (o[2] * x + o[6] * y + o[10] * z + o[14]); }
    at.set([X, Y, Z], 3 * i);
    const q = e[3] * X + e[7] * Y + e[11] * Z + e[15];
    px.set([((e[0] * X + e[4] * Y + e[8] * Z + e[12]) / q * 0.5 + 0.5) * w, (0.5 - (e[1] * X + e[5] * Y + e[9] * Z + e[13]) / q * 0.5) * h, q], 3 * i);
  }
  // his shadow on the snow, in a picture of its own
  const n = 420, fine = 0.0125, dark = new Uint8Array(n * n), c = fig.root.position;
  const throws = i => { let x = at[3 * i], y = at[3 * i + 1], z = at[3 * i + 2]; for (let k = 0; k < 3; k++) { const over = y - height(x, z); x -= (sun.x / sun.y) * over; z -= (sun.z / sun.y) * over; y -= over; } return [(x - c.x) / fine + n / 2, (z - c.z) / fine + n / 2]; };
  const shade = new Float32Array(2 * N); for (let i = 0; i < N; i++) shade.set(throws(i), 2 * i);
  for (let t = 0; t < F.length; t += 3) {
    const [x0, y0, x1, y1, x2, y2] = [0, 1, 2].flatMap(k => [shade[2 * F[t + k]], shade[2 * F[t + k] + 1]]), D = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    for (let y = Math.max(0, Math.floor(Math.min(y0, y1, y2))); y <= Math.min(n - 1, Math.max(y0, y1, y2)); y++) for (let x = Math.max(0, Math.floor(Math.min(x0, x1, x2))); x <= Math.min(n - 1, Math.max(x0, x1, x2)); x++) {
      const a = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / D, b = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / D;
      if (a >= -0.1 && b >= -0.1 && a + b <= 1.1) dark[y * n + x] = 1;
    }
  }
  const ray = new THREE.Vector3(), inv = new THREE.Matrix4().multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse), o = cam.position;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // the snow: found along each ray
    ray.set((2 * (x + 0.5)) / w - 1, 1 - (2 * (y + 0.5)) / h, 0.5).applyMatrix4(inv).sub(o).normalize();
    let t = 0, hit = false;
    for (let k = 0, step = 0.05; t < 60; k++, step *= 1.12) { // outwards until it is under the snow, then halved back to its face
      const over = s => o.y + ray.y * s - height(o.x + ray.x * s, o.z + ray.z * s);
      if (over(t + step) > 0) { t += step; continue; }
      let lo = t, hi = t + step;
      for (let j = 0; j < 14; j++) { const mid = (lo + hi) / 2; over(mid) > 0 ? (lo = mid) : (hi = mid); }
      t = hi; hit = true; break;
    }
    if (!hit) continue;
    const X = o.x + ray.x * t, Z = o.z + ray.z * t, i = y * w + x, u = Math.round((X - c.x) / fine + n / 2), v = Math.round((Z - c.z) / fine + n / 2), s = u >= 0 && v >= 0 && u < n && v < n && dark[v * n + u], tile = (Math.floor(X) + Math.floor(Z)) & 1 ? 0 : 6;
    ray.applyMatrix4(cam.matrixWorldInverse.clone().setPosition(0, 0, 0));
    depth[i] = -ray.z * t; out.set(s ? [150, 168, 200] : [226 + tile, 232 + tile, 242 + tile], 3 * i);
  }
  for (let t = 0; t < F.length; t += 3) {
    const [a, b, d] = [3 * F[t], 3 * F[t + 1], 3 * F[t + 2]];
    if (eyes) { const m = I.getX(F[t]); if (fig.ahead?.value === 1 || (fig.ahead?.value === 0 ? !(fig.walking && fig.outside) && m > 14.5 && m < 16.5 : !(m < 2.5 || (m > 6.5 && m < 12.5) || (m > 17.5 && m < 25.5)))) continue; } // looking down at himself he is all there, but for his head
    if (px[a + 2] < 0.12 || px[b + 2] < 0.12 || px[d + 2] < 0.12) continue;
    const x0 = px[a], y0 = px[a + 1], x1 = px[b], y1 = px[b + 1], x2 = px[d], y2 = px[d + 1], D = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (D >= -1e-6) continue; // its back
    const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2], vx = at[d] - at[a], vy = at[d + 1] - at[a + 1], vz = at[d + 2] - at[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    const light = 0.75 + 1.9 * Math.max(0, (nx * sun.x + ny * sun.y + nz * sun.z) / l) + (0.35 * ny) / l, rgb = color(F[t]).map(c => Math.min(255, 255 * (c * light) ** (1 / 2.2)));
    for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); y <= Math.min(h - 1, Math.max(y0, y1, y2)); y++) for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); x <= Math.min(w - 1, Math.max(x0, x1, x2)); x++) {
      const u = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / D, v = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / D;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = px[a + 2] * (1 - u - v) + px[b + 2] * u + px[d + 2] * v, i = y * w + x;
      if (z < depth[i]) (depth[i] = z), out.set(rgb, 3 * i);
    }
  }
  return out;
}
/** Runs a scene; each(fig, r, t, hill, cam) after every picture. */
export async function run(name, seconds, each, fps = 60, first = false) {
  if (SCENES[name].game || (first && !SCENES[name].falls && !SCENES[name].seat)) { // his own eyes are always those of the game
    const { play, hill } = await game(SCENES[name]), fig = play.figure, todo = [...(SCENES[name].game ?? [])], hands = SCENES[name].keys;
    play.manual = !!hands;
    fig.dress.cloth.update = fig.dress.snow.update = () => {};
    if (first) (play.behind = false), play.walking ? (play.first = true) : play.toggleView();
    else play.behind = true;
    for (let i = 0, t = 0; t < seconds; i++) {
      t += 1 / fps;
      while (todo.length && todo[0][0] <= t) todo.shift()[1](play);
      if (hands) Object.assign(play.rider.input, { steer: 0, tuck: 0, brake: 0, jump: false, grab: '' }), hands(play.rider, t);
      play.update(play.pace?.(1 / fps) ?? 1 / fps);
      play.input.tapped.clear();
      if (each(fig, play.rider, t, hill, play.cam) === false) break;
    }
    return;
  }
  const { deg, v, keys, heading = 0, make, falls } = SCENES[name], hill = make?.() ?? slope(deg), r = skier(hill, v, heading), fig = new Figure(), q = new THREE.Quaternion();
  fig.dress.cloth.update = fig.dress.snow.update = () => {};
  fig.first = first;
  fig.seat = SCENES[name].seat ?? null; fig.cabin = SCENES[name].cabin ?? null;
  for (let i = 0, t = 0; t < seconds; i++) {
    if (falls && t > 1 && !r.fell) (r.fell = true), (fig.ground = r.ground), fig.fall({ vel: r.vel.clone(), ...falls, spin: new THREE.Vector3(...falls.spin) });
    const down = fig.ragdoll.active;
    if (down) (t += 1 / fps), (fig.ragdoll.hurry = +(process.env.HURRY ?? 1));
    else for (let k = 0; k < 120 / fps; k++) (keys(r, t), r.step(1 / 120), (t += 1 / 120));
    if (r.up) Object.assign(r.input, { steer: 0, tuck: 0 });
    orient(r, q);
    fig.update(r, r.pos, q, 1 / fps, t);
    if (down) {
      const f = fig.ragdoll;
      r.pos.copy(f.center); r.pos.y = r.ground.height(r.pos.x, r.pos.z); r.vel.copy(f.velocity);
      if (!f.active) (r.up = t), r.place(f.center.x, f.center.z, f.heading, 0);
    }
    if (each(fig, r, t, hill) === false) break;
  }
}
const VIEW = {
  behind: (cam, c, f, s) => (cam.position.copy(c).addScaledVector(f, -3.6).addScaledVector(s, 0.5), cam.position.setY(c.y + 1.1)),
  side: (cam, c, f, s) => (cam.position.copy(c).addScaledVector(s, 3.7).addScaledVector(f, 0.3), cam.position.setY(c.y + 0.55)),
  front: (cam, c, f, s) => (cam.position.copy(c).addScaledVector(f, 3.8).addScaledVector(s, 0.7), cam.position.setY(c.y - 0.1)),
  close: (cam, c, f, s) => (cam.position.copy(c).addScaledVector(f, 1.3).addScaledVector(s, 1.5), cam.position.setY(c.y + 0.2)),
  top: (cam, c, f) => (cam.position.copy(c).addScaledVector(f, -0.6), cam.position.setY(c.y + 4.2)),
};
if (process.argv[1]?.endsWith('skisheet.mjs')) {
  const [, , scene = 'turns', view = 'behind', file = '/tmp/ski.png', from = 1, every = 0.2, many = 10] = process.argv, eyes = view === 'eyes', w = eyes ? 640 : 420, h = eyes ? 400 : 480, cols = eyes ? 3 : 5, rows = Math.ceil(many / cols), sheet = Buffer.alloc(cols * w * rows * h * 3, 255);
  const cam = new THREE.PerspectiveCamera(eyes ? 71 : 34, w / h, 0.05, 90), look = new THREE.Vector3(NaN), c = new THREE.Vector3(), f = new THREE.Vector3(), side = new THREE.Vector3(), eye = new THREE.Vector3();
  let k = 0;
  await run(scene, 60, (fig, r, t, hill, lens) => {
    f.set(0, 0, -1); side.set(1, 0, 0);
    if (scene === 'stand' || SCENES[scene].heading) (f.set(1, 0, 0), side.set(0, 0, 1));
    if (SCENES[scene].seat) (f.set(0, 0, -1), side.set(1, 0, 0));
    c.copy(fig.root.position); c.y += 0.72;
    if (SCENES[scene].falls && t > 1) c.copy(fig.world[13].p), (c.y += 0.1);
    Number.isNaN(look.x) ? look.copy(c) : look.lerp(c, 0.35);
    if (t < +from + k * every - 1e-6) return;
    if (eyes && lens) cam.position.copy(lens.position), cam.quaternion.copy(lens.quaternion);
    else if (eyes) {
      fig.eye(eye);
      const EYE = eyesOn(bent(fig.world[14].q, r.normal)), h = r.heading, slopes = Math.asin(r.vel.y / Math.max(r.vel.length(), 0.5)) * 0.62 - 0.1;
      cam.position.set(eye.x + Math.sin(h) * EYE.back, eye.y + EYE.up, eye.z - Math.cos(h) * EYE.back);
      cam.rotation.set(slopes - EYE.down, -h, 0, 'YXZ');
    } else { VIEW[view](cam, c, f, side); cam.position.y = Math.max(cam.position.y, hill.height(cam.position.x, cam.position.z) + 0.25); cam.lookAt(c); }
    const pic = draw(fig, cam, w, h, { eyes, height: hill.height }), x = (k % cols) * w, y = Math.floor(k / cols) * h;
    for (let j = 0; j < h; j++) pic.copy(sheet, 3 * ((y + j) * cols * w + x), 3 * j * w, 3 * (j + 1) * w - 3);
    return ++k < many;
  }, 60, eyes);
  writeFileSync(file, png(sheet, cols * w, rows * h));
}
