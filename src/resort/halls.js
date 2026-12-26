// Real halls in the stations of gondolas and cable cars, all by one method: from the outline and roof of the surveyed house and the direction of the rope. The house
// keeps its shape; only the wall the cabins come through gets an opening. This part is numbers alone (tests/halls.test.js), hallwork.js draws them.
// Axes of a hall: v out along the rope, u across it, both in metres from the wheel's place on the map; heights are the world's own.
import { KINDS } from './cabin.js';
import { ownStation } from './summit.js';

const CABINS = ['gondola', 'cable_car', 'mixed_lift'],
  WALL = 0.3, // wall and lining together
  AIR = 0.35, // between a cabin and whatever stands beside it
  RISE = 0.22; // how steep the way out may be
export const isBig = l => l.kind === 'gondola' && parseInt(l.seats) >= 20;
/** What hangs on this lift: half its width, how far its corners reach, how deep it hangs, and the height of its floor under the rope. */
export function carrier(l) {
  const K = KINDS[isBig(l) ? 'big' : 'cabin'],
    chairs = l.kind === 'mixed_lift';
  return {
    w: chairs ? 1.55 : K.w,
    reach: chairs ? 1.96 : Math.hypot(K.w, K.l) - K.r * 0.4,
    deep: chairs ? 4.32 : -K.rings[0][0],
    floor: K.floor,
  };
}
/** Outlines of the surveyed houses near these places: { id, y, roof, walls: [{ a, x, z, x2, z2, L }] }. a: where the wall begins in the list of corners. */
export function houses(v, places, far = 70) {
  const found = new Map(),
    wall = a => v[a + 8] === 0 && v[a + 7] < 0 && v[a + 6] === 0,
    ids = new Set();
  for (let a = 0; a < v.length; a += 10)
    if (wall(a) && places.some(([x, z]) => Math.abs(v[a] - x) < far && Math.abs(v[a + 2] - z) < far)) ids.add(v[a + 9]);
  for (let a = 0; a < v.length; a += 10) {
    const id = v[a + 9];
    if (!ids.has(id) || !wall(a)) continue;
    const y = v[a + 1] - v[a + 7];
    if (!found.has(id)) found.set(id, { id, y, roof: y + v[a + 27], walls: [] });
    const h = found.get(id);
    h.roof = Math.min(h.roof, v[a + 21]);
    h.top = Math.max(h.top ?? -1e9, v[a + 21]); // its highest wall: a house may have parts of several heights
    h.walls.push({ a, x: v[a], z: v[a + 2], x2: v[a + 10], z2: v[a + 12], L: v[a + 16] });
  }
  return [...found.values()];
}
/** Where a line at this v crosses the outline: the stretches inside, [from, to]. */
function inner(walls, v) {
  const c = [];
  for (const w of walls) if (w.v > v !== w.v2 > v) c.push(w.u + ((w.u2 - w.u) * (v - w.v)) / (w.v2 - w.v));
  c.sort((a, b) => a - b);
  return Array.from({ length: c.length >> 1 }, (_, i) => [c[i * 2], c[i * 2 + 1]]);
}
/** The first wall in the way when one goes out along the rope from (u, v): { v, wall, t }, t metres along that wall. */
function ahead(walls, u, v) {
  let best = null;
  for (const w of walls) {
    if (w.u > u === w.u2 > u) continue;
    const f = (u - w.u) / (w.u2 - w.u),
      at = w.v + (w.v2 - w.v) * f;
    if (at > v && at < (best?.v ?? 1e9)) best = { v: at, wall: w, t: f * w.L };
  }
  return best;
}
/** From a hall's axes to the world. By itself out here, so that it keeps nothing alive but these four. */
const placer = (x, z, side, out) => (u, v) => [x + side[0] * u + out[0] * v, z + side[1] * u + out[1] * v];
/** One hall for this end of the lift, or { why } when the house cannot hold one. */
function fit(l, end, house, ground, gauge, shared, others) {
  const p = end ? l.pts.at(-1) : l.pts[0],
    q = end ? l.pts.at(-2) : l.pts[1],
    n = Math.hypot(q[0] - p[0], q[2] - p[2]),
    out = [(q[0] - p[0]) / n, (q[2] - p[2]) / n],
    side = [-out[1], out[0]],
    { w, reach, deep, floor } = carrier(l),
    walls = house.walls.map(o => {
      const f = (x, z) => [(x - p[0]) * side[0] + (z - p[2]) * side[1], (x - p[0]) * out[0] + (z - p[2]) * out[1]],
        [u, v] = f(o.x, o.z),
        [u2, v2] = f(o.x2, o.z2);
      return { ...o, u, v, u2, v2 };
    }),
    least = 2 * (w + 0.25) + 2 * (w + AIR) + 2 * WALL, // two cabins side by side
    start = shared ? 4 : 0;
  // As wide as the house leaves it, from the wheel out to the front.
  let v = start,
    room = null;
  for (const at of [start, start - gauge, start - gauge - 2]) {
    room = inner(walls, at + 0.01).find(([a, b]) => a < 0.5 && b > -0.5);
    if (room) {
      v = at;
      break;
    }
  }
  if (!room) return { why: 'the house stands beside the wheel' };
  let [a, b] = room;
  const seat = v,
    lanes = (a, b) => {
      const g = Math.min(gauge, (b - a) / 2 - WALL - w - AIR),
        half = g + w + AIR + WALL;
      return [g, half, Math.min(Math.max(0, a + half), b - half)];
    };
  let front = v;
  for (let i = 1; i < 90; i++) {
    const m = lanes(a, b)[2],
      next = inner(walls, seat + i * 0.5).find(([c, d]) => c < m && d > m);
    if (!next) break;
    const [c, d] = [Math.max(a, next[0]), Math.min(b, next[1])],
      [g, , mid] = lanes(c, d);
    // A front that runs to a point or steps back beside the ropes is the front: the ropes do not go round corners.
    if (d - c < least || Math.abs(mid) > 3.2 || (i > 14 && g < lanes(a, b)[0] - 0.01)) break;
    [a, b] = [c, d];
    front = seat + i * 0.5;
  }
  if (b - a < least) return { why: `too narrow: ${(b - a).toFixed(1)} m, two cabins need ${least.toFixed(1)}` };
  // The wheel moves sideways only as far as the walls ask; ropes that do not fit come nearer to each other.
  const [g, half, mid] = lanes(a, b);
  const blocked = (u, v) => {
    const [x, z] = [p[0] + side[0] * u + out[0] * v, p[2] + side[1] * u + out[1] * v];
    return others.some(o => within(o.walls, x, z));
  };
  let back = seat;
  for (let i = 1; i < 60; i++) {
    const y = seat - i * 0.25,
      next = inner(walls, y).find(([c, d]) => c <= mid - half + 0.02 && d >= mid + half - 0.02);
    // some outlines of the survey lie one in the other: the hall ends before the next one
    if (!next || [-1, -0.5, 0, 0.5, 1].some(k => blocked(mid + k * half, y)) || (shared && seat - i * 0.25 < start)) break;
    back = seat - i * 0.25;
  }
  const turn = l.kind === 'cable_car' ? 3 : g + reach + AIR + WALL,
    // a wheel that stands before its house moves in, one too close to the back wall moves out
    wheel = Math.max(back + turn, Math.min(0, front - 5)),
    on = l.kind === 'cable_car' ? 0 : Math.min(4, wheel - back - turn);
  if (front - wheel < 3) return { why: `too short: ${(front - back).toFixed(1)} m` };
  // The room itself: the cabins' way and up to four metres for people on either side.
  const rear = wheel - turn - on;
  let ua = Math.max(a, mid - half - 4),
    ub = Math.min(b, mid + half + 4);
  for (let y = rear + 0.1; y < wheel; y += 0.5) {
    const s = inner(walls, y).find(([c, d]) => c < mid && d > mid);
    if (s) [ua, ub] = [Math.max(ua, s[0]), Math.min(ub, s[1])];
  }
  [ua, ub] = [ua + WALL, ub - WALL];
  // A corner of the outline that juts in beside the room has a post as thick as a hand is long: it stood in the wall of La Meije I as a bright slit.
  for (const { u, v } of walls)
    if (v > rear - 0.3 && v < front - 0.3) {
      if (u > ub && u < ub + 0.5) ub = Math.max(u - 0.5, mid + half - WALL);
      if (u < ua && u > ua - 0.5) ua = Math.min(u + 0.5, mid - half + WALL);
    }
  const place = placer(p[0], p[2], side, out);
  // Heights. A measured rope stays where it is; a guessed one hangs as low as the snow under the floor allows.
  let snow = -1e9;
  for (let i = 0; i <= 8; i++)
    for (let y = rear; y < front; y += 1) snow = Math.max(snow, ground.height(...place(ua + ((ub - ua) * i) / 8, y)));
  // and high enough to pass over the houses before the front, where the roof of the station leaves room for that
  let over = 0;
  for (const o of others) {
    const need = o.top + deep + 0.6;
    if (need > house.roof - 1) continue;
    for (let y = front + 1; y < front + 50 && over < need; y += 1.5)
      for (const k of [-1, 0, 1]) if (within(o.walls, ...place(mid + k * (g + w), y))) over = Math.max(over, need);
  }
  const rope = l.heads
      ? (end ? l.heads.at(-1) : l.heads[0])[1]
      : Math.min(Math.max(snow + 0.12 + deep + 0.1, over), house.roof - 0.4),
    ground0 = rope - deep - 0.1;
  if (house.roof - rope < 0.2) return { why: `too low: the roof lies ${(house.roof - rope).toFixed(1)} m over the rope` };
  const hall = {
    lift: l, end, house, p: [p[0], p[2]], out, side, place, w, deep, reach, big: isBig(l), gauge: g, mid, wheel, on, rear, ua, ub, rope, floor: ground0, step: rope + floor, snow,
    // what stands on the roof reaches 0.35 m down into it: the ceiling stays below that, unless the rope needs the room
    ceil: Math.min(Math.max(house.roof - 0.42, Math.min(house.roof - 0.16, rope + 0.6)), rope + 2.4),
  }; // prettier-ignore
  // the front edge, wall by wall; the room ends beside it where the house steps back or runs on past the opening
  const N = 48;
  for (let pass = 0; pass < 2; pass++) {
    hall.edge = Array.from({ length: N + 1 }, (_, i) => {
      const u = hall.ua + ((hall.ub - hall.ua) * i) / N,
        hit = ahead(walls, u, wheel);
      return hit && { u, v: hit.v, a: hit.wall.a, t: hit.t };
    });
    if (hall.edge.includes(null)) return { why: 'no front' };
    const lanes = hall.edge.filter(e => Math.abs(e.u - mid) < half),
      most = Math.max(...lanes.map(e => e.v)) + 0.6,
      good = hall.edge.filter(e => e.v < most);
    if (good.length === N + 1) break;
    hall.ua = Math.min(good[0].u, mid - half + WALL);
    hall.ub = Math.max(good.at(-1).u, mid + half - WALL);
  }
  hall.front = Math.min(...hall.edge.map(e => e.v));
  hall.far = Math.max(...hall.edge.map(e => e.v));
  hall.gate = Math.max(...hall.edge.filter(e => Math.abs(e.u - mid) < half).map(e => e.v)) + (hall.big ? 2.1 : 1.5);
  const cuts = new Map();
  for (const e of hall.edge) {
    const c = cuts.get(e.a) ?? [1e9, -1e9];
    cuts.set(e.a, [Math.min(c[0], e.t), Math.max(c[1], e.t)]);
  }
  hall.top = Math.min(hall.ceil, rope + 1.1); // the opening
  hall.cuts = [...cuts].map(([a, [from, to]]) => ({ a, from, to, lo: hall.floor, hi: hall.top })); // the stretches of wall that open
  hall.walls = walls;
  return hall;
}
/** The way out for people: through a door to the side, or out beside the cabins, on a ramp to the snow. */
function wayOut(h, near, halls, ground) {
  const { mid, gauge: g, w, ua, ub, wheel, rear, front, floor, place, walls } = h,
    lane = g + w + 0.2,
    list = [],
    taken = (x, z) => near.some(o => within(o.walls, x, z)) || halls.some(o => o !== h && inHall(o, x, z)),
    // the ramp from (u, v) towards (du, dv): inside metres of it lie in the house
    ramp = (u, v, du, dv, inside, cost, stand) => {
      for (let m = 1; m < 24; m++) {
        const run = inside + m,
          high = ground.height(...place(u + du * run, v + dv * run)),
          drop = floor - high;
        if (Math.abs(drop) > RISE * run) continue;
        for (let t = 0; t < run + 5; t += 1)
          for (const k of [-1.3, 0, 1.3]) {
            const q = place(u + du * t + dv * k, v + dv * t - du * k);
            if (t < inside - 0.2 ? halls.some(o => o !== h && inHall(o, ...q)) : t > inside + 0.3 && taken(...q)) return;
            if (t > inside + 0.3 && t < run && ground.height(...q) > floor - (drop * t) / run + 0.9) return; // so much is dug away
          }
        list.push({ u, v, du, dv, inside, run, drop, half: 1.2, cost: cost + inside * 0.6 + m, stand });
        return;
      }
    };
  for (const k of [1, -1]) {
    const edge = k > 0 ? ub : ua,
      aisle = k * edge - k * mid - lane;
    for (let v = rear + 1.6; v < front - 1.6; v += 0.8) {
      // straight through the house to its outer wall
      const cross = [v - 1.2, v, v + 1.2].map(y => inner(walls, y).find(([a, b]) => a < mid && b > mid)?.[k > 0 ? 1 : 0]);
      if (cross.includes(undefined) || Math.max(...cross) - Math.min(...cross) > 0.8) continue;
      const long = k * cross[1] - k * edge;
      if (aisle < 1 && long < 1.8) continue;
      ramp(edge, v, k, 0, long, 1 + Math.abs(v - wheel) * 0.15, [edge + k * (aisle < 1 ? 0.9 : -aisle / 2), v]);
    }
    if (aisle >= 1.3) {
      const u = edge - k * Math.min(aisle / 2, 1.2);
      ramp(u, front, 0, 1, h.far - front, 0, [u, Math.min(wheel + 3, front - 2)]);
    }
  }
  if (g - w - 0.2 >= 0.75) ramp(mid, front, 0, 1, h.far - front, 6, [mid, Math.min(wheel + g + 2, front - 2)]);
  list.sort((a, b) => a.cost - b.cost);
  const best = list[0];
  if (!best) return null;
  best.half = best.dv ? Math.min(1.2, best.u === mid ? g - w - 0.1 : 1.2) : 1.2;
  if (best.du) {
    // its door in the outer wall
    const low = floor - (best.drop * best.inside) / best.run;
    for (const wall of walls) {
      const f = (best.v - wall.v) / (wall.v2 - wall.v),
        u = wall.u + (wall.u2 - wall.u) * f;
      if (f < 0 || f > 1 || Math.abs(u - best.u - best.du * best.inside) > 0.05) continue;
      best.door = {
        a: wall.a,
        from: f * wall.L - 1.2,
        to: f * wall.L + 1.2,
        lo: low,
        hi: Math.min(low + 2.5, h.house.roof - 0.4),
      };
      h.cuts.push(best.door);
      break;
    }
  }
  return best;
}
/** Where one stands on a hall's floor or its way out: its height there, or null. slope, if given, takes the fall: [x, z]. */
export function floorAt(h, x, z, slope) {
  const dx = x - h.p[0],
    dz = z - h.p[1],
    u = dx * h.side[0] + dz * h.side[1],
    v = dx * h.out[0] + dz * h.out[1];
  if (slope) slope[0] = slope[1] = 0;
  if (u > h.ua - 0.05 && u < h.ub + 0.05 && v > h.rear && v < h.far && (v < h.front || v < edgeAt(h, u))) return h.floor;
  const e = h.exit;
  if (!e) return null;
  const t = (u - e.u) * e.du + (v - e.v) * e.dv,
    c = (u - e.u) * e.dv - (v - e.v) * e.du;
  if (t < -0.3 || t > e.run || Math.abs(c) > e.half) return null;
  const k = t > 0 ? e.drop / e.run : 0;
  if (slope) {
    slope[0] = -k * (e.du * h.side[0] + e.dv * h.out[0]);
    slope[1] = -k * (e.du * h.side[1] + e.dv * h.out[1]);
  }
  return h.floor - k * Math.max(t, 0);
}
export function edgeAt(h, u) {
  const f = Math.min(Math.max((u - h.ua) / (h.ub - h.ua), 0), 0.9999) * (h.edge.length - 1),
    i = Math.floor(f);
  return h.edge[i].v + (h.edge[i + 1].v - h.edge[i].v) * (f - i);
}
export const inHall = (h, x, z) => {
  const dx = x - h.p[0],
    dz = z - h.p[1],
    u = dx * h.side[0] + dz * h.side[1],
    v = dx * h.out[0] + dz * h.out[1];
  return u > h.ua - 0.4 && u < h.ub + 0.4 && v > h.rear - 0.4 && v < h.far;
};
export const gaugeOf = l =>
  l.half ?? (isBig(l) ? 5.5 : l.kind === 'cable_car' ? 4 : ['gondola', 'mixed_lift'].includes(l.kind) ? 3 : l.mast > 7 ? 2.5 : 1);
/** All halls, and the ends without one with the reason. */
export function plan(lifts, v, ground, gone = []) {
  const ends = lifts
      .filter(l => CABINS.includes(l.kind) && l.mast > 7)
      .flatMap(l => [0, 1].map(end => ({ l, end, p: end ? l.pts.at(-1) : l.pts[0], q: end ? l.pts.at(-2) : l.pts[1] })))
      .filter(e => !ownStation(e.p)),
    out = new Set(gone.map(Math.fround)),
    near = houses(
      v,
      ends.map(e => [e.p[0], e.p[2]]),
    ).filter(h => !out.has(h.id)),
    halls = [],
    none = [];
  for (const { l, end, p, q } of ends) {
    const n = Math.hypot(q[0] - p[0], q[2] - p[2]),
      g = gaugeOf(l),
      shared = ends.some(o => o.l !== l && Math.hypot(o.p[0] - p[0], o.p[2] - p[2]) < 20),
      holds = back => near.find(h => within(h.walls, p[0] - ((q[0] - p[0]) / n) * back, p[2] - ((q[2] - p[2]) / n) * back)),
      house = holds(0) ?? holds(g + 1.5);
    if (!house) {
      none.push({ lift: l.name, end, why: 'stands free' });
      continue;
    }
    const hall = fit(
      l,
      end,
      house,
      ground,
      g,
      shared,
      near.filter(o => o !== house),
    );
    if (hall.why) none.push({ lift: l.name, end, why: hall.why });
    else halls.push(Object.assign(hall, { near }));
  }
  for (const h of halls) h.exit = wayOut(h, near, halls, ground);
  for (const h of halls) {
    h.around = near.filter(o => o !== h.house && o.walls.some(w => Math.hypot(w.x - h.p[0], w.z - h.p[1]) < 60));
    delete h.near;
    // A low house right under the ropes (at Venosc the survey has a shed before the front): the cabins go through it, in by one wall and out by the other.
    const lane = h.gauge + h.w + AIR,
      uv = (x, z) => [(x - h.p[0]) * h.side[0] + (z - h.p[1]) * h.side[1], (x - h.p[0]) * h.out[0] + (z - h.p[1]) * h.out[1]];
    h.passes = h.around.flatMap(o =>
      o.walls.flatMap(w => {
        const [u, v] = uv(w.x, w.z),
          [u2, v2] = uv(w.x2, w.z2),
          t = [h.mid - lane, h.mid + lane].map(m => Math.min(Math.max((m - u) / (u2 - u), 0), 1) * w.L).sort((a, b) => a - b);
        if (
          Math.abs(u2 - u) < 0.5 ||
          t[1] - t[0] < 0.1 ||
          Math.min(v, v2) < h.front - 1 ||
          Math.max(v, v2) > h.front + 30 ||
          o.roof > h.rope + 2
        )
          return [];
        return [{ a: w.a, from: t[0], to: t[1], lo: o.y - 3, hi: o.roof - 0.2 }];
      }),
    );
    const map = new Map(); // the snow under the way out, kept from before it was dug
    h.high = (u, v) => {
      const k = Math.round(u * 4) + ',' + Math.round(v * 4);
      if (!map.has(k)) map.set(k, ground.height(...h.place(u, v)));
      return map.get(k);
    };
  }
  return { halls, none };
}
export function within(walls, x, z) {
  let c = false;
  for (const w of walls) if (w.z > z !== w.z2 > z && x < w.x + ((w.x2 - w.x) * (z - w.z)) / (w.z2 - w.z)) c = !c;
  return c;
}
export { RISE, WALL };

/** Moves the ends of the lifts into their halls (src/resort/rope.js reads `into`). */
export function moveIn(halls) {
  for (const h of halls) {
    const { lift: l, end } = h,
      i = end ? l.pts.length - 1 : 0,
      [x, z] = h.place(h.mid, h.wheel);
    l.pts[i] = [x, l.pts[i][1], z];
    if (l.heads) l.heads[i] = [x, h.rope, z];
    // Level from the wheel until the cabin has left the floor behind it; from there on it hangs on the rope.
    const [gx, gz] = h.place(h.mid, h.gate),
      k = end ? -1 : 1;
    (l.into ??= [null, null])[end] = { gauge: h.gauge, rope: h.rope, gate: [gx, h.rope, gz], s: [h.side[0] * k, h.side[1] * k] };
  }
}
/** Digs the snow out of the halls and from under the cabins' first metres: the ground is drawn everywhere, also indoors. Before the ground is packed. */
export function digOut(halls, ground) {
  const { data, w, step, west, north } = ground;
  for (const h of halls) {
    const R = Math.hypot(h.ub - h.ua, h.far - h.rear) / 2 + 40,
      [cx, cz] = h.place((h.ua + h.ub) / 2, (h.rear + h.far) / 2),
      lane = h.gauge + h.w + 1.2;
    for (let j = Math.floor((cz - R - north) / step); j <= (cz + R - north) / step; j++)
      for (let i = Math.floor((cx - R - west) / step); i <= (cx + R - west) / step; i++) {
        const x = west + (i + 0.5) * step,
          z = north + (j + 0.5) * step,
          dx = x - h.p[0],
          dz = z - h.p[1],
          u = dx * h.side[0] + dz * h.side[1],
          v = dx * h.out[0] + dz * h.out[1],
          o = j * w + i;
        let most = 1e9;
        if (u > h.ua - 2.2 && u < h.ub + 2.2 && v > h.rear - 2.2 && v < edgeAt(h, u) + 1.2) most = h.floor - 0.3;
        // the cabins' first thirty metres on the rope: a shallow cut in the snow where it lies too high
        const q = h.lift.pts[h.end ? h.lift.pts.length - 2 : 1],
          over = h.lift.heads ? h.lift.heads[h.end ? h.lift.pts.length - 2 : 1][1] : q[1] + (h.big ? 34 : h.lift.mast),
          way = Math.hypot(q[0] - h.p[0], q[2] - h.p[1]);
        if (
          Math.abs(u - h.mid) < lane + 1 &&
          v >= h.front &&
          v < h.front + 34 &&
          !(h.exit?.dv && Math.abs(u - h.exit.u) < 2.4 && v < h.exit.v + h.exit.run + 3)
        ) {
          const low = h.floor - 0.6 + ((over - h.rope) * Math.max(v - h.gate, 0)) / way - Math.max(v - h.gate, 0) * 0.02;
          if (data[o] - low < 2) most = Math.min(most, low);
        }
        const e = h.exit,
          t = e && (u - e.u) * e.du + (v - e.v) * e.dv;
        if (e && t > 0 && t < e.run - 0.5 && Math.abs((u - e.u) * e.dv - (v - e.v) * e.du) < e.half + 1.2)
          most = Math.min(most, h.floor - (e.drop * t) / e.run - 0.25);
        if (data[o] > most) data[o] = most;
      }
  }
}
