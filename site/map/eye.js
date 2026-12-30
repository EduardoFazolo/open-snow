// The camera over the mountain and the hands that move it. As in the game (src/ui/sight.js): every view says "look at this point, from this far, from this side, this steeply".
const { PI, abs, asin, atan2, cos, exp, hypot, log, max, min, sin, tan } = Math,
  clamp = (v, a, b) => min(max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  soft = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)),
  ease = (r, dt) => 1 - exp(-r * dt),
  turn = a => atan2(sin(a), cos(a));
export const NEAR = 260;
export class Eye {
  now = null;
  goal = null;
  flight = null;
  slide = [0, 0];
  lean = 0;
  raised = 0;
  far = 9500;
  fov = 50;
  middle = [0, 0]; // where the place one looks at stands in the picture, -1..1 each way: beside the words of the page
  aside = [0, 0]; // and where it is going to
  most = 0; // so far off one may go in any case
  least = 0.2; // and so flat one may look at the land
  lens = 0; // another opening than the one that fits the screen, in degrees
  moved = true;
  x = 0; y = 0; z = 0; // prettier-ignore
  constructor(canvas, height, box) {
    Object.assign(this, { canvas, height, box });
    this.#hands();
  }
  steep(d) {
    return mix(0.4, 0.86, soft(log(NEAR), log(9500), log(d)));
  }
  /** A tall narrow picture shows less to the sides: a wider lens, and it stands further off. */
  size(w, h) {
    this.w = w;
    this.h = h;
    this.aspect = w / h;
    this.fov = this.lens || mix(50, 62, soft(1, 0.5, this.aspect));
    this.far = max(9500 * this.room, this.most);
    this.moved = true;
  }
  get room() {
    return this.lens ? 1 : clamp(1.25 / this.aspect, 1, 1.9);
  }
  full(to) {
    const now = this.goal ?? {}, d = clamp(to.d ?? now.d ?? 7200, NEAR, this.far), x = to.x ?? now.x ?? 0, z = to.z ?? now.z ?? 0; // prettier-ignore
    return { x, z, y: this.height(x, z), d, a: to.a ?? now.a ?? 0, p: to.p ?? this.steep(d) };
  }
  set(to) {
    this.goal = this.full(to);
    this.now = { ...this.goal };
    this.lean = this.goal.p - this.steep(this.goal.d);
    this.flight = null;
    this.moved = true;
  }
  /** Glides there: up and over when it is far. Gives a promise that ends with it. */
  fly(to, long) {
    const goal = this.full(to), from = { ...this.now }; // prettier-ignore
    this.goal = goal;
    this.lean = goal.p - this.steep(goal.d);
    this.slide = [0, 0];
    long ??= clamp(1.05 + 0.3 * abs(log(goal.d / from.d)) + 0.34 * log(1 + hypot(goal.x - from.x, goal.z - from.z) / max(from.d, goal.d, 60)), 0.8, 3.6);
    this.flight?.end(false);
    return new Promise(end => (this.flight = { from, t: 0, long, end }));
  }
  update(dt) {
    const { goal, now } = this;
    let f = this.flight;
    if (f) {
      f.t = min(1, f.t + dt / f.long);
      goal.y = this.height(goal.x, goal.z);
      // w may round to a hair over 1 just before the end, and the powers after it break on that: the picture then stayed empty for good
      const w = min(1, f.t ** 3 * (f.t * (f.t * 6 - 15) + 10)), A = f.from, B = goal, ratio = log(B.d / A.d), k = 1 + min(abs(ratio) * 0.55, 3), s = ratio > 0 ? w ** k : 1 - (1 - w) ** k, hop = max(0, log((hypot(B.x - A.x, B.z - A.z) * 0.55) / max(A.d, B.d, 1))) * max(sin(PI * w), 0) ** 1.5; // prettier-ignore
      now.d = exp(mix(log(A.d), log(B.d), w) + hop);
      for (const v of ['x', 'y', 'z']) now[v] = mix(A[v], B[v], s);
      now.a = A.a + turn(B.a - A.a) * w;
      now.p = mix(A.p, B.p, w) + min(hop, 1) * 0.25;
      if (f.t >= 1) (this.flight = null), f.end(true);
      this.moved = true;
    } else {
      const glide = ease(3.4, dt);
      if (!this.held) {
        goal.x += this.slide[0] * dt;
        goal.z += this.slide[1] * dt;
        this.slide[0] *= 1 - glide;
        this.slide[1] *= 1 - glide;
        if (hypot(...this.slide) < goal.d * 0.004) this.slide = [0, 0];
      }
      if (this.keys?.size) this.#glide(dt);
      const [w, n, e, s] = this.box;
      goal.x = clamp(goal.x, w, e);
      goal.z = clamp(goal.z, n, s);
      goal.d = clamp(goal.d, NEAR, this.far);
      goal.y += (this.height(goal.x, goal.z) - goal.y) * ease(3, dt);
      goal.p = clamp(this.steep(goal.d) + this.lean, this.least, 1.42);
      const k = ease(this.held ? 26 : 8, dt), was = { ...now }; // prettier-ignore
      for (const v of ['x', 'z', 'p']) now[v] += (goal[v] - now[v]) * k;
      now.y += (goal.y - now.y) * ease(7, dt);
      now.d *= exp(log(goal.d / now.d) * k);
      now.a += turn(goal.a - now.a) * k;
      const still = hypot(now.x - was.x, now.y - was.y, now.z - was.z) < now.d * 2e-5 && abs(now.a - was.a) + abs(now.p - was.p) < 2e-5 && abs(log(now.d / was.d)) < 2e-5;
      if (!still) this.moved = true;
    }
    for (const i of [0, 1]) {
      const off = this.aside[i] - this.middle[i];
      if (!off) continue;
      this.middle[i] = abs(off) < 5e-4 ? this.aside[i] : this.middle[i] + off * ease(5, dt);
      this.moved = true;
    }
    const c = cos(now.p), low = clamp(now.d * 0.1, 0.8, 90); // prettier-ignore
    this.x = now.x - sin(now.a) * c * now.d;
    this.z = now.z + cos(now.a) * c * now.d;
    this.y = now.y + sin(now.p) * now.d;
    const want = max(this.height(this.x, this.z) + low - this.y, 0); // never through a ridge
    const raised = max(want, this.raised * (1 - ease(2, dt)));
    if (abs(raised - this.raised) > 0.02) this.moved = true;
    this.raised = raised < 0.02 ? 0 : raised;
    this.y += this.raised;
    this.#lens();
    return this.moved;
  }
  #lens() {
    const { now, aspect } = this, fx = now.x - this.x, fy = now.y - this.y, fz = now.z - this.z, L = hypot(fx, fy, fz), f = [fx / L, fy / L, fz / L], r = hypot(f[0], f[2]), R = [-f[2] / r, 0, f[0] / r], U = [-R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1]]; // prettier-ignore
    const t = tan((this.fov * PI) / 360), n = clamp(L * 0.02, 4, 60), q = 140000, a = 1 / (t * aspect), b = 1 / t, c = -(q + n) / (q - n), e = (-2 * q * n) / (q - n); // prettier-ignore
    // The picture is worked out from the eye: no place is ever a large number.
    const [mx, my] = this.middle, g = f.map((v, i) => v - (R[i] * mx) / a - (U[i] * my) / b); // prettier-ignore
    this.view = new Float32Array([0, 1, 2].flatMap(i => [a * R[i] + mx * f[i], b * U[i] + my * f[i], -c * f[i], f[i]]).concat(0, 0, e, 0));
    this.back = new Float32Array([R[0] / a, R[1] / a, R[2] / a, 0, U[0] / b, U[1] / b, U[2] / b, 0, 0, 0, 0, 0, ...g, 1]);
    Object.assign(this, { f, R, U, t });
    const { x, y, z } = this, side = (v, s, k) => { const m = [v[0] * s + f[0] * k, v[1] * s + f[1] * k, v[2] * s + f[2] * k]; return [...m, -(m[0] * x + m[1] * y + m[2] * z)]; }; // prettier-ignore
    this.planes = [...side(R, 1, t * aspect * (1 + mx)), ...side(R, -1, t * aspect * (1 - mx)), ...side(U, 1, t * (1 + my)), ...side(U, -1, t * (1 - my)), ...side(f, 1, 0)];
  }
  /** A place in the picture, in points of the page; false when it lies behind. */
  put(x, y, z, o) {
    x -= this.x;
    y -= this.y;
    z -= this.z;
    y -= (x * x + z * z) / 14800000;
    const v = this.view, w = v[3] * x + v[7] * y + v[11] * z; // prettier-ignore
    if (w < 4) return false;
    o[0] = (((v[0] * x + v[4] * y + v[8] * z) / w) * 0.5 + 0.5) * this.w;
    o[1] = (0.5 - ((v[1] * x + v[5] * y + v[9] * z) / w) * 0.5) * this.h;
    return true;
  }
  #ray(px, py) {
    const { f, R, U, t } = this, a = ((px / this.w) * 2 - 1 - this.middle[0]) * t * this.aspect, b = (1 - (py / this.h) * 2 - this.middle[1]) * t, d = [0, 1, 2].map(i => f[i] + R[i] * a + U[i] * b), L = hypot(...d); // prettier-ignore
    return d.map(v => v / L);
  }
  /** The ground under a place of the picture, or null. */
  pick(px, py) {
    const [dx, dy, dz] = this.#ray(px, py), { x, y, z, height } = this, gap = s => y + dy * s - height(x + dx * s, z + dz * s); // prettier-ignore
    let was = 0;
    for (let i = 0, s = 0; i < 260 && s < 40000; i++) {
      const g = gap(s);
      if (g < 0) {
        for (let k = 0; k < 10; k++) gap((was + s) / 2) < 0 ? (s = (was + s) / 2) : (was = (was + s) / 2);
        return { x: x + dx * s, y: y + dy * s, z: z + dz * s, far: s };
      }
      was = s;
      s += clamp(g * 0.6, 3, 600);
    }
    return null;
  }
  /** Can this place be seen from here? */
  sees(px, py, pz) {
    const dx = this.x - px, dy = this.y - py, dz = this.z - pz, L = hypot(dx, dy, dz); // prettier-ignore
    for (let s = 40; s < L; s = s * 1.32 + 10) if (this.height(px + (dx * s) / L, pz + (dz * s) / L) > py + (dy * s) / L + 8) return false;
    return true;
  }
  zoom(k, spot) {
    const g = this.goal, d = clamp(g.d / k, NEAR, this.far), s = 1 - d / g.d; // prettier-ignore
    this.stop();
    g.d = d;
    if (spot) (g.x += (spot.x - g.x) * s), (g.z += (spot.z - g.z) * s);
  }
  turn(a, p) {
    this.stop();
    this.goal.a += a;
    this.lean = clamp(this.lean + p, this.least - this.steep(this.goal.d), 1.42 - this.steep(this.goal.d));
  }
  /** A hand on the map ends a flight where it is. */
  stop() {
    if (!this.flight) return;
    this.flight.end(false);
    this.flight = null;
    this.goal = { ...this.now };
    this.lean = this.goal.p - this.steep(this.goal.d);
  }
  #glide(dt) {
    const { goal: g, keys } = this, on = (...k) => (k.some(c => keys.has(c)) ? 1 : 0), r = on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'), u = on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS'), v = g.d * 0.75 * dt; // prettier-ignore
    if (r || u) (g.x += (cos(g.a) * r + sin(g.a) * u) * v), (g.z += (sin(g.a) * r - cos(g.a) * u) * v), (this.moved = true);
    const near = on('Equal', 'NumpadAdd') - on('Minus', 'NumpadSubtract');
    if (near) g.d = clamp(g.d * exp(-near * 1.6 * dt), NEAR, this.far), (this.moved = true); // prettier-ignore
  }
  /** The place under a finger stays under it: how far the view has to go for that. */
  #pull(px, py, at) {
    const d = this.#ray(px, py), drop = at.y - this.y; // prettier-ignore
    if (d[1] > -0.03) return null;
    const s = min(drop / d[1], at.far * 3);
    return s > 0 ? [at.x - this.x - d[0] * s, at.z - this.z - d[2] * s] : null;
  }
  #hands() {
    const { canvas } = this, on = (name, f, more) => canvas.addEventListener(name, f, more), fingers = new Map(); // prettier-ignore
    let last = null, start = null, held = null, two = null, tap = 0; // prettier-ignore
    canvas.style.touchAction = 'none';
    const place = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; // prettier-ignore
    const both = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: max(hypot(a[0] - b[0], a[1] - b[1]), 20), a: atan2(b[1] - a[1], b[0] - a[0]), ys: [a[1], b[1]] }; }; // prettier-ignore
    const begin = () => {
      this.held = fingers.size > 0;
      held = null;
      two = null;
      if (fingers.size === 1) {
        const [x, y] = [...fingers.values()][0];
        held = this.pick(x, y);
        last = [x, y, performance.now()];
      } else if (fingers.size === 2) two = { ...both(), kind: null, turned: 0, far0: both().far, y0: both().y, half: null };
    };
    on('pointerdown', e => {
      if (!this.now || fingers.size === 2) return;
      this.stop();
      this.slide = [0, 0];
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, place(e));
      this.turns = e.pointerType === 'mouse' && (e.button > 0 || e.shiftKey || e.ctrlKey);
      start = fingers.size === 1 ? [...place(e), performance.now()] : null;
      begin();
    });
    on('pointermove', e => {
      const [x, y] = place(e);
      if (!fingers.has(e.pointerId)) return void (e.pointerType === 'mouse' && this.hover?.(x, y));
      const was = fingers.get(e.pointerId);
      fingers.set(e.pointerId, [x, y]);
      if (start && hypot(x - start[0], y - start[1]) > (e.pointerType === 'mouse' ? 4 : 10)) start = null;
      if (two && fingers.size === 2) {
        // Their moves come one after the other, and half a pair looks like a pinch: judge when both have come, or the same one again because the other lies still.
        if (two.half === null) return void (two.half = e.pointerId);
        if (two.half !== e.pointerId) two.half = null;
        const b = both(), g = this.goal; // prettier-ignore
        two.turned += turn(b.a - two.a);
        // Both fingers up or down together: tilt. Else: closer, further, round.
        if (!two.kind && (abs(log(b.far / two.far0)) > 0.06 || abs(two.turned) > 0.09)) two.kind = 'pinch';
        else if (!two.kind && abs(b.y - two.y0) > 14) two.kind = 'tilt';
        if (two.kind === 'tilt') this.turn(0, (b.y - two.y) * 0.0055);
        else if (two.kind === 'pinch') {
          this.zoom(b.far / two.far, this.pick(b.x, b.y));
          this.turn(-turn(b.a - two.a), 0);
          const m = (2 * g.d * this.t) / this.h, r = -(b.x - two.x) * m, f = ((b.y - two.y) * m) / max(sin(this.now.p), 0.45); // prettier-ignore
          g.x += cos(g.a) * r + sin(g.a) * f;
          g.z += sin(g.a) * r - cos(g.a) * f;
        }
        Object.assign(two, b);
        return;
      }
      if (this.turns) return this.turn((x - was[0]) * 0.0052, (y - was[1]) * 0.0042);
      if (start) return;
      const t = performance.now(), dt = max((t - last[2]) / 1000, 0.001), g = this.goal, by = held && this.#pull(x, y, held); // prettier-ignore
      let dx, dz; // prettier-ignore
      if (by) {
        dx = this.now.x + by[0] - g.x;
        dz = this.now.z + by[1] - g.z;
      } else {
        const m = (2 * this.now.d * this.t) / this.h, r = -(x - last[0]) * m, f = ((y - last[1]) * m) / max(sin(this.now.p), 0.45); // prettier-ignore
        dx = cos(g.a) * r + sin(g.a) * f;
        dz = sin(g.a) * r - cos(g.a) * f;
      }
      g.x += dx;
      g.z += dz;
      this.slide = [mix(this.slide[0], dx / dt, 0.3), mix(this.slide[1], dz / dt, 0.3)];
      last = [x, y, t];
    });
    const up = e => {
      if (!fingers.delete(e.pointerId)) return;
      const t = performance.now();
      if (e.type === 'pointerup' && start && t - start[2] < 450) {
        const [x, y] = start;
        if (t - tap < 320) this.zoom(2.1, this.pick(x, y)), (tap = 0), clearTimeout(this.tapping);
        else (tap = t), clearTimeout(this.tapping), (this.tapping = setTimeout(() => this.tapped?.(x, y), e.pointerType === 'mouse' ? 0 : 230)); // prettier-ignore
      }
      if (last && t - last[2] > 70) this.slide = [0, 0];
      if (this.turns) this.slide = [0, 0];
      start = null;
      begin();
    };
    on('pointerup', up);
    on('pointercancel', up);
    on('contextmenu', e => e.preventDefault());
    on('pointerleave', () => this.hover?.(null));
    on('wheel', e => {
      e.preventDefault();
      if (!this.now) return;
      const [x, y] = place(e), k = e.deltaMode ? 24 : 1; // prettier-ignore
      this.zoom(exp(-clamp(e.deltaY * k, -160, 160) * (e.ctrlKey ? 0.012 : 0.0021)), this.pick(x, y));
    }, { passive: false }); // prettier-ignore
  }
}
