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
/* How level the runs are across. The first limits here (narrowest tenth 8 m, under 12 % narrower than 8 m) came from a groomer that cut every run into a
   terrace, with banks nobody can find in the laser or in the films. Since the groomer follows the ground the limits are those of real slopes:
                                                        old terraces   following the ground   bare laser
     Petites Crêtes, level width at the narrowest tenth      12 m              7 m                5 m
     green and blue runs, places under 8 m of level width     4 %             17 %               23 %
     Petites Crêtes, usual tilt over the middle 8 m           2.8°             2.1°               3.3°
     green and blue runs, tilt at the worst tenth             4.8°             8.4°              11.6°
   So that a tilted hillside still fails, the tilt itself is limited too, and the test after these two compares every run with the bare ground. */
const tiltAt = (x, z, dx, dz, l) =>
  (Math.atan(Math.abs(g.height(x - (dz / l) * 4, z + (dx / l) * 4) - g.height(x + (dz / l) * 4, z - (dx / l) * 4)) / 8) * 180) /
  Math.PI;
const part = (a, q) => a.sort((x, y) => x - y)[Math.floor(a.length * q)];
test('Petites Crêtes is wide and level enough to ride, not a tilted hillside', t => {
  const w = [],
    tilts = [];
  for (let i = 1; i < crest.length - 1; i++) {
    const [x, z] = crest[i],
      dx = crest[i + 1][0] - crest[i - 1][0],
      dz = crest[i + 1][1] - crest[i - 1][1],
      l = Math.hypot(dx, dz) || 1,
      h = u => g.height(x - (dz / l) * u, z + (dx / l) * u);
    tilts.push(tiltAt(x, z, dx, dz, l));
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
  t.diagnostic(
    `level width along Petites Crêtes: narrowest tenth ${at(0.1)} m, typical ${at(0.5)} m, usual tilt ${part(tilts, 0.5).toFixed(1)} degrees`,
  );
  assert.ok(at(0.1) >= 6 && at(0.5) >= 14, w.join(' '));
  assert.ok(part(tilts, 0.5) < 4);
});
test('so are the other green and blue runs, with no hand help', t => {
  const w = [],
    tilts = [];
  for (const p of R.pistes) {
    if (p.kind !== 'downhill' || p.area || !['novice', 'easy'].includes(p.level) || p.pts.length < 6) continue;
    for (let i = 2; i < p.pts.length - 2; i += 3) {
      const [x, z] = p.pts[i],
        dx = p.pts[i + 2][0] - p.pts[i - 2][0],
        dz = p.pts[i + 2][1] - p.pts[i - 2][1],
        l = Math.hypot(dx, dz) || 1,
        h = u => g.height(x - (dz / l) * u, z + (dx / l) * u);
      tilts.push(tiltAt(x, z, dx, dz, l));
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
    `green and blue runs, ${w.length} places: typical level width ${mid} m, under 8 m at ${(narrow * 100).toFixed()} %, tilt at the worst tenth ${part(tilts, 0.9).toFixed(1)} degrees`,
  );
  assert.ok(mid >= 18 && narrow < 0.2);
  assert.ok(part(tilts, 0.9) < 10);
});
/* The rule itself: a groomed run may not tilt more across than the bare ground at the same place. Middle 10 m, 16 m of way, a place every 20 m of every groomed run.
     more than bare by        old terraces      following the ground
     over 1.5 degrees         169 (2.7 %)       458 (7.4 %)
     over 3 degrees            40 (0.6 %)        38 (0.6 %)
   THIS IS A CATCH, NOT THE GOAL. The goal is 1 % over 1.5 degrees; the limits below may only ever go down. Cause: on ground groom() in tools/snow.py calls even it
   takes the tilt of the 40 m wide hillside, also where the middle is a real, flatter shelf. Worst: Belle Étoile (-3952, 133) 8.9 degrees where the laser has 0.5, and
   (-3943, 151), (-3935, 169); (-5468, -1321); Muretouse (1809, 486); on Petites Crêtes (-4310, 115).
   Measured on the heights as they are in the file, like tools/check/across.py; through the game's smoother reading it is 7.75 % and 0.69 %.
   tests/bare_across.json holds the bare tilts: tools/check/across.py --save writes it, again after every change of the run lines. */
test('groomed runs do not tilt sideways more than the bare ground', t => {
  const bare = JSON.parse(fs.readFileSync(new URL('./bare_across.json', import.meta.url))),
    more = [],
    H = f32('height_2m.f32'),
    plain = (x, z) => {
      const u = (x + 9000) / 2 - 0.5,
        v = (z + 8000) / 2 - 0.5,
        c = Math.floor(u),
        r = Math.floor(v),
        a = u - c,
        b = v - r,
        o = r * 9000 + c;
      return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + 9000] * (1 - a) + H[o + 9001] * a) * b;
    };
  let last;
  for (const p of R.pistes) {
    if (p.kind !== 'downhill' || p.area || p.level === 'freeride') continue;
    const s = [0];
    for (let i = 1; i < p.pts.length; i++)
      s.push(s[i - 1] + Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]));
    const on = m => {
      let i = 1;
      while (i < s.length - 1 && s[i] < m) i++;
      const f = Math.min(1, Math.max(0, (m - s[i - 1]) / (s[i] - s[i - 1] || 1)));
      return [0, 1].map(k => p.pts[i - 1][k] + (p.pts[i][k] - p.pts[i - 1][k]) * f);
    };
    for (let m = 10; m < s.at(-1) - 10; m += 20) {
      const way = [-8, -4, 0, 4, 8].map(d => on(m + d)),
        dx = way[4][0] - way[0][0],
        dz = way[4][1] - way[0][1],
        l = Math.hypot(dx, dz) || 1;
      let tilt = 0;
      for (const [x, z] of way) {
        let a = 0;
        for (let u = -5; u <= 5; u++) a += plain(x - (dz / l) * u, z + (dx / l) * u) * u;
        tilt += (Math.atan(a / 110) * 180) / Math.PI / 5;
      }
      last = way[2];
      more.push([Math.abs(tilt) - Math.abs(bare.tilt[more.length]) / 10, p.name, ...way[2].map(Math.round)]);
    }
  }
  assert.ok(
    more.length === bare.places && Math.hypot(last[0] - bare.last[0], last[1] - bare.last[1]) < 0.2,
    'the run lines changed: run tools/check/across.py --save',
  );
  more.sort((a, b) => b[0] - a[0]);
  const over = d => more.filter(m => m[0] > d).length / more.length;
  t.diagnostic(
    `more tilted than bare ground by over 1.5 degrees: ${(over(1.5) * 100).toFixed(2)} %, over 3: ${(over(3) * 100).toFixed(2)} %`,
  );
  assert.ok(over(1.5) <= 0.075 && over(3) <= 0.007, JSON.stringify(more.slice(0, 20)));
});
