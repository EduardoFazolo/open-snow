// What kind of snow lies where, on the real mountain: named places at named hours, a storm, the machines, two days after (src/snow/state.js).
import { noiseAt, noiseTexture } from '../src/noise.js';
import { blackIce } from '../src/snow/asphalt.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { world } from './snowworld.js';
import { air } from '../src/snow/state.js';
import { Rider } from '../src/rider.js';
import { Walker } from '../src/walker.js';

const skip = !existsSync('data/baked/control_4m.rgba'), w = skip ? null : world(), g = w?.ground;
const between = (v, a, b, what) => assert.ok(v >= a && v <= b, `${what}: ${v.toFixed(3)}, not ${a} to ${b}`);
/** A state on its own day, at an hour, round a place. */
const on = (hour, [x, z], day = 'clear') => { const s = w.state(); s.step(0, { hour, day, x, z }); return s; };
const snow = (hour, p, day) => ({ ...on(hour, p, day).at(...p) });
/** Snowfall of so many real minutes at one hour. */
const storm = (s, minutes, [x, z], hour = 10.5) => { for (let t = 0; t < minutes * 60; t += 0.25) s.step(0.25, { hour, snowing: 1, day: 'snowing', x, z }); };
const mean = (list, key) => list.reduce((a, s) => a + s[key], 0) / list.length;
/** The first place in a box that is what one looks for. */
const find = ([x0, x1, z0, z1, step], is) => { for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) if (is(x, z)) return [x, z]; throw Error('no such place'); };
const house = (x, z) => { let n = 99; for (let i = 0; i < w.houses.length; i += 6) n = Math.min(n, Math.hypot(x - w.houses[i], z - w.houses[i + 1]) - Math.hypot(w.houses[i + 3], w.houses[i + 4])); return n; };
const VILLAGE = [-6100, -5650, -350, 350, 3], VIKINGS = [-5915, 80], NURSERY = [-5598, 154];
const run = (name, p = 0.9) => w.resort.pistes.filter(q => q.name === name && q.kind === 'downhill').flatMap(q => q.pts.slice(1).flatMap((b, i) => [0.25, 0.75].map(t => [q.pts[i][0] + (b[0] - q.pts[i][0]) * t, q.pts[i][1] + (b[1] - q.pts[i][1]) * t]))).filter(([x, z]) => g.surface(x, z, 0) > p);

test('beside a street, on a side street, in a garden', { skip }, () => {
  const beside = snow(10.5, VIKINGS), side = find(VILLAGE, (x, z) => { const d = w.near(x, z); return d.way > 1.5 && d.bare < -6 && d.stone < -6 && d.path < -6 && g.surface(x, z, 0) < 0.1; });
  between(beside.loose, 0.005, 0.04, 'trodden snow beside Rue des Vikings');
  assert.ok(beside.hard > 0.5);
  const s = snow(8.5, side);
  between(s.loose, 0, 0.02, 'a side street'), between(s.ice, 0.35, 0.95, 'polished and frozen'), assert.ok(s.bare < 0.1 && s.hard > 0.8);
  const garden = find(VILLAGE, (x, z) => w.near(x, z).way < -7.9 && g.surface(x, z, 0) < 0.02 && g.surface(x, z, 2) < 0.05 && house(x, z) > 7 && house(x, z) < 18);
  between(snow(10.5, garden).loose, 0.07, 0.15, 'a garden nobody enters');
  // boots
  const boots = new Walker(g);
  g.snow = on(10.5, VIKINGS);
  between(boots.depthAt(...VIKINGS), 0.01, 0.04, 'a boot beside the street');
  assert.ok(boots.depthAt(-5905, 80) < 0.005, 'a boot on the asphalt');
  g.snow = null;
});
test('the salted road is bare and wet; black ice lies in patches at night where nobody salts', { skip }, () => {
  const road = snow(10.5, [-5905, 80]);
  assert.ok(road.bare > 0.95 && road.wet > 0.3 && road.ice < 0.2);
  const s = on(6.5, VIKINGS), n = on(13, VIKINGS); let most = 0, dry = 0, all = 0, noon = 0;
  for (let x = -6000; x < -5700; x += 3) for (let z = -200; z < 300; z += 3) if (w.near(x, z).stone > 0.4 && w.near(x, z).bare < -0.5 && g.surface(x, z, 0) < 0.1) { const i = s.at(x, z).ice; all++; most = Math.max(most, i); if (i < 0.1) dry++; noon = Math.max(noon, n.at(x, z).ice); }
  assert.ok(all > 20 && most > 0.5 && dry > 0.3 * all, `${most} at most, ${dry} of ${all} dry`);
  assert.ok(noon < 0.1);
});
test('runs: ribs in the morning, heaps later, scraped where steep and busy, frozen where beginners stood in the sun', { skip }, () => {
  const p = run('Petites Crêtes');
  assert.ok(p.length > 5);
  const at = (h, pts) => { const s = on(h, pts[0]); return pts.map(q => ({ ...s.at(...q) })); }, early = at(9, p), late = at(15.5, p);
  assert.ok(mean(early, 'ribs') > 0.8 && mean(early, 'loose') < 0.005 && mean(late, 'ribs') < 0.05);
  between(mean(late, 'loose'), 0.008, 0.05, 'heaps on Petites Crêtes');
  assert.ok(mean(late, 'ice') < 0.25);
  const black = ['Valentin', 'Diable', "L'Y"].flatMap(n => run(n)).sort((a, b) => { const t = q => { const s = g.sample(...q); return Math.hypot(s.gx, s.gz) * (w.traffic.at(Math.floor(q[0] / 24), Math.floor(q[1] / 24)) > 0.4); }; return t(b) - t(a); }).slice(0, 5);
  assert.ok(mean(at(15, black), 'ice') > 0.5 && mean(at(15, black), 'hard') > 0.8);
  assert.ok(mean(at(9, black), 'ice') < 0.2);
  const cold = snow(8.5, NURSERY), warm = snow(13.5, NURSERY), grey = w.state();
  for (let k = 0; k < 40; k++) grey.step(0, { hour: (8.5 + 1.2 * k) % 24, day: 'snowing', x: NURSERY[0], z: NURSERY[1] });
  while (Math.abs(grey.hour - 8.5) > 0.01) grey.step(0, { hour: grey.hour > 8.5 ? Math.min(grey.hour + 1, 32.5) % 24 : Math.min(grey.hour + 1, 8.5), day: 'snowing', x: NURSERY[0], z: NURSERY[1] });
  assert.ok(cold.ice > 0.5 && warm.ice < 0.05 && warm.wet > 0.2);
  assert.ok(grey.at(...NURSERY).ice < 0.3 * cold.ice, 'without sun nothing melts, so nothing freezes');
});
test('high up: deep on a north slope, blown bare on a crest, dry and ribbed on the glacier', { skip }, () => {
  const BOX = [-5000, 3000, -2500, 3000, 40], wild = (x, z) => g.surface(x, z, 0) < 0.02 && g.surface(x, z, 1) < 0.05 && g.surface(x, z, 2) < 0.02;
  const north = find(BOX, (x, z) => { const s = g.sample(x, z); return Math.abs(s.y - 2600) < 40 && s.gz > 0.35 && s.gz < 0.6 && Math.abs(s.gx) < 0.15 && wild(x, z); });
  const crest = find(BOX, (x, z) => { const y = g.height(x, z); return y > 2500 && wild(x, z) && [[48, 0], [-48, 0], [0, 48], [0, -48], [40, 40], [-40, -40]].every(([a, b]) => g.height(x + a, z + b) < y - 4); });
  const a = snow(12, north), b = snow(12, crest);
  between(a.loose, 0.1, 0.35, 'a north slope at 2600 m'), assert.ok(a.wet < 0.05 && a.hard < 0.6);
  assert.ok(b.loose < 0.09 && b.hard > 0.45 && b.loose < 0.6 * a.loose, `crest ${b.loose} ${b.hard}`);
  const ice = find([0, 3000, 0, 1200, 20], (x, z) => g.surface(x, z, 3) > 0.9 && g.surface(x, z, 0) > 0.95), c = snow(9, ice), d = snow(14, ice);
  assert.ok(c.ribs > 0.8 && c.ice < 0.1 && d.wet < 0.05);
});
test('a storm, the machines, two days', { skip }, () => {
  const road = [-5905, 80], field = find([-5000, -4000, -2000, 1000, 20], (x, z) => g.height(x, z) > 2100 && [0, 1, 2].every(k => g.surface(x, z, k) < 0.02) && snow(10.5, [x, z]).ice < 0.02), s = on(10.5, road, 'misty'), base = s.at(...field).loose;
  storm(s, 1.5, road);
  assert.ok(s.at(...road).bare < 0.2, 'white over after a minute and a half');
  storm(s, 1.5, road);
  between(s.at(...road).new, 0.03, 0.08, 'three minutes'), between(s.fallen, 0.045, 0.06, 'fallen');
  storm(s, 2, road);
  between(s.at(...road).new, 0.06, 0.12, 'a hand deep after five');
  const five = s.at(...NURSERY).new; assert.ok(five > 0.04 && s.at(...NURSERY).ribs < 0.1);
  storm(s, 25, road);
  between(s.at(...field).loose, 0.4, 0.8, 'knee deep off the runs after half an hour');
  assert.ok(s.at(...field).new > 1.5 * s.at(...NURSERY).new, 'skiers have pressed the run');
  s.clear(...road, 4, 'plough');
  assert.ok(s.at(...road).new < 0.01 && s.at(-5905, 60).new > 0.1, 'only where the plough went');
  const scraped = s.at(...road).bare; s.clear(...road, 4, 'salt');
  assert.ok(s.at(...road).bare > scraped && s.at(...road).wet > 0.3);
  s.clear(...NURSERY, 9, 'groom');
  assert.ok(s.at(...NURSERY).ribs > 0.95 && s.at(...NURSERY).loose < 0.01);
  s.clear(...VIKINGS, 2, 'tread');
  // It goes on snowing behind the plough.
  storm(s, 1, road);
  between(s.at(...road).new, 0.008, 0.04, 'and it is white again');
  // Two clear days, the hour turned by hand. Nothing jumps on the way.
  let last = { ...s.at(...field) }, was = { ...s.at(-5905, 60) };
  for (let h = 0; h < 48; h += 0.05) {
    s.step(0, { hour: (10.5 + h) % 24, day: 'clear', x: road[0], z: road[1] });
    for (const [p, l] of [[field, last], [[-5905, 60], was]]) { const n = s.at(...p); for (const k in n) { assert.ok(Math.abs(n[k] - l[k]) < 0.2, `${k} jumps at ${(10.5 + h) % 24}: ${l[k]} ${n[k]}`); l[k] = n[k]; } }
  }
  assert.ok(s.at(-5905, 60).bare > 0.9, 'the roads are clear again');
  assert.ok(s.at(...NURSERY).new < 0.01);
  between(s.at(...field).loose, base - 0.01, base + 0.12, 'settled');
  // A storm without end does not bury the mountain.
  storm(s, 300, road); assert.ok(s.at(...field).loose <= 0.8 && s.fallen > 5);
});
test('a game begun on a snowing day has 8 cm; another day changes nothing at once; an hour turned to is that hour', { skip }, () => {
  const s = on(10.5, VIKINGS, 'snowing');
  between(s.at(-5905, 80).new, 0.075, 0.09, 'at the start');
  const a = { ...s.at(...NURSERY) };
  s.step(1 / 60, { hour: 10.5, day: 'clear', x: VIKINGS[0], z: VIKINGS[1] });
  for (const k in a) assert.ok(Math.abs(a[k] - s.at(...NURSERY)[k]) < 0.002, k);
  const slow = on(10.5, NURSERY), quick = on(10.5, NURSERY);
  for (let h = 10.5; h < 15.5; h += 0.01) slow.step(0, { hour: h, day: 'clear', x: NURSERY[0], z: NURSERY[1] });
  slow.step(0, { hour: 15.5, day: 'clear', x: NURSERY[0], z: NURSERY[1] }), quick.step(0, { hour: 15.5, day: 'clear', x: NURSERY[0], z: NURSERY[1] });
  for (const k in a) assert.ok(Math.abs(slow.at(...NURSERY)[k] - quick.at(...NURSERY)[k]) < 1e-3, k);
  assert.ok(air(1650, 14, 1) > 2 && air(1650, 7, 1) < -2 && air(3200, 14, 1) < -4);
});
test('a groomed run on an ordinary morning rides to the last digit as without all this; on ice he slides wider and is no slower', { skip }, () => {
  const p = run('Petites Crêtes', 0.99)[0];
  const ride = (hour, state, seconds = 6, ice) => {
    const r = new Rider(g), s = state ? on(hour, p) : null;
    g.snow = ice === undefined ? s : { at: () => ({ loose: 0, new: 0, fresh: 0, soft: 0, hard: 1, ice, wet: 0, ribs: 0, bare: 0 }) };
    r.place(...p, 2.6, 9);
    let turned = 0;
    for (let i = 0; i < seconds * 120; i++) {
      if (!ice && ice !== 0 && g.surface(r.pos.x, r.pos.z, 0) < 1) break; // the edge of the run
      r.input.steer = Math.sin(i / 60), (r.input.tuck = 1), r.step(1 / 120), (turned += r.vel.length());
    }
    g.snow = null;
    return { at: [...r.pos.toArray(), ...r.vel.toArray(), r.sink, r.edge], steps: turned, v: r.vel.length() };
  };
  // At half past eight: later the others have begun to ride it out (`worn`), and he feels that.
  assert.ok(ride(8.5, true).steps > 2000, 'too short a ride to say anything');
  assert.deepEqual(ride(8.5, true), ride(8.5, false));
  const firm = ride(0, false, 5, 0), slick = ride(0, false, 5, 0.9);
  assert.ok(slick.v > 0.97 * firm.v, 'ice does not brake');
  assert.ok(new Vector3(...firm.at).distanceTo(new Vector3(...slick.at)) > 0.3);
});
const YARD = 1.25; // ms, on a quick core of an M3 Pro
test('always numbers in their range, quick, and no more memory after an hour', { skip }, () => {
  const s = on(10.5, [-4000, 0], 'misty'), q = 1 / 60; let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 20000; i++) {
    if (i % 50 === 0) s.step(30 * rnd(), { hour: 24 * rnd(), snowing: rnd(), day: ['clear', 'snowing', 'misty', 'nonsense'][i % 4], x: -4000 + i / 9, z: 300 * rnd() });
    if (i % 7 === 0) s.clear(-6000 + 9000 * rnd(), -2000 + 4000 * rnd(), 1 + 8 * rnd(), ['plough', 'salt', 'groom', 'tread'][i % 4]);
    const a = s.at(-9500 + 19000 * rnd(), -8500 + 17000 * rnd());
    for (const k in a) assert.ok(a[k] >= 0 && a[k] <= (k === 'loose' || k === 'new' ? 1 : k === 'soft' ? 1.8 : 1), `${k} ${a[k]}`);
  }
  // An hour at 15 m/s in the snowfall, a plough beside him.
  const heap = () => (globalThis.gc?.(), process.memoryUsage()), n = 216000, way = i => [-4000 + 3000 * Math.sin((i * q * 15) / 3000), 0];
  s.step(q, { hour: 10.5, x: -4000 });
  // Other tests keep the machine busy: the cost is that of the best of many short samples, each a minute of riding, so all kinds of work are in every one.
  const before = heap(), LONG = 3600, best = a => Math.min(...a), steps = [], asks = [];
  for (let i = 0, t = performance.now(); i < n; i++) {
    if (i && i % LONG === 0) steps.push((performance.now() - t) / LONG), (t = performance.now());
    const [x, z] = way(i); s.step(q, { hour: 10.5 + (i * q) / 3600, snowing: 1, day: 'snowing', x, z }); if (i % 30 === 0) s.clear(x, z, 4, 'plough');
  }
  const each = best(steps), after = heap(); let sum = 0;
  const yards = []; // how fast this core is right now: beside ten other test files it is one of the slow ones, two to three times slower
  for (let k = 0; k < 30; k++) { const t0 = performance.now(); for (let i = 0; i < 100000; i++) sum += Math.sin(i + k) + 1; yards.push(performance.now() - t0); const t = performance.now(); for (let i = 0; i < 10000; i++) sum += s.at(way(n)[0] - 300 + ((i + k) * 7) % 600, -300 + (i * 13) % 599).loose; asks.push((performance.now() - t) / 10); }
  const slow = Math.max(1, best(yards) / YARD), ask = best(asks) / slow;
  console.log(`step ${each.toFixed(4)} ms, at ${ask.toFixed(2)} us (core ${best(yards).toFixed(2)} ms), ${((after.arrayBuffers - before.arrayBuffers) / 1e6).toFixed(2)} MB more in lists`);
  assert.ok(sum > 0 && each < 0.02 * slow, `step takes ${each} ms`);
  assert.ok(ask < 3, `at takes ${ask} us`);
  assert.ok(after.arrayBuffers - before.arrayBuffers < 1e5 && after.heapUsed - before.heapUsed < 2e7);
  assert.equal(s.field.data.length, 65536);
  assert.ok(s.field.version <= 2 * 3600 + 500);
});
test('ice on a road lies for his feet where the picture shows it: the same noise on both sides', () => {
  const { data, width: S } = noiseTexture().image; let off = 0;
  for (let k = 0; k < 4000; k++) {
    const x = (k * 7) % S, y = (k * 13) % S, z = (k * 29) % S;
    off = Math.max(off, Math.abs(data[4 * ((z * S + y) * S + x)] / 255 - noiseAt((x + 0.5) / 4 + 24 * (k % 3) - 24, (y + 0.5) / 4, (z + 0.5) / 4 - 48)));
  }
  assert.ok(off < 0.005, `${off} apart`);
  assert.equal(blackIce(3, 4, 5, 0), 0);
});
