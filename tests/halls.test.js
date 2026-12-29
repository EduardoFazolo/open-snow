// The halls of the gondolas and cable cars: cabins never touch each other, a wall or the snow, never jump, and people get in and out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Ground } from '../src/ground.js';
import { carrier, digOut, floorAt, moveIn, plan } from '../src/resort/halls.js';
import { floors, wallBoxes } from '../src/resort/hallwork.js';
import { rig } from '../src/resort/rope.js';
import { Walker } from '../src/walker.js';

// the game's own modules ask for their pictures at once
globalThis.fetch = async u => new Response(readFileSync(new URL((u.startsWith('/mountains/') ? '..' : '../public') + u, import.meta.url)));
globalThis.createImageBitmap = async () => ({ width: 8, height: 8 });
globalThis.OffscreenCanvas = class {
  getContext = () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) });
};
const { Resort, lineOf, placeAt, shuttled } = await import('../src/resort.js');

const at = n => new URL('../data/baked/' + n, import.meta.url),
  skip = !existsSync(at('height_2m.f32')) && 'no map data here';
let world;
function setup() {
  if (world) return world;
  const read = n => { const b = readFileSync(at(n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, // prettier-ignore
    ground = new Ground(
      JSON.parse(Buffer.from(read('terrain.json'))),
      new Float32Array(read('height_2m.f32')),
      new Uint8Array(read('control_4m.rgba')),
    ),
    data = JSON.parse(Buffer.from(read('resort.json'))),
    { halls, none } = plan(data.lifts, new Float32Array(read('buildings.v.f32')), ground, data.gone);
  digOut(halls, ground);
  moveIn(halls);
  const boxes = wallBoxes(new Float32Array(read('buildings.box.f32')), halls),
    lifts = [...new Set(halls.map(h => h.lift))],
    lines = lifts.map(l => { const r = rig(l, ground); l.ride = r.ride; return Object.assign(lineOf(l, r, halls), { rig: r }); }); // prettier-ignore
  ground.floors = floors(halls);
  const bg = new Map();
  for (let i = 0; i < boxes.length; i += 6) {
    if (boxes[i] > 1e6) continue;
    const r = Math.hypot(boxes[i + 3], boxes[i + 4]) + 1;
    for (let x = Math.floor((boxes[i] - r) / 40); x <= (boxes[i] + r) / 40; x++) for (let z = Math.floor((boxes[i + 1] - r) / 40); z <= (boxes[i + 1] + r) / 40; z++) bg.set(x * 4096 + z, [...(bg.get(x * 4096 + z) ?? []), i]); // prettier-ignore
  }
  const resort = Object.assign(Object.create(Resort.prototype), {
    ground,
    boxes,
    bg,
    halls,
    lines,
    trees: [],
    cellAt: () => null,
  });
  return (world = { ground, halls, none, boxes, lines, resort });
}
const name = h => `${h.lift.name} ${h.end ? 'top' : 'bottom'}`;
/** Where every car of a line is at this second: { p, yaw, id }. */
function cars(resort, l, t) {
  const out = [], len = l.paths[0].len; // prettier-ignore
  for (let k = 0; k < 2; k++)
    for (let a = ((t % l.every) + l.every) % l.every; a < (l.shuttle ? l.every : l.T); a += l.every) {
      const s = l.shuttle ? shuttled(l, a, len) : placeAt(l, a, len),
        p = new Vector3(),
        yaw = resort.along(l.paths[k], k ? (len - s) * (l.paths[0].soft ? l.paths[1].len / len : 1) : s, p) + k * Math.PI,
        n = Math.round((t - a) / l.every);
      out.push({ p, yaw, id: l.shuttle ? k : k * 1e6 + n, n, k, s, a });
    }
  return out;
}
/** How deep two cars stand in each other, seen from above (0: apart). */
function overlap(a, b, w, l) {
  let least = 1e9;
  for (const y of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const x = Math.sin(y),
      z = Math.cos(y), // prettier-ignore
      size = q =>
        w * Math.abs(Math.cos(q.yaw) * x - Math.sin(q.yaw) * z) + l * Math.abs(Math.sin(q.yaw) * x + Math.cos(q.yaw) * z);
    least = Math.min(least, size(a) + size(b) - Math.abs((a.p.x - b.p.x) * x + (a.p.z - b.p.z) * z));
  }
  return Math.max(least, 0);
}

test('most surveyed stations get a hall', { skip }, () => {
  const { halls, none } = setup();
  assert.ok(halls.length >= 15, `${halls.length} halls; none: ${none.map(n => n.lift + n.end + ' ' + n.why)}`);
});
test('cabins never touch each other and never jump', { skip }, () => {
  const { lines, resort } = setup();
  for (const l of lines) {
    const c = carrier(l.lift), long = c.w === 1.82 ? 1.82 : 1.16; // prettier-ignore
    let was = new Map();
    for (let t = 1000; t < 1000 + Math.min(l.every, 130); t += 0.1) {
      const now = cars(resort, l, t);
      for (const h of l.hall.filter(Boolean)) {
        const [x, z] = h.place(h.mid, h.wheel),
          near = now.filter(q => Math.hypot(q.p.x - x, q.p.z - z) < 45);
        for (let i = 0; i < near.length; i++)
          for (let j = 0; j < i; j++)
            assert.equal(overlap(near[i], near[j], c.w, long), 0, `${name(h)}: two cars touch at ${t.toFixed(1)}`);
      }
      // the same car, also where it goes over from one side to the other
      const seen = new Map(now.map(q => [q.id, q]));
      for (const [id, q] of seen) {
        let b = was.get(id);
        if (!b && !l.shuttle) b = [...was.values()].find(o => o.k !== q.k && o.p.distanceTo(q.p) < 1.2);
        if (!b) {
          assert.ok(was.size === 0 || l.shuttle, `${l.lift.name}: a car appears out of nothing`);
          continue;
        }
        assert.ok(b.p.distanceTo(q.p) < l.speed * 0.1 + 0.06, `${l.lift.name}: a jump of ${b.p.distanceTo(q.p).toFixed(2)} m`);
        const turn = Math.abs(Math.atan2(Math.sin(q.yaw - b.yaw), Math.cos(q.yaw - b.yaw)));
        assert.ok(turn < 0.12, `${l.lift.name}: turns by ${turn.toFixed(2)} at once, s ${q.s.toFixed(1)}`);
      }
      was = seen;
    }
  }
});
test('cabins clear walls, floor and snow', { skip }, () => {
  const { lines, resort, ground, halls, boxes } = setup(), bad = [], walled = {}; // prettier-ignore
  for (const l of lines)
    for (const h of l.hall.filter(Boolean)) {
      const c = carrier(h.lift), p = new Vector3(); // prettier-ignore
      let deep = 0, where = ''; // prettier-ignore
      for (const k of [0, 1])
        for (let s = 0; s < 110; s += 0.5) {
          const path = l.paths[k], yaw = resort.along(path, h.end ? path.len - s : s, p); // prettier-ignore
          for (const x of [-c.w, 0, c.w])
            for (const z of [-1, 0, 1]) {
              const X = p.x + Math.cos(yaw) * x + Math.sin(yaw) * z * 1.16, Z = p.z - Math.sin(yaw) * x + Math.cos(yaw) * z * 1.16, d = ground.height(X, Z) - (p.y - c.deep); // prettier-ignore
              if (d > deep) ((deep = d), (where = `${s} m from the end`));
              for (const i of resort.bg.get(Math.floor(X / 40) * 4096 + Math.floor(Z / 40)) ?? []) {
                const C = Math.cos(boxes[i + 2]), S = Math.sin(boxes[i + 2]), dx = X - boxes[i], dz = Z - boxes[i + 1]; // prettier-ignore
                if (
                  Math.abs(dx * C + dz * S) < boxes[i + 3] &&
                  Math.abs(dz * C - dx * S) < boxes[i + 4] &&
                  p.y - c.deep < boxes[i + 5] - 0.5 &&
                  s < 60
                )
                  (walled[name(h)] ??= []).push(s);
              }
            }
        }
      if (deep > 0.15) bad.push(`${name(h)}: ${deep.toFixed(2)} m in the snow, ${where}`);
    }
  for (const k in walled) bad.push(`${k}: in a wall from ${Math.min(...walled[k])} to ${Math.max(...walled[k])} m from the end`);
  assert.deepEqual(bad, []);
});
test('one walks out on to the snow and back in, and not through the walls', { skip }, () => {
  const { halls, ground, resort } = setup(), bad = []; // prettier-ignore
  let ways = 0;
  for (const h of halls) {
    const e = h.exit;
    if (!e) continue;
    ways++;
    const stand = h.place(...e.stand),
      door = h.place(e.u - e.du * 0.6, e.v - e.dv * 0.6),
      out = h.place(e.u + e.du * (e.run + 1.5), e.v + e.dv * (e.run + 1.5));
    const walk = (from, stops) => {
      const w = new Walker(ground);
      w.place(...from, 0);
      let high = w.pos.y, step = 0; // prettier-ignore
      for (const to of stops)
        for (let i = 0; i < 3000 && Math.hypot(to[0] - w.pos.x, to[1] - w.pos.z) > 0.35; i++) {
          w.yaw = Math.atan2(to[0] - w.pos.x, -(to[1] - w.pos.z));
          w.input.y = 1;
          w.step(1 / 60);
          resort.collide(w);
          step = Math.max(step, Math.abs(w.pos.y - high));
          high = w.pos.y;
        }
      return [Math.hypot(stops.at(-1)[0] - w.pos.x, stops.at(-1)[1] - w.pos.z), step];
    };
    for (const [what, [miss, step]] of [['out', walk(stand, [door, out])], ['in', walk(out, [door, stand])]]) if (miss > 0.5 || step > 0.6) bad.push(`${name(h)} ${what}: ${miss.toFixed(1)} m missing, a step of ${step.toFixed(2)} m`); // prettier-ignore
    // against the back wall and the side without a door
    for (const [u, v] of [
      [h.mid, h.rear - 3],
      [e.du > 0 ? h.ua - 3 : h.ub + 3, h.rear + 1],
    ]) {
      // prettier-ignore
      const w = new Walker(ground), to = h.place(u, v); // prettier-ignore
      w.place(...h.place(h.mid, h.rear + 1), 0);
      for (let i = 0; i < 600; i++) {
        w.yaw = Math.atan2(to[0] - w.pos.x, -(to[1] - w.pos.z));
        w.input.y = 1;
        w.step(1 / 60);
        resort.collide(w);
      }
      if (floorAt(h, w.pos.x, w.pos.z) === null) bad.push(`${name(h)}: through a wall`);
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(ways >= 12, `${ways} halls with a way out`);
});
