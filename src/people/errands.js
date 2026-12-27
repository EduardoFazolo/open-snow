// What the people in the village do besides walking (street.js): they stop at the windows of the shops, look in and talk, and stroll on to the next one; and over a bare road they go
// where there is a zebra crossing: to its edge, wait until the cars let them, and over. Only numbers.
const { sin, cos, atan2, abs, min, max, hypot, floor, PI } = Math;
const clamp = (v, a, b) => min(max(v, a), b), to = (v, goal, most) => v + clamp(goal - v, -most, most), turned = a => a - 2 * PI * Math.round(a / (2 * PI));
const APART = 0.68, // metres between two who stand side by side
  FAR = 14, // metres they go to a window
  KERB = 0.95; // metres from the pavement towards the road, in the gap of the bank, where they wait

/** The zebra crossings: where the setts beside a way go on across the road. paved(x, z): metres inside a pavement; road(x, z): how much road there is, 0..1.
 *  { x, z } the middle, { fx, fz } the way across, half: metres from there to where one waits, ends: the two places on the ways, { l, s, side } with side -1 before the road, 1 beyond it. */
export function crossings(lines, paved, road) {
  const all = [];
  for (const l of lines) {
    l.zebra = [];
    if (!l.firm) continue;
    const next = i => (l.closed ? (i + l.n) % l.n : clamp(i, 0, l.n - 1));
    let best = null;
    const done = () => {
      if (!best) return;
      const { i, fx, fz, far } = best, x = l.x[i], z = l.z[i];
      best = null;
      // Its middle line, looked for near both ends: the way beside the road seldom meets it square.
      const middle = t => { let deep = -9, at = 0; for (let a = -1.4; a <= 1.4; a += 0.1) { const d = paved(x + fx * t - fz * a, z + fz * t + fx * a); if (d > deep + 1e-3) (deep = d), (at = a); } return [x + fx * t - fz * at, z + fz * t + fx * at]; },
        [ax, az] = middle(4), [bx, bz] = middle(max(far - 4, 5)), d = hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
      // From there both ways to where the road ends: the setts are wider there, because the pavement runs along it.
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, wide = t => min(paved(mx + ux * t - uz * 1.7, mz + uz * t + ux * 1.7), paved(mx + ux * t + uz * 1.7, mz + uz * t - ux * 1.7)) > 0;
      const reach = k => { for (let t = 2; t < 12; t += 0.1) if (wide(k * t)) return t; return 0; }, a = reach(-1), b = reach(1);
      if (!a || !b) return;
      const x0 = mx + (ux * (b - a)) / 2, z0 = mz + (uz * (b - a)) / 2, half = (a + b) / 2 - KERB;
      if (road(x0, z0) < 0.45) return; // beside a strip of parked cars its middle is not the middle of the road
      let c = all.find(c => hypot(c.x - x0, c.z - z0) < 3);
      if (!c) all.push((c = { x: x0, z: z0, fx: ux, fz: uz, half, ends: [], busy: {} }));
      const side = c.fx * ux + c.fz * uz > 0 ? -1 : 1, end = { c, l, s: i * l.step, side };
      if (c.ends.some(e => e.side === side)) return;
      c.ends.push(end), l.zebra.push(end);
    };
    for (let i = 0; i < l.n; i++) {
      const a = next(i - 1), b = next(i + 1), d = hypot(l.x[b] - l.x[a], l.z[b] - l.z[a]) || 1, fx = -(l.z[b] - l.z[a]) / d, fz = (l.x[b] - l.x[a]) / d;
      let far = 0;
      if (l.firm[i]) while (far < 24 && paved(l.x[i] + fx * far, l.z[i] + fz * far) > 0.2) far += 0.5;
      if (far < 7 || far > 22) { done(); continue; }
      const deep = paved(l.x[i] + (fx * far) / 2, l.z[i] + (fz * far) / 2);
      if (!best || deep > best.deep) best = { i, fx, fz, far, deep };
    }
    done();
  }
  // A crossing found from one side only leads nowhere: the way must not know of it either, or the first who comes by there has nowhere to go.
  const whole = all.filter(c => c.ends.length === 2);
  for (const l of lines) l.zebra = l.zebra.filter(e => whole.includes(e.c));
  return whole;
}

export class Errands {
  /** panes: { x, z, dx, dz } the shop windows, with the way out of them; street: { free, rnd, close, over, open, nearest, across, set, stay }, what the walkers can do (street.js). */
  constructor(street, panes, crossings) {
    Object.assign(this, { street, panes, crossings, glass: [], near: [], asks: [] });
  }
  /** He is somewhere else: which of all that is near. */
  moved(within) {
    this.glass = this.panes.filter(within);
    this.near = this.crossings.filter(within);
  }
  /** Where cars should let somebody over: them, or him (me) if he stands at the edge of the road. */
  begin(me) {
    this.asks.length = 0;
    if (!me || hypot(me.vx, me.vz) > 2.5) return;
    for (const c of this.near) {
      const dx = me.x - c.x, dz = me.z - c.z, on = dx * c.fx + dz * c.fz;
      if (abs(dz * c.fx - dx * c.fz) < 1.5 && abs(on) < c.half + 0.9 && abs(on) > 0.4 * c.half) this.#ask(c);
    }
  }
  /** Somebody at every lane, so that no car thinks it can go round. */
  #ask(c, must = false) {
    for (let u = 0.9 - c.half; u < c.half; u += 1.1) this.asks.push({ x: c.x + c.fx * u, z: c.z + c.fz * u, vx: 0, vz: 0, alive: true, asks: true, must });
  }
  /** Straight to p.aim ({ x, z, face }), out of the way they went in a bend; there they stand. How far the last one still has to go. */
  #walk(g, dt, pace, stand = true) {
    const { set, stay, free } = this.street;
    let most = 0;
    for (const p of g.members) {
      const { aim } = p, dx = aim.x - p.x, dz = aim.z - p.z, d = hypot(dx, dz);
      most = max(most, d);
      if (d < 0.05 || (aim.there && d < 0.3)) {
        if (!stand) { set(p, p.x, p.z, dt, aim.face); continue; }
        aim.there ||= abs(turned(aim.face - p.yaw)) < 0.12;
        if (aim.there) (p.face = aim.face), stay(p, dt);
        else (p.own = 0), set(p, p.x, p.z, dt, aim.face);
        continue;
      }
      const goal = atan2(dx, -dz), stuck = p.jam > 1.2 ? 1 : 0, want = min(pace, stand ? 0.22 + 1.5 * d : 9, stuck ? 0.6 : (p.may ?? 9));
      p.own = to(p.own, want, (want > p.own ? 1.1 : 2.4) * dt);
      // Still some of the way he looked; close to it straight there. Whoever is stuck steps aside.
      const off = turned(goal - p.yaw), a = goal - off * 0.75 * clamp(d / 1.6 - 0.25, 0, 1) + stuck * 1.1, v = min(p.own * max(cos(off * 0.75), 0.25), d / max(dt, 1e-3)), x = p.x + sin(a) * v * dt, z = p.z - cos(a) * v * dt;
      if (stuck && !free(x, z)) set(p, p.x + (dx / d) * v * dt, p.z + (dz / d) * v * dt, dt, goal);
      else set(p, x, z, dt, d > 0.35 ? goal : aim.face);
    }
    return most;
  }
  /** Places side by side for all of them, x, z the middle, (ux, uz) along; who stands further that way gets the place there. */
  #row(g, x, z, ux, uz) {
    const m = g.members.length, by = [...g.members].sort((a, b) => (a.x - b.x) * ux + (a.z - b.z) * uz);
    return new Map(by.map((p, k) => [p, [x + ux * (k - (m - 1) / 2) * APART, z + uz * (k - (m - 1) / 2) * APART]]));
  }
  /** To a window near here; from: the one they stand at. */
  window(g, from) {
    const { free, rnd, across, close } = this.street, a = g.members[0], o = from ? null : this.street.spot(g.l, g.s, {});
    let least = 99, pane = null;
    for (const p of this.glass) {
      const dx = p.x - a.x, dz = p.z - a.z, d = hypot(dx, dz);
      if (d > (from ? 5.5 : FAR) || dx * p.dx + dz * p.dz > -0.3 || p === from || p === g.pane || (o && (dx * o.dx + dz * o.dz) * g.dir < 0.4)) continue;
      const cost = d + 5 * rnd();
      if (cost < least) (least = cost), (pane = p);
    }
    if (!pane) return false;
    for (const off of [0.85, 1.05, 1.3]) {
      const row = this.#row(g, pane.x + pane.dx * off, pane.z + pane.dz * off, -pane.dz, pane.dx);
      if (![...row].every(([p, [x, z]]) => free(x, z) && close.every(q => q.g === g || hypot(q.x - x, q.z - z) > 0.75) && across(x, z, p.x, p.z))) continue;
      const face = atan2(-pane.dx, pane.dz);
      for (const [p, [x, z]] of row) p.aim = { x, z, face: face + 0.3 * (rnd() - 0.5), glass: face, there: false, chat: 3 + 6 * rnd() };
      return (g.state = 'look'), (g.pane = pane), (g.wait = 8 + 24 * rnd()), true;
    }
    return false;
  }
  #look(g, dt) {
    const { rnd } = this.street;
    this.#walk(g, dt, 0.85 * g.pace);
    if (!g.members.every(p => p.aim.there)) return;
    // Now and then one turns to who stands beside him, and back to the glass.
    if (g.members.length > 1) for (const p of g.members) {
      const { aim } = p;
      if ((aim.chat -= dt) > 0) continue;
      const q = g.members[p.k ? p.k - 1 : 1], away = turned(aim.face - aim.glass), side = turned(atan2(q.x - p.x, -(q.z - p.z)) - aim.glass);
      if (abs(away) > 0.5) (aim.face = aim.glass + 0.3 * (rnd() - 0.5)), (aim.chat = 5 + 9 * rnd());
      else (aim.face = aim.glass + clamp(side, -0.95, 0.95)), (aim.chat = 2 + 3.5 * rnd());
    }
    if ((g.wait -= dt) > 0) return;
    if (rnd() < 0.4 && this.window(g, g.pane)) return;
    if (!this.#on(g)) g.wait = 3;
  }
  /** On along the street, the way they went, or the other way if that one is shut. */
  #on(g, l, s, dir = g.dir) {
    const { nearest, open, over, rnd } = this.street, a = g.members[0], e = l ? { l, s } : nearest(a.x, a.z, FAR + 2);
    if (!e) return false;
    for (const d of [dir, -dir]) if (open(g, e.l, e.s, d)) return over(g, e.l, e.s, d), (g.next = 25 + 50 * rnd()), (g.cross = 20 + 50 * rnd()), true;
    return false;
  }
  /** They walk: past the end of a crossing, do they go over? And is there a window they would like to look into? */
  passes(g, dt) {
    const { rnd } = this.street;
    if ((g.shops = (g.shops ?? 4 + 40 * rnd() * (g.members.some(p => p.load) ? 4 : 1)) - dt) < 0) {
      if (this.window(g)) return (g.shops = 25 + 60 * rnd()), true;
      g.shops = 1;
    }
    for (const e of g.l.zebra ?? []) {
      const d = (e.s - g.s) * g.dir;
      if (d < 0 || d > 0.9 || g.passed === e) continue;
      g.passed = e;
      return (g.over_ || rnd() < 0.35) && this.#zebra(g, e);
    }
    return false;
  }
  #o = {};
  #taken = (c, side) => { const g = c.busy[side]; return g && !g.over && g.state === 'zebra' && g.end.c === c; };
  /** Their places at one side of the road (-1 before it, 1 beyond), on the right half as they go: two side by side, a third behind. */
  #places(g, { c, side }, there, further = 0) {
    const f = -side, fx = c.fx * f, fz = c.fz * f, face = atan2(fx, -fz);
    return g.members.map((p, i) => { const off = 0.22 + APART * (i % 2), on = (there ? c.half + further : -c.half) - 0.8 * floor(i / 2); return { x: c.x + fx * on - fz * off, z: c.z + fz * on + fx * off, face, there: false }; });
  }
  #zebra(g, end) {
    const { c, side } = end, { free } = this.street, here = this.#places(g, end, false), other = c.ends.find(e => e !== end);
    if (this.#taken(c, side) || !here.every(a => free(a.x, a.z)) || ![-3, 0, 3].every(d => this.street.spot(other.l, other.s + d, this.#o).wide >= 0)) return false;
    // Whoever is further to the right already stays there.
    const f = -side, rank = [...g.members].sort((p, q) => (p.x - q.x) * -c.fz * f + (p.z - q.z) * c.fx * f);
    g.members = g.members.length === 2 ? rank : g.members;
    g.members.forEach((p, i) => (p.aim = here[i]));
    c.busy[side] = g;
    return (g.state = 'zebra'), (g.end = end), (g.stage = 0), (g.wait = 0.4 + 0.8 * this.street.rnd()), (g.long = 0), (g.over_ = false), true;
  }
  #cross(g, dt) {
    const { c, side } = g.end, gone = p => -side * ((p.x - c.x) * c.fx + (p.z - c.z) * c.fz) + c.half; // metres over the road
    if (g.stage < 2) {
      const left = this.#walk(g, dt, g.pace);
      if (left < 1.2) this.#ask(c), (g.long += dt);
      if (left > 0.4 || (g.wait -= dt) > 0) return;
      if (this.lets && !this.lets(c)) return void (g.long > 45 && (g.dir = g.dir || 1) && this.#on(g, g.end.l, g.end.s));
      this.#places(g, g.end, true, 2).forEach((a, i) => (g.members[i].aim = a));
      g.stage = 2;
      return;
    }
    const left = this.#walk(g, dt, 1.08 * g.pace, false);
    if (g.members.some(p => gone(p) < 1.1 * c.half)) this.#ask(c, true);
    if (left > 0.75) return;
    // Over there on along the street, without a halt, to whichever side.
    const e = c.ends.find(e => e !== g.end);
    if (this.#on(g, e.l, e.s, this.street.rnd() < 0.5 ? 1 : -1) || this.#on(g)) g.passed = e;
    else if ((g.long += dt) > 60) this.street.over(g, e.l, e.s, 1);
  }
  /** What they are at just now; false: they only walk. */
  go(g, dt) {
    if (g.state === 'look') return this.#look(g, dt), true;
    if (g.state === 'zebra') return this.#cross(g, dt), true;
    return false;
  }
}
