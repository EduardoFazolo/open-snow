import { belt, mountain } from './mountain.js';
import { Vector3 } from 'three';
import { under } from './surface/surface.js';
import { GameAudio } from './sound/engine.js';
import { GEAR, voices } from './sound/ground.js';
// Listens to the game for the sound engine: physics, the snow under the board, the wind, the real
// slopes that throw sound back, and what stands nearby. One reused state object.
const { min, max, abs, hypot, floor, sin, cos, sqrt } = Math,
  sat = x => min(1, max(0, x)),
  hash = (i, j) => {
    const n = sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - floor(n);
  };
const bumps = (x, z) => {
  const i = floor(x),
    j = floor(z),
    u = x - i,
    v = z - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return (
    ((hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b) * 2 - 1
  );
};
const NONE = [];
export class Sound {
  audio = new GameAudio();
  s = { events: [], sources: [], others: [], cars: [], village: 0, lift: 0, open: 0.4, slopes: [] };
  t = 1;
  slow = 1;
  heard = {};
  touching = []; // one row for each thing he stands on, used again and again
  charge = 0;
  places = [];
  trunks = [];
  clack = 2;
  constructor({ play, ground, resort, day }) {
    Object.assign(this, { play, ground, resort, day });
    const r = play.rider,
      land = r.onLand,
      crash = r.onCrash;
    r.onLand = e => {
      land?.(e);
      this.s.events.push({ type: 'land', impact: e.impact, air: e.air, g: e.g, cost: e.cost, saved: e.saved, off: e.off });
    };
    const pop = r.onPop;
    r.onPop = power => {
      pop?.(power);
      this.s.events.push({ type: 'pop', power });
    };
    r.onCrash = v => {
      crash?.(v);
      this.s.events.push({ type: 'crash', speed: v });
    };
    // Building all of it takes a sixth of a second. Do that while the title drifts by, not when the ride begins.
    const early = globalThis.requestIdleCallback ?? (f => setTimeout(f, 300));
    if (!new URLSearchParams(globalThis.location?.search).has('test'))
      setTimeout(
        () => early(() => void this.audio.start().then(() => (this.go ? this.audio.start() : this.audio.ctx?.suspend?.()))),
        900,
      );
    addEventListener('open-snow-start', () => {
      this.go = true;
      void this.audio.start();
    });
    globalThis.document?.addEventListener?.('visibilitychange', () => this.audio.leave(document.hidden));
    this.ends = resort.data.lifts.flatMap(l => [l.pts[0], l.pts.at(-1)]);
  }
  /** Some part of the rider met some part of the mountain. */
  contact(e) {
    const o = this.play.cam.position;
    this.s.events.push({
      type: 'hit',
      part: e.part,
      material: e.material,
      force: e.force,
      speed: e.speed,
      x: e.point.x - o.x,
      y: e.point.y - o.y,
      z: e.point.z - o.z,
    });
  }
  /** A marker pole flicked aside: a small dull knock against the leg. */
  pole(e, k) {
    const o = this.play.cam.position;
    this.s.events.push({ type: 'pole', force: k, x: e.x - o.x, y: e.y - o.y, z: e.z - o.z });
  }
  before() {
    this.charge = this.play.rider.charge;
  }
  /** A few times a second: what is around. */
  #around(o, p) {
    const { s, resort, ground, play } = this,
      b = resort.boxes;
    let v = 1e9,
      l = 1e9;
    for (let i = 0; i < b.length; i += 6) v = min(v, (b[i] - p.x) ** 2 + (b[i + 1] - p.z) ** 2);
    s.village = p.y < belt(1900) ? max(0, 1 - max(sqrt(v) - 12, 0) / 190) : max(0, 1 - sqrt(v) / 45) * 0.35;
    const add = (kind, x, y, z, reach) => {
      const d = hypot(x - o.x, y - o.y, z - o.z);
      if (d < reach) this.places.push({ kind, wx: x, wy: y, wz: z, d, level: 1 - d / reach });
    };
    this.places.length = 0;
    for (const e of this.ends) {
      l = min(l, (e[0] - p.x) ** 2 + (e[2] - p.z) ** 2);
      if (abs(e[0] - o.x) < 90 && abs(e[2] - o.z) < 90) add('station', e[0], e[1] + 3, e[2], 85);
    }
    if (mountain.village?.bell) add('bell', ...mountain.village.bell, 1700);
    this.places.sort((a, c) => a.d - c.d);
    s.sources = this.places;
    s.lift = max(0, 1 - sqrt(l) / 70);
    this.masts = resort.masts.filter(m => hypot(m.p[0] - o.x, m.p[2] - o.z) < 75);
    this.trunks.length = 0;
    if (r2(play) > 25)
      resort.forest.around(p.x, p.z, 16, (k, T) => {
        this.trunks.push([T[k * 4], T[k * 4 + 1], T[k * 4 + 2], 0]);
      });
  }
  /** Every second or so: how open the ground is, and which hillsides send sound back. */
  #horizon(o) {
    const g = this.ground,
      y = g.height(o.x, o.z);
    let ring = 0;
    for (let i = 0; i < 8; i++) ring += g.height(o.x + cos(i * 0.785) * 70, o.z + sin(i * 0.785) * 70) / 8;
    this.s.open = sat(0.42 + (y - ring) / 16);
    const found = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 6.2832,
        x = cos(a),
        z = sin(a);
      for (let t = 110, last = -1e9; t < 950; t *= 1.13) {
        const h = g.height(o.x + x * t, o.z + z * t);
        if (h > o.y + 6 + t * 0.03) {
          found.push({ d: t, x: x * 10, y: 2, z: z * 10, face: sat(((h - last) / (t * 0.13)) * 0.9) });
          break;
        }
        last = h;
      }
    }
    found.sort((a, b) => a.d - b.d);
    this.s.slopes = found.filter((e, i) => found.findIndex(f => abs(f.d - e.d) < 35) === i).slice(0, 4);
  }
  /** The nearest people who glide by, nearest first. */
  #others(o) {
    const { others } = this.s;
    others.length = 0;
    for (const q of this.resort.people?.flow.close ?? []) {
      const x = q.x - o.x, y = q.y - o.y, z = q.z - o.z, d = hypot(x, y, z);
      if (q.v > 0.8 && d < 45) others.push({ id: q.look, x, y, z, d, v: q.v, hard: q.hard, away: (x * q.vx + y * q.vy + z * q.vz) / max(d, 1) });
    }
    if (others.length > 1) others.sort((a, b) => a.d - b.d);
    if (others.length > 6) others.length = 6;
    const { cars } = this.s;
    cars.length = 0;
    for (const q of this.resort.people?.cars?.list ?? []) {
      const x = q.x - o.x, y = q.y + 0.4 - o.y, z = q.z - o.z, d = hypot(x, y, z);
      if (d < 120) cars.push({ id: q.look, x, y, z, d, v: q.v, away: (x * q.vx + y * q.vy + z * q.vz) / max(d, 1) });
    }
    if (cars.length > 1) cars.sort((a, b) => a.d - b.d);
    if (cars.length > 4) cars.length = 4;
    const night = this.resort.people?.night;
    let near = null;
    if (night?.shown)
      for (const [id, m] of night.work.list.entries()) {
        const d = m.alive ? hypot(m.x - o.x, m.y - o.y, m.z - o.z) : 1e9;
        if (d < (near?.d ?? 900)) near = { id, d, x: m.x - o.x, y: m.y + 1.4 - o.y, z: m.z - o.z };
      }
    this.s.groomer = near;
  }
  /** What touches the ground (`contacts` in src/crafts/), where the ears have it: two skis 25 degrees left and right however far off the eye is, or nobody would hear two. Then the poles, and what strikes him from below. */
  #touches(r, o, rx, rz, on) {
    const { s, touching } = this, parts = on ? (r.craft.contacts?.(r) ?? NONE) : NONE;
    s.contacts = on ? touching : NONE;
    // Skating: the ski he pushes off from is on its edge for that moment and swells; between two pushes it runs along nearly silent.
    const stroke = r.stroke?.kind === 'skate' ? r.stroke.much : 0, shove = stroke * sin(Math.PI * (r.stroke?.phase ?? 0)) ** 2;
    for (let i = 0; i < parts.length; i++) {
      const c = parts[i], q = (touching[i] ??= { shape: '', edge: 0, press: 0, slip: 0, up: 0, x: 0, y: 0, z: 0, was: 0 }), at = c.at ?? r.pos;
      q.shape = c.shape;
      q.edge = c.edge ?? r.edge;
      q.slip = c.slip ?? r.slip;
      q.press = c.drawn ? r.load : c.press;
      if (stroke && q.press) {
        q.edge = max(abs(q.edge), 0.6 * shove);
        q.press *= 1 + 0.9 * shove;
        q.slip *= 1 - 0.75 * stroke + 0.6 * shove;
      }
      const up = c.up ?? 0, side = c.at ? (at.x - r.pos.x) * rx + (at.z - r.pos.z) * rz : 0, far = 0.47 * hypot(at.x - o.x, at.y - o.y, at.z - o.z), wide = max(-far, min(far, 6 * far * side)) - side, lies = c.at ? 0 : 0.45 * r.edge;
      q.x = at.x - o.x + rx * wide + cos(r.heading) * lies;
      q.y = at.y - o.y;
      q.z = at.z - o.z + rz * wide + sin(r.heading) * lies;
      q.up = up;
      if (!r.grounded) q.was = 0;
      else if (up > q.was) q.was = up;
      else if (up < 0.004 && q.was > 0.03) s.events.push({ type: 'set', force: sat(9 * q.was), x: q.x, y: q.y, z: q.z }), (q.was = 0); // one ski is put down again, the harder the higher it was
    }
    if (!on) return;
    touching.length = parts.length;
    for (const p of r.poles ?? NONE) {
      if (p.plant > (p.heard ?? 0) + 0.3) s.events.push({ type: 'plant', force: r.stroke?.kind === 'pole' ? 1 : r.stroke?.kind === 'skate' ? 0.8 : 0.35, x: p.at.x - o.x, y: p.at.y - o.y, z: p.at.z - o.z });
      p.heard = p.plant;
    }
    if (r.struck > 0.04 && r.grounded) s.events.push({ type: 'struck', force: r.struck });
  }
  /** What the air is to somebody who flies: for src/sound/wings.js. */
  #wing(dt) {
    const { wing } = this.play, f = wing.flight, chute = f.chute ? f.open : 0, w = (this.w ??= {});
    return Object.assign(w, { speed: f.speed, load: f.chute ? 1 : f.load, attack: f.attack, strain: f.strain, open: wing.open * (1 - chute), chute, skim: wing.skim, beside: wing.beside, walls: wing.walls, bank: f.bank, beat: f.chute ? 5 : 8 + 0.16 * f.speed + 4 * f.strain });
  }
  #aired(e, o) {
    const what = e.type === 'land' && e.chute ? 'down' : e.type === 'crash' ? null : e.type === 'wear' && this.loudGear ? 'change' : e.type, { s, play } = this;
    if (e.type === 'land') s.events.push({ type: 'land', impact: 2 + e.into, air: 1, groomed: s.groomed });
    if (!what || e.type === 'land' && !e.chute) return;
    const out = { type: 'wing', what, force: e.type === 'pass' ? min(1, max(0, 1 - e.near / 5)) * min(1, e.speed / 45) : e.type === 'graze' ? min(1, 0.3 + e.into / 5) : e.type === 'bough' ? min(1, e.deep) : 1 };
    if (e.point) Object.assign(out, { x: e.point.x - o.x, y: e.point.y - o.y, z: e.point.z - o.z });
    else if (e.type === 'pass') Object.assign(out, { x: Math.sign(e.side) * cos(play.wing.flight.heading) * (1 + e.near), y: 0, z: Math.sign(e.side) * sin(play.wing.flight.heading) * (1 + e.near) });
    s.events.push(out);
  }
  update(dt) {
    const { s, play, resort } = this,
      r = play.rider,
      w = play.walking,
      ride = play.ride,
      c = play.cam,
      o = c.position,
      p = w ? play.walker.pos : r.pos,
      speed = ride ? 0 : r.vel.length();
    if ((this.t += dt) > 0.22) {
      this.t = 0;
      this.#around(o, p);
    }
    if ((this.slow += dt) > 1.1) {
      this.slow = 0;
      this.#horizon(o);
    }
    const off = w || play.suited; // no board under him
    const gear = play.gear, had = this.gear ?? gear;
    this.loudGear = gear !== had && (gear in GEAR || had in GEAR); // skis click shut, a board is strapped on
    if (this.loudGear) for (const g of [had, gear]) if (g in GEAR) s.events.push({ type: 'gear', gear: g, on: g === gear });
    if (this.wasOff !== undefined && this.wasOff !== off && !this.loudGear) s.events.push({ type: 'strap', on: !off });
    this.wasOff = off;
    this.gear = gear;
    const on = under(this.ground, p.x, p.z), { ice, wet } = on,
      snow = on.firm,
      hour = this.day.hour,
      cold = sat((p.y - belt(1300)) / 1900);
    Object.assign(s, {
      speed,
      edge: r.edge,
      skid: r.skid,
      brake: Math.max(r.input.brake, Math.abs(Math.sin(r.drift || 0))), // a board slid by hand is heard as much as it lies across
      groomed: snow,
      grounds: voices(on.shares, this.heard), // what lies under him, by voices (src/sound/ground.js)
      grain: on.grain,
      grit: on.rough,
      stiff: on.hard,
      rattle: r.rattle, // how the ground shakes him: heard at the same beat
      wash: r.wash,
      load: r.g, // all that presses: the ground from below and the turn from the side
      strain: r.strain,
      stumble: r.stumble,
      flow: r.flow,
      low: r.low,
      ahead: r.landing && !r.grounded ? r.landing.time : 9,
      fear: ride || w || play.falling ? 0 : r.danger, // what is coming, over the next edge or at the end of this flight
      above: r.grounded || ride || w ? 0 : max(p.y - this.ground.height(p.x, p.z), 0),
      falling: play.falling,
      slide: play.falling ? play.figure.ragdoll?.slide : null,
      grounded: r.grounded && !ride && !w && !play.falling,
      airTime: r.grounded || w || ride ? 0 : r.air,
      crash: r.crash,
      charge: r.charge,
      altitude: p.y,
      hour,
      trees: this.ground.surface(p.x, p.z, 2),
      paused: play.paused || document.hidden || !!this.quiet, // quiet: the title has a voice of its own (src/ui/voice.js)
      mode: w ? 'walk' : play.flying ? 'fly' : 'ride',
      effort: w ? play.walker.effort : 0,
      gust: Math.max(0, 0.45 + 0.55 * Math.sin(play.time * 0.23) + 0.35 * Math.sin(play.time * 0.61 + 2)),
      reach: play.first ? 1 : 0.84,
      film: !!this.film,
    });
    s.wing = play.flying ? this.#wing(dt) : null;
    for (const e of play.aired ?? []) this.#aired(e, o);
    s.lifted = ride ? (['gondola', 'cable_car', 'funicular'].includes(ride.lift.kind) ? 'cabin' : 'chair') : '';
    s.wind = ride ? ride.v : w ? play.walker.speed : speed;
    // The snow itself: ruts and grain fixed to the mountain, harder in the cold morning and where many have scraped.
    s.rough =
      snow * (0.6 * bumps(p.x / 1.5, p.z / 1.5) + 0.4 * bumps(p.x / 6.1, p.z / 6.1)) +
      (1 - snow) * 0.55 * bumps(p.x / 5.3 + 40, p.z / 5.3);
    s.hard = sat(0.12 + 0.45 * sat((10.5 - hour) / 2.5) + 0.35 * sat((hour - 15.2) / 1.5) + 0.35 * bumps(p.x / 34, p.z / 34));
    s.hard = sat(s.hard + (1 - s.hard) * ice - 0.5 * wet); // ice is loud and dry, slush swallows it
    s.icy = ice;
    s.patch = bumps(p.x / 13 + 7, p.z / 13); // some places are harder, some softer, a few seconds apart
    const cell = floor(p.x / 0.9) * 7919 + floor(p.z / 0.9),
      h = hash(cell, 3);
    const bumps1 = play.tracks.wobble?.bumps;
    s.jolt = bumps1
      ? r.grounded
        ? Math.max(bumps1.heard() * (0.35 + 0.65 * snow), sat((r.load - 1.7) / 1.2) * 0.8 * (cell !== this.cell))
        : 0
      : cell !== this.cell && r.grounded
        ? max(snow * sat((h - 0.84) / 0.16) * (0.4 + 0.6 * s.hard), sat((r.load - 1.7) / 1.2) * 0.8)
        : 0;
    s.heave = r.grounded && bumps1 ? bumps1.rose() : 0;
    this.cell = cell;
    // Everything placed is sent relative to the ears, in world axes.
    c.getWorldDirection((this.f ??= new Vector3()));
    s.fwd = this.f;
    s.up = (this.u ??= new Vector3()).set(0, 1, 0).applyQuaternion(c.quaternion);
    s.board = (this.b ??= new Vector3()).copy(r.pos).sub(o);
    const rx = -s.fwd.z,
      rz = s.fwd.x,
      rl = hypot(rx, rz) || 1,
      vx = r.vel.x,
      vz = r.vel.z;
    s.across = speed > 1 ? ((vx * rx + vz * rz) / rl / speed) * sat(speed / 9) : 0;
    s.side = { x: cos(r.heading), z: sin(r.heading) };
    for (const e of play.steps) {
      let ex = e.x - o.x,
        ez = e.z - o.z;
      const side = (ex * rx + ez * rz) / rl,
        wide = max(-0.75, min(0.75, side * 5)) - side;
      ex += (rx / rl) * wide;
      ez += (rz / rl) * wide;
      s.events.push({ ...e, x: ex, y: e.y - o.y, z: ez, cold });
    }
    this.#touches(r, o, rx / rl, rz / rl, !off && !ride);
    this.#others(o);
    for (const e of play.hands?.events.splice(0) ?? []) s.events.push({ ...e, x: e.at.x - o.x, y: e.at.y - o.y, z: e.at.z - o.z });
    for (const q of s.sources) {
      q.x = q.wx - o.x;
      q.y = q.wy - o.y;
      q.z = q.wz - o.z;
    }
    if (ride) {
      for (const m of this.masts ?? []) {
        const d = hypot(m.center.x - p.x, m.center.z - p.z); // the rope passes half a crossarm from the mast
        if (d < m.gauge + 1.5 && this.mast !== m) {
          this.mast = m;
          s.events.push({ type: 'pylon', x: 0, y: 2.6, z: 0.2 });
          play.rumble?.(0.1, 0.22, 160);
        }
      }
      if (this.wasRide !== ride) s.events.push({ type: 'door' });
    } else {
      this.mast = null;
      if ((this.clack -= dt) < 0 && this.masts?.length && hour > 8.4 && hour < 17.2) {
        const m = this.masts[floor(Math.random() * this.masts.length)];
        this.clack = 7 + Math.random() * 14; // now and then, never a beat
        s.events.push({ type: 'clack', x: m.p[0] - o.x, y: m.p[1] + m.h - o.y, z: m.p[2] - o.z });
      }
    }
    this.wasRide = ride;
    // Trunks that fly past close by, each at the moment it passes.
    if (speed > 6 && !play.flying)
      for (const T of this.trunks) {
        const dx = T[0] - p.x,
          dz = T[2] - p.z,
          ahead = dx * vx + dz * vz;
        if (T[3] > 0 && ahead <= 0 && dx * dx + dz * dz < 30)
          s.events.push({ type: 'tree', speed, x: T[0] - o.x, y: 0, z: T[2] - o.z });
        T[3] = ahead;
      }
    this.audio.update(dt, s);
    s.events.length = 0;
  }
}
const r2 = play => play.rider.vel.lengthSq();
