// Flying in numbers: what the air gives and takes. No browser, no mountain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Flight, Eased, polar, SUIT, CANOPY, G } from '../src/wing/flight.js';
const DT = 1 / 120,
  go = (v = 38, down = 0.38, ground = null) => {
    const f = new Flight(ground);
    f.begin(new Vector3(0, 3000, 0), new Vector3(0, -v * Math.sin(down), -v * Math.cos(down)), 0, 1);
    f.time = 9; // long after the leap
    return f;
  },
  run = (f, s, each) => {
    for (let i = 0; i < Math.round(s / DT); i++) {
      each?.(i * DT);
      f.step(DT);
    }
    return f;
  },
  within = (v, a, b, what) => assert.ok(v >= a && v <= b, `${what}: ${v.toFixed(2)} is not in ${a}..${b}`);

test('with free hands he glides steadily, some 130 km/h, two to three metres on for each one down', () => {
  const f = run(go(), 25);
  within(f.speed * 3.6, 120, 145, 'km/h');
  within(f.glide, 2.2, 3, 'glide');
  within(f.load, 0.85, 1.05, 'load');
  const v = f.speed;
  run(f, 10);
  assert.ok(Math.abs(f.speed - v) < 0.3, 'it is steady');
});
test('whatever speed he comes with, free hands bring him back to the same glide without swinging', () => {
  for (const [v, down] of [[24, 0.1], [60, 0.9], [45, 0]]) {
    const f = run(go(v, down), 30);
    within(f.speed * 3.6, 120, 145, `km/h after ${v}`);
    let turns = 0, last = 0;
    run(f, 10, () => {
      const way = Math.sign(f.vel.y + 13.6);
      if (way !== last) turns++;
      last = way;
    });
    assert.ok(turns < 4, 'no seesaw');
  }
});
test('a dive is fast and the sticks half way are half a dive', () => {
  const f = go();
  f.input.pitch = 1;
  run(f, 5);
  within(f.speed * 3.6, 195, 240, 'km/h after 5 s');
  const h = go();
  h.input.pitch = 0.4;
  run(h, 8);
  within(h.speed * 3.6, 160, 225, 'km/h, half');
});
test('speed gives height back, but never more than was there: his energy only falls', () => {
  const f = go();
  let last = f.energy, low = Infinity, high = -Infinity;
  const each = () => {
    assert.ok(f.energy <= last + 1e-3, `energy rose by ${f.energy - last}`);
    last = f.energy;
  };
  f.input.pitch = 0.6;
  run(f, 8, each);
  f.input.pitch = -1;
  run(f, 8, t => {
    each();
    low = Math.min(low, f.pos.y);
    if (f.pos.y > low) high = Math.max(high, f.pos.y - low);
  });
  within(high, 5, 40, 'metres won back');
  // with everything at once: turns, dodges, brakes
  const w = go();
  last = w.energy;
  run(w, 40, t => {
    assert.ok(w.energy <= last + 1e-3, `energy rose by ${w.energy - last} at ${t}`);
    last = w.energy;
    w.input.pitch = Math.sin(t * 1.3);
    w.input.bank = Math.sin(t * 0.7 + 1);
    w.input.brake = t % 9 > 7 ? 1 : 0;
    if (t % 5 < DT) w.dodge(t % 10 < 5 ? 1 : -1);
  });
});
test('he turns because he leans, to the side he leans to, and the turn keeps its speed', () => {
  for (const side of [-1, 1]) {
    const f = run(go(), 1), v = f.speed;
    f.input.bank = side;
    run(f, 4);
    assert.equal(Math.sign(f.heading), side);
    within(Math.abs(f.heading) * 57.3, 45, 110, 'degrees in 4 s');
    within(Math.abs(f.bank) * 57.3, 50, 65, 'bank');
    assert.ok(f.speed > v * 0.9, 'no brake');
    f.input.bank = 0;
    run(f, 2);
    const way = f.heading;
    run(f, 2);
    assert.ok(Math.abs(f.heading - way) < 0.01, 'level again he flies straight on');
  }
});
test('the bank arrives quickly but not at once', () => {
  const f = go();
  f.input.bank = 1;
  run(f, 0.05);
  assert.ok(Math.abs(f.bank) < 0.1);
  run(f, 0.55);
  assert.ok(Math.abs(f.bank) > 0.8);
});
test('a tap is a touch: a few degrees and hardly any turn; short taps in a row hold a small angle', () => {
  const f = go();
  let most = 0;
  run(f, 1.5, t => {
    f.input.bank = t < 0.07 ? 1 : 0;
    most = Math.max(most, f.bank);
  });
  within(most * 57.3, 3, 16, 'degrees of bank');
  within(f.heading * 57.3, 0.3, 5, 'degrees of way');
  let sum = 0, n = 0;
  run(f, 3, t => {
    f.input.bank = t % 0.25 < 0.08 ? 1 : 0;
    if (t > 1) (sum += f.bank), n++;
  });
  within((sum / n) * 57.3, 10, 35, 'degrees held with taps');
});
test('the hands give the same for any length of picture', () => {
  const a = new Eased(), b = new Eased();
  for (let i = 0; i < 24; i++) a.step(1, 1 / 120);
  for (let i = 0; i < 6; i++) b.step(1, 1 / 30);
  assert.ok(Math.abs(a.v - b.v) < 1e-9);
});
test('a gentle hand: pulled for a second he only flies slower; pulled on and on he sinks softly, and has it back at once', () => {
  const f = go();
  f.input.pitch = -1;
  run(f, 3);
  assert.ok(f.stall < 0.3 && f.load > 0.6, 'still flying');
  let hardest = 0, last = f.vel.clone();
  run(f, 7, () => {
    hardest = Math.max(hardest, last.distanceTo(f.vel) / DT);
    last.copy(f.vel);
  });
  assert.ok(f.stall > 0.7, 'the air has let go');
  assert.ok(-f.vel.y > 10, 'he sinks');
  assert.ok(hardest < 3 * G, 'without a blow');
  f.input.pitch = 0;
  run(f, 2.5);
  assert.ok(f.stall < 0.1, 'and flies again');
  run(f, 12);
  within(f.glide, 2.2, 3, 'glide');
});
test('a dodge takes him three metres over in under a second and leaves his way as it was', () => {
  for (const side of [-1, 1]) {
    const f = run(go(), 2), x = f.pos.x, h = f.heading;
    assert.ok(f.dodge(side));
    assert.ok(!f.dodge(-side), 'one at a time');
    run(f, 0.86);
    within((f.pos.x - x) * side, 2.5, 3.6, 'metres');
    assert.ok(Math.abs(f.heading - h) < 0.03);
    assert.equal(f.dodging, 0);
    assert.equal(f.roll, 0);
  }
});
test('knees drawn in slow him and cost height', () => {
  const f = go();
  f.input.brake = 1;
  run(f, 6);
  assert.ok(f.speed * 3.6 < 118);
  assert.ok(f.glide < 1.6);
});
test('after a leap he falls first, then flies: from a run he needs no more than a slope of some 45 degrees', () => {
  const f = new Flight(null).begin(new Vector3(0, 3000, 0), new Vector3(0, 1.8, -8), 0, 0);
  let steepest = 0;
  run(f, 14, () => {
    const down = 3000 - f.pos.y - 1;
    if (down > 0) steepest = Math.max(steepest, Math.atan2(down, -f.pos.z));
  });
  within(steepest * 57.3, 30, 46, 'degrees');
  within(f.glide, 2.2, 3, 'glide');
  within(3000 - f.pos.y, 100, 260, 'metres down');
});
test('close over the snow the air carries him a little further', () => {
  const high = run(go(), 0.6), low = go();
  low.ground = { height: () => low.pos.y - 0.5 };
  run(low, 0.6);
  assert.ok(low.pos.y > high.pos.y + 0.05, 'less sink');
  assert.ok(low.pos.y - high.pos.y < 2, 'but he does not hover');
});
test('the canopy fills in about a second without tearing him apart, then he sinks slowly, turns, and a flare almost stops the sinking', () => {
  for (const [v, down] of [[38, 0.38], [62, 0.8], [18, 1.2]]) {
    const f = run(go(v, down), 0.2);
    assert.ok(f.pull());
    assert.ok(!f.pull());
    let hardest = 0, last = f.vel.clone();
    run(f, 2.6, () => {
      hardest = Math.max(hardest, last.distanceTo(f.vel) / DT);
      last.copy(f.vel);
    });
    assert.ok(hardest < 5.5 * G, `${(hardest / G).toFixed(1)} g`);
    run(f, 5);
    within(f.speed, 7, 11, 'm/s');
    within(-f.vel.y, 2.4, 4, 'm/s down');
    const h = f.heading;
    f.input.bank = 1;
    run(f, 3);
    assert.ok(f.heading - h > 1.2, 'it turns quickly');
    f.input.bank = 0;
    run(f, 4);
    f.input.pitch = -1;
    let least = 9;
    run(f, 2, () => (least = Math.min(least, -f.vel.y)));
    assert.ok(least < 1.4, `flare: still ${least.toFixed(2)} m/s down`);
  }
});
test('the numbers of a wing are smooth: no step in lift or drag anywhere', () => {
  for (const w of [SUIT, CANOPY])
    for (let a = -0.3, last = polar(w, a - 0.002); a < 1.6; a += 0.002) {
      const now = polar(w, a);
      assert.ok(Math.abs(now.lift - last.lift) < 0.02 && Math.abs(now.drag - last.drag) < 0.02, `at ${a}`);
      last = now;
    }
});

test('a dive comes round in two and a half seconds, pulls two to four times his weight and gives no speed away for nothing', () => {
  for (const long of [1.3, 3]) {
    const f = new Flight({ height: () => -1e5 }).begin(new Vector3(), new Vector3(0, -8, -30), 0, 1);
    f.time = 5;
    const go = (s, pitch) => { for (let i = 0; i < s * 60; i++) (f.input.pitch = pitch), f.step(1 / 60), (most = Math.max(most, f.load)); };
    let most = 0;
    go(6, 0);
    go(long, 1);
    const had = f.energy;
    most = 0;
    go(2.6, -1);
    assert.ok(f.vel.y > -2.5, `${f.vel.y.toFixed(1)} m/s after a dive of ${long} s`);
    assert.ok(most > 2 && most < 4, `${most.toFixed(1)} times his weight`);
    assert.ok(f.energy < had);
  }
});
