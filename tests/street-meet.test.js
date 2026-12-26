import test from 'node:test';
import assert from 'node:assert/strict';
import { dice, inHouse, atLamp, town, run } from './street.town.js';

test('nobody in a house or a lamp, no jump, walking pace, nobody in anybody', () => {
  let steps = 0, walls = 0, posts = 0, jumps = 0, fast = 0, touch = 0, pairs = 0, sum = 0, moving = 0, most = 0, turn = 0;
  for (let k = 1; k < 5; k++) {
    const s = town({ rnd: dice(k * 7919) }), last = new Map();
    run(s, 60, t => {
      most = Math.max(most, s.close.length);
      for (const p of s.close) {
        const was = last.get(p);
        steps++, (walls += inHouse(p.x, p.z, 0.1)), (posts += atLamp(p.x, p.z, 0.25));
        if (was && was.look === p.look && was.g === p.g) {
          const d = Math.hypot(p.x - was.x, p.z - was.z) * 60;
          jumps += d > 2.4, turn = Math.max(turn, Math.abs(p.yaw - was.yaw) * 60);
          if (p.l && t > 3 && d > 0.5) moving++, (sum += d), (fast += d > 1.75);
        }
        last.set(p, { x: p.x, z: p.z, look: p.look, yaw: p.yaw, g: p.g });
        for (const q of s.close) if (q !== p) pairs++, (touch += Math.hypot(p.x - q.x, p.z - q.z) < 0.36);
      }
    });
  }
  console.log('street: most', most, 'pace', (sum / moving).toFixed(2), 'hurried', (fast / moving).toFixed(4), 'touching', touch, 'of', pairs, 'quickest turn', turn.toFixed(1));
  assert.ok(most >= 20, `${most}`);
  assert.equal(walls, 0);
  assert.equal(posts, 0);
  assert.equal(jumps, 0);
  assert.ok(sum / moving > 0.95 && sum / moving < 1.45, `${sum / moving}`);
  assert.ok(fast / moving < 0.01, `${fast / moving}`);
  assert.ok(touch / pairs < 1e-3, `${touch} of ${pairs}`);
  assert.ok(turn < 2.8);
});
test('they let him by, also when he comes down the street on his board', () => {
  for (const speed of [1.4, 9]) {
    let near = 9, met = 0, hit = 0;
    for (let k = 1; k < 4; k++) {
      const s = town({ rnd: dice(k * 104729), many: 100, per: 19 }), at = t => ({ x: 160 + ((t * speed) % 340), z: 324.4, vx: speed, vz: 0 });
      run(s, 30, t => { const m = at(t); if (t > 3 && m.x > 170) for (const p of s.close) { const d = Math.hypot(p.x - m.x, p.z - m.z); met += d < 3, hit += d < 0.5, near = Math.min(near, d); } }, { me: at });
    }
    console.log('street: he goes', speed, 'm/s, nearest', near.toFixed(2), 'touched', hit, 'of', met);
    assert.ok(met > 60, `${met}`);
    assert.ok(hit / met < 0.02, `${hit} of ${met}`);
  }
});
