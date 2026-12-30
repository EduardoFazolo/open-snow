// Places you can hear. Four rooms made by calculation, and echoes that come from the real slopes around you.
function room(ctx, seconds, { dark, early = [], density = 1, build = 0.01, seed = 7 }) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1,
    n = Math.floor(seconds * ctx.sampleRate),
    b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let low = 0,
      low2 = 0,
      sum = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate,
        k = Math.exp((-6.9 * t) / seconds),
        open = dark * (0.25 + 0.75 * k),
        a = 1 - Math.exp((-2 * Math.PI * open) / ctx.sampleRate),
        hit = density >= 1 || (rnd() + 1) / 2 < density ? rnd() / Math.sqrt(density) : 0;
      low += (hit - low) * a;
      low2 += (low - low2) * a;
      d[i] = low2 * k * (1 - Math.exp(-t / build));
    }
    for (const [t, g] of early) {
      const i = Math.floor((t + rnd() * 0.0016) * ctx.sampleRate);
      for (let j = 0; j < 90 && i + j < n; j++) d[i + j] += g * 0.12 * Math.exp(-j / 22) * (1 + 0.4 * rnd());
    }
    for (let i = 0; i < n; i++) sum += d[i] * d[i];
    const g = 1 / Math.sqrt(sum);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return b;
}
export class Space {
  constructor(ctx, out) {
    Object.assign(this, { ctx, out });
    this.wet = ctx.createGain();
    this.far = ctx.createGain();
    this.rooms = {};
    this.echoes = [];
    const R = {
      open: [3.4, { dark: 1500, build: 0.16, density: 0.25, seed: 11 }],
      forest: [
        0.75,
        {
          dark: 2100,
          build: 0.02,
          density: 0.35,
          early: [
            [0.011, 0.5],
            [0.019, 0.6],
            [0.031, 0.4],
            [0.047, 0.3],
          ],
          seed: 23,
        },
      ],
      village: [
        1.25,
        {
          dark: 3300,
          build: 0.004,
          early: [
            [0.021, 1],
            [0.034, 0.8],
            [0.057, 0.7],
            [0.081, 0.5],
            [0.118, 0.4],
          ],
          seed: 41,
        },
      ],
      cabin: [
        0.22,
        {
          dark: 1900,
          build: 0.001,
          early: [
            [0.003, 1],
            [0.006, 0.8],
            [0.009, 0.6],
          ],
          seed: 59,
        },
      ],
    };
    for (const [k, [t, o]] of Object.entries(R)) {
      const g = ctx.createGain();
      g.gain.value = 0;
      this.wet.connect(g);
      this.rooms[k] = { g, v: 0, long: t, echo: room(ctx, t, o), c: null, left: 0 };
    }
    for (let i = 0; i < 4; i++) {
      const d = ctx.createDelay(6),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain(),
        p = ctx.createPanner();
      Object.assign(p, { panningModel: 'HRTF', rolloffFactor: 0 });
      f.type = 'lowpass';
      f.frequency.value = 1100;
      g.gain.value = 0;
      this.far.connect(d);
      d.connect(f);
      f.connect(g);
      g.connect(p);
      p.connect(out);
      this.echoes.push({ d, f, g, p });
    }
  }
  /** Only a room he hears answers: the browser takes thirty times the memory of its echo to work with, 60 MB for all four. */
  #enter(r) {
    r.c = this.ctx.createConvolver();
    r.c.normalize = false;
    r.c.buffer = r.echo;
    r.g.connect(r.c);
    r.c.connect(this.out);
  }
  #leave(r) {
    r.g.disconnect();
    r.c.disconnect();
    r.c.buffer = null; // its room goes at once
    r.c = null;
  }
  /** where: weights of the rooms. slopes: [{d, x, y, z}] real hillsides that answer, nearest first. */
  set(now, where, slopes) {
    for (const k in this.rooms) {
      const r = this.rooms[k],
        v = where[k] ?? 0;
      if (Math.abs(v - r.v) > 0.004 || (!v && r.v)) {
        if (v && !r.c) this.#enter(r);
        r.v = v;
        r.left = now;
        r.g.gain.setTargetAtTime(v, now, 0.7);
      } else if (r.c && !r.v && r.c.context.currentTime - r.left > 20 + r.long) this.#leave(r); // it has died away. By the browser's own clock: a tool goes through a whole ride before it is made to sound
    }
    if (slopes)
      this.echoes.forEach((e, i) => {
        const s = slopes[i],
          g = s ? 0.55 * Math.sqrt(45 / Math.max(s.d, 45)) * (s.face ?? 1) : 0;
        e.g.gain.setTargetAtTime(g, now, 0.5);
        if (!s) return;
        const t = Math.min((2 * s.d) / 335, 5.8);
        if (Math.abs(t - (e.t ?? -9)) > 0.06) {
          e.t = t;
          e.d.delayTime.setTargetAtTime(t, now, 1.2);
        }
        e.f.frequency.setTargetAtTime(2600 / (1 + s.d / 220), now, 0.6);
        e.p.positionX.setTargetAtTime(s.x, now, 0.4);
        e.p.positionY.setTargetAtTime(s.y ?? 0, now, 0.4);
        e.p.positionZ.setTargetAtTime(s.z, now, 0.4);
      });
  }
}
