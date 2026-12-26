// Who sits on the chairs of the lifts. A chair keeps its people all the way up; at the top they get off and ride away as people of flow.js.
import { share } from './flow.js';

const SEAT = 3.65, HIPS = 0.66, AHEAD = 0.15, // metres: from the rope down to the seat; from the seat down to the origin of the sitting body (tools/rider/people.mjs); that origin before the rope, so that the back stays in front of the back rest
  FAR = 900, GOODBYE = 300; // further away nobody sees who sits there; who gets off
/** The same number for the same three, evenly spread over 0..1. */
const dice = (a, b, c) => {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b) ^ Math.imul(c + 13, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
};

export class Riders {
  list = [];
  much = 1; // see flow.js
  constructor(flow) {
    this.flow = flow;
    this.pool = [];
    this.lines = new Map();
  }
  /** Before the chairs of a picture are gone through. */
  begin(hour, dt = 0) {
    this.dt = dt;
    if (Math.abs(hour - (this.hour ?? hour)) > 0.2) this.lines.clear(); // another time of day: other people
    this.hour = hour;
    this.list.length = 0;
  }
  /** The chair with this number, if anybody knows it yet. */
  #chairs(l) {
    let on = this.lines.get(l);
    if (!on) this.lines.set(l, (on = { chairs: new Map(), id: this.lines.size, door: {} }));
    return on;
  }
  taken(l, number) {
    return !!this.#chairs(l).chairs.get(number)?.length;
  }
  /** People of a queue (queue.js) sit down on it: from where they stand on to the seat in half a second. */
  take(l, number, people) {
    this.#chairs(l).chairs.set(number, people.map(({ ski, small, size, mirror, look, across, x, y, z, yaw, rest, clock }) => ({ who: { ski, small, size, mirror, look }, ski, small, size, mirror, look, across, sits: true, rest, clock, gone: [0, 0], phase: 0, hard: 0, spin: 0, from: { x, y, z, yaw, left: 1 } })));
  }
  /** A chair on its way up: line l, its number, metres along, the rope above it (q), its bearing, squared distance to the eye; way, pace: how it moves. mine: he sits on it himself. */
  sit(l, number, s, q, yaw, d2, mine, way, pace) {
    if (d2 > FAR * FAR || !this.much) return;
    const on = this.#chairs(l), roof = l.hall?.[1], top = l.paths[0].len - (roof ? l.tail : l.lead), chairs = on.chairs;
    let chair = chairs.get(number);
    if (!chair) {
      if (chairs.size > 3 * l.n + 20) for (const k of chairs.keys()) if (k < number - 2 * l.n - 5) chairs.delete(k);
      chairs.set(number, (chair = s < top - 1 && !this.waits?.(l, s, d2) ? this.#fill(l, on.id, number) : []));
    }
    if (mine) chair.length = 0;
    if (!chair.length) return;
    const c = Math.cos(yaw), n = Math.sin(yaw), far = Math.sqrt(d2);
    for (const p of chair) {
      p.x = q.x + c * p.across - n * AHEAD, p.z = q.z - n * p.across - c * AHEAD, p.y = q.y - SEAT - HIPS * p.size;
      p.vx = way.x * pace, p.vy = way.y * pace, p.vz = way.z * pace;
      p.yaw = -yaw, p.far = far;
      if (p.from) this.#settle(p, p.from);
      if (s < top) this.list.push(p);
      else if (far < GOODBYE && !roof) /* in a hall (src/resort/halls.js) they go in by the wheel: from there no run begins */ this.flow.arrive(p.who, p.x, p.y, p.z, p.yaw, Math.max(pace, 0.6), on.door);
    }
    if (s >= top) chair.length = 0;
  }
  /** What is missing between the snow he stood on and the seat goes away bit by bit. */
  #settle(p, f) {
    f.dx ??= f.x - p.x, f.dy ??= f.y - p.y, f.dz ??= f.z - p.z, f.turn ??= Math.atan2(Math.sin(f.yaw - p.yaw), Math.cos(f.yaw - p.yaw)); // prettier-ignore
    const was = f.left * f.left * (3 - 2 * f.left);
    f.left = Math.max(f.left - 1.8 * this.dt, 0);
    p.rest = Math.min(p.rest + 2.6 * this.dt, 1);
    const k = f.left * f.left * (3 - 2 * f.left), v = this.dt > 0 ? (k - was) / this.dt : 0;
    p.x += f.dx * k, p.y += f.dy * k, p.z += f.dz * k, p.yaw += f.turn * k; // prettier-ignore
    p.vx += f.dx * v, p.vy += f.dy * v, p.vz += f.dz * v, (p.spin = f.turn * v); // prettier-ignore
    if (!f.left && p.rest === 1) (p.from = null), (p.spin = 0);
  }
  /** Groups sit side by side; many chairs go up empty or half empty. A snowboard hangs crosswise and takes two seats. */
  #fill(l, id, number) {
    const { seats } = l, a = dice(id, number, 0), n = Math.min(Math.floor(a * (seats + 1.5) * share(this.hour) * this.much), seats), chair = [];
    let at = Math.floor(dice(id, number, 1) * (seats - n + 1));
    for (const end = at + n; at < end; ) {
      let k = 2;
      const first = 100 * (at + 1), who = this.flow.somebody(() => dice(id, number, first + k++)), wide = who.ski || seats < 2 ? 1 : 2;
      if (at + wide > seats) break;
      chair.push({ who, ...who, across: (at + wide / 2 - seats / 2) * 0.5, sits: true, rest: 1, gone: [0, 0], phase: 0, hard: 0, spin: 0 });
      at += wide;
    }
    return chair;
  }
}
