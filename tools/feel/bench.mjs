// How the riding answers, in numbers. The same inputs on the real mountain, for the present rider or any older one:
//   node tools/feel/bench.mjs                      the rider in src/
//   git show <commit>:src/rider.js > /tmp/old.mjs && node tools/feel/bench.mjs /tmp/old.mjs
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import { Vector3 } from 'three';
import { Ground } from '../../src/ground.js';
import { plane } from './plane.mjs';
const three = import.meta.resolve('three'),
  pick = process.argv[2];
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: three, shortCircuit: true } : next(s, c)) });
const { Rider } = await import(pick ? pathToFileURL(pick) : '../../src/rider.js');
const D = new URL('../../data/baked/', import.meta.url),
  DT = 1 / 120,
  f32 = n => {
    const b = fs.readFileSync(new URL(n, D));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  },
  real = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', D))),
    f32('height_2m.f32'),
    fs.readFileSync(new URL('control_4m.rgba', D)),
  );
const row = (n, v) => console.log(n.padEnd(46), v),
  go = (ground, v) => {
    const r = new Rider(ground);
    r.place(0, 0, 0, v);
    return r;
  },
  run = (r, s, each) => {
    for (let i = 0; i < s / DT; i++) {
      if (each?.(i * DT) === false) return i * DT;
      r.step(DT);
    }
    return s;
  };
console.log(pick ?? 'src/rider.js');
for (const v of [6, 14, 25]) {
  const r = go(plane(14), v);
  r.input.tuck = 1;
  r.input.steer = 1;
  run(r, 1.5);
  const full = r.edge,
    dir = Math.atan2(r.vel.x, -r.vel.z);
  let up = 0,
    deep = 0;
  r.input.steer = -1;
  run(r, 2, t => {
    if (!up && r.edge < 0) up = t;
    if (!deep && r.edge < -0.9 * full) deep = t;
  });
  row(`side to side at ${v} m/s`, `upright ${up.toFixed(2)} s, deep on the other side ${deep.toFixed(2)} s`);
}
for (const v of [8, 15, 25]) {
  const r = go(plane(14), v);
  r.input.tuck = 1;
  let a = v,
    n = 0;
  run(r, 16, t => {
    r.input.steer = Math.sin((t * 2 * Math.PI) / 3.2);
    if (t > 8) {
      a = n ? a + r.vel.length() : r.vel.length();
      n++;
    }
  });
  const s = go(plane(14), v);
  s.input.tuck = 1;
  run(s, 12);
  row(
    `linked turns from ${v} m/s, W held`,
    `${((a / n) * 3.6).toFixed()} km/h, straight line ${(s.vel.length() * 3.6).toFixed()} km/h`,
  );
}
for (const [deg, g] of [
  [10, 1],
  [20, 1],
  [30, 1],
  [30, 0],
]) {
  const r = go(plane(deg, g), 10);
  r.input.tuck = 1;
  run(r, 90);
  row(`top speed, ${deg} degrees, ${g ? 'groomed' : 'powder'}`, `${(r.vel.length() * 3.6).toFixed()} km/h`);
}
for (const [v, deg, g] of [
  [10, 12, 1],
  [20, 14, 1],
  [32, 18, 1],
  [32, 25, 0],
]) {
  const r = go(plane(deg, g), v);
  r.input.brake = 1;
  const x = r.pos.clone(),
    t = run(r, 30, () => r.vel.length() > 1);
  row(
    `brake from ${(v * 3.6).toFixed()} km/h, ${deg} degrees, ${g ? 'groomed' : 'powder'}`,
    `${t.toFixed(1)} s, ${r.pos.distanceTo(x).toFixed()} m`,
  );
}
for (const hold of [0.05, 0.12, 0.2, 0.35, 0.6]) {
  const r = go(plane(10), 12);
  r.input.tuck = 0;
  r.input.jump = true;
  run(r, hold);
  r.input.jump = false;
  run(r, 0.13, () => r.grounded); // the legs push for a moment first
  let air = 0,
    high = 0;
  run(r, 5, t => {
    if (r.grounded) return false;
    air = t;
    high = Math.max(high, r.pos.y - r.ground.height(r.pos.x, r.pos.z));
  });
  row(`jump after holding ${hold} s`, `${high.toFixed(2)} m, ${air.toFixed(2)} s of air`);
}
// A drop onto falling, level and rising snow.
for (const [name, after] of [
  ['falling 25', 25],
  ['falling 12', 12],
  ['level', 0],
])
  for (const [v, h] of [
    [12, 2],
    [20, 3],
    [28, 5],
  ])
    for (const g of [1, 0]) {
      const k = Math.tan((after * Math.PI) / 180),
        shape = d => (d < 8 ? 0 : -h - k * (d - 8)),
        r = go(plane(0, g, shape), v);
      let said = 'rides on';
      r.onLand = e =>
        (said = `hit ${e.impact.toFixed(1)} m/s${e.g ? `, ${e.g.toFixed(1)} g, legs left ${((1 - r.strain) * 100).toFixed()} %, wobble ${r.stumble.toFixed(2)}` : ''}`);
      r.onCrash = () => (said = 'FALL');
      r.input.tuck = 0.04;
      let was = true,
        fell = false;
      r.onCrash = () => (fell = true);
      run(r, 4, () => {
        const landed = !was && r.grounded;
        was = r.grounded;
        return !(landed || fell);
      });
      row(`${h} m drop at ${(v * 3.6).toFixed()} km/h, ${name}, ${g ? 'groomed' : 'powder'}`, fell ? 'FALL' : said);
    }
// ---- the second stick
if ('drift' in new Rider(plane(10))) {
  const DEG = 180 / Math.PI;
  const slide = (v, g, how, s = 2, deg = 14, heading = 0) => {
    const r = new Rider(plane(deg, g));
    r.place(0, 0, heading, v);
    const way = Math.atan2(r.vel.x, -r.vel.z),
      o = { r, off: 0, most: 0, back: 0, stood: 0, from: v };
    run(r, s, t => {
      Object.assign(r.input, { tuck: 1, steer: 0, slide: 0, slideBrake: 0 }, how(t));
      if (r.vel.length() > 1.5) o.off = Math.max(o.off, Math.abs(Math.atan2(r.vel.x, -r.vel.z) - way) * DEG);
      o.most = Math.max(o.most, Math.abs(r.drift) * DEG);
      if (!o.stood && r.vel.length() < 1.5) o.stood = t;
    });
    return o;
  };
  for (const g of [1, 0]) {
    const free = slide(16, g, () => ({})).r.vel.length();
    for (const deg of [20, 45, 75]) {
      const o = slide(16, g, () => ({ slide: deg / 75 }));
      row(
        `slide ${deg} degrees for 2 s from 58 km/h, ${g ? 'groomed' : 'powder'}`,
        `${(o.r.vel.length() * 3.6).toFixed()} km/h (straight ${(free * 3.6).toFixed()}), board ${(o.r.drift * DEG).toFixed()} deg, way kept to ${o.off.toFixed(1)} deg`,
      );
    }
  }
  {
    const o = slide(14, 1, () => ({ slide: 1 }), 2, 14, 0.7);
    row('slide 75 degrees across the hill, 2 s', `way kept to ${o.off.toFixed(1)} deg, ${(o.r.vel.length() * 3.6).toFixed()} km/h`);
  }
  for (const tap of [0.06, 0.1, 0.18]) {
    const o = slide(14, 1, t => ({ slide: +(t < tap) }));
    row(`tap of ${tap} s`, `board swings ${o.most.toFixed()} deg`);
  }
  {
    let got = 0,
      back = 0,
      over = 0;
    const r = go(plane(14), 20);
    r.input.tuck = 1;
    run(r, 3, t => {
      r.input.slide = +(t < 1);
      const a = r.drift * DEG;
      if (!got && a > 65) got = t;
      if (t > 1 && Math.abs(a) > 5) back = t - 1;
      over = Math.min(over, a);
    });
    row('board across and back', `65 deg after ${got.toFixed(2)} s, straight (5 deg) ${back.toFixed(2)} s after letting go, swings ${(-over).toFixed(1)} deg past`);
  }
  for (const g of [1, 0]) {
    const o = slide(16, g, () => ({ slideBrake: 1, tuck: 0 }), 12);
    row(`second stick down from 58 km/h, ${g ? 'groomed' : 'powder'}`, `stands after ${o.stood.toFixed(1)} s`);
  }
  for (const [name, k] of [
    ['A D alone', 0],
    ['slide into the turn', 1],
    ['slide out of the turn', -1],
  ]) {
    const r = go(plane(12), 15);
    r.input.tuck = 1;
    const at = [];
    run(r, 1.6, t => {
      r.input.steer = 1;
      r.input.slide = 0.6 * k;
      if (t > 0.6 && at.length < 1) at.push(Math.atan2(r.vel.x, -r.vel.z), r.pos.clone());
    });
    row(`turn, ${name}`, `${((Math.atan2(r.vel.x, -r.vel.z) - at[0]) * DEG).toFixed()} deg in 1 s, ${(r.vel.length() * 3.6).toFixed()} km/h`);
  }
  // In the air: the same jump with and without it
  const fly = (how, lean) => {
    const r = go(
      plane(20, 1, d => (d < 20 ? 0 : -4)),
      16,
    );
    r.input.tuck = 1;
    run(r, 3, () => r.pos.z > -17);
    r.input.jump = true;
    run(r, 0.2);
    r.input.jump = false;
    run(r, 0.13, () => r.grounded);
    const o = { r, most: 0, back: 0, land: null };
    r.onLand = e => (o.land = e);
    r.onCrash = (v, why) => (o.land = why);
    o.air = run(r, 5, t => {
      if (r.grounded) return false;
      Object.assign(r.input, { slide: 0, tweak: 0, steer: 0 }, how(t, r));
      if (!lean) r.lean = 0;
      o.most = Math.max(o.most, Math.abs(r.drift) * DEG);
      if (t > 0.6 && Math.abs(r.drift) * DEG > 8) o.back = t - 0.6;
    });
    o.at = r.pos.clone();
    o.d = r.drift * DEG;
    return o;
  };
  const plain = fly(() => ({}), true),
    quick = fly(t => ({ slide: +(t < 0.6) }), true),
    all = fly(() => ({ slide: 1 }), true),
    both = fly(t => ({ slide: 1, steer: +(t < 0.7) }), true);
  row('shifty, 0.6 s', `${quick.most.toFixed()} deg, straight (8 deg) ${quick.back.toFixed(2)} s after letting go, lands ${(quick.at.x - plain.at.x).toFixed(2)} m to the side after ${quick.air.toFixed(2)} s`);
  row('shifty held to the snow', `lands ${all.d.toFixed()} deg across at ${(all.r.vel.length() * 3.6).toFixed()} km/h (straight ${(plain.r.vel.length() * 3.6).toFixed()}), ${(all.at.x - plain.at.x).toFixed(2)} m to the side, wobble ${all.r.stumble.toFixed(2)}, ${all.land?.g ? 'stands' : all.land}`);
  row('shifty and a spin', `turned ${(both.r.spin * DEG).toFixed()} deg, lands ${both.d.toFixed()} deg across, ${both.land?.g ? 'stands' : both.land}`);
  {
    // leaning taken out, tick by tick: nothing else may touch the way
    const flat = plane(20, 1, d => (d < 20 ? 0 : -4)),
      pair = [go(flat, 16), go(flat, 16)];
    for (const r of pair) Object.assign(r, { grounded: false, trick: true });
    let far = 0;
    for (let i = 0; i < 150; i++) {
      pair[1].input.slide = i < 80 ? 1 : 0;
      for (const r of pair) ((r.vel.x = 0), r.step(DT), (r.pos.x = 0));
      if (!pair[0].grounded && !pair[1].grounded) far = Math.max(far, pair[0].pos.distanceTo(pair[1].pos));
    }
    row('shifty without the lean', `way differs by ${far.toFixed(4)} m`);
  }
}
{
  const X = 2440,
    Z = 40,
    n = real.normal(X, Z, new Vector3()),
    r = new Rider(real);
  r.place(X, Z, Math.atan2(n.x, -n.z), 8);
  let falls = 0,
    airs = 0,
    top = 0,
    was = true,
    worst = 0;
  r.onCrash = () => falls++;
  run(r, 120, t => {
    r.input.tuck = 1;
    r.input.steer = 0.8 * Math.sin(t * 1.5);
    if (was && !r.grounded) airs++;
    was = r.grounded;
    top = Math.max(top, r.vel.length());
    worst = Math.max(worst, r.strain ?? 0);
  });
  row(
    'two minutes down the glacier, W and turns',
    `top ${(top * 3.6).toFixed()} km/h, ${airs} airs, ${falls} falls, legs at worst ${((1 - worst) * 100).toFixed()} %`,
  );
}
