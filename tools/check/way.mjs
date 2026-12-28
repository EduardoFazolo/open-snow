// For checks that ride fast through the real game: page.evaluate(riding) puts WAYS, DROP, RIDE and TURN on the page. WAYS(metres) finds the stretches of runs with the most forest, the most houses and neither.
export const riding = () => {
  const g = game,
    P = g.play,
    R = P.rider,
    B = g.resort.data.pistes,
    box = g.resort.boxes;
  // Every stretch of a run, a kilometre long, that has the most forest beside it, the most houses, or neither.
  const ways = {};
  window.WAYS = far => {
    const all = [];
    for (const l of B) {
      if (l.kind !== 'downhill') continue;
      const q = [];
      for (let i = 1; i < l.pts.length; i++) {
        const [x0, z0] = l.pts[i - 1],
          [x1, z1] = l.pts[i],
          n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 10));
        for (let k = 0; k < n; k++) q.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]);
      }
      if (g.ground.height(...q[0]) < g.ground.height(...q.at(-1))) q.reverse();
      const trees = q.map(([x, z]) => {
          let s = 0;
          for (const r of [15, 40]) for (let a = 0; a < 6; a++) s += g.ground.surface(x + r * Math.cos(a), z + r * Math.sin(a), 2);
          return s;
        }),
        homes = q.map(([x, z]) => {
          let s = 0;
          for (let i = 0; i < box.length; i += 6) s += Math.hypot(box[i] - x, box[i + 1] - z) < 90;
          return s;
        }),
        n = Math.round(far / 10),
        sum = (v, i) => v.slice(i, i + n).reduce((a, c) => a + c, 0);
      for (let i = 0; i + n < q.length; i += 10) all.push({ name: l.name, q: q.slice(i, i + n + 1), trees: sum(trees, i), homes: sum(homes, i), drop: g.ground.height(...q[i]) - g.ground.height(...q[i + n]) });
    }
    const best = f => all.reduce((a, c) => (f(c) > f(a) ? c : a));
    ways.forest = best(w => w.trees);
    ways.village = best(w => w.homes);
    ways.slope = best(w => (w.trees + w.homes > 20 ? -1 : w.drop));
    return Object.entries(ways).map(([k, w]) => `${k}: ${w.name}, ${Math.round(w.drop)} m down`).join('; ');
  };
  // The game rides, only the way and the speed are given: each step of the physics runs as always and is then put back on the line.
  const step = R.step.bind(R),
    { collide } = g.resort;
  window.DROP = name => g.ui.drop(...ways[name].q[0]); // as a click on the mountain does
  window.WAY = name => ways[name].q;
  window.RIDE = (name, kmh, metres = 1e9) => {
    const q = ways[name].q,
      v = kmh / 3.6;
    let s = 0;
    const put = to => {
      const i = Math.min(Math.floor(to / 10), q.length - 2),
        k = to / 10 - i,
        c = j => q[Math.min(Math.max(j, 0), q.length - 1)],
        bend = (a, b, c0, d, t) => 0.5 * (2 * b + (c0 - a) * t + (2 * a - 5 * b + 4 * c0 - d) * t * t + (3 * b - a - 3 * c0 + d) * t ** 3),
        [A, D, E, F] = [c(i - 1), c(i), c(i + 1), c(i + 2)];
      return [bend(A[0], D[0], E[0], F[0], k), bend(A[1], D[1], E[1], F[1], k)];
    };
    const [x, z] = put(0);
    g.resort.collide = () => 0;
    const { stones, manual } = P;
    P.stones = null;
    P.manual = true;
    Object.assign(R.input, { steer: 0, tuck: 1, brake: 0, jump: false, pitch: 0 });
    return new Promise(done => {
      const free = () => {
        R.step = step;
        g.resort.collide = collide;
        P.stones = stones;
        P.manual = manual;
        R.input.tuck = 0;
        done();
      };
      R.step = dt => {
        s += v * dt;
        step(dt);
        R.crash = R.strain = R.stumble = 0;
        const [x, z] = put(s),
          [a, c] = put(s + 1.5),
          h = Math.atan2(a - x, z - c);
        R.pos.x = x;
        R.pos.z = z;
        R.heading = h;
        const y = R.vel.y;
        R.vel.set(Math.sin(h) * v, y, -Math.cos(h) * v);
        if (s > Math.min((q.length - 3) * 10, metres)) free();
      };
      window.TURN = () => {
        let left = Math.PI;
        const f = () => {
          const d = Math.min(left, 0.35);
          P.look(d, 0);
          if ((left -= d) > 0) requestAnimationFrame(f);
        };
        f();
      };
    });
  };
};
