import test from 'node:test';
import assert from 'node:assert/strict';
import { Space } from '../src/sound/space.js';

/** A browser's sound that only keeps account of what hangs on what. */
function sound() {
  const ctx = { sampleRate: 800, currentTime: 0, rooms: 0 },
    knob = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } }), // prettier-ignore
    node = () => ({ context: ctx, to: new Set(), gain: knob(), delayTime: knob(), frequency: knob(), positionX: knob(), positionY: knob(), positionZ: knob(), connect(o) { this.to.add(o); return o; }, disconnect() { this.to.clear(); } }); // prettier-ignore
  for (const k of ['Gain', 'Delay', 'BiquadFilter', 'Panner']) ctx['create' + k] = node;
  ctx.createBuffer = (n, length) => ((c = Array.from({ length: n }, () => new Float32Array(length))) => ({ length, getChannelData: i => c[i] }))();
  ctx.createConvolver = () => (ctx.rooms++, node());
  return ctx;
}

test('only the rooms he hears are at work, and each stays until it has died away', () => {
  const ctx = sound(),
    out = ctx.createGain(),
    s = new Space(ctx, out),
    at = (t, where) => ((ctx.currentTime = t), s.set(t, where)),
    open = () => Object.keys(s.rooms).filter(k => s.rooms[k].c);
  assert.deepEqual(open(), []);
  at(0, { open: 1 });
  at(1, { open: 0.6, forest: 0.4 });
  assert.deepEqual(open(), ['open', 'forest']);
  const { c, g } = s.rooms.forest;
  assert.ok(s.wet.to.has(g) && g.to.has(c) && c.to.has(out));
  assert.equal(c.buffer, s.rooms.forest.echo);
  at(2, { open: 1, forest: 0.002 }); // all but nothing is not nothing
  at(60, { open: 1, forest: 0.002 });
  assert.deepEqual(open(), ['open', 'forest']);
  at(61, { open: 1 });
  assert.equal(g.gain.value, 0);
  at(80, { open: 1 });
  assert.deepEqual(open(), ['open', 'forest'], 'still ringing');
  at(83, { open: 1 });
  assert.deepEqual(open(), ['open']);
  assert.equal(c.buffer, null);
  assert.ok(!g.to.size && !c.to.size);
  at(84, { open: 1, forest: 0.4 });
  assert.ok(s.wet.to.has(g) && g.to.has(s.rooms.forest.c)); // he is back
  assert.equal(ctx.rooms, 3);
});

test('a tool that goes through a ride before it is made to sound loses no room', () => {
  const ctx = sound(),
    s = new Space(ctx, ctx.createGain());
  for (let t = 0; t < 200; t++) s.set(t, t < 10 ? { village: 1 } : {});
  assert.ok(s.rooms.village.c);
});
