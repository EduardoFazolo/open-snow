// What stands along a film: from pixels in several frames to places on the map, and into the ride file.
//   node tools/replay/places.mjs tools/replay/props/<film>.json [--write]
// The list holds (pixels are those of a 1280 x 720 picture, times are seconds of the film):
//   ride    public/films/own/<ride>.firn
//   drift   { second: [x, z] } metres to add to the path at certain seconds, found the same way
//   move    [x, z] metres to add to the solved path, found from `marks`; the ride remembers it, so it is never added twice
//   sight   [x, z] metres the solved path is still off here, judged by `marks`: used for the sight lines only, the ride's path is left alone
//   marks   { time: [[lift, support, "foot"|"head", px, py] or ["at", x, y or null, z, px, py]] }: surveyed things, they show how the camera is off
//   seen    [{ type, name, at: { time: [px, py] of its foot }, ...anything the model takes }]: one place each. shift: [x, z] metres, for a thing whose visible foot is not its middle
//   lines   [{ type, ends: [{ time: [px, py] }, ...] }]: things strung from place to place (nets, fences)
//   people  [{ at: { time: [px, py] } , ... }], or path: true when it follows one person through time. Instead of pixels, `near` names a thing of
//           `seen` and `off` gives { time: [degrees to the right, degrees up] } from its foot: that cancels what is left of the camera's error
//   terraces [{ front: [two ends as in lines], deep, people }]: a crowd at tables
//   beyond  metres: nothing in the list is nearer than this, so a small crest right in front of the camera cannot catch a sight line
//   clear   [x0, z0, x1, z1]: here the ride shows only what is in this list, nothing placed by rule
//   lifts   how the lifts ran that day, see clock() in src/resort.js: speed, seconds from chair to chair, where a chair hung at second 0, stops, the rider's bar
// Writes the solved places under `things`, and with --write also into the ride as `props`.
import fs from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { decodeRide, encodeRide } from '../../src/replay/format.js';
import { STILL, readGround, remember, settle, tilt } from './settle.mjs';
const file = process.argv[2],
  list = JSON.parse(fs.readFileSync(file)),
  firn = `public/films/own/${list.ride}.firn`;
const ground = readGround();
const { lifts } = JSON.parse(fs.readFileSync('data/baked/resort.json'));
const ride = decodeRide(new Uint8Array(fs.readFileSync(firn))),
  T = ride.tracks,
  L = ride.lens,
  from = ride.source.from_;

if (T.snow) settle(ride, ground, STILL[list.ride]); // the path lies on the ground of today before anything is measured from it

// 1. The path, moved once.
let corrected = false;
const was = ride.source.moved ?? [0, 0],
  dx = list.move[0] - was[0],
  dz = list.move[1] - was[1];
if (dx || dz) {
  for (const k of ['position', 'headPosition']) {
    const v = (T[k].values = Float64Array.from(T[k].values));
    for (let i = 0; i < v.length; i += 3) {
      const up = v[i + 1] - ground.height(v[i], v[i + 2]);
      v[i] += dx;
      v[i + 2] += dz;
      v[i + 1] = ground.height(v[i], v[i + 2]) + up;
    }
  }
  ride.source.moved = list.move;
  corrected = true;
}

// The solved path also drifts: `drift` { second: [x, z] } says how far it stood off at certain seconds (straight lines in between). Added once, like `move`.
const drift = (table, t) => {
  const k = Object.entries(table ?? { 0: [0, 0] })
    .map(([s, v]) => [+s, v])
    .sort((a, b) => a[0] - b[0]);
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++)
    if (t < k[i][0]) {
      const f = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
      return [0, 1].map(c => k[i - 1][1][c] + (k[i][1][c] - k[i - 1][1][c]) * f);
    }
  return k.at(-1)[1];
};
if (JSON.stringify(list.drift) !== JSON.stringify(ride.source.drift)) {
  for (const k of ['position', 'headPosition']) {
    const v = (T[k].values = Float64Array.from(T[k].values));
    for (let i = 0; i < v.length; i += 3) {
      const t = from + i / 3 / T[k].hz,
        a = drift(ride.source.drift, t),
        b = drift(list.drift, t);
      if (a[0] === b[0] && a[1] === b[1]) continue;
      const up = v[i + 1] - ground.height(v[i], v[i + 2]);
      v[i] += b[0] - a[0];
      v[i + 2] += b[1] - a[1];
      v[i + 1] = ground.height(v[i], v[i + 2]) + up;
    }
  }
  ride.source.drift = list.drift;
  corrected = true;
}
// The camera's direction, read from the far ridges (ridge.py): tools/replay/turns_<ride>.json { second: [x, y, z] degrees in the world }. Swapped like `drift`.
const turns = `tools/replay/turns_${list.ride}.json`;
if (fs.existsSync(turns)) {
  const now = JSON.parse(fs.readFileSync(turns));
  if (JSON.stringify(now) !== JSON.stringify(ride.source.turns)) {
    const turn = (table, t) => {
      const k = Math.floor(t),
        a = table?.[k] ?? [0, 0, 0],
        b = table?.[k + 1] ?? a,
        v = new Vector3(...a).lerp(new Vector3(...b), t - k).multiplyScalar(Math.PI / 180),
        angle = v.length();
      return new Quaternion().setFromAxisAngle(angle ? v.divideScalar(angle) : v.set(0, 1, 0), angle);
    };
    const h = (T.headOrientation.values = Float64Array.from(T.headOrientation.values));
    for (let i = 0; i < h.length; i += 4) {
      const t = from + i / 4 / T.headOrientation.hz;
      new Quaternion()
        .fromArray(h, i)
        .premultiply(turn(ride.source.turns, t).invert())
        .premultiply(turn(now, t))
        .normalize()
        .toArray(h, i);
    }
    ride.source.turns = now;
    corrected = true;
  }
}
if (corrected) {
  tilt(ride, ground);
  if (T.snow) remember(ride, ground);
}

// 2. The lens, both ways.
const angle = r => r * (1 + L.k1 * r * r + L.k2 * r ** 4);
const radius = a => {
  let lo = 0,
    hi = 1.6;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    angle(m) < a ? (lo = m) : (hi = m);
  }
  return lo;
};
const eyes = {},
  [sx, sz] = list.sight ?? [0, 0];
const stand = (x, y, z) => new Vector3(x + sx, y - ground.height(x, z) + ground.height(x + sx, z + sz), z + sz);
const eye = t => {
  if (eyes[t]) return eyes[t];
  const i = Math.round((t - from) * T.headPosition.hz);
  return (eyes[t] = {
    p: stand(...T.headPosition.values.slice(i * 3, i * 3 + 3)),
    q: new Quaternion(...T.headOrientation.values.slice(i * 4, i * 4 + 4)).normalize(),
  });
};
const pixel = (P, e) => {
  const v = P.clone().sub(e.p).applyQuaternion(e.q.clone().invert()),
    h = Math.hypot(v.x, v.y),
    k = (radius(Math.atan2(h, -v.z)) * L.F) / Math.max(h, 1e-9);
  return [L.cx + v.x * k, L.cy - v.y * k];
};
const ray = ([x, y], e) => {
  const a = (x - L.cx) / L.F,
    b = -(y - L.cy) / L.F,
    r = Math.hypot(a, b),
    s = Math.sin(angle(r)) / r;
  return new Vector3(a * s, b * s, -Math.cos(angle(r))).applyQuaternion(e.q);
};
const land = (px, e) => {
  const d = ray(px, e);
  for (let s = list.beyond ?? 4; s < 1500; s += 0.5) {
    const x = e.p.x + d.x * s,
      z = e.p.z + d.z * s;
    if (e.p.y + d.y * s < ground.height(x, z)) return [x, z, s];
  }
  return null;
};
/** Least squares with numeric slopes: f gives misses, x is changed in place. */
function solve(f, x, step, rounds = 25) {
  const cost = r => r.reduce((a, v) => a + v * v, 0);
  let r = f(x),
    damp = 1e-3;
  for (let k = 0; k < rounds; k++) {
    const J = x.map((_, i) => {
      const y = [...x];
      y[i] += step[i];
      return f(y).map((v, j) => (v - r[j]) / step[i]);
    });
    const n = x.length,
      A = J.map((a, i) => [
        ...J.map((b, j) => a.reduce((s, v, m) => s + v * b[m], 0) * (i === j ? 1 + damp : 1)),
        -a.reduce((s, v, m) => s + v * r[m], 0),
      ]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let j = i; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      [A[i], A[p]] = [A[p], A[i]];
      for (let j = 0; j < n; j++) {
        if (j === i || !A[i][i]) continue;
        const m = A[j][i] / A[i][i];
        for (let c = i; c <= n; c++) A[j][c] -= m * A[i][c];
      }
    }
    const y = x.map((v, i) => v + (A[i][i] ? A[i][n] / A[i][i] : 0)),
      s = f(y);
    if (cost(s) < cost(r)) {
      const done = cost(r) - cost(s) < 1e-9;
      x.splice(0, n, ...y);
      r = s;
      damp = Math.max(damp / 5, 1e-9);
      if (done) break;
    } else damp *= 8;
  }
  return r;
}

// 3. How the camera is off at the moments with marks: where it stood, and a small turn.
for (const [t, marks] of Object.entries(list.marks ?? {})) {
  const e = eye(+t),
    p0 = e.p.clone(),
    q0 = e.q.clone(),
    up = p0.y - ground.height(p0.x, p0.z);
  const at = marks.map(m => {
    if (m[0] === 'at') return [new Vector3(m[1], m[2] ?? ground.height(m[1], m[3]), m[3]), m.slice(4)];
    const l = lifts.find(l => l.name === m[0]),
      f = l.pts[m[1]],
      h = l.heads[m[1]];
    return [
      m[2] === 'foot' ? new Vector3(f[0], ground.height(f[0], f[2]), f[2]) : new Vector3(h[0], h[1] + 2.1, h[2]),
      m.slice(3),
    ];
  });
  const pose = x => {
    e.p.set(p0.x + x[0], ground.height(p0.x + x[0], p0.z + x[1]) + up + x[2], p0.z + x[1]);
    e.q
      .copy(new Quaternion().setFromAxisAngle(new Vector3(...x.slice(3)).normalize(), Math.hypot(...x.slice(3)) || 0))
      .multiply(q0);
  };
  const miss = x => {
    pose(x);
    return at
      .flatMap(([P, px]) => pixel(P, e).map((v, i) => (v - px[i]) / 1.5))
      .concat(x[0] / 4, x[1] / 4, x[2] / 0.4, x[3] / 0.012, x[4] / 0.012, x[5] / 0.012);
  };
  const x = [0.01, 0.01, 0.01, 1e-4, 1e-4, 1e-4],
    r = solve(miss, x, [0.01, 0.01, 0.01, 1e-5, 1e-5, 1e-5]);
  pose(x);
  const off = at.map((_, i) => Math.hypot(r[i * 2], r[i * 2 + 1]) * 1.5);
  console.log(
    `${t} s: path still off by ${x[0].toFixed(1)}, ${x[1].toFixed(1)} m; ${at.length} surveyed marks missed by ${off.map(v => v.toFixed(1)).join(' ')} pixels`,
  );
}

/** The pixel that lies some degrees beside a known place. */
const beside = (P, [right, up], e) => {
  const d = P.clone().sub(e.p),
    a = Math.atan2(d.x, -d.z) + (right * Math.PI) / 180,
    b = Math.atan2(d.y, Math.hypot(d.x, d.z)) + (up * Math.PI) / 180;
  return pixel(
    e.p.clone().add(new Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)).multiplyScalar(100)),
    e,
  );
};
// 4. The things.
function place(at) {
  const seen = Object.entries(at).map(([t, px]) => [px, eye(+t)]),
    hits = seen.map(([px, e]) => land(px, e)).filter(Boolean);
  if (!hits.length) return null;
  hits.sort((a, b) => a[2] - b[2]);
  let best = null;
  for (const h of hits) {
    const x = [h[0], h[1]],
      r = solve(
        ([u, v]) => seen.flatMap(([px, e]) => pixel(new Vector3(u, ground.height(u, v), v), e).map((w, i) => w - px[i])),
        x,
        [0.05, 0.05],
      ),
      off = Math.sqrt(r.reduce((a, v) => a + v * v, 0) / seen.length);
    if (!best || off < best.off) best = { x: +x[0].toFixed(1), z: +x[1].toFixed(1), off };
  }
  return best;
}
const things = [],
  known = {};
const say = (n, p, far) =>
  console.log(`${n.padEnd(26)} ${p ? `${p.x}, ${p.z}  ${p.off.toFixed(1)} px off, ${far} m away` : 'never meets the ground'}`);
const away = (p, at) => p && Math.round(eye(+Object.keys(at)[0]).p.distanceTo(new Vector3(p.x, ground.height(p.x, p.z), p.z)));
for (const { at, name, shift = [0, 0], ...rest } of list.seen ?? []) {
  const p = place(at);
  say(`${rest.type} ${name ?? ''}`, p, away(p, at));
  if (p) things.push({ ...rest, x: +(p.x + shift[0]).toFixed(1), z: +(p.z + shift[1]).toFixed(1) });
  if (p && name) known[name] = new Vector3(p.x, ground.height(p.x, p.z), p.z);
}
for (const { ends, name, ...rest } of list.lines ?? []) {
  const pts = ends.map((at, i) => {
    const p = place(at);
    say(`${rest.type} ${name ?? ''} ${i}`, p, away(p, at));
    return p && [p.x, p.z];
  });
  if (pts.every(Boolean)) things.push({ ...rest, pts });
}
for (const { front, name, ...rest } of list.terraces ?? []) {
  const pts = front.map((at, i) => {
    const p = place(at);
    say(`terrace ${name ?? ''} ${i}`, p, away(p, at));
    return p && [p.x, p.z];
  });
  if (pts.every(Boolean)) things.push({ type: 'terrace', ...rest, pts });
}
for (const { at: seen, path, near, off, name, ...rest } of list.people ?? []) {
  const at = seen ?? Object.fromEntries(Object.entries(off).map(([t, o]) => [t, beside(known[near], o, eye(+t))]));
  if (path) {
    const way = Object.entries(at)
      .map(([t, px]) => [+(t - from).toFixed(2), place({ [t]: px })])
      .filter(w => w[1])
      .map(([t, p]) => [t, p.x, p.z]);
    // A foot is read to about a pixel, which is metres at this distance: keep the sweep of the path, not its jitter.
    if (way.length > 4)
      for (const c of [1, 2]) {
        const m = way[way.length >> 1][0],
          k = solve(
            x => way.map(w => x[0] + x[1] * (w[0] - m) + x[2] * (w[0] - m) ** 2 - w[c]),
            [way[0][c], 0, 0],
            [0.01, 0.001, 0.0001],
          );
        way.forEach((w, i) => (w[c] = +(w[c] + k[i]).toFixed(1)));
      }
    console.log(
      'on the move:',
      name ?? '',
      way
        .map(
          w =>
            `${w.join(' ')} (${Math.round(eye(from + w[0]).p.distanceTo(new Vector3(w[1], ground.height(w[1], w[2]), w[2])))} m)`,
        )
        .join(' | '),
    );
    if (way.length > 1) things.push({ type: 'person', ...rest, way });
  } else {
    const p = place(at);
    say(`person ${name ?? ''}`, p, away(p, at));
    if (p) things.push({ type: 'person', ...rest, x: p.x, z: p.z });
  }
}
list.things = things.concat(list.put ?? []);
const lines = o => '[\n' + o.map(v => '  ' + JSON.stringify(v)).join(',\n') + '\n ]';
fs.writeFileSync(
  file,
  '{\n' +
    Object.entries(list)
      .map(([k, v]) => ` ${JSON.stringify(k)}: ${Array.isArray(v) && typeof v[0] === 'object' ? lines(v) : JSON.stringify(v)}`)
      .join(',\n') +
    '\n}\n',
);
if (process.argv.includes('--write')) {
  ride.props = { clear: list.clear, things: list.things };
  if (list.lifts) ride.lifts = list.lifts;
  fs.writeFileSync(firn, new Uint8Array(encodeRide(ride)));
  console.log('wrote', firn, fs.statSync(firn).size, 'bytes,', list.things.length, 'things');
}
