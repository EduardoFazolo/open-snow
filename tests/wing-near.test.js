// Close by: ropes and masts are solid at any speed, what he passes is heard once and on its side, somebody who can fly stays near the snow, and the snow under a wing flies up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Wing, HIPS } from '../src/wing/wing.js';
import { Ropes } from '../src/wing/ropes.js';
import { Throw } from '../src/wobble/throw.js';
import { Pilot } from '../tools/feel/pilot.mjs';
const DT = 1 / 60;
/** A hill as steep as `falls`, with long soft waves of `deep` metres. */
function hill(falls, deep = 0) {
  const height = (x, z) => 2000 + falls * z + deep * Math.sin(z / 37) * Math.cos(x / 53);
  return { height, normal: (x, z, o) => o.set((height(x - 0.1, z) - height(x + 0.1, z)) / 0.2, 1, (height(x, z - 0.1) - height(x, z + 0.1)) / 0.2).normalize() };
}
/** In the air at once, `air` metres over the snow, on a glide. */
function flies(ground, { air = 200, ropes, v = 38, falls = 0.4 } = {}) {
  const w = new Wing({ ground, ropes: () => ropes ?? null }), way = new Vector3(0, -falls, -1).normalize().multiplyScalar(v);
  w.take(new Vector3(0, ground.height(0, 0) + HIPS + air, 0), way, 0);
  w.pose.up = 0;
  return w;
}
const step = w => (w.update(DT));

test('a rope right across his way stops him, however fast he is and wherever between two pictures it lies', () => {
  for (const v of [22, 38, 60]) for (const shift of [0, 0.23, 0.51, 0.77]) {
    const ground = hill(0.4), free = flies(ground, { v }), points = [];
    for (let i = 0; i < 90; i++) step(free), points.push(free.flight.pos.clone());
    const at = points[60].lerp(points[61], shift), rope = [new Vector3(-80, at.y, at.z), new Vector3(80, at.y, at.z)], w = flies(ground, { v, ropes: new Ropes([rope]) });
    let end = null;
    for (let i = 0; i < 90 && !end; i++) end = step(w);
    assert.equal(end?.type, 'crash', `${v} m/s, ${shift} of a picture on`);
  }
});

test('a rope beside him is heard once as it goes by, on the side where it hangs', () => {
  for (const side of [-1, 1]) {
    const ground = hill(0.4), free = flies(ground), points = [];
    for (let i = 0; i < 120; i++) step(free), points.push(free.flight.pos.clone());
    const at = points[70], w = flies(ground, { ropes: new Ropes([[new Vector3(side * 3, at.y - 60, at.z), new Vector3(side * 3, at.y + 60, at.z)]]) }), heard = [];
    for (let i = 0; i < 120; i++) {
      w.events.length = 0;
      assert.equal(step(w), null);
      heard.push(...w.events.filter(e => e.type === 'pass'));
    }
    assert.equal(heard.length, 1);
    assert.ok(heard[0].near > 2 && heard[0].near < 4 && Math.sign(heard[0].side) === side, JSON.stringify(heard[0]));
  }
});

test('rock that stands up beside him is there on its side for as long as it takes to pass it; level snow is on no side, and a wall that goes on and on falls quiet', () => {
  const walls = (rock, air = 5, s = 3) => {
    const slope = hill(0.4), height = (x, z) => slope.height(x, z) + rock(x, z), ground = { height, normal: slope.normal }, w = flies(ground, { air }), seen = [];
    for (let i = 0; i < s * 60; i++) {
      w.flight.input.pitch = 0;
      w.flight.pos.y = slope.height(w.flight.pos.x, w.flight.pos.z) + HIPS + air;
      step(w);
      seen.push([...w.walls]);
    }
    return [0, 1].map(k => seen.map(x => x[k]));
  }, most = l => Math.max(...l);
  for (const side of [0, 1]) {
    const both = walls((x, z) => (z < -45 && z > -70 && (side ? x : -x) > 4 ? 14 : 0)), here = both[side], there = both[1 - side];
    assert.ok(most(here) > 0.35, `heard: ${most(here).toFixed(2)}`);
    assert.ok(most(there) < 0.05, `not on the other side: ${most(there).toFixed(2)}`);
    const long = here.filter(v => v > 0.1).length / 60;
    assert.ok(long > 0.3 && long < 1.4, `${long.toFixed(2)} s`);
    assert.ok(here.at(-1) < 0.02);
    for (let i = 1; i < here.length; i++) assert.ok(Math.abs(here[i] - here[i - 1]) < 0.2, 'no jump');
  }
  assert.ok(most(walls(() => 0).flat()) < 0.05, 'level');
  const on = walls(x => (x > 4 ? 14 : 0), 5, 6)[1];
  assert.ok(on.at(-1) < 0.5 * most(on), `${on.at(-1).toFixed(2)} of ${most(on).toFixed(2)}`);
});

test('somebody who can fly stays close over a wavy hill for half a minute and never touches it', () => {
  const ground = hill(0.52, 6), w = flies(ground, { air: 12, falls: 0.52 }), pilot = new Pilot(ground, { low: 3 });
  let near = 0, n = 0, least = 99;
  for (let i = 0; i < 30 * 60; i++) {
    const h = pilot.hold(w.flight, DT);
    w.flight.input.pitch = h.pitch;
    w.flight.input.bank = h.bank;
    assert.equal(step(w), null, `at ${(i * DT).toFixed(1)} s`);
    if (i > 240) n++, (near += w.flight.air < 9), (least = Math.min(least, w.flight.air));
  }
  assert.ok(near / n > 0.8, `close by ${(100 * near / n).toFixed(0)} % of the way`);
  assert.ok(least > 0.5);
});

test('the snow under a wing: none from high up, more the lower he is, on both sides, never faster than the air that lifts it; and only from right above it does it run along with him', () => {
  const V = new Vector3(0, 0, -34), G = new Vector3(0, 1, 0), all = {}, along = {};
  for (const air of [1, 3, 5, 9]) {
    const seen = [], powder = { handful: (x, y, z, vx, vy, vz) => seen.push([x, z, vx, vy, vz]), clot() {} }, t = new Throw(powder, () => 0), at = new Vector3(0, air, 0);
    let left = 0, runs = 0;
    for (let i = 0; i < 120; i++) {
      at.z -= 34 * DT;
      const from = seen.length;
      t.wake(at, V, air, DT, G, 1);
      for (const s of seen.slice(from)) assert.ok(s[3] < 6 && s[3] > 0 && s[4] > -34), (left += s[0] < 0), (runs += s[4] < -15 && s[1] < at.z + 1);
    }
    along[air] = runs / Math.max(1, seen.length);
    all[air] = seen.length;
    if (air < 4) assert.ok(left > 0.35 * seen.length && left < 0.65 * seen.length);
  }
  assert.ok(along[1] > 0.4 && along[1] < 0.8 && along[3] < along[1] && along[5] === 0, JSON.stringify(along));
  assert.ok(all[1] >= all[3] * 0.95 && all[3] > 1.3 * all[5] && all[5] > 0 && all[9] === 0, JSON.stringify(all));
});

test('under the canopy one key held brings him down on his feet on every slope a run has, in less than a minute', () => {
  for (const deg of [20, 27, 32, 36]) {
    const w = flies(hill(Math.tan((deg * Math.PI) / 180)), { air: 90, v: 34 });
    let end = null, t = 0;
    for (; t < 60 && !end; t += DT) {
      if (t > 1.5) w.pull();
      w.flight.input.pitch = w.stage === 'chute' && w.flight.open > 0.9 ? 1 : 0;
      end = step(w);
    }
    assert.equal(end?.type, 'land', `${deg} degrees: ${end?.type} after ${t.toFixed(0)} s, ${w.flight.air.toFixed(0)} m over the snow`);
  }
});
