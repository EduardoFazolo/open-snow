import test from 'node:test';
import assert from 'node:assert/strict';
import { Settings, settings } from '../src/settings.js';
import { ACTIONS, Input, clash } from '../src/input.js';
import { called, layout, read, signs, stick } from '../src/pads.js';
import { hint } from '../src/ui/glyphs.js';
import { nearest } from '../src/ui/focus.js';
import { Rumble } from '../src/rumble.js';

const store = (first = {}) => {
  const all = new Map(Object.entries(first));
  return { getItem: k => all.get(k) ?? null, setItem: (k, v) => all.set(k, v), all };
};
test('a choice is kept, heard and given back', () => {
  const s = store(),
    a = new Settings(s).define({ 'sound.music': 1, 'graphics.level': 'auto' }),
    heard = [];
  a.on('sound.music', v => heard.push(v));
  a.set('sound.music', 0.4);
  a.set('sound.music', 0.4);
  assert.deepEqual(heard, [1, 0.4]);
  assert.equal(new Settings(s).define({ 'sound.music': 1 }).get('sound.music'), 0.4);
  a.reset('sound.');
  assert.deepEqual(heard, [1, 0.4, 1]);
  assert.equal(s.all.get('open-snow-settings'), '{}');
});
test('nonsense in the store, or none at all, gives the standard', () => {
  assert.equal(new Settings(store({ 'open-snow-settings': '{"x' })).define({ a: 1 }).get('a'), 1);
  assert.equal(new Settings(store({ 'open-snow-settings': '{"a":"loud"}' })).define({ a: 1 }).get('a'), 1);
  assert.equal(new Settings(null).define({ a: 1 }).get('a'), 1);
  assert.throws(() => new Settings(null).get('b'));
});
test('a tap shorter than a picture counts once, a held key all the time', () => {
  const page = new EventTarget(),
    i = new Input(page),
    key = (type, code, repeat = false) => page.dispatchEvent(Object.assign(new Event(type), { code, repeat }));
  key('keydown', 'KeyR');
  key('keyup', 'KeyR');
  key('keydown', 'KeyD');
  i.poll();
  assert.ok(i.hit('rewind') && i.value('rewind') === 1);
  assert.equal(i.axis('left', 'right'), 1);
  key('keydown', 'KeyD', true);
  i.poll();
  assert.ok(!i.hit('rewind') && !i.value('rewind') && !i.hit('right'));
  assert.equal(i.axis('left', 'right'), 1);
  page.dispatchEvent(new Event('blur'));
  assert.equal(i.axis('left', 'right'), 0);
});
const pads = t => {
    const list = [];
    navigator.getGamepads = () => list;
    t.after(() => delete navigator.getGamepads);
    return list;
  },
  made = (o = {}) => ({ index: 0, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', connected: true, axes: [0.05, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })), ...o });
test('a pad: sticks are smooth, buttons are pressed once, places can be changed', t => {
  const pad = made();
  pads(t).push(null, pad);
  const i = new Input(new EventTarget());
  i.poll();
  assert.equal(i.axis('left', 'right'), 0);
  assert.equal(i.by, 'keys');
  pad.axes[0] = -0.6;
  pad.buttons[3].value = 1;
  i.poll();
  assert.ok(i.axis('left', 'right') < -0.35 && i.axis('left', 'right') > -0.6);
  assert.ok(i.hit('rewind') && !i.hit('rewind', 'keys') && i.by === 'pad');
  i.poll();
  assert.ok(!i.hit('rewind') && i.value('rewind') === 1);
  i.bind('rewind', 'pad', ['b8']);
  assert.equal(i.value('rewind'), 0);
  i.bind('rewind', 'pad', ACTIONS.rewind.pad);
  assert.equal(i.value('rewind'), 1);
});
test('the arrows slide, they no longer carve, and walking still knows them', () => {
  const page = new EventTarget(),
    i = new Input(page);
  page.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowRight' }));
  i.poll();
  assert.equal(i.axis('driftLeft', 'driftRight'), 1);
  assert.equal(i.axis('left', 'right'), 0);
  assert.equal(i.axis('sideLeft', 'sideRight'), 1);
});
test('a stick: a round dead zone, gentle in the middle, all of it at the rim, the same in every direction', () => {
  const at = (x, y, dead = 0.1) => {
    const o = new Float32Array(4);
    stick(x, y, dead, o, 0);
    return [o[1] - o[0], o[3] - o[2]];
  };
  assert.deepEqual(at(0.07, 0.07), [0, 0]);
  assert.ok(at(0.09, 0.09)[0] > 0, 'round, not square');
  assert.ok(at(0.3, 0)[0] < 0.2, 'small carves are easy');
  assert.equal(at(1, 0)[0], 1);
  assert.equal(at(-0.96, 0)[0], -1);
  for (let a = 0; a < 6.3; a += 0.3) assert.ok(Math.abs(Math.hypot(...at(0.6 * Math.cos(a), 0.6 * Math.sin(a))) - at(0.6, 0)[0]) < 1e-6);
  for (let v = 0, was = -1; v <= 1; v += 0.02) assert.ok(at(v, 0)[0] >= was, 'never back'), (was = at(v, 0)[0]);
});
test('pads that come raw are put in order', () => {
  const out = () => new Float32Array(22),
    raw = (id, axes, buttons, set) => {
      const p = made({ id, mapping: '', axes: Array(axes).fill(0), buttons: Array.from({ length: buttons }, () => ({ value: 0 })) });
      set(p);
      return p;
    },
    get = (p, woken = [1, 1]) => read(p, layout(p), out(), woken);
  // DualSense in a Firefox before 153: cross, L2 half, the hat to the lower right, the touchpad
  const ds = raw('054c-0ce6-Wireless Controller', 10, 14, p => {
      p.buttons[1].value = p.buttons[13].value = 1;
      p.axes[3] = 0;
      p.axes[4] = -1;
      p.axes[5] = 0.7;
      p.axes[9] = -0.143;
    }), d = get(ds);
  assert.deepEqual([d[0], d[17], d[6], d[7], d[13], d[15], d[12], d[14]], [1, 1, 0.5, 0, 1, 1, 0, 0]);
  assert.ok(Math.abs(d[21] - 0.7) < 1e-6);
  assert.equal(get(ds, [0, 0])[6], 0, 'a trigger that never moved is not half pressed');
  ds.axes[9] = 1.286;
  assert.deepEqual([...get(ds).slice(12, 16)], [0, 0, 0, 0]);
  for (const [v, on] of [[-1, 12], [-0.428, 15], [0.143, 13], [0.714, 14]]) (ds.axes[9] = v), assert.deepEqual([...get(ds).slice(12, 16)].map((k, i) => k && i + 12).filter(Boolean), [on]);
  const linux = get(raw('054c-0ce6-DualSense', 8, 13, p => ((p.buttons[3].value = 1), (p.axes[2] = 1), (p.axes[7] = -1))));
  assert.deepEqual([linux[2], linux[6], linux[12]], [1, 1, 1]);
  const xpad = get(raw('045e-028e-Microsoft X-Box 360 pad', 8, 11, p => ((p.buttons[7].value = 1), (p.axes[5] = 1), (p.axes[3] = -0.5))));
  assert.deepEqual([xpad[9], xpad[7], xpad[20]], [1, 1, -0.5]);
  const deck = get(raw('28de-1205-Steam Deck', 10, 24, p => ((p.buttons[3].value = 1), (p.buttons[16].value = 1), (p.axes[8] = 1))));
  assert.deepEqual([deck[0], deck[12], deck[7]], [1, 1, 1]);
  assert.equal(layout(made()), null);
});
test('whose signs, and what it is called', () => {
  for (const [id, whose, name] of [
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'ps', 'DualSense'],
    ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 05c4)', 'ps', 'DualShock'],
    ['54c-9cc-Wireless Controller', 'ps', 'DualShock'],
    ['DualSense Wireless Controller Extended Gamepad', 'ps', 'DualSense'],
    ['Xbox Wireless Controller Extended Gamepad', 'xbox', 'Xbox pad'],
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox', 'Xbox pad'],
    ['Steam Virtual Gamepad (STANDARD GAMEPAD Vendor: 28de Product: 11ff)', 'xbox', 'Pad'],
    ['Steam Deck (STANDARD GAMEPAD Vendor: 28de Product: 1205)', 'xbox', 'Steam Deck'],
  ]) assert.deepEqual([signs(id), called(id)], [whose, name], id);
});
test('a pad pulled out says so once, only to who plays with it; another one takes over when it is moved', t => {
  const a = made(), b = made({ index: 1, id: 'DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)' }), list = pads(t), i = new Input(new EventTarget());
  let lost = 0;
  i.onLost = () => lost++;
  list.push(a, b);
  i.poll();
  list[0] = null;
  i.poll();
  assert.equal(lost, 0, 'nobody had touched it');
  list[0] = a;
  a.buttons[7].value = 1;
  i.poll();
  assert.ok(i.pad === a && i.signs === 'xbox');
  a.buttons[7].value = 0;
  b.axes[1] = -1;
  i.poll();
  assert.ok(i.pad === b && i.signs === 'ps' && i.value('ahead') > 0.99);
  list[1] = null;
  i.poll();
  i.poll();
  assert.equal(lost, 1);
  assert.equal(i.value('ahead'), 0);
  list[1] = b;
  b.axes[1] = 0;
  b.buttons[0].value = 1;
  i.poll();
  assert.ok(i.hit('jump') && i.by === 'pad');
});
test('a tap between two pictures counts, and a press that closed a menu is no jump', async t => {
  const pad = made(), i = new Input(new EventTarget());
  pads(t).push(pad);
  i.poll();
  pad.buttons[0].value = 1;
  await new Promise(r => setTimeout(r, 40));
  pad.buttons[0].value = 0;
  await new Promise(r => setTimeout(r, 40));
  i.poll();
  assert.ok(i.hit('jump') && i.value('jump') > 0.3);
  i.poll();
  assert.ok(!i.hit('jump') && !i.value('jump'));
  i.menu = true;
  pad.buttons[0].value = pad.buttons[7].value = 1;
  i.poll();
  assert.ok(i.pressed('b0') && !i.hit('jump') && !i.value('tuck'));
  i.poll();
  i.menu = false;
  i.poll();
  assert.equal(i.value('jump'), 0);
  pad.buttons[0].value = 0;
  i.poll();
  pad.buttons[0].value = 1;
  i.poll();
  assert.ok(i.hit('jump'));
});
test('the table: no two actions fight for one place, and a new place changes hands', () => {
  for (const device of ['keys', 'pad'])
    for (const a in ACTIONS) for (const b in ACTIONS) if (a !== b && ACTIONS[a].in === ACTIONS[b].in) assert.ok(!ACTIONS[a][device].some(p => ACTIONS[b][device].includes(p)), `${a} and ${b} lie on the same ${device}`);
  assert.ok(clash('rewind', 'view', 'keys') && !clash('left', 'sideLeft', 'keys') && !clash('ball', 'lift', 'pad') && clash('ball', 'lift', 'keys'));
  const i = new Input(new EventTarget());
  assert.deepEqual(i.swap('rewind', 'keys', 'KeyV'), ['view']);
  assert.deepEqual([i.bound('rewind'), i.bound('view')], [['KeyV'], ['KeyR']]);
  assert.deepEqual(i.swap('driftLeft', 'keys', 'KeyZ'), []);
  assert.deepEqual(i.bound('driftLeft'), ['KeyZ', 'KeyJ'], 'its second key stays');
  assert.deepEqual(i.swap('weather', 'pad', 'b2'), ['strap'], 'who has no place takes it');
  assert.deepEqual(i.bound('strap', 'pad'), []);
  assert.equal(i.swap('jump', 'pad', 'b9'), null, 'the pause stays where it is');
  settings.reset('controls.');
  assert.deepEqual(i.bound('rewind'), ACTIONS.rewind.keys);
});
test('the hints say what lies there now', () => {
  const i = { by: 'keys', bound: (a, d = 'keys') => ACTIONS[a][d] }, names = l => l?.map(h => /aria-label="([^"]*)/.exec(h)?.[1] ?? /<kbd>(.*)<\/kbd>/.exec(h)[1]) ?? null;
  assert.deepEqual(names(hint(['A', 'D'], 'ride', i, 'xbox')), ['A', 'D']);
  i.by = 'pad';
  assert.deepEqual(names(hint(['A', 'D'], 'ride', i, 'ps')), ['Left stick left and right']);
  assert.deepEqual(names(hint(['←', '→'], 'ride', i, 'ps')), ['Right stick left and right']);
  assert.deepEqual(names(hint(['Space'], 'ride', i, 'ps')), ['Cross']);
  assert.deepEqual(names(hint(['Q', 'E'], 'ride', i, 'xbox')), ['Cross pad left and right']);
  assert.deepEqual(names(hint(['G'], 'hands', i, 'ps')), ['Triangle']);
  assert.deepEqual(names(hint(['Shift', 'Left'], 'hands', i, 'xbox')), ['LB', 'RT']);
  assert.deepEqual(names(hint(['?'], 'ride', i, 'xbox')), ['Cross pad down']);
  assert.equal(hint(['C'], 'ride', i, 'xbox'), null);
  i.by = 'keys';
  assert.deepEqual(names(hint(['?'], 'ride', i)), ['?']);
});
test('the focus goes to the nearest in that direction', () => {
  const r = (x, y, w = 80, h = 20) => ({ left: x, right: x + w, top: y, bottom: y + h }), row = [r(0, 100), r(120, 98), r(600, 102), r(10, 200, 400)];
  assert.equal(nearest(row[0], row, 'right'), 1);
  assert.equal(nearest(row[1], row, 'right'), 2);
  assert.equal(nearest(row[2], row, 'right'), -1);
  assert.equal(nearest(row[1], row, 'down'), 3);
  assert.equal(nearest(row[3], row, 'up'), 1);
});
test('rumble: straight on is silent, a steady pull fades, nothing is sent while nothing changes', () => {
  const sent = [], input = { by: 'pad', pad: { vibrationActuator: { effects: ['dual-rumble', 'trigger-rumble'], playEffect: (type, e) => void sent.push([type, e]), reset() {} } } }, r = new Rumble(input);
  for (let i = 0; i < 200; i++) r.feel(0.01, 0, 0.01);
  assert.equal(sent.length, 0);
  for (let i = 0; i < 400; i++) r.feel(0.01, 0.3, 0.2, 0.2);
  assert.ok(sent.length < 20, `${sent.length} messages in four seconds`);
  assert.equal(sent[0][0], 'trigger-rumble');
  assert.ok(sent.at(-1)[1].strongMagnitude < 0.5 * sent[0][1].strongMagnitude);
  settings.set('controls.rumble', 0);
  const n = sent.length;
  r.hit(1, 1, 100);
  r.feel(0.01, 1, 1);
  assert.equal(sent.length, n);
  settings.reset('controls.');
});
