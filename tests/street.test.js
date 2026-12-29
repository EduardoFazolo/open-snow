import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Street, roads, out, loaded, onto } from '../src/people/street.js';
import { Bodies } from '../src/people/bodies.js';
import { Stopwatch } from './stopwatch.js';

import { points, read as lampfile } from '../src/resort/lampfile.js';
import { dice, none, read, map, lamps, town, run } from './street.town.js';

test('the ways are the edges of the streets, the street always on the same side', () => {
  const r = roads(map, Float32Array.from(lamps));
  assert.equal(r.lines.length, 1); // once round the whole cross
  const l = r.lines[0];
  let to = 0, off = 0;
  for (let i = 0; i < l.n; i++) {
    const j = (i + 1) % l.n, dx = l.x[j] - l.x[i], dz = l.z[j] - l.z[i], d = Math.hypot(dx, dz);
    assert.ok(d < 1.8, `${d}`);
    to += r.way(l.x[i] - (dz / d) * 2, l.z[i] + (dx / d) * 2) > r.way(l.x[i], l.z[i]);
    off += Math.abs(r.way(l.x[i], l.z[i]) - 0.3);
  }
  assert.ok(to > 0.97 * l.n, `${to} of ${l.n}`);
  assert.ok(off / l.n < 0.06, `${off / l.n}`);
});
test('by the hour: full in the morning and the late afternoon, nobody at three at night; skis only then', () => {
  assert.equal(out(3), 0);
  assert.equal(out(0.5), 0);
  assert.ok(out(9) > 0.9 && out(17) > 0.9 && out(13) < 0.65 && out(21) < 0.5 && out(21) > 0.15 && out(22.5) > 0.05);
  assert.ok(loaded(9) > 0.6 && loaded(21) === 0 && loaded(13) < 0.25);
  const s = town();
  run(s, 1);
  assert.ok(s.close.length > 15);
  run(s, 2, undefined, { hour: 3 });
  assert.equal(s.close.length, 0);
});
test('far from every village nothing happens', () => {
  const s = town();
  run(s, 1, undefined, { at: () => ({ x: 5000, y: 0, z: 5000 }) });
  assert.equal(s.close.length, 0);
});
test('the legs turn as fast as the way goes by, and the foot that stands stays where it is', () => {
  // as they are drawn: the baked poses, moved by the walk
  const { toHalf, fromHalf } = half(), pb = read('public/people/people.bin'), size = new Uint32Array(pb, 0, 1)[0], body = JSON.parse(new TextDecoder().decode(new Uint8Array(pb, 4, size))).bodies.find(b => b.name === 'ski'), B = new Bodies(read('public/people/street.bin'), toHalf, fromHalf), n = body.corners, N = B.head.walk;
  const places = new Uint16Array(4 * n * B.rows), turns = new Int8Array(4 * n * B.rows), looks = new Uint8Array(pb, 4 + size + body.looks, 4 * n);
  B.fill('ski', 0, places, turns);
  const boots = []; for (let i = 0; i < n; i++) if (looks[4 * i] === 4) boots.push(i);
  const at = (row, i, k) => fromHalf(places[4 * ((B.go.free + (row % N)) * n + i) + k]);
  let worst = 0, all = 0, count = 0;
  for (let a = 0; a < N; a++) {
    // corners of the sole that lie on the snow in this pose and the next, and how far they move while he goes on by a part of his two steps
    const down = boots.filter(i => at(a, i, 1) < 0.018 && at(a + 1, i, 1) < 0.018);
    assert.ok(down.length, `no foot on the snow in pose ${a}`);
    const slide = Math.min(...[-1, 1].map(s => down.filter(i => at(a, i, 0) * s > 0).map(i => Math.abs(at(a + 1, i, 2) - at(a, i, 2) - B.metres / N)).sort((a, b) => a - b)).filter(l => l.length > 3).map(l => l[l.length >> 1]));
    worst = Math.max(worst, slide), (all += slide), count++;
  }
  console.log('street: a standing foot slides', (1000 * all / count).toFixed(1), 'mm a pose, at worst', (1000 * worst).toFixed(1), 'of', (1000 * B.metres / N).toFixed(0));
  assert.ok(all / count < 0.012, `${all / count}`);
  // and the walk turns the legs by just that way
  const s = town({ metres: B.metres }), last = new Map();
  let off = 0, seen = 0;
  run(s, 20, t => { for (const p of s.close) { const w = last.get(p); if (w && w.look === p.look && p.l && t > 4 && p.rest < 0.02 && p.v > 0.9) { const d = Math.hypot(p.x - w.x, p.z - w.z), turn = (p.phase - w.phase + 1) % 1; off += Math.abs(turn * B.metres * p.size - d) / d, seen++; } last.set(p, { x: p.x, z: p.z, look: p.look, phase: p.phase }); } });
  assert.ok(seen > 1000 && off / seen < 0.03, `${off / seen} of ${seen}`);
});
function half() {
  const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  return {
    toHalf: v => { f[0] = v; const x = u[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112; return e <= 0 ? s : s | (e << 10) | ((x >> 13) & 1023); },
    fromHalf: h => { const e = (h >> 10) & 31, m = h & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024); return h & 0x8000 ? -v : v; },
  };
}
test('in the real village: many people, none in a house, and it costs little', { skip: !existsSync('data/baked/roads_4m.rg8') }, async () => {
  const f = n => new Float32Array(read(n)), boxes = f('data/baked/buildings.box.f32'), l = points(lampfile(read('mountains/les-2-alpes/town/lamps.bin')));
  const from = performance.now(), r = roads({ data: new Uint8Array(read('data/baked/roads_4m.rg8')), w: 4500, h: 4000, west: -9000, north: -8000 }, l), took = performance.now() - from;
  const { Town } = await import('../src/people/town.js');
  const trees = f('data/baked/trees.f32'), cells = new Uint32Array(read('data/baked/trees.cells.u32')), bg = new Map();
  for (let i = 0; i < boxes.length; i += 6) { const q = Math.hypot(boxes[i + 3], boxes[i + 4]) + 16; for (let x = Math.floor((boxes[i] - q) / 40); x <= (boxes[i] + q) / 40; x++) for (let z = Math.floor((boxes[i + 1] - q) / 40); z <= (boxes[i + 1] + q) / 40; z++) { const k = x * 4096 + z; bg.has(k) ? bg.get(k).push(i) : bg.set(k, [i]); } }
  const resort = { data: JSON.parse(readFileSync('data/baked/resort.json')), boxes, trees, bg, masts: [], cellAt: (x, z) => { const i = Math.floor((x + 9000) / 200), j = Math.floor((z + 8000) / 200); return i < 0 || j < 0 || i >= 90 || j >= 80 ? null : [cells[j * 90 + i], cells[j * 90 + i + 1]]; } };
  const place = new Town(resort, { height: () => 0, sample: () => ({ y: 0, gx: 0, gz: 0 }) }, { lamps: l, things: f('mountains/les-2-alpes/town/street.f32') });
  const inside = (x, z) => (bg.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)) ?? []).some(i => { const c = Math.cos(boxes[i + 2]), s = Math.sin(boxes[i + 2]), dx = x - boxes[i], dz = z - boxes[i + 1]; return Math.abs(dx * c + dz * s) < boxes[i + 3] + 0.15 && Math.abs(dz * c - dx * s) < boxes[i + 4] + 0.15; });
  for (const [name, x, z] of [['middle', -5901, 78], ['north', -5985, -1300], ['south', -6070, 150], ['Venosc', -6465, 2111]]) {
    const s = new Street({ ...place, roads: r, rnd: dice(3) }), watch = new Stopwatch();
    let walls = 0, ms = 0, worst = 0, least = 99, touch = 0, pairs = 0, stuck = 0, n = 0;
    for (let i = 0; i < 1800; i++) {
      if (i % 30 === 0) watch.lap();
      const at = { x, y: 2, z: z + i / 60 }, t = performance.now();
      s.update(1 / 60, at, null, 17, none);
      const d = performance.now() - t;
      if (i > 60) (ms += d), (worst = Math.max(worst, d)), (least = Math.min(least, s.close.length));
      if (i % 5 === 0) for (const p of s.close) { walls += inside(p.x, p.z), n++, (stuck += p.jam > 2); for (const q of s.close) if (p !== q) pairs++, (touch += Math.hypot(p.x - q.x, p.z - q.z) < 0.36); }
    }
    const standing = s.close.filter(p => p.g.state === 'stand').length;
    console.log('street:', name, 'doors', place.doors.length, 'walls', walls, 'people', s.close.length, 'standing', standing, ', a picture', (ms / 1740).toFixed(3), 'ms, longest', worst.toFixed(1), ', touching', touch, 'of', pairs, ', stuck', stuck, 'of', n, ', this computer now', watch.slow().toFixed(1), 'times slower than quiet');
    assert.equal(walls, 0);
    assert.ok(name === 'Venosc' || least >= 20, `${name} ${least}`);
    assert.ok(touch / pairs < 1e-3);
    assert.ok(ms / 1740 < watch.slow(), `${(ms / 1740).toFixed(2)} ms on a computer ${watch.slow().toFixed(1)} times slower than a quiet Mac`);
  }
  console.log('street: ways', r.lines.length, 'points', r.lines.reduce((a, l) => a + l.n, 0), 'made in', took.toFixed(0), 'ms');
});
test('beside a pavement they walk on it, and come back to the street where it ends', () => {
  // A street along z with its edge at x = 0, the houses at x < 0; the pavement, 2.5 m wide, has its middle at x = -3 between z = 60 and 200. Another one only crosses at z = 260.
  const n = 200, l = { x: new Float32Array(n), z: Float32Array.from({ length: n }, (_, i) => 300 - 1.5 * i), n, closed: false, step: 1.5, base: new Float32Array(n).fill(NaN), wide: new Float32Array(n).fill(NaN), done: new Uint8Array(Math.ceil(n / 16)) };
  const box = (x, z, X, Z, a, b) => Math.min(a - Math.abs(x - X), b - Math.abs(z - Z)), paved = (x, z) => Math.max(box(x, z, -3, 130, 1.25, 70), box(x, z, 0, 260, 9, 1.25));
  onto([l], paved);
  for (let i = 0; i < n; i++) {
    if (l.z[i] > 64 && l.z[i] < 196) assert.ok(Math.abs(l.x[i] + 3.8) < 0.15, `${l.x[i]} at ${l.z[i]}`);
    if (l.z[i] > 225 || l.z[i] < 35) assert.ok(Math.abs(l.x[i]) < 0.01, `${l.x[i]} at ${l.z[i]}`);
    if (i) assert.ok(Math.abs(l.x[i] - l.x[i - 1]) < 0.75, 'a jump');
  }
});
