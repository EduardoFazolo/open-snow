import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { go, MOVES } from '../tools/rider/feet.mjs';
import { FOOT, SHIN, THIGH } from '../src/motion/skeleton.js';
import { Walker } from '../src/walker.js';

// Measured on the soles as they are drawn, against the world alone: what the walker thinks of his own feet does not count here.
const soles = (name, deg) => {
  const last = [null, null], p = new Vector3();
  let worst = 0, sum = [0, 0];
  const o = go(name, deg, 60, 1, (fig, w) => {
    for (let j = 0; j < 2; j++) {
      const F = fig.world[FOOT + j], now = [0.137, -0.137].map(x => p.set(x, 0.05, 0).applyQuaternion(F.q).add(F.p).clone());
      if (w.feet[j * 2 - 1].off != null) (last[j] = null), (sum[j] = 0);
      else {
        // a boot rolls over heel or toe: one of them rests
        if (last[j]) worst = Math.max(worst, (sum[j] += Math.min(now[0].distanceTo(last[j][0]), now[1].distanceTo(last[j][1]))));
        last[j] = now;
      }
    }
  });
  return { ...o, worst };
};
for (const deg of [0, 15, 30])
  test(`standing boots stay where they are on ${deg} degrees`, t => {
    for (const name in MOVES) {
      const o = soles(name, deg);
      if (o.worst > 0.005) t.diagnostic(`${name}: ${(o.worst * 100).toFixed(2)} cm`);
      assert.ok(o.worst < 0.01, `${name}: a standing boot slid ${(o.worst * 100).toFixed(2)} cm`);
      assert.ok(o.beside < 0.021, `${name}: ${(o.beside * 100).toFixed(1)} cm beside its print`);
      assert.ok(o.knee > 0, `${name}: a knee bends the wrong way`);
    }
  });
test('walking and running are two gaits', () => {
  const walk = go('walk', 0), run = go('run', 0);
  assert.ok(walk.top > 1.5 && walk.top < 1.7, `walks ${walk.top}`);
  assert.ok(run.top > 4 && run.top < 5, `runs ${run.top}`);
  assert.equal(walk.air, 0, 'walking, a boot always stands');
  assert.ok(run.air > 0.5, 'running, he flies between the steps');
  assert.ok(walk.quarter > 0.8 * walk.top && run.quarter > 0.6 * run.top, 'under way within a quarter of a second');
  assert.ok(walk.stop < 0.7 && run.stop < 1.4, 'stands within one step');
  assert.ok(go('walk', 0, 60, 0).top >= 1.1 && go('up', 30).top >= 1.095 && go('run up', 30, 60, 0).top >= 2.39, 'never a crawl');
});
test('he turns on the spot with steps, and only looks round without any', () => {
  assert.equal(go('look round', 0).steps, 0);
  const o = go('about face', 0);
  assert.ok(o.steps >= 3 && o.steps <= 8, `${o.steps} steps for half a turn`);
  assert.ok(o.apart < 0.45, 'his boots point where his hips do in the end');
});

test('strolling on firm ground he walks upright: the leg that carries is nearly straight under him and stays behind him', () => {
  const up = new Vector3(), lean = q => (up.set(0, 1, 0).applyQuaternion(q), Math.atan2(-up.z, up.y));
  let most = 0, behind = 0, n = 0;
  go('walk', 0, 60, 1, (fig, w) => {
    if (w.speed < 1.55) return;
    for (let j = 0; j < 2; j++) {
      if (w.feet[j * 2 - 1].off != null) continue;
      const shin = lean(fig.world[SHIN + 2 * j].q), thigh = lean(fig.world[THIGH + 2 * j].q); // how far each leans ahead
      if (Math.abs(0.42 * Math.sin(shin) + 0.44 * Math.sin(thigh)) < 0.04) (most += shin - thigh), n++; // the boot under his hip
      behind = Math.max(behind, thigh);
    }
  });
  assert.ok(n > 5 && most / n < 0.4, `a knee bent by ${(most / n).toFixed(2)} under him`);
  assert.ok(behind > 0.1, `the thigh leans ahead by ${behind.toFixed(2)} at most`);
});
test('beside a street the snow is trodden and carries a boot, away from it he goes in, and it changes softly between', () => {
  const at = beside => Walker.prototype.depthAt.call({ ground: { surface: () => 0, beside: () => beside } }, 3, 5);
  assert.ok(at(1) <= 0.03 && at(99) > 0.085, `${at(1)} ${at(99)}`);
  for (let d = 0, was = at(0); d < 12; d += 0.25) { const now = at(d); assert.ok(now >= was - 1e-9 && now - was < 0.01); was = now; }
});
