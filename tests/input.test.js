import test from 'node:test';
import assert from 'node:assert/strict';
import { Settings } from '../src/settings.js';
import { ACTIONS, Input } from '../src/input.js';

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
test('a pad: sticks are smooth, buttons are pressed once, places can be changed', t => {
  const pad = { index: 0, connected: true, axes: [0.05, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) };
  navigator.getGamepads = () => [null, pad];
  t.after(() => delete navigator.getGamepads);
  const i = new Input(new EventTarget());
  i.poll();
  assert.equal(i.axis('left', 'right'), 0);
  pad.axes[0] = -0.6;
  pad.buttons[3].value = 1;
  i.poll();
  assert.equal(i.axis('left', 'right'), -0.6);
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
