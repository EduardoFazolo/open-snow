// The settings page: its numbers, what is taken over from before, and that people who are not wanted are really not there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Settings, settings } from '../src/settings.js';
import { loudness } from '../src/sound/loudness.js';
import { high, metres, pace, paced } from '../src/ui/units.js';
import { page, pages } from '../src/ui/pages.js';
import { oldSound } from '../src/ui/choices.js';
import { Flow } from '../src/people/flow.js';
import { Queues } from '../src/people/queue.js';

const store = (first = {}) => {
  const all = new Map(Object.entries(first));
  return { getItem: k => all.get(k) ?? null, setItem: (k, v) => all.set(k, v), removeItem: k => all.delete(k), all };
};
test('half way is 10 dB less, nothing is nothing', () => {
  assert.equal(loudness(0), 0);
  assert.equal(loudness(1), 1);
  assert.ok(Math.abs(20 * Math.log10(loudness(0.5)) + 10) < 1e-9);
});
test('the three old steps of the sound are taken over once', () => {
  for (const [old, music, off] of [['0', 1, false], ['1', 0, false], ['2', 1, true]]) {
    const kept = store({ 'open-snow-sound': old }), s = new Settings(kept).define({ 'sound.music': 1, 'sound.off': false }); // prettier-ignore
    oldSound(s);
    assert.deepEqual([s.get('sound.music'), s.get('sound.off')], [music, off]);
    assert.ok(!kept.all.has('open-snow-sound'));
    s.set('sound.music', 0.5);
    oldSound(s);
    assert.equal(s.get('sound.music'), 0.5);
  }
  assert.doesNotThrow(() => oldSound(new Settings(null)));
});
test('lengths and speeds in both units', () => {
  assert.deepEqual([paced(10), pace(), high(3421.4), metres(996), metres(1540)], [36, 'km/h', '3\u00a0421 m', '1000 m', '1.5 km']);
  settings.set('ride.units', 'mph');
  assert.deepEqual([paced(10), pace(), high(1000), metres(100), metres(3218.7)], [22, 'mph', '3\u00a0281 ft', '330 ft', '2.0 mi']);
  settings.set('ride.units', 'kmh');
});
test('a page with nothing to choose is not there', () => {
  let there = false;
  page('Empty', 9, []);
  page('Later', 8, [{ label: 'x', kind: 'own', when: () => there }]);
  const names = () => pages().map(p => p.title);
  assert.deepEqual(names(), ['Sound', 'Ride']);
  there = true;
  assert.deepEqual(names(), ['Sound', 'Ride', 'Later']);
});
test('skiers: none, few, as in life, each at once', () => {
  let n = 7;
  const flow = new Flow({
      pistes: Array.from({ length: 12 }, (_, i) => ({ kind: 'downhill', level: 'easy', name: 'r' + i, pts: [[i * 60, -900], [i * 60, 900]] })),
      height: (x, z) => 2000 - 0.25 * z,
      free: () => true,
      rnd: () => (n = (n * 16807) % 2147483647) / 2147483647,
    }),
    eye = { x: 300, z: 0 },
    alive = () => (flow.update(1 / 60, eye, null, 11, () => false), flow.people.filter(p => p.alive).length),
    life = alive();
  assert.ok(life > 100, `${life} people`);
  flow.want(0);
  assert.equal(alive(), 0);
  assert.equal(flow.close.length, 0);
  flow.arrive({}, 0, 0, 0, 0, 1, {}); // nobody steps off a lift either
  assert.equal(alive(), 0);
  flow.want(0.3);
  assert.ok(Math.abs(alive() / life - 0.3) < 0.05);
  flow.want(1);
  assert.equal(alive(), life);
});
test('a game that starts with nobody on the runs', () => {
  const flow = new Flow({ pistes: [{ kind: 'downhill', level: 'easy', name: 'r', pts: [[0, -900], [0, 900]] }], height: () => 0, free: () => true }); // prettier-ignore
  flow.want(0);
  flow.update(1 / 60, { x: 0, z: 0 }, null, 11, () => false);
  assert.deepEqual([flow.people.length, flow.close.length], [0, 0]);
});
test('no queues: nobody waits, no lift asks for them', () => {
  const at = { line: { day: false, hall: [] }, files: 2, rows: 4, x: 0, z: 0, face: 0, slot: (i, f) => [f, i], door: false, sit: 5 },
    q = new Queues([at], { rnd: () => 0.5, somebody: () => ({}), height: () => 0, free: () => true, metres: 1 }),
    eye = { x: 200, z: 200 };
  q.update(0, eye, 11, 0, () => false, {});
  assert.ok(q.close.length > 0);
  q.want(false);
  q.update(0, eye, 11, 0, () => false, {});
  assert.equal(q.close.length + q.list[0].people.length, 0);
  assert.equal(q.fills(at.line, 0, 0), false);
  q.want(true);
  q.update(0, eye, 11, 0, () => false, {});
  assert.ok(q.close.length > 0);
});
