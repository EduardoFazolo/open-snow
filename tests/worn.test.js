// How ridden out a run is (`worn` in src/snow/state.js): flat behind the machine, mounds by the afternoon, and the page and the chip lay them with the same number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { world } from './snowworld.js';
import { drift } from '../src/wobble/drift.js';

const skip = !existsSync('data/baked/control_4m.rgba'), w = skip ? null : world(), g = w?.ground;
const on = (hour, x, z) => { const s = w.state(); s.step(0, { hour, day: 'clear', x, z }); s.lay(hour); return s; };
/** Places in the middle of runs, by how steep they are. */
const places = skip ? [] : w.resort.pistes.filter(p => p.kind === 'downhill').flatMap(p => p.pts.filter((_, i) => i % 5 === 2)).filter(([x, z]) => g.surface(x, z, 0) > 0.95);
/** kindAt in src/wobble/field.wgsl.js, as the chip reckons it from the bytes it is sent. */
function chip({ kinds: { data }, ridden }, x, z) {
  const u = x / 8 - 0.5, v = z / 8 - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (i, j) => { const o = 4 * ((j & 127) * 128 + (i & 127)); return (data[o] / 255) * (data[o + 3] ? (data[o + 3] - 1) / 254 : ridden); };
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

test('a run is flat in the morning and ridden out by four, most where it is steep and busy', { skip }, () => {
  assert.ok(places.length > 100, `${places.length} places`);
  let steep = 0;
  const states = [9, 11, 13, 16, 21].map(h => on(h, ...places[0]));
  const tilt = ([x, z]) => { const { gx, gz } = g.sample(x, z); return Math.hypot(gx, gz); }, sorted = [...places].sort((a, b) => tilt(b) - tilt(a)); // the steepest, and some of all the others
  for (const [x, z] of [...sorted.slice(0, 6), ...sorted.filter((_, i) => i % Math.ceil(places.length / 6) === 5)]) {
    const day = states.map(s => { s.step(0.001, { hour: s.laid, day: 'clear', x, z }); return s.at(x, z).worn; });
    assert.ok(day[0] < 0.03, `nine o'clock at ${x} ${z}: ${day[0]}`);
    assert.ok(day[1] >= day[0] && day[2] >= day[1] && day[3] >= day[2], `it only grows: ${day}`);
    assert.ok(day[4] < 0.01, 'the machines have been out');
    if (tilt([x, z]) > 0.45) steep = Math.max(steep, day[3]);
  }
  assert.ok(steep > 0.85, `a steep busy pitch at four: ${steep}`);
});

test('the chip and his feet lay the same mounds', { skip }, () => {
  const [x, z] = places[40], s = on(15.5, x, z);
  s.step(0.001, { hour: 15.5, day: 'clear', x, z });
  let far = 0, most = 0;
  for (let i = 0; i < 4000; i++) {
    const a = x - 380 + ((i * 97.13) % 760), b = z - 380 + ((i * 41.77) % 760), p = s.worn(a, b), c = chip(s, a, b);
    far = Math.max(far, Math.abs(p - c)); most = Math.max(most, drift(a, b, 0, p));
    assert.ok(Math.abs(drift(a, b, 0, p) - drift(a, b, 0, c)) < 0.003);
  }
  assert.ok(far < 0.01, `${far}`);
  assert.ok(most > 0.05 && most < 0.4, `the highest mound: ${most} m`);
  assert.ok(drift(x, z, 0, 0) < 0.004); // behind the machine nothing stands
});

test('open snow has no such number, and where hands have shaped snow the mounds stay as they were', { skip }, () => {
  const [x, z] = places[40], s = on(15.5, x, z), was = s.worn(x, z);
  assert.ok(was > 0.1);
  s.hold(x, z); s.lay(21); s.step(0.001, { hour: 21, day: 'clear', x, z });
  assert.ok(Math.abs(s.worn(x, z) - was) < 0.01, `${s.worn(x, z)}, was ${was}`);
  assert.ok(Math.abs(chip(s, x, z) - was) < 0.01);
  const later = w.state(); later.held = s.held; later.step(0, { hour: 9, day: 'clear', x, z }); later.lay(9);
  assert.ok(Math.abs(later.worn(x, z) - was) < 0.01, 'also after opening the game again');
  s.held = []; s.step(0.001, { hour: 21, day: 'clear', x, z });
  assert.ok(s.worn(x, z) < 0.01);
  for (const [a, b] of [[x + 3000, z - 2500], [-6400, -900]]) if (g.surface(a, b, 0) < 0.05) assert.equal(s.at(a, b).worn, 0);
});

test('the forms of the snow come from the same numbers on the page and on the chip', () => {
  const numbers = (file, name, start, end) => { const t = readFileSync(new URL(`../src/wobble/${file}`, import.meta.url), 'utf8'), a = t.indexOf(start), b = t.indexOf(end, a); assert.ok(a > 0 && b > a, `${name} in ${file}`); return (t.slice(a, b).replace(/f32|vec[23]|soft3|, 2(?=\))|i32|WIND\[\d\]|0x\w+|>>> 8|16777216/g, '').match(/\d+(\.\d+)?/g) ?? []).map(Number).filter(n => n !== 0 && n !== 1).sort((a, b) => a - b); };
  for (const name of ['mounds', 'calm', 'ribs']) assert.deepEqual([...new Set(numbers('drift.js', name, `function ${name}`, '\n}'))], [...new Set(numbers('field.wgsl.js', name, `fn ${name}`, '\n}'))], name);
});

test('the runs keep the state of the hour their tracks were laid at, also when the clock runs on', { skip }, async () => {
  const { SnowDay } = await import('../src/snowday.js'), state = world().state(), ground = { snow: null }, clock = { hour: 15 }, day = Object.assign(Object.create(SnowDay.prototype), { ground, clock, set() {} }), p = { x: 0, z: 0 };
  day.live(p); ground.snow = state; // the first tracks are laid before the kinds of snow are known
  const seen = new Set(); for (let i = 0; i < 200; i++) { clock.hour += 1 / 3600; state.step(1 / 60, { hour: clock.hour, day: 'clear', x: 0, z: 0 }); day.live(p); seen.add(state.ridden); }
  assert.equal(seen.size, 1, 'it follows the clock: every picture would lay all maps of the snow anew');
  clock.hour = 9.5; for (let i = 0; i < 20; i++) day.live(p); assert.ok(state.ridden < 0.2, 'after a jump of the hour the runs are those of that hour');
});

test('off the runs sunny slopes wear a crust when the night has frozen them, by noon it is gone; on a run and under new snow there is none', { skip }, () => {
  const spots = [];
  for (let x = -6800; x <= 2000; x += 340) for (let z = -2600; z <= 2600; z += 340) spots.push([x, z]);
  const count = hour => { const s = on(hour, 0, 0); return spots.filter(([x, z]) => { const a = s.at(x, z); assert.ok(a.crust >= 0 && a.crust <= 1); if (g.surface(x, z, 0) > 0.95) assert.ok(a.crust < 0.02); return a.crust > 0.5; }).length / spots.length; };
  const early = count(7), noon = count(12.5);
  assert.ok(early > 0.02 && early < 0.3, `${early}`);
  assert.equal(noon, 0);
});
