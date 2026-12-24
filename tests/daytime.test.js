import test from 'node:test';
import assert from 'node:assert/strict';
import { sunAt, DayTime } from '../src/daytime.js';
const cross = (a, b) => {
  let p = sunAt(a).elevation;
  for (let h = a; h <= b; h += 1 / 60) {
    const e = sunAt(h).elevation;
    if ((p + 0.83) * (e + 0.83) < 0) return h;
    p = e;
  }
};
test('24 December sun matches the almanac for Les 2 Alpes', t => {
  const rise = cross(5, 12),
    set = cross(12, 20),
    noon = Math.max(...Array.from({ length: 1440 }, (_, i) => sunAt(i / 60).elevation));
  t.diagnostic(`rise ${rise.toFixed(2)} set ${set.toFixed(2)} noon ${noon.toFixed(2)}`);
  assert.ok(Math.abs(noon - 21.6) < 0.4);
  assert.ok(rise > 8.0 && rise < 8.5);
  assert.ok(set > 16.7 && set < 17.2);
  assert.ok(Math.abs(sunAt((rise + set) / 2).azimuth - 177.73) < 1.5);
});
test('the dial glides, wraps past midnight and settles', () => {
  const d = new DayTime(23.9);
  d.held = 1;
  for (let i = 0; i < 120; i++) d.update(1 / 60);
  assert.ok(d.hour < 6);
  d.held = 0;
  for (let i = 0; i < 300; i++) d.update(1 / 60);
  assert.ok(Math.abs(d.speed) < 0.01);
});
