// The rules of the ride (docs/STEEP.md). Each one was learned from play, so none may break by accident.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Rider } from '../src/rider.js';
import { plane } from '../tools/feel/plane.mjs';
const DT = 1 / 120,
  go = (g, v) => {
    const r = new Rider(g);
    r.place(0, 0, 0, v);
    return r;
  },
  run = (r, s, each) => {
    for (let i = 0; i < s / DT; i++) {
      if (each?.(i * DT) === false) return i * DT;
      r.step(DT);
    }
    return s;
  },
  drop = h => d => (d < 8 ? 0 : -h),
  jump = (r, hold = 0.2) => {
    r.input.jump = true;
    run(r, hold);
    r.input.jump = false;
    run(r, 0.13, () => r.grounded); // the legs push for a moment first
  };
test('a turn answers at once and arrives with weight', () => {
  const r = go(plane(14), 15);
  r.input.tuck = r.input.steer = 1;
  run(r, 1.5);
  const full = r.edge;
  r.input.steer = -1;
  run(r, 0.05);
  assert.ok(r.edge < full - 0.02, 'nothing after three pictures');
  const t = 0.05 + run(r, 2, () => r.edge > -0.9 * full);
  assert.ok(t > 0.55 && t < 0.95, `${t} s from side to side`);
});
test('turns keep the speed', () => {
  const r = go(plane(12), 15);
  r.input.tuck = 1;
  run(r, 12, t => void (r.input.steer = Math.sin(t * 2)));
  assert.ok(r.vel.length() > 15, `${r.vel.length()}`);
});
test('nothing but hill, snow and air limits the speed', () => {
  const r = go(plane(30), 20);
  r.input.tuck = 1;
  run(r, 60);
  assert.ok(r.vel.length() * 3.6 > 145, `${r.vel.length() * 3.6} km/h`);
});
test('a hard stop is one a person can do: it holds from any speed, and takes its way', () => {
  const stop = (v, deg, groomed = 1) => {
    const r = go(plane(deg, groomed), v);
    r.input.brake = 1;
    const from = r.pos.clone(), t = run(r, 14, () => r.vel.length() > 1);
    return { t, m: r.pos.distanceTo(from), heap: r.heap };
  };
  const fast = stop(32, 18), usual = stop(20, 14), deep = stop(20, 14, 0), steep = stop(12, 34);
  assert.ok(fast.t > 5.5 && fast.t < 10, `115 km/h: ${fast.t.toFixed(1)} s`);
  assert.ok(usual.m > 42 && usual.m < 65, `72 km/h: ${usual.m.toFixed()} m`);
  assert.ok(deep.m < usual.m && deep.heap > 1.5 * usual.heap && usual.heap > 0.04, `deep snow ${deep.m.toFixed()} m, heaps ${deep.heap.toFixed(2)} ${usual.heap.toFixed(2)}`);
  assert.ok(steep.t < 8, `on a steep run: ${steep.t.toFixed(1)} s`);
});
test('nothing slows him that he did not ask for: with no key held he runs as fast as the hill lets him', () => {
  const r = go(plane(16), 3);
  run(r, 40);
  assert.ok(r.vel.length() > 20 && r.heap === 0, `${(r.vel.length() * 3.6).toFixed()} km/h`);
});
test('a fifth of a second is enough for a jump, and a moment too late still counts', () => {
  const r = go(plane(10), 12);
  jump(r);
  assert.ok(!r.grounded && r.trick);
  let high = 0;
  run(r, 3, () => {
    high = Math.max(high, r.pos.y - r.ground.height(r.pos.x, r.pos.z));
    return !r.grounded;
  });
  assert.ok(high > 0.6, `${high} m`);
  const q = go(plane(0, 1, drop(6)), 12);
  q.input.jump = true;
  run(q, 3, () => q.grounded);
  run(q, 0.1);
  const before = q.vel.y;
  q.input.jump = false;
  q.step(DT);
  assert.ok(q.vel.y > before + 1.5, 'the late press was lost');
});
test('the first bad landing warns, the next one throws', () => {
  const r = go(plane(0, 1, drop(4)), 16);
  let falls = 0;
  r.onCrash = () => falls++;
  run(r, 3, () => !(r.pos.z < -10 && r.grounded));
  assert.equal(falls, 0);
  assert.ok(r.strain > 0.4 && r.stumble > 0.2, `strain ${r.strain}, wobble ${r.stumble}`);
  const q = go(plane(0, 1, drop(4)), 16);
  q.onCrash = () => falls++;
  q.strain = 0.9;
  run(q, 3, () => !(q.pos.z < -10 && (q.grounded || falls)));
  assert.equal(falls, 1);
});
test('small bumps never throw anybody, even with empty legs', () => {
  const r = go(
    plane(12, 1, d => 0.35 * Math.sin(d * 0.35)),
    18,
  );
  let falls = 0;
  r.onCrash = () => falls++;
  r.input.tuck = 1;
  run(r, 20, () => void (r.strain = 0.96));
  assert.equal(falls, 0);
});
test('powder is softer than a groomed run', () => {
  const take = groomed => {
    const r = go(plane(0, groomed, drop(3)), 14);
    run(r, 3, () => !(r.pos.z < -10 && r.grounded));
    return r.strain;
  };
  assert.ok(take(0) < take(1) * 0.8);
});
test('calm riding pays the legs back, faster with a light brake', () => {
  const left = brake => {
    const r = go(plane(8), 12);
    r.strain = 0.6;
    r.input.brake = brake;
    run(r, 2);
    return r.strain;
  };
  assert.ok(left(0) < 0.42 && left(0.3) < left(0));
});
test('let go of a spin in time and the board meets the snow straight', () => {
  for (const turn of [0.35, 0.6, 0.9, 1.2]) {
    const r = go(
      plane(24, 1, d => (d < 20 ? 0 : -7)),
      16,
    );
    let done;
    r.onLand = e => (done = e);
    run(r, 3, () => r.pos.z > -17);
    jump(r);
    r.input.steer = 1;
    run(r, turn);
    r.input.steer = 0;
    run(r, 4, () => !r.grounded);
    assert.ok(done && done.off < 0.3, `held ${turn} s: across ${done?.off}, spun ${done?.spin}`);
  }
});
test('braking after a bump is not a backflip', () => {
  const r = go(plane(10, 1, drop(4)), 16);
  run(r, 3, () => r.grounded);
  r.input.brake = 1;
  r.input.pitch = -1;
  run(r, 3, () => !r.grounded);
  assert.ok(Math.abs(r.flip) < 0.05);
});
test('a grab held to the snow is not the next jump', () => {
  const r = go(plane(12, 1, drop(3)), 14);
  jump(r);
  r.input.jump = true;
  run(r, 4, () => !r.grounded);
  run(r, 0.3);
  r.input.jump = false;
  r.step(DT);
  assert.ok(r.grounded);
});

test('slope and snow decide about a big drop, not the height alone', () => {
  // a flat run-in, 16 m down, then a face of so many degrees
  const land = (deg, groomed) => {
    const k = Math.tan((deg * Math.PI) / 180),
      r = go(
        plane(0, groomed, d => (d < 8 ? 0 : -16 - k * (d - 8))),
        22,
      );
    let fell = false;
    r.onCrash = () => (fell = true);
    run(r, 6, () => !fell && !(r.pos.z < -10 && r.grounded));
    return fell;
  };
  assert.ok(!land(40, 0), 'steep powder should hold');
  assert.ok(land(0, 0), 'flat powder should not');
  assert.ok(land(0, 1) && land(25, 1), 'a groomed run should not');
});
test('danger behind an edge is felt while the brake can still save him', () => {
  const lip = 140,
    r = go(
      plane(12, 1, d => (d < lip ? 0 : -30)),
      24,
    );
  let at = 0;
  r.input.tuck = 1;
  run(r, 8, () => {
    if (r.danger > 0.5 && !at) at = -r.pos.z;
    return !at && r.pos.z > -lip;
  });
  assert.ok(at > 0 && lip - at > 45, `felt ${lip - at} m before the edge`);
  r.input.tuck = 0;
  r.input.brake = 1;
  run(r, 6);
  assert.ok(r.grounded && -r.pos.z < lip, 'braking then did not save him');
  const calm = go(plane(14), 25);
  calm.input.tuck = 1;
  run(calm, 6, () => void assert.ok(calm.danger < 0.05));
});
test('linking turns towards a far edge is no danger, the edge itself is', () => {
  const lip = 170,
    r = go(
      plane(12, 1, d => (d < lip ? 0 : -30)),
      20,
    );
  let far = 0,
    near = 0;
  r.input.tuck = 1;
  run(r, 14, t => {
    r.input.steer = 0.8 * Math.sin((t * 2 * Math.PI) / 3.4);
    const left = lip + r.pos.z;
    if (t > 1.5 && left > 60) far = Math.max(far, r.danger);
    if (left < 40) near = Math.max(near, r.danger);
    return left > 0;
  });
  assert.ok(-r.pos.z >= lip, 'he never got there');
  assert.ok(far < 0.4, `warned ${far.toFixed(2)} while turning, far away`);
  assert.ok(near > 0.4, `only ${near.toFixed(2)} right in front of it`);
});
// ---- the second stick
const DEG = 180 / Math.PI,
  way = r => Math.atan2(r.vel.x, -r.vel.z) * DEG,
  slid = (slide, s = 2, more = {}, v = 16, g = 1) => {
    const r = go(plane(14, g), v);
    Object.assign(r.input, { tuck: 1, slide }, more);
    run(r, s);
    return r;
  };
test('the board swings across under him and he keeps his way', () => {
  for (const side of [1, -1]) {
    const r = new Rider(plane(14));
    r.place(0, 0, 0.6, 15);
    const from = way(r);
    Object.assign(r.input, { tuck: 1, slide: side });
    run(r, 2);
    assert.ok(Math.abs(way(r) - from) < 3, `his way turned by ${(way(r) - from).toFixed(1)} degrees`);
    assert.ok(side * r.drift * DEG > 65 && side * r.slip * DEG > 65, `only ${(r.drift * DEG).toFixed()} degrees across`);
  }
});
test('a slide costs speed by its angle: 20 degrees almost nothing, 75 nearly all of it', () => {
  const [none, some, half, all] = [0, 20 / 75, 45 / 75, 1].map(k => slid(k).vel.length());
  assert.ok(some > 0.92 * none && half < 0.88 * none && half > 0.5 * none && all < 0.66 * none, [none, some, half, all].map(v => v.toFixed(1)).join(' '));
  assert.ok(slid(1, 1.2, {}, 16, 0).vel.length() < slid(1, 1.2).vel.length() - 1, 'deep snow holds him sooner');
});
test('a tap is a few degrees, and let go the board swings back softly', () => {
  const r = go(plane(14), 16);
  r.input.tuck = 1;
  let most = 0;
  run(r, 1.2, t => {
    r.input.slide = +(t < 0.08);
    most = Math.max(most, r.drift * DEG);
  });
  assert.ok(most > 3 && most < 15, `${most.toFixed()} degrees`);
  r.input.slide = 1;
  run(r, 1);
  r.input.slide = 0;
  let past = 0;
  run(r, 0.55, () => void (past = Math.min(past, r.drift * DEG)));
  assert.ok(Math.abs(r.drift * DEG) < 5 && past < -0.5 && past > -8, `at ${(r.drift * DEG).toFixed(1)}, swung ${past.toFixed(1)}`);
  run(r, 1);
  assert.equal(r.drift, 0);
});
test('nose into the turn tightens it, nose out of it holds it wide', () => {
  const round = slide => {
    const r = go(plane(10), 15);
    Object.assign(r.input, { tuck: 1, steer: 1 });
    run(r, 0.6);
    const from = way(r),
      at = r.pos.clone();
    r.input.slide = slide;
    let long = 0;
    run(r, 0.9, () => ((long += r.pos.distanceTo(at)), void at.copy(r.pos)));
    return (way(r) - from) / long;
  };
  const [into, plain, out] = [0.6, 0, -0.6].map(round);
  assert.ok(into > 1.15 * plain && out < 0.85 * plain, `degrees a metre: ${into.toFixed(1)} ${plain.toFixed(1)} ${out.toFixed(1)}`);
});
test('the second stick down stops him, and a slide never throws him on a run', () => {
  const r = go(plane(14), 16);
  let falls = 0;
  r.onCrash = () => falls++;
  r.input.slideBrake = 1;
  const t = run(r, 6, () => r.vel.length() > 1.5);
  assert.ok(t > 2.5 && t < 5.5, `${t} s`);
  for (const v of [10, 20, 30]) {
    const q = go(
      plane(16, 1, d => 0.1 * Math.sin(d * 0.8)),
      v,
    );
    q.onCrash = () => falls++;
    q.input.tuck = 1;
    run(q, 8, t => void (q.input.slide = Math.sign(Math.sin(t * 2.4))));
  }
  assert.equal(falls, 0);
});
const flight = how => {
  const r = go(
    plane(20, 1, d => (d < 20 ? 0 : -4)),
    16,
  );
  let done;
  r.onLand = e => (done = e);
  r.onCrash = (_, why) => (done = why);
  run(r, 3, () => r.pos.z > -17);
  jump(r);
  const air = run(r, 4, t => {
    Object.assign(r.input, { slide: 0, steer: 0 }, how(t));
    return !r.grounded;
  });
  return { r, done, air };
};
test('shifty: the board turns 90 degrees under him, his flight stays, and in time it is straight again', () => {
  const plain = flight(() => ({}));
  let most = 0;
  const quick = flight(t => ({ slide: +(t < 0.5) }));
  assert.ok(Math.abs(quick.r.drift * DEG) < 10 && quick.done.off < 0.3, `${quick.r.drift * DEG} across`);
  const all = flight(() => ({ slide: 1 }));
  most = all.r.drift * DEG;
  assert.ok(most > 80, `${most}`);
  assert.ok(all.done.g && all.r.vel.length() < plain.r.vel.length() - 1, 'landing across costs speed and does not throw him');
  assert.ok(Math.abs(all.air - plain.air) < 0.06);
  const far = all.r.pos.x - plain.r.pos.x;
  assert.ok(far > 0.2 && far < 0.61 * all.air ** 2 + 0.05, `leaning took him ${far.toFixed(2)} m aside in ${all.air.toFixed(2)} s`);
});
