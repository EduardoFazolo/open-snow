import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeRide, encodeRide, stances } from '../src/replay/format.js';
import { remember, settle } from '../tools/replay/settle.mjs';

// Two made-up grounds: slopes with waves, the second one lies elsewhere.
const ground = (name, f) => ({ name, height: f, normal: (x, z, out) => out.set(0, 1, 0) });
const old = ground('old', (x, z) => 2000 + 0.2 * x + Math.sin(z / 9)),
  now = ground('now', (x, z) => 2000.4 + 0.2 * x + Math.sin((z + 0.5) / 9) * 1.1);
const HZ = 30,
  N = 40 * HZ;
/** 10 s on a lift, then riding; a jump from 20 to 21 s. */
const make = () => {
  const at = up => Array.from({ length: N }, (_, i) => [i * 0.1, old.height(i * 0.1, i * 0.2) + up(i / HZ), i * 0.2]).flat(),
    air = t => (t < 10 ? 6 : t > 20 && t < 21 ? 4 * (t - 20) * (21 - t) : 0);
  const ride = {
    duration: 40,
    source: { from_: 0 },
    tracks: {
      position: { hz: HZ, values: at(air) },
      headPosition: { hz: HZ, values: at(t => air(t) + 1.6) },
      stance: { hz: HZ, values: Array.from({ length: N }, (_, i) => stances.indexOf(i < 10 * HZ ? 'lift' : 'ride')) },
    },
  };
  remember(ride, old);
  return decodeRide(encodeRide(ride));
};
const over = (ride, k, g, t) => {
  const v = ride.tracks[k].values,
    i = Math.round(t * HZ) * 3;
  return v[i + 1] - g.height(v[i], v[i + 2]);
};

test('a film keeps its height over the snow when the ground changes, and a second run changes nothing', () => {
  const was = make(),
    ride = make();
  assert.ok(settle(ride, now) > 0.3);
  for (const k of ['position', 'headPosition'])
    for (let t = 12; t < 40; t += 0.1)
      if (t < 19.9 || t > 21.1) assert.ok(Math.abs(over(ride, k, now, t) - over(was, k, old, t)) < 0.0015, `${k} ${t}`);
  assert.equal(ride.source.ground, 'now');
  const once = new Uint8Array(encodeRide(ride)),
    again = decodeRide(once);
  assert.equal(settle(again, now), 0);
  assert.deepEqual(new Uint8Array(encodeRide(again)), once);
});
test('the lift and built stretches stay, the way on to the snow has no step, and going back gives the first path', () => {
  const was = make(),
    ride = make(),
    y = (r, i) => r.tracks.position.values[i * 3 + 1],
    still = [[0, 12]];
  settle(ride, now, still);
  for (let i = 0; i <= 12 * HZ; i++) assert.equal(y(ride, i), y(was, i));
  for (let i = 1; i < N; i++)
    assert.ok(Math.abs(y(ride, i) - y(was, i) - y(ride, i - 1) + y(was, i - 1)) < 0.03, `step at ${i / HZ}`);
  settle(ride, old, still);
  for (let i = 0; i < N; i++) assert.ok(Math.abs(y(ride, i) - y(was, i)) < 0.0011);
});
test('a jump keeps its arc', () => {
  const was = make(),
    ride = make();
  settle(ride, now);
  const d = [20.2, 20.5, 20.8].map(
    t => ride.tracks.position.values[Math.round(t * HZ) * 3 + 1] - was.tracks.position.values[Math.round(t * HZ) * 3 + 1],
  );
  assert.ok(Math.abs(d[0] - 2 * d[1] + d[2]) < 0.002);
});
test('a film that does not know its ground is refused', () =>
  assert.throws(() => settle({ tracks: { position: { hz: 1, values: [0, 0, 0] } } }, now), /solved-on/));
