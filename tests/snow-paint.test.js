// The painted maps of the ground that go along with him (src/snow-paint.js): a map that is read holds the ground it lies on, everywhere, in every picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FINEST, LEVELS, N, STRIP, SnowPaint } from '../src/snow-paint.js';

const PARTS = N / STRIP, wrap = v => ((v % PARTS) + PARTS) % PARTS;
/** Rides through `places` and keeps book of what the chip would have painted: for each map and square of STRIP by STRIP, which square of the ground it shows. */
function ride(places, { near = true, repaint = 0 } = {}) {
  const p = new SnowPaint(), held = Array.from({ length: LEVELS }, () => Array(PARTS * PARTS).fill('')), none = { compute() {} };
  p.ways = () => near;
  let read = 0, most = 0, time = 0;
  places.forEach(([x, z], i) => {
    if (repaint && i % repaint === repaint - 1) p.again(), (time = i);
    const n = p.follow(none, x, z);
    most = Math.max(most, n);
    for (let j = 0; j < n; j++) {
      const { x: jx, y: jz, z: l, w } = p.jobs.array[j];
      assert.ok(Number.isInteger(jx / STRIP) && Number.isInteger(jz / STRIP));
      for (let k = 0; k < PARTS; k++) { const a = jx / STRIP + (w ? k : 0), b = jz / STRIP + (w ? 0 : k); held[l][wrap(b) * PARTS + wrap(a)] = `${a},${b}`; }
    }
    p.mid.array.forEach((m, l) => {
      if (m.z < 0) return;
      read++;
      const cell = FINEST * 2 ** l, a0 = Math.round(m.x / cell / STRIP) - PARTS / 2, b0 = Math.round(m.y / cell / STRIP) - PARTS / 2;
      assert.ok(Math.abs(m.x - x) <= (cell * STRIP) / 2 + 1e-6 && Math.abs(m.y - z) <= (cell * STRIP) / 2 + 1e-6, `picture ${i}: map ${l} is read and lies ${Math.abs(m.x - x).toFixed(2)}, ${Math.abs(m.y - z).toFixed(2)} m beside him`);
      for (let b = b0; b < b0 + PARTS; b++) for (let a = a0; a < a0 + PARTS; a++) assert.equal(held[l][wrap(b) * PARTS + wrap(a)], `${a},${b}`, `picture ${i}: map ${l} shows other ground`);
    });
  });
  return { p, read, most };
}
const curve = (speed, hz, n, x = -6041, z = -305) => Array.from({ length: n }, (_, i) => { const a = 0.6 * Math.sin(i / hz * 1.9); x += (Math.sin(3.47 + a) * speed) / hz; z -= (Math.cos(3.47 + a) * speed) / hz; return [x, z]; });

test('what is read is always the ground that lies there: slow, fast, few pictures a second, every way round', () => {
  for (const [speed, hz] of [[1.5, 60], [11, 60], [11, 20], [31, 60], [31, 30], [36, 15]]) ride(curve(speed, hz, 400));
});
test('also after jumps, and while the maps are painted over because the snow has changed', () => {
  ride([...curve(11, 60, 90), ...curve(20, 40, 90, 2440, 40), ...curve(11, 60, 90, 2443, 38)]);
  ride(curve(14, 50, 400), { repaint: 37 }); ride(curve(14, 50, 300), { repaint: 5 }); ride(curve(3, 50, 300), { repaint: 60, near: false });
});
test('riding fast all maps fill up all the same and stay full', () => {
  const { p } = ride(curve(31, 60, 120));
  assert.ok(p.mid.array.every(m => m.z > 0), p.mid.array.map(m => m.z).join(' '));
  assert.equal(p.from.value, 0);
});
