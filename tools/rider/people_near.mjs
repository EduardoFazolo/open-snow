// The body for the nearest few: the rider's own model once more, four times finer than the others, with the cloth as it hangs on him when he stands (cloth.js), its folds,
// and a face for those without goggles. Called by people.mjs, lies at the end of public/people/people.bin. src/people/near.js moves it, with bones.
//
// One body for all: board and bindings, skis and poles are all on it, and what somebody does not have hangs on a bone that is nothing.
// Every corner also knows where it is on the coarse body (`from`), so that nothing jumps when somebody comes closer.
import { THREE, Figure, Walker } from './headless.mjs';
import { folds } from '../../src/motion/sewn.js';
import { SHEET } from '../../src/motion/cloth.js';
import { bareHead } from './street.mjs';
const { Vector3: V, Matrix4: M4 } = THREE, { sin, cos, PI, abs, max, min, floor, exp, sqrt, hypot, round } = Math;
export const REACH = 1.2, SHIFT = 0.127; // metres: the largest place a corner can have, and how far it can be from its place on the coarse body
const BODY = 19000, GEAR = 1500, W = SHEET.width;
const soft = (x, a, b) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));

/** He has stood still for a while: where his bones are and how the cloth hangs. */
function standing() {
  const f = new Figure(), w = new Walker({ surface: (x, z, k) => +!k, height: () => 0, normal: (x, z, n) => n.set(0, 1, 0), sample: () => ({ y: 0, gx: 0, gz: 0 }) });
  w.place(0, 0, 0);
  for (let i = 0; i < 400; i++) w.step(1 / 60), f.updateWalk(w, 1 / 60, 0.3);
  return { bones: f.bones.map(b => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.y })), sheet: f.dress.cloth.sheet, strain: f.dress.cloth.strain };
}
/** A smooth curve through the net, as shell.js reads it. */
function smoothAt(map, u, v, out) {
  const x = u - 0.5, y = v - 0.5, i = floor(x), j = floor(y), b = t => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], bx = b(x - i), by = b(y - j);
  out.fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const o = 4 * (min(SHEET.height - 1, max(0, j - 1 + r)) * W + min(W - 1, max(0, i - 1 + c))), k = bx[c] * by[r]; for (let a = 0; a < 3; a++) out[a] += k * map[o + a]; }
  return out;
}
const image = folds().image.data, PIC = 512, LAYER = 3 * PIC * PIC * 4;
/** The sheet of creases, a little rounded: finer than the corners lie apart it would only be noise. */
function crease(u, v, out) {
  const x = (((u % 1) + 1) % 1) * PIC, y = (((v % 1) + 1) % 1) * PIC, R = 9;
  out.fill(0);
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const o = LAYER + 4 * (((floor(y + (a * R) / 2) + PIC) % PIC) * PIC + ((floor(x + (b * R) / 2) + PIC) % PIC)), k = [1, 2, 3, 2, 1][a + 2] * [1, 2, 3, 2, 1][b + 2] / 81; for (let c = 0; c < 4; c++) out[c] += (k * image[o + c]) / 255; }
  return out;
}

export function near({ M, g, count, shell, gearEnd, outside, posed, kindOf, KIND, boarder, skier, TURN, low }) {
  const { position: P, normal: N, skinIndex: SI, skinWeight: SW, color: SH, net: NET, pleat: PL, uv: UV, weave: WV } = g.attributes, { bones, sheet, strain } = standing(), mats = bones.map(o => new M4().compose(o.p, o.q, new V(1, o.s, 1))), all = Array.from({ length: count }, (_, i) => i);
  // ---- the cloth: off the skinned shape by what the net is off, and then the folds
  const bare = posed(bones, all, false), at = bare.slice(), turned = new Float32Array(3 * count), lift = new Float32Array(count), dark = new Float32Array(count).fill(1), D = [0, 0, 0], F = [0, 0, 0, 0], v = new V(), n = new V();
  for (let i = 0; i < count; i++) {
    n.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = SW.array[4 * i + k]; if (w) n.addScaledVector(v.set(N.getX(i), N.getY(i), N.getZ(i)).transformDirection(mats[SI.array[4 * i + k]]), w); }
    n.normalize().toArray(turned, 3 * i);
    const part = abs(NET.getZ(i));
    if (part < 0.001) continue;
    smoothAt(sheet, NET.getX(i), NET.getY(i), D);
    for (let k = 0; k < 3; k++) at[3 * i + k] += D[k] * part;
    const pleat = PL.array[PL.offset + i * PL.data.stride];
    if (pleat > 5) continue;
    const [a, b, c] = smoothAt(strain, NET.getX(i), NET.getY(i), D), askew = c / 2, mean = (a + b) / 2, s = [a, b, mean + askew, mean - askew].map(q => max(q, 0) + 0.02), most = max(...s), own = soft(part, 0.2, 0.9);
    const depth = s.map(q => min(0.017, sqrt(q) * (q / most) ** 2 * 0.05) * own);
    crease((NET.getX(i) - 1.5) * pleat, (NET.getY(i) * 0.0635) / 0.55, F);
    const up = depth.reduce((q, d, k) => q + d * (F[k] - 0.26), 0);
    lift[i] = up * 1.7 * Math.sign(NET.getZ(i)); // a lining follows its cloth
    dark[i] = min(1.06, max(0.7, 1 + up * 40));
  }
  // The jacket was modelled with its sleeves set on like pipes. Shoulders: sleeve and coat both lie on one round shape there, from the collar out and down over the arm.
  const chest = mats[14], home = chest.clone().invert(), a0 = new V(), a1 = new V(), round1 = new Float32Array(count), smooth = new Float32Array(3 * count), arms = [8, 10].map(b => [new V(0, 0.57, 0), new V(0, 0.3, 0)].map(q => q.applyMatrix4(mats[b]).applyMatrix4(home)));
  const pipe = (q, a, b, r) => { const d = a1.subVectors(b, a), t = min(1, max(0, a0.subVectors(q, a).dot(d) / d.lengthSq())); return a0.addScaledVector(d, -t).length() - r; }, join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - (h * h * k) / 4; };
  const NECK = new V(0, 0.45, 0), GIRDLE = [-1, 1].map(s => new V(0, 0.432, 0.165 * s));
  const shape = q => { const i = q.z < 0 ? 0 : 1; return join(join(pipe(q, ...arms[i], 0.077), pipe(q, NECK, GIRDLE[i], 0.088), 0.06), q.y > 0.4 ? (hypot(q.x * 1.38, (q.y - 0.4) * 1.5, q.z) - 0.2) * 0.8 : (hypot(q.x * 1.38, q.z) - 0.2) * 0.8, 0.06); };
  const slope = (q, out) => { const e = 0.002, f = [0, 0, 0], c = ['x', 'y', 'z']; c.forEach((k, j) => { q[k] += e; f[j] = shape(q); q[k] -= 2 * e; f[j] -= shape(q); q[k] += e; }); return out.set(...f).normalize(); };
  for (let i = 0; i < count; i++) {
    const b = SI.getX(i);
    if (![7, 8, 9, 10, 14, 16, 28].includes(b)) continue;
    v.fromArray(at, 3 * i).applyMatrix4(home);
    const z = abs(v.z), much = soft(z, 0.095, 0.145) * soft(v.y, 0.33, 0.41);
    if (!much || v.y < 0.3) continue;
    const q = v.clone(), out = NET.getZ(i) > 0 ? 0 : -0.012;
    for (let k = 0; k < 6; k++) { const d = shape(q) - out; q.addScaledVector(slope(q, n), -d * 0.9); }
    slope(q, n).transformDirection(chest).multiplyScalar(Math.sign(NET.getZ(i)) || 1).toArray(smooth, 3 * i);
    round1[i] = much, (lift[i] *= 1 - 0.6 * much);
    v.lerp(q, much).applyMatrix4(chest).toArray(at, 3 * i);
  }
  // What runs under the jacket keeps well inside it, and zips and patches lie clear on top.
  for (let i = 0; i < count; i++) {
    const b = SI.getX(i), row = NET.getY(i), under = b === 13 ? 0.014 : b === 3 || b === 5 || b === 4 || b === 6 ? 0.009 * soft(((row % 15) - 1.5) / 12, 0.68, 0.8) : 0, on = b > 6 && b !== 13 && kindOf(i) === KIND.trim ? 0.0035 : 0, out = b === 13 ? 1 : Math.sign(NET.getZ(i));
    if (under || on) for (let k = 0; k < 3; k++) at[3 * i + k] += turned[3 * i + k] * out * (on - under);
  }
  // Corners at the same place share their light, unless there is a real edge between them.
  const flock = new Map(), one = new Uint32Array(count), kinds = all.map(kindOf);
  for (let i = 0; i < count; i++) {
    const key = [0, 1, 2].map(k => round(bare[3 * i + k] * 2500)).join() + '|' + kinds[i] + '|' + [N.getX(i), N.getY(i), N.getZ(i)].map(q => round(q * 2)).join();
    one[i] = flock.get(key) ?? (flock.set(key, i), i);
  }
  const whole = shell.map(i => one[i]);
  const light = () => {
    const sum = new Float32Array(3 * count), a = new V(), b = new V(), c = new V();
    for (let t = 0; t < whole.length; t += 3) {
      const [i, j, k] = [whole[t], whole[t + 1], whole[t + 2]];
      a.fromArray(at, 3 * i), b.fromArray(at, 3 * j).sub(a), c.fromArray(at, 3 * k).sub(a), b.cross(c);
      for (const o of [i, j, k]) (sum[3 * o] += b.x), (sum[3 * o + 1] += b.y), (sum[3 * o + 2] += b.z);
    }
    // neighbours that only differ in cloth or in the painting join their light too
    const by = new Map();
    for (let i = 0; i < count; i++) if (one[i] === i) { const key = [0, 1, 2].map(k => round(bare[3 * i + k] * 2500)).join(); (by.get(key) ?? (by.set(key, []), by.get(key))).push(i); }
    const out = turned.slice();
    for (const l of by.values()) for (const i of l) {
      if (abs(NET.getZ(i)) < 0.001) continue;
      n.set(0, 0, 0), a.fromArray(turned, 3 * i);
      for (const j of l) if (b.fromArray(turned, 3 * j).dot(a) > 0.6) n.add(c.fromArray(sum, 3 * j));
      if (n.lengthSq() > 0) n.normalize(), n.dot(a) > 0.1 && (round1[i] && n.lerp(b.fromArray(smooth, 3 * i), 0.8 * round1[i]).normalize(), n.toArray(out, 3 * i));
    }
    return out;
  };
  let normals = light();
  for (let i = 0; i < count; i++) if (lift[one[i]]) for (let k = 0; k < 3; k++) at[3 * i + k] += normals[3 * one[i] + k] * lift[one[i]];
  normals = light();

  // ---- what can be seen, with its neighbours, and thinned out
  const seen = new Set();
  for (const [index, poses] of [[shell, [0, 4, 12, TURN, TURN + 1, TURN + 3].map(k => boarder[k])], [shell.slice(gearEnd), [2, 6, TURN, TURN + 1, TURN + 3].map(k => skier[k])]]) for (const i of outside(index, poses)) seen.add(one[i]);
  // Not the cords, the pulls of the zips, the piping of the hood and the stripes down the trousers: at this size they are only splinters in the air.
  const up = all.slice(), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, places = new Map(), size = new Map();
  for (let i = 0; i < count; i++) { const key = [0, 1, 2].map(k => round(bare[3 * i + k] * 5000)).join() + '|' + floor(WV.getZ(i) + 0.01); places.has(key) ? (up[root(i)] = root(places.get(key))) : places.set(key, i); }
  for (let t = 0; t < shell.length; t += 3) (up[root(shell[t])] = root(shell[t + 1])), (up[root(shell[t + 1])] = root(shell[t + 2]));
  for (let t = 0; t < shell.length; t += 3) size.set(root(shell[t]), (size.get(root(shell[t])) ?? 0) + 1);
  const small = i => { const part = floor(WV.getZ(i) + 0.01), n = size.get(root(i)); return part === 1 ? n <= 100 : part === 2 && (n < 200 || (n === 300 && UV.getX(i) < 0.25)); };
  const thin = (from, to, target, error) => {
    const list = [];
    for (let t = from; t < to; t += 3) { const c = [whole[t], whole[t + 1], whole[t + 2]]; if (!small(c[0]) && c.some(i => seen.has(i)) && new Set(c).size === 3) list.push(...c); }
    const more = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) more.set([normals[3 * i], normals[3 * i + 1], normals[3 * i + 2], kinds[i] * 0.7, dark[i] * SH.getX(i), SI.getX(i) * 0.05], 6 * i);
    const [out, off] = M.simplifyWithAttributes(Uint32Array.from(list), at, 3, more, 6, [0.4, 0.4, 0.4, 1, 0.1, 0.4], null, target * 3, error, ['ErrorAbsolute', 'Prune', 'Permissive']);
    console.log('near: of', list.length / 3, 'triangles', out.length / 3, 'off', off.toFixed(4));
    return [...out];
  };
  const tris = [...thin(0, gearEnd, GEAR, 0.02), ...thin(gearEnd, shell.length, BODY, 0.02)];

  // ---- corners back in the frames of their bones
  const no = new Map(), corners = [], index = [], back = new M4(), sum = new Float64Array(16), hat = new V(), eye = new V();
  const add = c => corners.push(c) - 1;
  for (const i of tris) {
    if (!no.has(i)) {
      sum.fill(0);
      for (let k = 0; k < 4; k++) { const w = SW.array[4 * i + k], e = mats[SI.array[4 * i + k]].elements; if (w) for (let q = 0; q < 16; q++) sum[q] += w * e[q]; }
      back.fromArray(sum).invert();
      const p = v.fromArray(at, 3 * i).applyMatrix4(back).toArray(), d = n.fromArray(normals, 3 * i).transformDirection(back).toArray(), kind = kinds[i], bone = SI.getX(i);
      const from = [P.getX(i) - p[0], P.getY(i) - p[1], P.getZ(i) - p[2]];
      let h = p, head = 0;
      if (bone === 15) h = bareHead(hat.set(...p), kind, KIND) === 1 || kind === KIND.steel ? hat.set(...p).multiplyScalar(0.45).toArray() : hat.toArray();
      if (bone === 15 && kind === KIND.helmet) {
        // wool lies close to the head, with a turned-up rim; `from` leads back to the wider one of the others
        const q = eye.set(p[0] + 0.02, p[1] - 0.01, p[2]).normalize(), rim = 1 + 0.045 * soft(0.32 - q.y, 0, 0.06), l = rim / hypot(q.x / 0.126, q.y / (q.y > 0 ? 0.135 : 0.11), q.z / 0.101), f = [-0.02 + q.x * l, 0.01 + q.y * l, q.z * l];
        for (let k = 0; k < 3; k++) from[k] = h[k] - f[k];
        (h = f), (head = 1);
      }
      if (kind === KIND.mask) { // under the chin of a bare face it is his neck
        const q = eye.set(p[0] + 0.012, p[1], p[2]), r = hypot(q.x / 0.1, q.y / 0.135, q.z / 0.08);
        if (bone === 15) h = r > 0.86 ? q.multiplyScalar(0.86 / r).add(hat.set(-0.012, 0, 0)).toArray() : p;
      }
      no.set(i, add({ p, h, d, from, d0: [N.getX(i), N.getY(i), N.getZ(i)], b: [0, 1, 2, 3].map(k => SI.array[4 * i + k]), w: [0, 1, 2, 3].map(k => SW.array[4 * i + k]), kind, shade: min(1, SH.getX(i) * dark[i]), paint: 0, head }));
    }
    index.push(no.get(i));
  }

  // ---- skis and poles
  const made = (p, d, bone, kind) => add({ p, h: p, d, from: [0, 0, 0], d0: d, b: [bone, 0, 0, 0], w: [1, 0, 0, 0], kind, shade: 1, paint: 0 });
  const bar = (rows, bone, kind, side = kind) => { // rows of four corners, each long side with its own light, smooth along its length
    for (let k = 0; k < 4; k++) {
      const at = rows.map((r, i) => {
        const a = r[k], b = r[(k + 1) % 4], q = rows[min(i + 1, rows.length - 1)][k].clone().sub(rows[max(i - 1, 0)][k]), d = b.clone().sub(a).normalize().cross(q).normalize().negate();
        if (!(d.lengthSq() > 0.5)) d.set(0, k ? -1 : 1, 0);
        return [a, b].map(p => made(p.toArray(), d.toArray(), bone, k === 0 ? kind : side));
      });
      for (let i = 1; i < at.length; i++) index.push(at[i - 1][0], at[i - 1][1], at[i][1], at[i - 1][0], at[i][1], at[i][0]);
    }
    for (const [r, s] of [[rows[0], 1], [rows.at(-1), -1]]) { const d = r[1].clone().sub(r[0]).cross(r[3].clone().sub(r[0])).normalize().multiplyScalar(-s); if (!(d.lengthSq() > 0.5)) continue; const c = r.map(p => made(p.toArray(), d.toArray(), bone, side)); index.push(c[0], c[1], c[2], c[0], c[2], c[3]); }
  };
  const round8 = (list, bone, kind) => { // [height, radius]: a turned piece
    const S = 8, ring = list.map(([y, r], i) => { const [y0, r0] = list[max(i - 1, 0)], [y1, r1] = list[min(i + 1, list.length - 1)], l = hypot(y1 - y0, r1 - r0) || 1; return Array.from({ length: S }, (_, k) => { const a = (2 * PI * k) / S; return made([r * cos(a), y, r * sin(a)], [(cos(a) * abs(y1 - y0)) / l, (r0 - r1) / l * Math.sign(y1 - y0 || 1), (sin(a) * abs(y1 - y0)) / l], bone, kind); }); });
    for (let i = 1; i < ring.length; i++) for (let k = 0; k < S; k++) { const q = (k + 1) % S; index.push(ring[i - 1][k], ring[i][k], ring[i][q], ring[i - 1][k], ring[i][q], ring[i - 1][q]); }
  };
  for (const bone of [33, 34]) {
    const xs = [-0.785, -0.775, -0.75, -0.7, -0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.62, 0.68, 0.73, 0.78, 0.82, 0.86, 0.885, 0.9, 0.906];
    bar(xs.map(x => {
      const tip = x > 0.78 ? sqrt(max(0, 1 - ((x - 0.78) / 0.127) ** 2)) : x < -0.75 ? sqrt(max(0.1, 1 - ((x + 0.75) / 0.038) ** 2)) : 1, wide = (0.034 + 0.017 * (min(abs(x), 0.78) / 0.78) ** 2) * max(tip, 0.06), y = -0.035 + (x > 0.62 ? 1.75 * (x - 0.62) ** 2 : x < -0.7 ? 0.8 * (x + 0.7) ** 2 : 0), thick = 0.007 + 0.01 * max(0, 1 - abs(x) / 0.7);
      return [new V(x, y + thick, wide), new V(x, y + thick, -wide), new V(x, y - 0.006, -wide), new V(x, y - 0.006, wide)];
    }), bone, KIND.deck, KIND.steel);
    const block = (list, w) => bar(list.map(([x, y]) => [new V(x, y, w), new V(x, y, -w), new V(x, -0.03, -w * 1.05), new V(x, -0.03, w * 1.05)]), bone, KIND.steel);
    block([[0.11, -0.012], [0.125, 0.0], [0.155, 0.022], [0.19, 0.024], [0.215, 0.012], [0.225, -0.012]], 0.031);
    block([[-0.25, -0.012], [-0.24, 0.016], [-0.2, 0.04], [-0.155, 0.045], [-0.135, 0.03], [-0.12, -0.01]], 0.03);
  }
  for (const bone of [31, 32]) {
    round8([[0.112, 0.004], [0.108, 0.016], [0.095, 0.019], [0.08, 0.0145], [-0.05, 0.0135], [-0.062, 0.016], [-0.064, 0.009]], bone, KIND.boots);
    round8([[-0.06, 0.0085], [-0.6, 0.0075], [-1.0, 0.006], [-1.085, 0.005], [-1.1, 0.001]], bone, KIND.steel);
    round8([[-1.03, 0.006], [-1.036, 0.03], [-1.04, 0.044], [-1.046, 0.044], [-1.044, 0.006]], bone, KIND.steel);
  }

  // ---- a face, for those in a woollen hat: x ahead, y up, z to his right. In everybody else it is one single point.
  const wide = 61, tall = 37, first = corners.length, hill = (y, z, y0, z0, a, b) => exp(-(((y - y0) / a) ** 2) - ((z - z0) / b) ** 2);
  const skin = (a, y) => {
    const chin = soft(-y, 0.045, 0.128), jaw = 1 - 0.3 * chin, r = sqrt(max(0.02, 1 - (max(0, abs(y) - 0.02) / 0.152) ** 2.4)), z0 = 0.079 * r * jaw * sin(a), s = abs(z0), front = max(0, cos(a));
    const nose = 0.021 * soft(0.03 - y, 0, 0.055) * exp(-((z0 / (0.0075 + 0.05 * max(0, 0.012 - y) * 1.9)) ** 2)) * (y < -0.032 ? exp(-(((y + 0.032) / 0.0075) ** 2)) : 1);
    const bump = nose + front * (-0.0085 * hill(y, s, 0.006, 0.031, 0.013, 0.018) + 0.004 * hill(y, s, 0.026, 0.03, 0.007, 0.025) + 0.004 * hill(y, s, -0.028, 0.044, 0.018, 0.018) + 0.0042 * hill(y, s, -0.062, 0, 0.005, 0.02) + 0.0045 * hill(y, s, -0.0735, 0, 0.005, 0.017) - 0.003 * hill(y, s, -0.0675, 0, 0.0022, 0.022) + 0.006 * hill(y, s, -0.104, 0, 0.012, 0.018) + 0.0035 * hill(y, s, 0.005, 0.031, 0.0065, 0.013));
    return [-0.012 + (0.106 - 0.012 * chin) * r * cos(a) + bump, y, z0];
  };
  const place = (i, j) => { const u = (2 * i) / (wide - 1) - 1; return [u * (0.42 + 0.58 * u * u) * PI, 0.072 - (0.21 * j) / (tall - 1)]; };
  const paint = ([, y, z], a) => { if (abs(a) > 1.75 + 1.5 * max(0, -y)) return 1; const s = abs(z), e = ((y - 0.005) / 0.0062) ** 2 + ((s - 0.031) / 0.0145) ** 2; return e < 1 ? (hypot(y - 0.005, s - 0.0305) < 0.0062 ? 3 : 4) : hypot((y - (0.0245 - 5 * (s - 0.034) ** 2)) / 0.0042, (s - 0.032) / 0.019) < 1 ? 1 : e < 1.9 && y > 0.005 ? 1 : ((y + 0.0675) / 0.0085) ** 2 + (z / 0.024) ** 2 < 1 ? 2 : 0; };
  for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
    const [a, y] = place(i, j), p = skin(a, y), q = new V(...skin(a + 0.02, y)).sub(v.set(...skin(a - 0.02, y))), r = new V(...skin(a, y + 0.002)).sub(v.set(...skin(a, y - 0.002))), d = r.cross(q).normalize();
    if (d.x * cos(a) + d.z * sin(a) < 0) d.negate();
    add({ p: [-0.03, 0, 0], h: p, d: d.toArray(), from: [0, 0, 0], d0: d.toArray(), b: [15, 0, 0, 0], w: [1, 0, 0, 0], kind: KIND.skin, shade: 1 - 0.35 * soft(-y, 0.09, 0.14) - 0.25 * hill(y, abs(p[2]), 0.012, 0.028, 0.009, 0.02), paint: paint(p, a) });
    if (i && j) { const o = first + j * wide + i; index.push(o, o - 1, o - wide - 1, o, o - wide - 1, o - wide); }
  }

  // ---- numbers
  const total = corners.length, a = new Int16Array(8 * total), b = new Int8Array(12 * total), c = new Uint8Array(12 * total), far = q => round(32767 * min(1, max(-1, q / REACH))), unit = q => round(127 * min(1, max(-1, q)));
  corners.forEach((o, i) => {
    a.set([...o.p.map(far), 0, ...o.h.map(far), 0], 8 * i);
    b.set([...o.d.map(unit), 0, ...o.from.map(q => unit(q / SHIFT)), 0, ...o.d0.map(unit), 0], 12 * i);
    const w = o.w.map(q => round(255 * q));
    w[w.indexOf(max(...w))] += 255 - w.reduce((s, q) => s + q, 0);
    c.set([...o.b, ...w, o.kind, round(255 * o.shade), o.paint, o.head ?? 0], 12 * i);
  });
  const nothing = { p: new V(), q: new THREE.Quaternion(), s: 0 };
  // Bones 0..30 the body, 31 and 32 the poles, 33 and 34 the skis.
  const rows = [boarder.map(p => [...p.slice(0, 31), nothing, nothing, nothing, nothing]), skier.map(p => p.slice(0, 33).map((o, i) => (i === 0 || i === 29 || i === 30 ? nothing : o)).concat(p[1], p[2]))];
  const poses = rows.map((r, k) => Float32Array.from(r.flatMap(p => p.flatMap(o => [o.p.x, o.p.y - (o.s === 0 ? 0 : low[k]), o.p.z, o.q.x, o.q.y, o.q.z, o.q.w, o.s ?? 1]))));
  console.log('near: corners', total, 'triangles', index.length / 3, 'KB', ((a.byteLength + b.byteLength + c.byteLength + 2 * index.length + poses[0].byteLength * 2) / 1e3).toFixed(0), 'furthest from the coarse body', max(...corners.map(o => hypot(...o.from))).toFixed(3));
  return { total, a, b, c, index: Uint16Array.from(index), poses };
}
