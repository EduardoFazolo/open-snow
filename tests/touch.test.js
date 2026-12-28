import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';
import { steer } from '../src/ui/touch.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
test('the stick on the snow: sideways carves, up lets it run, down brakes, a resting thumb wants nothing', () => {
  const still = steer(0.05, -0.05, 'snow');
  assert.ok(Object.values(still).every(v => v === 0));
  near(steer(1, 0, 'snow').right, 1);
  near(steer(-1, 0, 'snow').left, 1);
  assert.ok(steer(0.5, 0, 'snow').right > 0.2 && steer(0.5, 0, 'snow').right < 0.6, 'half pushed is a wide turn');
  near(steer(0, 1, 'snow').tuck, 1);
  near(steer(0, -1, 'snow').brake, 1);
  assert.equal(steer(0.9, 0.3, 'snow').tuck, 0, 'a carving thumb is never quite level');
  assert.equal(steer(0, -1, 'snow').back, 0);
});
test('in the air the same stick turns him over, but never one who only held the brake as he took off', () => {
  near(steer(0, 1, 'air').front, 1);
  near(steer(0, -1, 'air').back, 1);
  assert.equal(steer(0, -1, 'air').brake, 0, 'or he would take hold of the board');
  assert.equal(steer(0, -1, 'air', true).back, 0);
  near(steer(1, 0, 'air', true).right, 1);
});
test('on foot it walks, and runs when it is pushed all the way ahead', () => {
  const w = steer(0, 0.6, 'foot');
  assert.ok(w.ahead > 0.6 && !w.run && !w.tuck);
  assert.equal(steer(0, 1, 'foot').run, 1);
  assert.equal(steer(0, -1, 'foot').run, 0);
  near(steer(0, -1, 'foot').behind, 1);
});
test('what a finger wants counts like a pad, also a tap between two pictures', () => {
  const i = new Input(new EventTarget());
  i.press('right', 0.4);
  i.poll();
  near(i.axis('left', 'right'), 0.4);
  near(i.value('right', 'keys'), 0);
  i.press('right', 0);
  i.press('jump', 1);
  i.press('jump', 0);
  i.poll();
  assert.ok(i.hit('jump') && i.value('jump') === 1);
  i.poll();
  assert.ok(!i.hit('jump') && i.value('jump') === 0);
  i.press('tuck', 1);
  i.poll();
  assert.ok(i.hit('tuck'));
  i.poll();
  assert.ok(!i.hit('tuck') && i.value('tuck') === 1, 'held is pressed only once');
  i.clear();
  assert.equal(i.value('tuck'), 0);
});
test('touching makes it a game for fingers, and the mouse a browser plays after a tap changes nothing', () => {
  const page = new EventTarget(), i = new Input(page);
  const say = (type, more = {}) => page.dispatchEvent(Object.assign(new Event(type), more));
  say('pointerdown', { pointerType: 'touch' });
  assert.equal(i.by, 'touch');
  say('mousedown');
  assert.equal(i.by, 'touch');
  say('keydown', { code: 'KeyA' });
  assert.equal(i.by, 'keys');
  say('pointerdown', { pointerType: 'mouse' });
  assert.equal(i.by, 'keys');
});
