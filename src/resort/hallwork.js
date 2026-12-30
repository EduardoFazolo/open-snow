// The halls of src/resort/halls.js as things: floor, walls, ceiling, rails, lamps, all of them one mesh, and what one walks on and bumps into.
// Their light does not move: how much daylight comes in through the opening and how much from the lamps is worked out once for every corner.
import * as THREE from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  max,
  dot,
  mix,
  mx_noise_float,
  normalWorldGeometry,
  normalize,
  positionWorld,
  smoothstep,
  varying,
  vec3,
} from 'three/tsl';
import { edgeAt, floorAt, within } from './halls.js';
import { ARM, POST } from './gates.js';

const CONCRETE = [0.2, 0.2, 0.195],
  RUBBER = [0.095, 0.1, 0.108],
  PANEL = [0.44, 0.45, 0.45],
  LOW = [0.13, 0.145, 0.16],
  CEIL = [0.2, 0.21, 0.22],
  BEAM = [0.27, 0.285, 0.3],
  STEEL = [0.33, 0.34, 0.35],
  DARK = [0.045, 0.05, 0.056],
  YELLOW = [0.55, 0.36, 0.03],
  RED = [0.42, 0.036, 0.02],
  ORANGE = [0.4, 0.13, 0.03];

/** Along the front edge of a hall: from, to in u, without the stretch where the way out goes through. */
function sills(h) {
  const e = h.exit,
    gap = e?.dv ? [e.u - e.half, e.u + e.half] : null,
    out = [];
  for (let i = 0; i + 4 < h.edge.length + 3; i += 4) {
    const a = h.edge[i].u,
      b = h.edge[Math.min(i + 4, h.edge.length - 1)].u;
    for (const [c, d] of gap ? [[a, Math.min(b, gap[0])], [Math.max(a, gap[1]), b]] : [[a, b]]) if (d - c > 0.05) out.push([c, d]); // prettier-ignore
  }
  return out;
}
/** Where people wait: the lines of low rail, [u, v, u2, v2]. */
function barriers(h) {
  const out = [],
    lane = h.gauge + h.w + 0.22,
    e = h.exit;
  if (!e) return out;
  for (const k of [-1, 1]) {
    const edge = k > 0 ? h.ub : h.ua,
      u = h.mid + k * lane;
    if (k * (edge - u) < 1) continue;
    const gate = Math.min(Math.max(e.stand[1], h.wheel), h.front - 3); // open where one gets in
    const from = h.wheel - h.on + 0.4; // behind that the cabins swing round
    if (gate - 1.4 - from > 0.6) out.push([u, from, u, gate - 1.4]);
    if (h.front - gate - 1.4 > 0.6) out.push([u, gate + 1.4, u, h.front - 0.3]);
    // the edge of the floor beside the cabins
    if (!(e.dv && k * (e.u - u) > 0)) out.push([u, h.front - 0.2, edge, h.front - 0.2]);
    else for (const [a, b] of [[u, e.u - k * e.half], [e.u + k * e.half, edge]]) if (k * (b - a) > 0.2) out.push([a, h.front - 0.2, b, h.front - 0.2]); // prettier-ignore
  }
  return out;
}
/** The boxes one bumps into, with the solid block of every house that has a hall replaced by its walls. Six numbers each, as in the bake. */
export function wallBoxes(boxes, halls) {
  const more = [],
    b = new Float32Array(boxes),
    done = new Map(),
    // the box of a house is the smallest one that holds all its corners
    boxOf = house => {
      let best = -1,
        size = 1e9;
      const { x, z } = house.walls[0];
      for (let i = 0; i < b.length; i += 6) {
        if (Math.abs(b[i] - x) > 90 || Math.abs(b[i + 1] - z) > 90 || b[i + 3] * b[i + 4] > size) continue;
        const c = Math.cos(b[i + 2]),
          s = Math.sin(b[i + 2]);
        if (
          house.walls.every(
            w =>
              Math.abs((w.x - b[i]) * c + (w.z - b[i + 1]) * s) < b[i + 3] + 0.4 &&
              Math.abs((w.z - b[i + 1]) * c - (w.x - b[i]) * s) < b[i + 4] + 0.4,
          )
        )
          ((best = i), (size = b[i + 3] * b[i + 4]));
      }
      return best;
    },
    line = (x, z, x2, z2, top, half = 0.15) => {
      const L = Math.hypot(x2 - x, z2 - z);
      if (L > 0.05) more.push((x + x2) / 2, (z + z2) / 2, Math.atan2(z2 - z, x2 - x), L / 2, half, top);
    };
  const cuts = halls.flatMap(o => [...o.cuts, ...o.passes]),
    walled = (house, top) => {
      for (const w of house.walls) {
        const at = t => [w.x + ((w.x2 - w.x) * t) / w.L, w.z + ((w.z2 - w.z) * t) / w.L];
        let t = 0;
        for (const c of cuts.filter(c => c.a === w.a).sort((p, q) => p.from - q.from)) {
          if (c.from > t) line(...at(t), ...at(c.from), top);
          t = Math.max(t, c.to);
        }
        if (t < w.L) line(...at(t), ...at(w.L), top);
      }
    };
  for (const h of halls) {
    const { house } = h;
    if (!done.has(house.id)) {
      const best = boxOf(house);
      const top = best < 0 ? house.roof : b[best + 5];
      if (best >= 0) b[best] = 1e7; // kept in the list: others count on its number
      done.set(house.id, top);
      walled(house, top);
    }
    const top = done.get(house.id),
      seg = (u, v, u2, v2, y = top, half) => line(...h.place(u, v), ...h.place(u2, v2), y, half),
      e = h.exit;
    seg(h.ua - 0.15, h.rear - 0.15, h.ub + 0.15, h.rear - 0.15);
    for (const k of [-1, 1]) {
      const u = k > 0 ? h.ub : h.ua,
        end = edgeAt(h, u);
      if (e && e.du === k) {
        seg(u + k * 0.15, h.rear, u + k * 0.15, e.v - e.half);
        seg(u + k * 0.15, e.v + e.half, u + k * 0.15, end);
        for (const s of [-1, 1]) seg(u, e.v + s * (e.half + 0.15), u + k * e.inside, e.v + s * (e.half + 0.15));
      } else seg(u + k * 0.15, h.rear, u + k * 0.15, end);
    }
    // Nobody climbs on to the floor over its edge; from the floor one may step down.
    for (const [c, d] of sills(h)) seg(c, edgeAt(h, c) - 0.1, d, edgeAt(h, d) - 0.1, h.floor + 0.42);
    if (e)
      for (let t = e.inside; t < e.run - 0.3; t += 0.5)
        for (const s of [-1, 1]) {
          const at = t => [e.u + e.du * t + e.dv * s * (e.half + 0.08), e.v + e.dv * t - e.du * s * (e.half + 0.08)],
            y = h.floor - (e.drop * t) / e.run;
          if (y > h.high(...at(t)) + 0.3) seg(...at(t), ...at(Math.min(t + 0.5, e.run)), y + 0.35, 0.06);
        }
    for (const q of barriers(h)) seg(...q, h.floor + 1.6, 0.04);
  }
  // A neighbour with corners has a box larger than itself. Where that box stands in a hall, in its way out or in the cabins' way, the neighbour gets walls too.
  for (const h of halls)
    for (const o of h.around) {
      if (done.has(o.id)) continue;
      const i = boxOf(o),
        e = h.exit,
        spots = [];
      if (i < 0) continue;
      for (let v = h.rear; v < h.front + 40; v += 1.5) for (let u = -1; u <= 1; u += 0.25) spots.push(h.place(v < h.front ? (h.ua + h.ub) / 2 + (u * (h.ub - h.ua)) / 2 : h.mid + u * (h.gauge + h.w), v)); // prettier-ignore
      if (e)
        for (let t = 0; t < e.run + 4; t++)
          for (const c of [-e.half, 0, e.half]) spots.push(h.place(e.u + e.du * t + e.dv * c, e.v + e.dv * t - e.du * c));
      const c = Math.cos(b[i + 2]),
        s = Math.sin(b[i + 2]),
        top = b[i + 5];
      if (!spots.some(([x, z]) => Math.abs((x - b[i]) * c + (z - b[i + 1]) * s) < b[i + 3] + 0.4 && Math.abs((z - b[i + 1]) * c - (x - b[i]) * s) < b[i + 4] + 0.4 && !within(o.walls, x, z))) continue; // prettier-ignore
      done.set(o.id, top);
      b[i] = 1e7;
      walled(o, top);
    }
  const all = new Float32Array(b.length + more.length);
  all.set(b);
  all.set(more, b.length);
  return all;
}
/** For Ground.sample: lifts the answer on to the floors. Without `s` only: is there one? */
export function floors(halls) {
  const cells = new Map(),
    fall = [0, 0];
  for (const h of halls) {
    const R = Math.hypot(h.ub - h.ua, h.far - h.rear) / 2 + 26,
      [x, z] = h.place((h.ua + h.ub) / 2, (h.rear + h.far) / 2);
    for (let i = Math.floor((x - R) / 64); i <= (x + R) / 64; i++)
      for (let j = Math.floor((z - R) / 64); j <= (z + R) / 64; j++) {
        const k = i * 4096 + j;
        cells.has(k) ? cells.get(k).push(h) : cells.set(k, [h]);
      }
  }
  return (x, z, s) => {
    const list = cells.get(Math.floor(x / 64) * 4096 + Math.floor(z / 64));
    if (!list) return false;
    for (const h of list) {
      const y = floorAt(h, x, z, fall);
      if (y === null) continue;
      if (s && y > s.y - 0.15) {
        s.y = y;
        s.gx = fall[0];
        s.gz = fall[1];
      }
      return true;
    }
    return false;
  };
}

/** Collects quads in a hall's axes (u, height over the floor, v) with their light. */
class Room {
  p = [];
  n = [];
  f = [];
  l = [];
  i = [];
  constructor(h) {
    this.h = h;
    const { ua, ub, front, rear, floor, top, ceil } = h;
    this.gate = [];
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) this.gate.push([ua + ((ub - ua) * (i + 0.5)) / 6, ((top - floor) * (j + 0.5)) / 3]);
    this.pane = ((ub - ua) * (top - floor)) / 18;
    this.lamps = [];
    for (let v = rear + 2; v < front - 1; v += 4.5)
      for (const u of ub - ua > 14 ? [ua + 1.6, h.mid, ub - 1.6] : [h.mid]) this.lamps.push([u, ceil - floor - 0.12, v]);
  }
  /** Daylight and lamplight on this corner. */
  light([u, y, v], [a, b, c]) {
    const { front } = this.h;
    let day = 0.1 + 0.2 * Math.exp(-Math.max(front - v, 0) / 12), // what the walls throw back
      lamp = 0.5;
    for (const [gu, gy] of this.gate) {
      const x = gu - u,
        h = gy - y,
        z = Math.max(front - v, 0.25),
        r2 = x * x + h * h + z * z + 0.6;
      day += (Math.max(x * a + h * b + z * c, 0) * z * this.pane) / (Math.PI * r2 * r2);
    }
    for (const [lu, ly, lv] of this.lamps) {
      const x = lu - u,
        h = ly - y,
        z = lv - v,
        r2 = x * x + h * h + z * z + 0.5;
      lamp +=
        (Math.max(x * a + h * b + z * c, 0) * (0.25 + (0.75 * Math.max(h, 0)) / Math.sqrt(r2)) * 2.6) / (r2 * Math.sqrt(r2));
    }
    return [Math.min(day, 1), Math.min(lamp, 2.5)];
  }
  /** Corners in turn; big ones are cut up, so that the light has somewhere to be. */
  quad(q, n, rgb, glow = 0, size = 1.7) {
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
      N = Math.max(1, Math.ceil(Math.max(len(q[0], q[1]), len(q[3], q[2])) / size)),
      M = Math.max(1, Math.ceil(Math.max(len(q[0], q[3]), len(q[1], q[2])) / size)),
      at = (i, j) =>
        q[0].map(
          (_, k) =>
            (q[0][k] * (1 - i / N) + (q[1][k] * i) / N) * (1 - j / M) + ((q[3][k] * (1 - i / N) + (q[2][k] * i) / N) * j) / M,
        ),
      grid = Array.from({ length: M + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, i) => { const p = at(i, j); return [p, this.light(p, n)]; })), // prettier-ignore
      { h } = this,
      way = [n[0] * h.side[0] + n[2] * h.out[0], n[1], n[0] * h.side[1] + n[2] * h.out[1]];
    const first = this.p.length / 3;
    for (const [p, l] of grid.flat()) {
      const [x, z] = h.place(p[0], p[2]);
      this.p.push(x, h.floor + p[1], z);
      this.n.push(...way);
      this.f.push(...rgb);
      this.l.push(l[0], l[1], glow);
    }
    for (let j = 0; j < M; j++)
      for (let i = 0; i < N; i++) {
        const o = first + j * (N + 1) + i,
          up = o + N + 1;
        this.i.push(o, o + 1, up + 1, o, up + 1, up);
      }
  }
  /** A box from one corner to the other. */
  box(u, y, v, u2, y2, v2, rgb, glow = 0) {
    if (u2 <= u || y2 <= y || v2 <= v) return;
    const c = [[u, u2], [y, y2], [v, v2]]; // prettier-ignore
    for (let a = 0; a < 3; a++)
      for (const s of [0, 1]) {
        const n = [0, 0, 0],
          [b, d] = [(a + 1) % 3, (a + 2) % 3],
          at = (i, j) => { const q = []; q[a] = c[a][s]; q[b] = c[b][i]; q[d] = c[d][j]; return q; }; // prettier-ignore
        n[a] = s ? 1 : -1;
        this.quad([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], n, rgb, glow, 3.4);
      }
  }
  /** A bar of square section along a line of points. */
  bar(pts, w, t, rgb) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        s = [((b[2] - a[2]) / L) * w * 0.5, (-(b[0] - a[0]) / L) * w * 0.5],
        q = (p, k, y) => [p[0] + k * s[0], p[1] + y, p[2] + k * s[1]],
        n = [(s[0] / w) * 2, 0, (s[1] / w) * 2];
      this.quad([q(a, 1, 0), q(b, 1, 0), q(b, 1, t), q(a, 1, t)], n, rgb, 0, 4);
      this.quad([q(a, -1, 0), q(b, -1, 0), q(b, -1, t), q(a, -1, t)], n.map(e => -e), rgb, 0, 4); // prettier-ignore
      this.quad([q(a, 1, 0), q(b, 1, 0), q(b, -1, 0), q(a, -1, 0)], [0, -1, 0], rgb, 0, 4);
      this.quad([q(a, 1, t), q(b, 1, t), q(b, -1, t), q(a, -1, t)], [0, 1, 0], rgb, 0, 4);
    }
  }
}
function furnish(h) {
  const R = new Room(h),
    { ua, ub, rear, mid, gauge: g, wheel, w, exit: e } = h,
    C = h.ceil - h.floor,
    T = h.top - h.floor,
    rope = h.rope - h.floor,
    lane = g + w + 0.2,
    E = u => edgeAt(h, u);
  // Floor and ceiling in strips: the cabins' way is bare concrete, rubber where people stand.
  const us = [
    ...new Set(
      [ua, ub, mid - lane, mid + lane, mid - (g - w - 0.2), mid + (g - w - 0.2)].map(u => Math.min(Math.max(u, ua), ub)),
    ),
  ].sort((a, b) => a - b);
  for (let i = 1; i < us.length; i++) {
    const cuts = [us[i - 1], ...h.edge.map(q => q.u).filter(u => u > us[i - 1] + 0.05 && u < us[i] - 0.05).filter((_, j) => h.far - h.front > 0.4 || j % 8 === 7), us[i]]; // prettier-ignore
    for (let j = 1; j < cuts.length; j++) {
      const [a, b] = [cuts[j - 1], cuts[j]],
        m = Math.abs((us[i - 1] + us[i]) / 2 - mid),
        run = m < lane && !(e?.dv && e.u === mid && m < g - w - 0.2);
      R.quad([[a, 0, rear], [b, 0, rear], [b, 0, E(b)], [a, 0, E(a)]], [0, 1, 0], run ? CONCRETE : RUBBER); // prettier-ignore
      R.quad([[a, C, rear], [b, C, rear], [b, C, E(b)], [a, C, E(a)]], [0, -1, 0], CEIL); // prettier-ignore
      if (C - T > 0.05) R.quad([[a, T, E(a) - 0.04], [b, T, E(b) - 0.04], [b, C, E(b) - 0.04], [a, C, E(a) - 0.04]], [0, 0, -1], PANEL); // prettier-ignore
    }
  }
  for (const k of [-1, 1]) {
    const u = mid + k * lane;
    if (u > ua + 0.1 && u < ub - 0.1) R.quad([[u - 0.05, 0.006, rear + 0.3], [u + 0.05, 0.006, rear + 0.3], [u + 0.05, 0.006, E(u) - 0.1], [u - 0.05, 0.006, E(u) - 0.1]], [0, 1, 0], YELLOW); // prettier-ignore
  }
  // Walls: dark and hard below, pale panels above, a post every few metres.
  const wall = (a, b, n) => {
    const at = (p, y) => [p[0], y, p[1]];
    R.quad([at(a, 0), at(b, 0), at(b, 1.15), at(a, 1.15)], n, LOW);
    R.quad([at(a, 1.15), at(b, 1.15), at(b, C), at(a, C)], n, PANEL);
  };
  wall([ua, rear], [ub, rear], [0, 0, 1]);
  const beam = Math.min(0.42, C - rope - 0.5);
  for (const k of [-1, 1]) {
    const u = k > 0 ? ub : ua,
      n = [-k, 0, 0],
      end = E(u);
    if (e?.du === k) {
      const D = [e.v - e.half, e.v + e.half],
        H = Math.min(2.5, C);
      wall([u, rear], [u, D[0]], n);
      wall([u, D[1]], [u, end], n);
      if (C > H) R.quad([[u, H, D[0]], [u, H, D[1]], [u, C, D[1]], [u, C, D[0]]], n, PANEL); // prettier-ignore
      for (const s of D) R.box(Math.min(u, u - k * 0.05), 0, s - 0.06, Math.max(u, u - k * 0.05), H + 0.08, s + 0.06, YELLOW);
    } else wall([u, rear], [u, end], n);
    for (let v = rear + 0.15; v < end - 0.4; v += 3) {
      if (e?.du === k && Math.abs(v - e.v) < e.half + 0.3) continue;
      R.box(k > 0 ? u - 0.12 : u, 0, v - 0.11, k > 0 ? u : u + 0.12, C, v + 0.11, BEAM);
    }
  }
  if (beam > 0.08) for (let v = rear + 0.15; v < h.front - 0.3; v += 3) R.box(ua, C - beam, v - 0.13, ub, C, v + 0.13, BEAM);
  for (const [u, y, v] of R.lamps) {
    const low = beam > 0.08 ? y - 0.02 : C - 0.03;
    R.box(u - 0.09, low, v - 0.75, u + 0.09, C, v + 0.75, [0.9, 0.86, 0.76], 1);
  }
  // The frame of the opening, dark, a hand deep.
  for (const k of [-1, 1]) {
    const u = k > 0 ? ub : ua;
    R.box(k > 0 ? u - 0.14 : u, 0, E(u) - 0.3, k > 0 ? u : u + 0.14, T, E(u) + 0.05, DARK);
  }
  for (let i = 8; i < h.edge.length; i += 8) {
    const a = h.edge[i - 8],
      b = h.edge[i];
    if (Math.abs(a.v - b.v) > 3) continue;
    R.bar([[a.u, T - 0.16, a.v - 0.12], [b.u, T - 0.16, b.v - 0.12]], 0.3, 0.16, DARK); // prettier-ignore
    R.bar([[a.u, -0.14, a.v - 0.06], [b.u, -0.14, b.v - 0.06]], 0.22, 0.15, STEEL); // prettier-ignore
  }
  // The rail that takes over from the rope: in at the front, round behind the wheel and out again, hung from the ceiling.
  const y = rope + (h.big ? 0.4 : 0.11),
    thick = Math.min(0.17, C - y - 0.01),
    lines = [];
  if (h.lift.kind === 'cable_car')
    for (const k of [-1, 1]) lines.push([[mid + k * g, y, h.gate], [mid + k * g, y, wheel - 1.6]]); // prettier-ignore
  else {
    const line = [[mid + g, y, h.gate]];
    for (let v = h.gate - 2; v > wheel - h.on; v -= 2) line.push([mid + g, y, v]);
    for (let i = 0; i <= 24; i++)
      line.push([mid + g * Math.cos((i / 24) * Math.PI), y, wheel - h.on - g * Math.sin((i / 24) * Math.PI)]);
    for (let v = wheel - h.on + 2; v < h.gate - 0.3; v += 2) line.push([mid - g, y, v]);
    line.push([mid - g, y, h.gate]);
    lines.push(line);
  }
  for (const line of lines) {
    if (thick > 0.03) R.bar(line, 0.16, thick, ORANGE);
    let gone = 0;
    for (let i = 1; i < line.length; i++) {
      gone += Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]);
      if (gone < 1.9) continue;
      gone = 0;
      const [u, , v] = line[i],
        dx = mid - u,
        dz = Math.min(wheel - h.on - v, 0) ? 0 : wheel - h.on - v,
        L = Math.hypot(dx, dz) || 1,
        [a, b] = [u + (dx / L) * 0.3, v + (dz / L) * 0.3]; // tyres that push the cabins along, on the inside
      if (v > h.front - 0.2) continue;
      if (C - y > 0.35) R.box(u - 0.05, y + thick, v - 0.05, u + 0.05, C, v + 0.05, BEAM);
      if (C - y > 0.2) R.box(a - 0.07, y - 0.06, b - 0.17, a + 0.07, Math.min(y + 0.28, C), b + 0.17, DARK);
    }
  }
  // The great wheel lies flat between the rails.
  {
    const r = Math.max(g - 0.1, 0.8),
      ring = (r0, r1, y0, y1, rgb) => {
        for (let i = 0; i < 28; i++) {
          const p = (j, r, y) => [mid + r * Math.cos((j / 14) * Math.PI), y, wheel + r * Math.sin((j / 14) * Math.PI)],
            m = ((i + 0.5) / 14) * Math.PI,
            n = [Math.cos(m), 0, Math.sin(m)];
          R.quad([p(i, r1, y0), p(i + 1, r1, y0), p(i + 1, r1, y1), p(i, r1, y1)], n, rgb, 0, 9);
          R.quad([p(i, r0, y0), p(i + 1, r0, y0), p(i + 1, r0, y1), p(i, r0, y1)], n.map(e => -e), rgb, 0, 9); // prettier-ignore
          R.quad([p(i, r0, y0), p(i + 1, r0, y0), p(i + 1, r1, y0), p(i, r1, y0)], [0, -1, 0], rgb, 0, 9);
          R.quad([p(i, r0, y1), p(i + 1, r0, y1), p(i + 1, r1, y1), p(i, r1, y1)], [0, 1, 0], rgb, 0, 9);
        }
      },
      lift = Math.min(0.1, C - rope - 0.02);
    ring(r - 0.16, r, rope - 0.1, rope + lift, DARK);
    ring(r - 0.34, r - 0.16, rope - 0.07, rope + lift - 0.03, RED);
    ring(0, 0.3, rope - 0.25, Math.max(C, rope + lift), RED);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      R.bar([[mid + 0.25 * Math.cos(a), rope - 0.06, wheel + 0.25 * Math.sin(a)], [mid + (r - 0.3) * Math.cos(a), rope - 0.06, wheel + (r - 0.3) * Math.sin(a)]], 0.16, 0.1, RED); // prettier-ignore
    }
  }
  const rail = (pts, posts) => {
    for (const t of [0.55, 1.02]) R.bar(pts.map(([u, y, v]) => [u, y + t, v]), 0.05, 0.05, STEEL); // prettier-ignore
    for (const [u, y, v] of posts) R.box(u - 0.03, y, v - 0.03, u + 0.03, y + 1.06, v + 0.03, STEEL);
  };
  for (const [u, v, u2, v2] of barriers(h)) {
    const n = Math.max(1, Math.round(Math.hypot(u2 - u, v2 - v) / 1.6));
    rail([[u, 0, v], [u2, 0, v2]], Array.from({ length: n + 1 }, (_, i) => [u + ((u2 - u) * i) / n, 0, v + ((v2 - v) * i) / n])); // prettier-ignore
  }
  if (h.entry) {
    // The gate before the files of those who wait: a post beside each, with short arms, and a rope on the open side where there is room for one.
    const { u: U, dir, v0, files, rows, first, gap, aisle, k } = h.entry,
      v = v0 + dir * (first - 0.75);
    for (let j = 0; j <= files; j++) {
      const c = U(j - 0.5);
      if (j === files && aisle < 1.7) continue; // the way past stays free
      for (const [w, a, b, d, , , rgb] of POST) R.box(c - w, Math.max(a, 0), v - d, c + w, b, v + d, rgb);
      for (const s of [-1, 1])
        if (j + (s * k - 1) / 2 >= 0 && j + (s * k - 1) / 2 < files) R.box(c + s * ARM[4] - ARM[0], ARM[1], v - ARM[3], c + s * ARM[4] + ARM[0], ARM[2], v + ARM[3], ARM[6]);
    }
    if (aisle >= 2.9) {
      const c = U(files - 0.4),
        far = v0 + dir * (first + (rows - 0.7) * gap),
        n = Math.max(1, Math.round(Math.abs(far - v) / 2));
      for (let i = 0; i <= n; i++) {
        const q = v + ((far - v) * i) / n;
        R.box(c - 0.02, 0, q - 0.02, c + 0.02, 1, q + 0.02, STEEL);
        R.box(c - 0.14, 0, q - 0.14, c + 0.14, 0.03, q + 0.14, DARK);
      }
      R.bar([[c, 0.93, v], [c, 0.93, far]], 0.04, 0.04, DARK); // prettier-ignore
    }
  }
  if (e) {
    // The way out: a passage through the house, then a ramp of grating down to the snow.
    const at = (t, c, y = 0) => [e.u + e.du * t + e.dv * c, y - (e.drop * Math.max(t, 0)) / e.run, e.v + e.dv * t - e.du * c],
      B = e.half,
      I = e.inside;
    R.quad([at(0, -B, 0.004), at(e.run, -B, 0.004), at(e.run, B, 0.004), at(0, B, 0.004)], [0, 1, 0], e.du ? RUBBER : STEEL);
    for (const s of [-1, 1])
      R.quad([at(I, s * B), at(e.run, s * B), at(e.run, s * B, -0.35), at(I, s * B, -0.35)], [e.dv * s, 0, -e.du * s], DARK);
    if (e.du) {
      const H = Math.min(2.5, C);
      for (const s of [-1, 1])
        R.quad([at(0, s * B), at(I, s * B), at(I, s * B, H), at(0, s * B, H)], [-e.dv * s, 0, e.du * s], PANEL);
      R.quad([at(0, -B, H), at(I, -B, H), at(I, B, H), at(0, B, H)], [0, -1, 0], CEIL);
      if (I > 1.5) R.quad([at(I * 0.3, -0.08, H - 0.02), at(I * 0.7, -0.08, H - 0.02), at(I * 0.7, 0.08, H - 0.02), at(I * 0.3, 0.08, H - 0.02)], [0, -1, 0], [0.9, 0.86, 0.76], 1); // prettier-ignore
    }
    const n = Math.max(1, Math.round((e.run - I) / 1.6));
    if (Math.abs(e.drop) > 0.35 && e.run - I > 1.2)
      for (const s of [-1, 1]) rail([at(I, s * B), at(e.run, s * B)], Array.from({ length: n + 1 }, (_, i) => at(I + ((e.run - I) * i) / n, s * B))); // prettier-ignore
  }
  return R;
}
/** Draws them all, one call. */
export function hallwork(resort, basic) {
  if (!resort.halls.length) return;
  for (const g of resort.gates?.list ?? []) if (g.hall) g.hall.entry = g;
  const list = resort.halls.toSorted((a, b) => a.p[0] - b.p[0]), // neighbours lie side by side in the list, so one stretch of it is enough
    P = [], N = [], F = [], L = [], I = [], part = []; // prettier-ignore
  for (const h of list) {
    const R = furnish(h),
      from = I.length,
      base = P.length / 3;
    for (const x of R.i) I.push(base + x);
    for (const [a, b] of [[P, R.p], [N, R.n], [F, R.f], [L, R.l]]) for (const x of b) a.push(x); // prettier-ignore
    const [x, z] = h.place(h.mid, h.wheel);
    part.push({ x, z, y: h.floor, span: Math.hypot(h.ub - h.ua, h.far - h.rear) + 34, from, to: I.length });
  }
  const g = new THREE.BufferGeometry(),
    // Three numbers a corner, and a fourth that stays 0: the chip takes bytes by fours. In one loop: list by list it took a tenth of a second.
    four = (List, a, small) => {
      const out = new List((a.length / 3) * 4);
      for (let i = 0, o = 0; i < a.length; o++) for (let k = 0; k < 3; k++) out[o++] = small(a[i++]);
      return new THREE.BufferAttribute(out, 4, true);
    },
    b8 = (a, k) => four(Uint8Array, a, x => Math.round(Math.min(Math.max(x / k, 0), 1) * 255));
  g.setIndex(new THREE.Uint32BufferAttribute(I, 1));
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute(
    'normal',
    four(Int8Array, N, x => Math.round(x * 127)),
  );
  g.setAttribute('finish', b8(F, 1));
  g.setAttribute('light', b8(L, 2.5));
  const t = resort.t,
    n = normalize(varying(attribute('normal', 'vec4').xyz)),
    lit = attribute('light', 'vec4').mul(2.5),
    p = positionWorld,
    far = smoothstep(60, 15, p.sub(cameraPosition).length()),
    grain = mx_noise_float(p.mul(vec3(5.1, 2.3, 5.1)))
      .mul(0.12)
      .mul(far)
      .add(mx_noise_float(p.mul(0.7)).mul(0.13))
      .add(1),
    sunlit = t.sunlit(p.xz),
    // through the opening one sees sky above and sunlit snow below
    day = t
      .skyLight(vec3(0, 1, 0))
      .mul(0.9)
      .add(t.sunColor.mul(sunlit).mul(smoothstep(0.02, 0.3, t.sunDir.y).mul(0.24))),
    sun = t.sunColor
      .mul(sunlit)
      .mul(max(dot(n, t.sunDir), 0))
      .mul(t.cast(p))
      .mul(smoothstep(0.03, 0.12, lit.x)),
    lamp = vec3(1, 0.83, 0.63).mul(mix(0.8, 0.12, t.lamps.min(1))) /* by day the eye is set for the snow outside */,
    c = attribute('finish', 'vec4').xyz;
  const m = basic(
    t,
    t.haze(
      c
        .mul(grain)
        .mul(day.mul(lit.x).add(sun).add(lamp.mul(lit.y)))
        .add(vec3(1, 0.88, 0.7).mul(lit.z).mul(0.42)),
      p,
    ),
  );
  m.side = THREE.DoubleSide;
  const mesh = (resort.hallMesh = new THREE.Mesh(g, m));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.spots = part;
  mesh.userData.noCast = true; // the house round it throws the shadow
  resort.group.add(mesh);
  // As with the houses: once the chip has its own copy, ours is let go. The rehearsed start draws them unseen and sends them, so this comes soon after it.
  let chip,
    own = [g.index, ...Object.values(g.attributes)];
  mesh.onAfterRender = ({ backend }) => (chip = backend);
  resort.batches.push(q => {
    if (own && chip && own.every(a => chip.get(a).buffer)) {
      for (const a of own) a.array = new a.array.constructor(0);
      own = null;
    }
    const near = part.filter(o => Math.hypot(o.x - q.x, o.z - q.z) < 900);
    mesh.visible = near.length > 0;
    mesh.userData.spots = near; // out of sight it need not be drawn
    if (near.length) g.setDrawRange(near[0].from, near.at(-1).to - near[0].from);
  });
}
