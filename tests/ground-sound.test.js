// What the ground sounds like under whatever goes over it (src/sound/ground.js, src/sound/contacts.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { KINDS, NAMES } from '../src/surface/kinds.js';
import { VOICES, SOUNDS, STREAMS, SHAPES, GEAR, beat, deep, does, snowy, voices } from '../src/sound/ground.js';
import { Contacts } from '../src/sound/contacts.js';
import { Rider } from '../src/rider.js';
import { CRAFTS } from '../src/crafts/index.js';
import { plane } from '../tools/feel/plane.mjs';
const mix = JSON.parse(readFileSync('src/sound/mix.json')).layers, engine = readFileSync('src/sound/engine.js', 'utf8'), bank = readFileSync('src/sound/bank.js', 'utf8'),
  shares = of => Float64Array.from(NAMES, n => of[n] ?? 0), only = v => ({ ...Object.fromEntries(SOUNDS.map(s => [s, 0])), [v]: 1 });
/** The recordings there are, out of the lists beside them, by the folders the bank reads. */
const kept = { textures: {}, takes: {} };
for (const d of ['v2/board', 'v3/bed', 'v3/board', 'v4/board', 'v5/board', 'v7', 'v8/board']) {
  const m = JSON.parse(readFileSync(`public/audio/${d}/manifest.json`));
  for (const k of ['textures', 'takes']) Object.assign(kept[k], Object.fromEntries(Object.entries(m[k] ?? {}).map(([n, v]) => [n, `public/audio/${d}/${v.file}`])));
}
const heard = Object.values(VOICES).flatMap(v => [...v.plant, ...v.blow, ...v.set]).concat(Object.values(GEAR).flatMap(g => [...g.on, ...g.off])).map(([n]) => n);

test('every kind of ground has a voice, and every voice has its recordings and its loudness', () => {
  for (const n of NAMES) assert.ok(VOICES[KINDS[n].sound], `${n} is silent`);
  assert.ok(bank.includes("'v8/board'"));
  for (const s of STREAMS) {
    assert.ok(mix[s.name] > -30 && mix[s.name] < 6, `${s.name} has no level in mix.json`);
    for (const n of s.of) assert.ok(existsSync(kept.textures[n] ?? '-'), `${s.name}: nobody recorded ${n}`);
  }
  for (const n of heard.concat(Object.values(SHAPES).flatMap(s => s.clack ?? []))) assert.ok(existsSync(kept.takes[n] ?? '-'), `nobody recorded ${n}`);
  for (const l of ['pole_plant', 'ground_blow', 'ground_set', 'gear_on']) assert.ok(mix[l] < 0 && engine.includes(`${l}: 'board'`), l);
});
test('one ground goes over into the next without a jump, and soft snow keeps the sound it had', () => {
  for (const n of ['groomed', 'powder', 'settled']) assert.equal(snowy(voices(shares({ [n]: 1 }))), 1, n);
  assert.equal(snowy(undefined), 1); assert.ok(Math.abs(snowy({ ice: 0.5, groomed: 0.5 }) - snowy({ ...only('ice'), ice: 0.5, groomed: 0.5 })) < 1e-12);
  for (const a of NAMES) for (const b of NAMES) {
    let was = null;
    for (let i = 0; i <= 50; i++) {
      const v = voices(shares({ [a]: 1 - i / 50, [b]: a === b ? 1 : i / 50 })), now = snowy(v);
      assert.ok(Math.abs(SOUNDS.reduce((s, k) => s + v[k], 0) - 1) < 1e-9);
      if (was !== null && i > 1 && i < 50) assert.ok(Math.abs(now - was) < 0.12, `${a} into ${b}`); // the last step into nothing goes as a root does
      was = now;
    }
  }
});
test('who stands is silent, a lifted ski too; the outer ski is the louder one; faster and harder is louder', () => {
  const c = { edge: 0.8, press: 1, slip: 0, up: 0 }, loud = (more, v = 15, wash = 0) => { const d = does({ ...c, ...more }, v, wash); return Math.hypot(d.glide, d.edge, d.slip); };
  assert.equal(loud({}, 0), 0); assert.equal(loud({ up: 0.05 }), 0); assert.equal(loud({ press: 0 }), 0);
  assert.ok(loud({ press: 1.4 }) > 1.5 * loud({ press: 0.4 }));
  assert.ok(loud({}, 20) > loud({}, 8) && does({ ...c, edge: 0.9 }, 15).edge > 2 * does({ ...c, edge: 0.4 }, 15).edge);
  assert.ok(does(c, 15, 1).slip > 0.5 && does(c, 15, 0).slip === 0 && does(c, 15, 1).edge < 0.5 * does(c, 15, 0).edge, 'ice that lets go rattles instead of hissing');
  assert.ok(does({ ...c, edge: 0, slip: 1.3 }, 12).slip > 0.8, 'sideways it scrapes');
});
test('the unevenness is heard at the beat it is felt, never as a slow chugging', () => {
  assert.equal(beat(10, 1), 5); assert.ok(beat(20, 0.16) > 50 && beat(30, 0.01) <= 90);
  assert.equal(deep(beat(6, 1), 1, 0.05, 1), 0); assert.ok(deep(beat(12, 0.5), 0.5, 0.045, 1) > 0.4); assert.equal(deep(20, 0, 0, 1), 0);
});

/** Ears that only count what is made. */
const ears = () => {
  const e = { made: 0, shots: [], layers: {}, groups: { board: {} }, wet: { snow: {} }, gain: l => 10 ** (mix[l] / 20), shot: (layer, name, o) => e.shots.push([layer, name, o]) },
    param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } }),
    node = () => (e.made++, new Proxy({}, { get: (o, k) => (o[k] ??= k === 'connect' || k === 'start' ? () => {} : param()), set: (o, k, v) => ((o[k] = v), true) }));
  e.ctx = new Proxy({ currentTime: 0 }, { get: (o, k) => (k === 'createBuffer' ? (_, n) => { const d = new Float32Array(n); return { getChannelData: () => d }; } : String(k).startsWith('create') ? node : o[k]) });
  e.bank = { ctx: e.ctx, texture: () => null };
  return e;
};
const state = (over, list) => ({ events: [], speed: 14, grounded: true, grain: 1, grit: 0, stiff: 0.6, rattle: 0, wash: 0, grounds: only(over), contacts: list }),
  ski = (x, more) => ({ shape: 'ski', edge: 0.7, press: 0.8, slip: 0, up: 0, x, y: -1.6, z: -0.4, ...more }), boards = [{ shape: 'board', edge: 0.7, press: 1.2, slip: 0, up: 0, x: 0, y: -1.5, z: -0.4 }],
  run = (feet, s, n = 60) => { for (let i = 0; i < n; i++) feet.update(1 / 60, s, i / 60); }, level = (e, voice) => Math.max(...STREAMS.filter(s => s.voice === voice).map(s => e.layers[s.name].level));

test('a board in soft snow makes nothing new; two skis are two sources, five runners five; and nothing is made again every picture', () => {
  const e = ears(), feet = new Contacts(e);
  run(feet, state('powder', boards)); run(feet, state('groomed', boards));
  assert.equal(e.made, 0); assert.equal(feet.list.length, 0);
  run(feet, state('groomed', [ski(-0.7), ski(0.7)]));
  const made = e.made; assert.equal(feet.list.length, 2); assert.ok(made > 0 && level(e, 'groomed') > 0.05);
  run(feet, state('groomed', [ski(-0.7, { edge: 0.6 }), ski(0.7, { up: 0.1 })]), 300); assert.equal(e.made, made);
  const luge = ears(), five = new Contacts(luge);
  run(five, state('ice', [-2, -1, 0, 1, 2].map(x => ski(x, { shape: 'runner nobody has heard of' })))); assert.equal(five.list.length, 5); assert.ok(level(luge, 'ice') > 0.05);
});
test('ice, stone and grass are heard under a board too; in the air, after a fall and without a craft all of it is silent', () => {
  for (const v of ['ice', 'slush', 'stone', 'scree', 'turf', 'tar', 'crust', 'wind']) {
    const e = ears(), feet = new Contacts(e), s = state(v, boards);
    run(feet, s); assert.ok(level(e, v) > 0.05, v);
    for (const quiet of [{ grounded: false }, { crash: true }, { lifted: true }, { mode: 'walk' }, { contacts: [] }, { speed: 0 }]) { run(feet, s); run(feet, { ...s, ...quiet }, 90); assert.equal(level(e, v), 0, `${v} ${JSON.stringify(quiet)}`); }
    run(feet, s); run(feet, null, 90); assert.equal(level(e, v), 0);
  }
});
test('a pole says what it stands in, and two grounds answer together', () => {
  const e = ears(), feet = new Contacts(e), at = { x: 0.6, y: -1.5, z: -0.7 }, says = g => { e.shots.length = 0; feet.meet('plant', 'pole_plant', at, 1, { grounds: g }); return e.shots.map(s => s[1]); };
  assert.deepEqual(says(only('groomed')), ['pole_snow']); assert.deepEqual(says(only('ice')), ['pole_ice']); assert.deepEqual(says(only('stone')), ['pole_stone']);
  assert.deepEqual(says({ ...only('ice'), ice: 0.5, groomed: 0.5 }).sort(), ['pole_ice', 'pole_snow']);
  e.shots.length = 0; feet.gear('skis', true, at); feet.gear('board', true, at); assert.deepEqual(e.shots.map(s => s[1]), ['ski_clack', 'boot_in', 'boot_in']);
});
test('every sport says what touches the ground: a shape, and by numbers how it lies', () => {
  for (const c of Object.values(CRAFTS)) {
    const r = new Rider(plane(12, 1)); r.mount(c); r.place(0, 0, 0, 12); r.input.steer = 1; for (let t = 0; t < 1.2; t += 1 / 120) r.step(1 / 120);
    const list = c.contacts(r); assert.ok(list.length > 0 && list.every(k => SHAPES[k.shape]), c.name);
    if (list.length === 2) assert.ok(Math.max(list[0].press, list[1].press) > 1.3 * Math.min(list[0].press, list[1].press), 'the outer ski carries more');
  }
});
test('the folders of recordings are the ones the bank reads', () => {
  for (const d of readdirSync('public/audio/v8')) assert.ok(bank.includes(`'v8/${d}'`), d);
});
