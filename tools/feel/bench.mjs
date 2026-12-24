// How the riding answers, in numbers. The same inputs on the real mountain, for the present rider or any older one:
//   node tools/feel/bench.mjs                      the rider in src/
//   git show <commit>:src/rider.js > /tmp/old.mjs && node tools/feel/bench.mjs /tmp/old.mjs
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import { Vector3 } from 'three';
import { Ground } from '../../src/ground.js';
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
/** An endless even slope, to see the board and nothing else. */
export const plane = (deg, groomed = 1, shape = () => 0) => {
  const k = Math.tan((deg * Math.PI) / 180),
    h = (x, z) => k * z + shape(-z),
    g = {
      s: {},
      sample(x, z) {
        return Object.assign(this.s, { y: h(x, z), gx: 0, gz: k - (shape(-z + 1e-4) - shape(-z)) / 1e-4 });
      },
      height: h,
      normal(x, z, o) {
        return o.set(0, 1, -g.sample(x, z).gz).normalize();
      },
      surface: (x, z, c) => (c === 0 ? groomed : 0),
    };
  return g;
};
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
  r.step(DT);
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
