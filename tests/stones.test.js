import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Ground } from '../src/ground.js';
import { StoneField, StoneShapes, fold, unfold } from '../src/stone-field.js';
import { good, pieces, shape as stand } from '../tools/trim_stones.mjs';
const dir = new URL('../data/baked/', import.meta.url),
  read = n => {
    const b = fs.readFileSync(new URL(n, dir));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  };
const shapes = new StoneShapes(read('stone_shapes.bin'));
const still = { x: 0, y: 0, z: 0 };
/** A field with chosen stones only: [x, top, z, turn, length, width, height, kind]. */
function made(...list) {
  const CELLS = 563 * 500,
    cell = s => Math.floor((s[2] + 8000) / 32) * 563 + Math.floor((s[0] + 9000) / 32),
    L = [...list].sort((a, b) => cell(a) - cell(b)),
    b = new ArrayBuffer(16 + CELLS * 2 + L.length * 16),
    count = new Uint16Array(b, 16, CELLS),
    u = new Uint16Array(b, 16 + CELLS * 2);
  new Uint32Array(b, 0, 4).set([0x53544f4e, L.length, CELLS, 0]);
  L.forEach((s, i) => {
    count[cell(s)]++;
    const m = (v, o) => Math.round((((v + o) % 32) + 0) * 2047);
    u.set([m(s[0], 9000), m(s[2], 8000), (s[1] - 700) / 0.05, s[6] * 100, s[4] * 100, s[5] * 100, (s[3] / Math.PI) * 128, 256 * s[7]], i * 8);
  });
  return new StoneField(b, shapes);
}
test('the map of directions folds and unfolds', () => {
  for (const d of [[0, 1, 0], [0.6, 0.64, 0.48], [-0.6, -0.64, 0.48], [0.6, -0.8, 0], [-0.36, 0.48, -0.8]]) {
    const uv = unfold(...d, [0, 0]),
      e = fold(...uv);
    assert.ok(Math.hypot(e[0] - d[0], e[1] - d[1], e[2] - d[2]) < 1e-9, `${d} -> ${e}`);
  }
});
test('every shape fills its box, is lower than wide, and the coarse models stay close to the fine one', () => {
  assert.ok(shapes.n >= 8 && shapes.n <= 12);
  for (let k = 0; k < shapes.n; k++) {
    const m = shapes.m,
      lo = [9, 9, 9],
      hi = [-9, -9, -9];
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= m; i++) shapes.point(k, i, j).forEach((v, q) => ((lo[q] = Math.min(lo[q], v)), (hi[q] = Math.max(hi[q], v))));
    [-0.5, -1, -0.5].forEach((v, q) => assert.ok(Math.abs(lo[q] - v) < 0.08, `shape ${k} starts at ${lo}`));
    [0.5, 0, 0.5].forEach((v, q) => assert.ok(Math.abs(hi[q] - v) < 0.08, `shape ${k} ends at ${hi}`));
    const B = shapes.box.subarray(k * 8);
    assert.ok(B[1] < 0.85 * Math.max(B[0], B[2]), `shape ${k} is too tall`);
    // The model for shadows and distance: its flat pieces must not stand far out of the real stone, or a stone shades itself.
    let out = 0;
    const g = m / 16;
    for (let j = 0; j < m; j += g)
      for (let i = 0; i < m; i += g) {
        const c = [shapes.point(k, i, j), shapes.point(k, i + g, j + g)].reduce((a, p) => a.map((v, q) => v + p[q] / 2), [0, 0, 0]);
        out = Math.max(out, shapes.outside(k, ...c));
      }
    assert.ok(out < 0.13, `shape ${k}: ${out.toFixed(3)}`);
  }
});
test('no shape is a box: faces are broken up', () => {
  // Share of the surface that looks the same way within 10 degrees. A sawn block has more than a sixth in one direction.
  for (let k = 0; k < shapes.n; k++) {
    const S = shapes.size,
      o = k * S * S * 4,
      N = [];
    for (let i = 0; i < S * S; i += 97) {
      const x = (shapes.map[o + i * 4] / 255 - 0.5) * 4,
        z = (shapes.map[o + i * 4 + 1] / 255 - 0.5) * 4,
        q = x * x + z * z,
        y = (1 - q) / (1 + q);
      N.push([x * (1 + y), y, z * (1 + y)]);
    }
    let most = 0;
    for (let i = 0; i < N.length; i += 13) most = Math.max(most, N.filter(n => n[0] * N[i][0] + n[1] * N[i][1] + n[2] * N[i][2] > 0.985).length / N.length);
    assert.ok(most < 0.12, `shape ${k}: ${(most * 100).toFixed(0)}% faces one way`);
  }
});
test('hit: outside nothing, inside pushed out, speed into the stone', () => {
  const s = made([100, 2000, 100, 0.6, 6, 4, 5, 0]);
  assert.equal(s.hit({ x: 100, y: 1999, z: 130 }, still, 0.5), null);
  assert.equal(s.hit({ x: 100, y: 2003, z: 100 }, still, 0.5), null);
  assert.equal(s.hit({ x: 105, y: 1990, z: 100 }, still, 0.5), null, 'below it');
  // Ride at it from every side.
  for (let a = 0; a < 6.28; a += 0.3) {
    const v = { x: -Math.cos(a) * 12, y: 0, z: -Math.sin(a) * 12 },
      p = { x: 100 + Math.cos(a) * 8, y: 1998.6, z: 100 + Math.sin(a) * 8 };
    let h = null;
    for (let i = 0; i < 200 && !(h = s.hit(p, v, 0.4)); i++) {
      p.x += v.x / 120;
      p.z += v.z / 120;
    }
    assert.ok(h, 'must meet the stone');
    assert.ok(h.speed > 2 && h.speed <= 12.001, `speed ${h.speed}`);
    assert.ok(Math.abs(Math.hypot(h.normal.x, h.normal.y, h.normal.z) - 1) < 1e-6);
    assert.ok(h.depth > 0 && h.depth < 0.25, `depth ${h.depth}`);
    p.x += h.normal.x * (h.depth + 1e-3);
    p.y += h.normal.y * (h.depth + 1e-3);
    p.z += h.normal.z * (h.depth + 1e-3);
    for (let i = 0; i < 3 && (h = s.hit(p, v, 0.4)); i++) {
      p.x += h.normal.x * (h.depth + 1e-3);
      p.y += h.normal.y * (h.depth + 1e-3);
      p.z += h.normal.z * (h.depth + 1e-3);
    }
    assert.equal(s.hit(p, v, 0.4), null, 'pushed free, also out of a corner between two pieces');
  }
  const away = s.hit({ x: 100, y: 1999.9, z: 100 }, { x: 0, y: 5, z: 0 }, 0.4);
  assert.equal(away.speed, 0, 'leaving is not a hit');
});
test('a leaning stone is hit where it is, and the push still frees the ball', () => {
  const s = made([100, 2000, 100, 0.6, 6, 4, 9, 0], [160, 2000, 100, 2.6, 4, 6, 9, 2]),
    slope = { sample: (x, z) => ({ y: 1997 + ((x - 100) % 60) * 0.5 - (z - 100) * 0.3, gx: 0.5, gz: -0.3 }), height: (x, z) => slope.sample(x, z).y };
  s.settle(slope, null);
  for (const X of [100, 160])
    for (let a = 0; a < 6.28; a += 0.3) {
      const v = { x: -Math.cos(a) * 12, y: 0, z: -Math.sin(a) * 12 },
        p = { x: X + Math.cos(a) * 9, y: 1997.4, z: 100 + Math.sin(a) * 9 };
      let h = null;
      for (let i = 0; i < 200 && !(h = s.hit(p, v, 0.4)); i++) {
        p.x += v.x / 120;
        p.z += v.z / 120;
      }
      assert.ok(h && h.depth < 0.25 && h.speed > 0, 'met');
      for (let i = 0; i < 6 && (h = s.hit(p, v, 0.4)); i++) {
        p.x += h.normal.x * (h.depth + 1e-3);
        p.y += h.normal.y * (h.depth + 1e-3);
        p.z += h.normal.z * (h.depth + 1e-3);
      }
      assert.equal(s.hit(p, v, 0.4), null, 'free again');
    }
});
test('hit finds stones across cell borders', () => {
  const s = made([-9000 + 32 * 300 + 0.4, 2000, -8000 + 32 * 200 + 0.4, 0, 6, 6, 5, 0]);
  assert.ok(s.hit({ x: -9000 + 32 * 300 - 0.6, y: 1998, z: -8000 + 32 * 200 - 0.4 }, still, 0.3));
});
test('a missing file means no stones, not a crash', () => {
  for (const b of [new ArrayBuffer(0), new TextEncoder().encode('<!doctype html><p>not found, sorry').buffer]) {
    const s = new StoneField(b, shapes);
    assert.equal(s.n, 0);
    assert.equal(s.hit({ x: 0, y: 0, z: 0 }, still, 1), null);
  }
});
const real = new StoneField(read('stones.bin'), shapes);
let ground;
test('the real stones: on the map, in order, none on groomed runs', () => {
  const g = (ground = new Ground(JSON.parse(fs.readFileSync(new URL('terrain.json', dir))), new Float32Array(read('height_2m.f32')), new Uint8Array(read('control_4m.rgba'))));
  real.carve(g);
  const laser = Float32Array.from(real.at);
  real.settle(g, null);
  assert.ok(real.n > 50000 && real.n < 600000, `${real.n} stones`);
  let shown = 0,
    groomed = 0,
    floats = 0;
  for (let i = 0; i < real.n; i++) {
    const [x, y, z] = real.at.subarray(i * 4, i * 4 + 3);
    if (g.surface(x, z, 0) > 0.3) groomed++;
    if (i % 7) continue;
    if (y < g.height(x, z) - 40) continue; // taken out: it would hardly have shown
    shown++;
    // A boulder is exactly as high as the laser saw it.
    if (((real.form[i * 4 + 3] >> 8) & 3) === 0) assert.ok(Math.abs(y - laser[i * 4 + 1]) < 0.01, `boulder ${i} is ${(y - laser[i * 4 + 1]).toFixed(2)} m off`);
    if (((real.form[i * 4 + 3] >> 8) & 3) === 1) continue; // set into the rock by the bake
    // Nothing floats: at its foot, where a stone is widest, it is under the snow on every side.
    const [L, W, H, look] = real.form.subarray(i * 4, i * 4 + 4),
      a = ((real.at[i * 4 + 3] % 256) / 128) * Math.PI,
      lean = (look >> 18) / 16,
      foot = shapes.box[real.shapeOf(look) * 8 + 6];
    for (let e = 0; e < 8; e++) {
      const u = 0.47 * L * Math.cos(e * 0.7854),
        v = 0.47 * W * Math.sin(e * 0.7854);
      if (y - lean * v - foot * H > g.height(x + u * Math.cos(a) - v * Math.sin(a), z + v * Math.cos(a) + u * Math.sin(a)) + 0.02) {
        floats++;
        break;
      }
    }
  }
  assert.equal(groomed, 0);
  assert.equal(floats, 0, 'floating stones');
  assert.ok(shown / (real.n / 7) > 0.85, `only ${((shown / real.n) * 700).toFixed(1)}% stick out of the snow`);
});
test('no splinters: every piece above the snow is worth seeing', () => {
  let seen = 0;
  for (let i = 0; i < real.n; i += 1) {
    const kind = (real.form[i * 4 + 3] >> 8) & 3;
    if (kind === 1 || (kind === 2 && i % 97) || real.trim[i] === 255) continue;
    const n = kind ? 17 : 65,
      P = pieces(...stand(real, ground, i, n), n, real.trim[i] / 100);
    assert.ok(P.length && P.every(good), `stone ${i}: ${P.map(p => p.map(v => v.toFixed(2))).join(' | ')}`);
    seen++;
  }
  assert.ok(seen > 1000);
});
test('asking costs next to nothing and allocates nothing', () => {
  const p = { x: 0, y: 0, z: 0 },
    v = { x: 3, y: -2, z: 5 },
    N = 200000,
    spin = n => {
      let c = 0;
      for (let k = 0; k < n; k++) {
        const i = ((k * 7919) % real.n) * 4; // always right beside a stone: the worst case
        p.x = real.at[i] + 3;
        p.y = real.at[i + 1] - 0.5;
        p.z = real.at[i + 2] + 2;
        if (real.hit(p, v, 0.4)) c++;
      }
      return c;
    };
  spin(N);
  const m = process.memoryUsage().heapUsed,
    t = performance.now(),
    c = spin(N),
    each = (performance.now() - t) / N;
  assert.ok(c > 0);
  assert.ok(each < 0.02, `${each} ms per question`);
  assert.ok(process.memoryUsage().heapUsed - m < 4e6, 'allocates');
});
