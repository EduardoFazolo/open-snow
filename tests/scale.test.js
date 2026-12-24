import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Vector3 } from 'three';
import { Ground } from '../src/ground.js';
import { Rider } from '../src/rider.js';
const D = new URL('../data/baked/', import.meta.url),
  DT = 1 / 120,
  f32 = n => {
    const b = fs.readFileSync(new URL(n, D));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  };
const g = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', D))),
    f32('height_2m.f32'),
    fs.readFileSync(new URL('control_4m.rgba', D)),
  ),
  R = JSON.parse(fs.readFileSync(new URL('resort.json', D)));
const len = p => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0),
  run = R.pistes.filter(p => p.name === 'Vallée Blanche').sort((a, b) => len(b.pts) - len(a.pts))[0].pts;
function ride(way, tuck, wide) {
  const r = new Rider(g),
    v3 = new Vector3();
  r.place(...way[0], Math.atan2(way[1][0] - way[0][0], -(way[1][1] - way[0][1])), 3);
  let k = 1,
    t = 0,
    m = 0,
    top = 0;
  while (k < way.length && t < 2400) {
    const q = way[k];
    if (Math.hypot(q[0] - r.pos.x, q[1] - r.pos.z) < 22) {
      k++;
      continue;
    }
    const e0 = Math.atan2(q[0] - r.pos.x, -(q[1] - r.pos.z)) + wide * Math.sin(t * 0.9),
      e = Math.atan2(Math.sin(e0 - r.heading), Math.cos(e0 - r.heading));
    r.input.steer = Math.max(-1, Math.min(1, e * 2.2));
    r.input.tuck = tuck;
    const x = r.pos.x,
      z = r.pos.z,
      v = r.vel.length();
    r.step(DT);
    if (v < 1.2) r.vel.addScaledVector(r.forward(v3), 6 * DT);
    m += Math.hypot(r.pos.x - x, r.pos.z - z);
    top = Math.max(top, v);
    t += DT;
  }
  return { t, m, top, done: k === way.length };
}
const say = r =>
  `${Math.floor(r.t / 60)} min ${Math.round(r.t % 60)} s over ${(r.m / 1000).toFixed(2)} km, average ${((r.m / r.t) * 3.6).toFixed()} km/h, top ${(r.top * 3.6).toFixed()} km/h`;
test('summits stand at their surveyed height', () => {
  for (const [x, z, h] of [
    [-7401.6, -221.3, 2106],
    [-7081.4, -842.4, 2076],
    [-7530.4, 77.4, 2058],
    [474.3, 1262.7, 3292],
  ])
    assert.ok(Math.abs(g.height(x, z) - h) < 9, `${h}: ${g.height(x, z)}`);
});
const crest = ['novice', 'easy'].flatMap(
  l => R.pistes.filter(p => p.name === 'Petites Crêtes' && p.level === l).sort((a, b) => len(b.pts) - len(a.pts))[0].pts,
);
test('Petites Crêtes takes as long as on film, about ten minutes with turns', t => {
  const calm = ride(crest, 0, 0),
    turns = ride(crest, 0, 0.75),
    w = ride(crest, 1, 0.75),
    flat = ride(crest, 1, 0);
  for (const [n, r] of [
    ['no keys', calm],
    ['no keys, linked turns', turns],
    ['W, linked turns', w],
    ['W, straight', flat],
  ])
    t.diagnostic(`${n.padEnd(22)} ${say(r)}`);
  assert.ok(turns.t > 480 && turns.t < 900 && flat.top > 20 && flat.t < 240, say(turns));
});
test('Vallée Blanche takes minutes, as it does in real life', t => {
  const calm = ride(run, 0, 0),
    turns = ride(run, 0, 0.75),
    fast = ride(run, 1, 0);
  t.diagnostic(`following the run: ${say(calm)}`);
  t.diagnostic(`linked turns:     ${say(turns)}`);
  t.diagnostic(`holding W:        ${say(fast)}`);
  assert.ok(calm.done && turns.done && calm.t > 330 && turns.t > calm.t && calm.top < 11, say(calm));
});
test('no keys, straight down: the rider holds a relaxed speed', t => {
  const n = g.normal(2440, 40, new Vector3()),
    r = new Rider(g);
  r.place(2440, 40, Math.atan2(n.x, -n.z), 3);
  let top = 0;
  for (let i = 0; i < 40 / DT; i++) {
    r.step(DT);
    if (Math.acos(r.normal.y) > 0.8) break;
    top = Math.max(top, r.vel.length());
  }
  t.diagnostic(`up to the first cliff, top ${(top * 3.6).toFixed()} km/h`);
  assert.ok(top < 11, `${top}`);
});
test("Petites Crêtes has its hairpin: the track turns back south for about 100 m, as in the reference film", t => {
  const p = crest;
  let south = 0,
    best = 0;
  for (let i = 1; i < p.length; i++) {
    const dz = p[i][1] - p[i - 1][1];
    south = dz > 0 && p[i][1] < 480 ? south + Math.hypot(p[i][0] - p[i - 1][0], dz) : 0;
    best = Math.max(best, south);
  }
  t.diagnostic(`turns back for ${best.toFixed()} m`);
  assert.ok(best > 80 && best < 150);
});
test('Petites Crêtes is wide and level enough to ride, not a tilted hillside', t => {
  const w = [];
  for (let i = 1; i < crest.length - 1; i++) {
    const [x, z] = crest[i],
      dx = crest[i + 1][0] - crest[i - 1][0],
      dz = crest[i + 1][1] - crest[i - 1][1],
      l = Math.hypot(dx, dz) || 1,
      h = u => g.height(x - (dz / l) * u, z + (dx / l) * u);
    let n = 0,
      best = 0;
    for (let u = -20; u <= 20; u++) {
      n = Math.abs(h(u + 0.5) - h(u - 0.5)) < 0.16 ? n + 1 : 0;
      best = Math.max(best, n);
    }
    w.push(best);
  }
  w.sort((a, b) => a - b);
  const at = q => w[Math.floor(w.length * q)];
  t.diagnostic(`level width along Petites Crêtes: narrowest tenth ${at(0.1)} m, typical ${at(0.5)} m`);
  assert.ok(at(0.1) >= 8 && at(0.5) >= 14, w.join(' '));
});
test('so are the other green and blue runs, with no hand help', t => {
  const w = [];
  for (const p of R.pistes) {
    if (p.kind !== 'downhill' || p.area || !['novice', 'easy'].includes(p.level) || p.pts.length < 6) continue;
    for (let i = 2; i < p.pts.length - 2; i += 3) {
      const [x, z] = p.pts[i],
        dx = p.pts[i + 2][0] - p.pts[i - 2][0],
        dz = p.pts[i + 2][1] - p.pts[i - 2][1],
        l = Math.hypot(dx, dz) || 1,
        h = u => g.height(x - (dz / l) * u, z + (dx / l) * u);
      let n = 0,
        best = 0;
      for (let u = -20; u <= 20; u++) {
        n = Math.abs(h(u + 0.5) - h(u - 0.5)) < 0.18 ? n + 1 : 0;
        best = Math.max(best, n);
      }
      w.push(best);
    }
  }
  w.sort((a, b) => a - b);
  const narrow = w.filter(v => v < 8).length / w.length,
    mid = w[w.length >> 1];
  t.diagnostic(
    `green and blue runs, ${w.length} places: typical level width ${mid} m, under 8 m at ${(narrow * 100).toFixed()} %`,
  );
  assert.ok(mid >= 18 && narrow < 0.12);
});
