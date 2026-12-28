// The entrance of each lift, worked out once at load: where the gate stands, in which files one waits before it, which way leads there and on to the chair or
// cabin, and where the sign with the lift's name hangs. Numbers alone (tests/queue.test.js); src/resort/gatework.js and hallwork.js draw them, src/people/queue.js fills them.
import { Vector3 } from 'three';
import { edgeAt, houses, within } from './halls.js';
import { replaced } from './summit.js';
import { anyNear, gun, mast } from '../people/spots.js';

const { sin, cos, atan2, hypot, abs, min, max, floor, sign, PI } = Math;
const CHAIR = 0.72, FOOT = 0.75, // metres from file to file, on skis and on foot
  AHEAD = 0.15; // how far before the rope somebody sits (src/people/riders.js)

/** Half of what a chair is wide. */
const half = seats => 0.25 * seats + 0.05;
/** when: second at which a car is `s` metres along. */
const second = (line, s) => {
  const x = (min(max(s / line.paths[0].len, 0), 1) * (line.when.length - 1)), i = min(floor(x), line.when.length - 2); // prettier-ignore
  return line.when[i] + (line.when[i + 1] - line.when[i]) * (x - i);
};

/** May somebody stand here: no house, no pylon, no tree, no snow gun. */
export function standable(resort) {
  return (x, z, r = 0.4) => {
    const { boxes: b, trees: T } = resort;
    for (const i of resort.bg.get(floor(x / 40) * 4096 + floor(z / 40)) ?? []) {
      const c = cos(b[i + 2]), s = sin(b[i + 2]), dx = x - b[i], dz = z - b[i + 1];
      if (abs(dx * c + dz * s) < b[i + 3] + r && abs(dz * c - dx * s) < b[i + 4] + r) return false;
    }
    if (resort.masts && anyNear(resort.masts, mast, x, z, 1.7)) return false;
    if (resort.props && anyNear(resort.props.guns, gun, x, z, 2)) return false;
    const c = resort.cellAt(x, z);
    if (c) for (let k = c[0]; k < c[1]; k++) if ((T[4 * k] - x) ** 2 + (T[4 * k + 2] - z) ** 2 < 1) return false;
    return true;
  };
}

/** The survey's box round the bottom station of Crêtes stands where the hand-built one is open below: he and all others go through under it. */
export function openStation(boxes) {
  for (let i = 0; i < boxes.length; i += 6) if (hypot(boxes[i] - replaced[0][0], boxes[i + 1] - replaced[0][1]) < 3 && min(boxes[i + 3], boxes[i + 4]) > 4) boxes[i] = 1e7;
}
/** Posts between the files and a rope along both sides, and a sign over the way in. */
function lanes(slot, files, rows, faces) {
  const posts = [], ropes = [], side = (k, row) => slot(row, k < 0 ? -0.72 : files - 0.28);
  for (let j = 0; j <= files; j++) posts.push([...slot(-0.5, j - 0.5), faces, j]);
  for (const k of [-1, 1]) for (let r = 0; r < rows; r++) ropes.push([side(k, r ? r : -0.3), side(k, r + 1)]);
  const a = side(-1, rows), b = side(1, rows);
  return { posts, ropes, sign: { a, b, high: 2.75, yaw: faces + PI, w: min(hypot(a[0] - b[0], a[1] - b[1]) - 0.1, 3.2), h: 0.44 } };
}
/** How many rows of people stand on free and even ground. */
function room(slot, files, free, ground, most = 5) {
  const level = (a, b) => abs(ground.height(...a) - ground.height(...b)) < 0.3 * hypot(a[0] - b[0], a[1] - b[1]) + 0.04;
  let rows = 0;
  while (rows <= most && Array.from({ length: files }, (_, j) => slot(rows, j)).every((p, j) => free(...p) && (!rows || level(p, slot(rows - 1, j))))) rows++;
  return rows - 1; // one row stays empty: there they come in
}
/** The entrance of a lift whose surveyed house stands closed round the wheel: a dark doorway in its back wall, or in a side wall. In there they get on, and the chairs come out with people. */
function door(line, resort, free, house, c, U, D, g, files) {
  const { ground } = resort, wide = (files - 1) * CHAIR, half = wide / 2 + 0.75;
  let best = null;
  for (const [n, [dx, dz]] of [[-D[0], -D[1]], [U[0], U[1]], [-U[0], -U[1]]].entries())
    for (const u of [g, 0, -g]) {
      const x = c[0] - dz * u * (n ? 0.5 : 1), z = c[1] + dx * u * (n ? 0.5 : 1); // from here straight out
      let hit = null;
      for (const o of house.walls) {
        const ex = o.x2 - o.x, ez = o.z2 - o.z, m = dx * ez - dz * ex; // prettier-ignore
        if (abs(m) < 1e-6) continue;
        const t = ((o.x - x) * ez - (o.z - z) * ex) / m, s = ((o.x - x) * dz - (o.z - z) * dx) / m;
        if (t > 0 && s >= 0 && s <= 1 && t > (hit?.t ?? 0)) hit = { t, s, o };
      }
      if (!hit || hit.o.L < 2 * half + 0.4) continue;
      const { o } = hit, tx = (o.x2 - o.x) / o.L, tz = (o.z2 - o.z) / o.L, s = min(max(hit.s * o.L, half + 0.2), o.L - half - 0.2), at = [o.x + tx * s, o.z + tz * s], k = tz * dx - tx * dz > 0 ? 1 : -1, N = [tz * k, -tx * k];
      if (N[0] * dx + N[1] * dz < 0.7) continue;
      const slot = (row, j) => { const a = 2.6 + row * 1.95, b = (j - (files - 1) / 2) * CHAIR; return [at[0] + N[0] * a - N[1] * b, at[1] + N[1] * a + N[0] * b]; };
      const rows = room(slot, files, free, ground), low = min(...[-1, 0, 1].map(i => ground.height(at[0] + N[0] * 0.3 + tx * half * i, at[1] + N[1] * 0.3 + tz * half * i)));
      if (rows < 2 || house.roof - low < 3 || (best && rows * (n ? 0.7 : 1) <= best.score)) continue;
      best = { score: rows * (n ? 0.7 : 1), rows, slot, at, N, t: [tx, tz], half, low };
    }
  if (!best) return null;
  const { rows, slot, at, N } = best, faces = atan2(-N[0], N[1]), mid = (files - 1) / 2, inside = j => { const p = slot(0, j); return [p[0] - N[0] * 3.9, p[1] - N[1] * 3.9]; };
  return {
    chair: true, foot: false, line, name: line.name, x: slot(0, mid)[0], z: slot(0, mid)[1], files, rows, gap: 1.95, slot, tail: j => slot(rows - 0.1, j), entry: [slot(rows + 0.5, mid)], away: atan2(N[0], -N[1]), face: faces, sits: faces, at: 0, need: 0, up: 1,
    board: j => [inside(j)], door: { x: at[0], z: at[1], N, t: best.t, half: best.half, y: best.low, high: 2.35 }, house, ...lanes(slot, files, rows, faces),
  }; // prettier-ignore
}

/** The entrance of a chairlift. In the open one comes from behind the wheel and goes straight on to where the chair picks one up; where a surveyed house stands
 *  round the wheel the chairs come out of its wall, and one comes in from the side just before it. */
function chairs(line, resort, free, near) {
  const { ground } = resort, { lift: l, seats } = line, path = line.paths[0], q = new Vector3(), w = half(min(seats, 8)), files = min(max(2, seats >> 1), 4);
  const at = s => { const yaw = resort.along(path, s, q); return { x: q.x, y: q.y, z: q.z, yaw }; }, W = at(line.lead + 0.01), other = resort.along(line.paths[1], line.lead + 0.01, q) && [q.x, q.z];
  const c = [(W.x + other[0]) / 2, (W.z + other[1]) / 2], g = hypot(W.x - c[0], W.z - c[1]), U = [(W.x - c[0]) / g, (W.z - c[1]) / g], D = [-sin(W.yaw), -cos(W.yaw)], // up the line
    put = (u, d) => [c[0] + U[0] * u - D[0] * d, c[1] + U[1] * u - D[1] * d];
  const house = near.find(h => within(h.walls, ...c)), housed = !free(...put(g, 1), 0.1) && !free(...put(g, -1), 0.1), way = house && housed && door(line, resort, free, house, c, U, D, g, files);
  if (way) return way;
  let sit, slot, tail, entry, away, faces, need, sideways = false;
  if (!housed) {
    const arc = line.lead > 0 ? hypot(...[at(0)].flatMap(p => [p.x - c[0], p.z - c[1]])) - g : 0; // how far behind the wheel the chairs turn
    sit = line.lead > 0 ? line.lead - arc + 0.8 : 1.6;
    const head = line.lead > 0 ? arc + g + w + 0.7 + 0.95 : 3.6;
    slot = (row, j) => put(g + (j - (files - 1) / 2) * CHAIR, head + row * 1.95);
    faces = atan2(D[0], -D[1]);
    away = atan2(-D[0], D[1]);
    // they are on their way before the chair that picks them up swings round over their lane
    need = max((head + (line.lead > 0 ? -arc + 0.8 : 1.6)) / 2.1 + 0.95, line.lead > 0 ? (sit - 0.52 * g) / line.pace(0) + 2 : 0);
  } else {
    // the first place on the way up that is clear of the house, chair and all
    sideways = true;
    for (sit = 1; sit < 40; sit += 0.5) {
      const p = at(sit);
      if ([-w - 0.2, 0, w + 0.2].every(u => [-0.6, 0, 1.2].every(d => free(p.x + U[0] * u - D[0] * d, p.z + U[1] * u - D[1] * d, 0.2)))) break;
    }
    if (sit >= 40) return null;
    const p = at(sit), d0 = -((p.x - c[0]) * D[0] + (p.z - c[1]) * D[1]), u0 = g + w + 1.5;
    slot = (row, j) => put(u0 + row * 1.95, d0 + 0.4 - (files - 1 - j) * CHAIR); // the lowest file stands beside the wall
    faces = atan2(-U[0], U[1]);
    away = atan2(U[0], -U[1]);
    need = (u0 - g + w + 0.6) / 2.1 + 0.95;
  }
  const seat = at(sit), y = seat.y - 3.65 - 0.66;
  // the chair must come by at the height of somebody who stands there
  const over = y - 0.02 - ground.height(seat.x, seat.z);
  if (abs(over) > 1.1 || need > line.every + 1.2) return { why: `chair ${over.toFixed(1)} m over the snow, every ${line.every.toFixed(1)} s, need ${need.toFixed(1)}` };
  const rows = room(slot, files, free, ground);
  if (rows < 2) return { why: `room for ${rows} rows only` };
  tail = j => slot(rows - 0.1, j);
  const last = (a, b) => slot(rows + b, a), mid = (files - 1) / 2;
  entry = [last(mid, 0.9)];
  if (!free(...entry[0])) entry = [last(mid, 0.2)];
  const across = [cos(seat.yaw), -sin(seat.yaw)], up = sign(across[0] * U[0] + across[1] * U[1]) || 1;
  const board = (j, a) => [[seat.x + across[0] * a - sin(seat.yaw) * AHEAD, seat.z + across[1] * a - cos(seat.yaw) * AHEAD]];
  return {
    chair: true, foot: false, line, name: l.name, x: slot(0, mid)[0], z: slot(0, mid)[1], files, rows, gap: 1.95, slot, tail, entry, away, face: faces, sits: -seat.yaw, at: second(line, sit), sit, need, up, board, sideways, ...lanes(slot, files, rows, faces),
  }; // prettier-ignore
}

/** The entrance in a hall: the files stand along the low rail beside the cabins, on the side the way in leads to, and there is always a way past them. */
function hall(line, h, resort, placeOf) {
  const e = h.exit;
  if (!e) return null;
  const { mid, gauge: g, w } = h, k = e.du || sign(e.u - mid), edge = k > 0 ? h.ub : h.ua, lane = g + w + 0.22, aisle = k * (edge - mid) - lane, mixed = !!line.mix;
  if (aisle < 1.3 || (e.dv && abs(e.u - mid) < lane)) return { why: `aisle of ${aisle.toFixed(1)} m` };
  const { place } = h, q = new Vector3(), v0 = min(max(e.stand[1], h.wheel), h.front - 3), long = [v0 - h.rear, h.front - v0], files = aisle >= 2.9 ? 2 : 1, gap = mixed ? 1.95 : 0.95;
  const dir = long[1] >= long[0] || mixed ? 1 : -1, first = 1.95, rows = min(floor((long[dir > 0 ? 1 : 0] - first - 1.9) / gap), mixed ? 5 : 10);
  if (rows < 2) return { why: 'too short for a queue' };
  const near = aisle < 1.7 ? 0.36 : 0.45, U = j => mid + k * (lane + near + j * FOOT), slot = (row, j) => place(U(j), v0 + dir * (first + row * gap)), tail = j => slot(rows - 0.1, j), cu = edge - k * (aisle < 1.7 ? 0.32 : 0.45), vt = v0 + dir * (first + (rows + 0.2) * gap);
  const way = (u, v) => atan2(u * h.side[0] + v * h.out[0], -(u * h.side[1] + v * h.out[1])), out = e.run + 1.6;
  const entry = [place(e.u + e.du * out, e.v + e.dv * out), ...(e.du ? [place(e.u - k * 0.6, e.v)] : [place(e.u, e.v - 0.6)])];
  if (e.du || dir < 0) entry.push(place(cu, e.du ? e.v + dir * 1.2 : e.v - 1.6));
  entry.push(place(cu, vt));
  const strand = k === placeOf(line, h) ? 0 : 1, len = line.paths[0].len, on = line.lead + v0 - h.wheel, wait = line.wait ?? 0;
  const base = {
    line, name: h.lift.name, files, rows, gap, slot, tail, entry, away: way(e.du, e.dv), face: way(0, -dir), hall: h, foot: !mixed, chair: mixed,
    x: slot(0, 0)[0], z: slot(0, 0)[1], u: U, k, v0, dir, first, aisle, lane,
    // the house hides what is behind its walls, but not what stands in its openings
    veiled(eye, x, z) {
      if (eye.y > h.ceil) return false;
      for (const o of h.walls) {
        const ex = o.x2 - o.x, ez = o.z2 - o.z, dx = x - eye.x, dz = z - eye.z, n = dx * ez - dz * ex; // prettier-ignore
        if (!n) continue;
        const t = ((o.x - eye.x) * ez - (o.z - eye.z) * ex) / n, s = ((o.x - eye.x) * dz - (o.z - eye.z) * dx) / n;
        if (t > 0 && t < 1 && s > 0 && s < 1 && !h.cuts.some(c => c.a === o.a && s * o.L > c.from - 0.4 && s * o.L < c.to + 0.4)) return true;
      }
      return false;
    },
  }; // prettier-ignore
  if (mixed) {
    // Chairs: behind the wheel, where they come round, from the side they arrive on.
    if (strand === 0) return { why: 'chairs climb on this side' };
    const sit = 0.4, yaw = resort.along(line.paths[0], sit, q), across = [cos(yaw), -sin(yaw)], [cx, cz] = place(mid + k * (lane + 0.55), h.wheel - h.on - 1), seat = [q.x - sin(yaw) * AHEAD, q.z - cos(yaw) * AHEAD], s = [slot(0, 0), [cx, cz], seat];
    const need = (hypot(s[0][0] - s[1][0], s[0][1] - s[1][1]) + hypot(s[1][0] - s[2][0], s[1][1] - s[2][1])) / 2.1 + 0.95;
    if (need > line.every - 1.2) return { why: 'chairs too close together' };
    const outer = sign(across[0] * h.out[0] + across[1] * h.out[1]); // which end of the seat lies towards the front
    return { ...base, sits: -yaw, sit, at: second(line, sit), need, up: -outer || 1, board: (j, a) => { const o = -a * outer; return [place(mid + k * (lane + 0.55 + o), h.wheel - h.on - 1 - o), [seat[0] + across[0] * a, seat[1] + across[1] * a]]; } };
  }
  const s0 = strand ? len - on - 1.6 : on - 1.6, here = (x, z) => (x - h.p[0]) * h.out[0] + (z - h.p[1]) * h.out[1];
  return {
    ...base, strand, at: line.shuttle ? (strand ? line.T : 2 * line.T + wait) + 8 : second(line, max(s0, 0)),
    gate: j => place(mid + k * (lane - 0.3), v0 + dir * (0.7 - 0.5 * j)),
    /** Where cabin `number` is now, and whether one can still get in. */
    car(number, time) {
      const a = time + line.phase[line.shuttle ? 0 : strand] - number * line.every, s = line.shuttle ? resort.shuttled(line, a, len) : resort.placeAt(line, min(max(a, 0), line.T - 1e-3), len);
      resort.along(line.paths[strand], strand ? (len - s) * (line.paths[0].soft ? line.paths[1].len / len : 1) : s, q);
      return { x: q.x, z: q.z, here: abs(here(q.x, q.z) - v0) < 5 };
    },
  }; // prettier-ignore
}

/** The houses at the feet of the lifts, from the survey. To be asked before the houses are built: that changes the list of their walls. */
export const stations = (lifts, v) => houses(v, lifts.map(l => [l.pts[0][0], l.pts[0][2]]));
/** All entrances; those without one with the reason. near: from stations(). tools: { placeAt, shuttled } of src/resort.js. */
export function entrances(resort, near, tools) {
  const free = standable(resort), list = [], none = [];
  resort.placeAt = tools.placeAt, resort.shuttled = tools.shuttled; // prettier-ignore
  // which side of a hall its climbing strand hangs on
  const side = (line, h) => { const q = new Vector3(); resort.along(line.paths[0], line.lead + 0.5, q); return sign((q.x - h.p[0]) * h.side[0] + (q.z - h.p[1]) * h.side[1] - h.mid); };
  for (const line of resort.lines) {
    const h = line.hall[0], g = h ? hall(line, h, resort, side) : line.list.startsWith('chair') && !line.mix ? chairs(line, resort, free, near) : { why: 'no hall' };
    if (!g || g.why) none.push({ name: line.name, why: g?.why ?? 'no way in' });
    else list.push(g);
  }
  return { list, none, free };
}
/** Where a hall's own sign hangs: over the opening, across the middle. */
export function hallSign(h) {
  const y0 = max(h.top - 0.02, h.rope + 0.75), y1 = max(min(h.house.roof - 0.12, y0 + 0.8), y0 + 0.4), tall = y1 - y0, n = h.lift.name.length, wide = min(max(tall * 0.62 * n + 0.8, 2.4), (h.ub - h.ua) * 0.8, tall * 9);
  let v = 0;
  for (const u of [-0.5, 0, 0.5]) v = max(v, edgeAt(h, h.mid + u * wide));
  return { u: h.mid, v: v + 0.14, y: (y0 + y1) / 2, w: wide, h: tall };
}
const GALV = [0.24, 0.25, 0.25], BODY = [0.09, 0.1, 0.11], CAP = [0.36, 0.37, 0.37];
/** One post between two files with an arm to each side, from the snow up. Shared with the halls: [half width, from, to, half depth, x, z, colour]. */
export const POST = [
  [0.055, -0.3, 0.92, 0.15, 0, 0, BODY],
  [0.075, 0.92, 1.06, 0.19, 0, 0, CAP],
];
export const ARM = [0.13, 0.76, 0.8, 0.016, 0.18, 0.05, GALV];
