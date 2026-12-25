import manifest from './manifest.json';
const { rate, families } = manifest,
  N = rate / 30;
const clamp = x => Math.max(0, Math.min(1, x));
const db = x => 10 ** (x / 20);

// One fracture and its smaller aftershocks. A compact pressure pulse with
// zero integral, no sustained oscillator. Equal energy across sizes.
export function fractures(random) {
  const bank = {};
  for (const [name, [count, lo, hi, splits]] of Object.entries(families)) {
    bank[name] = Array.from({ length: count }, () => {
      const hz = lo * (hi / lo) ** random();
      const x = new Float32Array(Math.ceil(((splits + 4) * rate) / hz));
      let at = 0;
      for (let j = 0; j < splits; j++) {
        const scale = (Math.PI * hz * (0.85 + random() * 0.6)) / rate;
        const amp = (random() < 0.5 ? -1 : 1) * Math.exp((-2.4 * j) / splits);
        for (let i = 0; i < 8 / scale && at + i < x.length; i++) {
          const t = (i * scale - 4) ** 2;
          x[at + i] += amp * (1 - 2 * t) * Math.exp(-t);
        }
        at += Math.floor((random() * 1.55 * rate) / hz);
      }
      const energy = Math.sqrt(x.reduce((a, b) => a + b * b, 0));
      return x.map(v => v / energy);
    });
  }
  return bank;
}

// Mix contact points into short adjacent buffers. Carry each pulse over
// the seam, including a long impact. No Web Audio node per crystal.
export class DrySnow {
  next = 0;
  crush = 0;
  dig = 0;
  lastHit = -Infinity;
  left = new Float32Array(rate / 3);
  right = new Float32Array(rate / 3);
  constructor(ctx, out, random = Math.random) {
    this.ctx = ctx;
    this.out = out;
    this.random = random;
    this.bank = fractures(random);
  }
  strike(name, at, gain) {
    const { random, left, right } = this,
      list = this.bank[name];
    const x = list[Math.floor(random() * list.length)],
      pan = (random() - 0.5) * 0.46;
    const a = gain * (1 - pan),
      b = gain * (1 + pan);
    for (let i = 0; i < x.length; i++) {
      left[at + i] += a * x[i];
      right[at + i] += b * x[i];
    }
  }
  render(s) {
    const { random } = this;
    const [bright, middle, board] = s.snowBands;
    const pressure = clamp((bright + 3) / 23);
    const rough = clamp(Math.abs(bright - (this.previous ?? bright)) / 5);
    this.previous = bright;
    const close = Math.max(this.crush, this.dig);
    const count = 1 + Math.floor(740 * pressure ** 2 * (1 - 0.45 * close));
    // bands.py reports Hann-windowed spectral energy at 24 kHz.
    const volume = db(bright - 63.4 + 0.055 * (bright - 14) - 0.8 * close);
    const level = volume * Math.sqrt(N / count) * 1.22;
    for (let i = 0; i < count; i++) {
      const at = Math.floor(random() * N);
      const family = random() < 0.13 + 0.25 * pressure ? 'chip' : 'crystal';
      this.strike(family, at, level * (0.33 + random() * 1.18));
    }
    // A stuck piece breaks free in a flurry, leaving most 2 ms
    // windows untouched. Size varies independently of the fine grains.
    if (random() < 0.36 + 0.35 * rough) {
      const at = Math.floor(random() * N);
      const size = volume * (2 + (10 + 5 * rough) * random() ** 1.9);
      for (let j = 0; j < 4; j++) this.strike('crystal', at + Math.floor(random() * 76), size);
    }
    const chunks = 1 + Math.floor(75 * pressure ** 2);
    const weight = db(Math.min(middle, bright + 6) - 62.6) * Math.sqrt(N / chunks);
    for (let i = 0; i < chunks; i++) {
      const at = Math.floor(random() * N);
      this.strike(random() < close ? (this.dig > this.crush ? 'dig' : 'crush') : 'crumb', at, weight * (0.25 + random() * 1.3));
    }
    // A stiff edge skips and catches several times on the same ridge.
    if (random() < 0.04 + 0.76 * pressure + 0.16 * rough) {
      let at = Math.floor(random() * N);
      const force = db(Math.min(31, board, bright + 15) - 58) * 20 * (0.55 + random()) * (1 + 0.35 * rough);
      for (let j = 0; j < 4; j++) {
        const g = force * Math.exp(-0.48 * j);
        this.strike('knock', at, g);
        this.strike('flex', at, g * 1.3);
        at += Math.floor(rate * (0.002 + random() * 0.012));
      }
    }
    this.crush *= 0.91;
    this.dig *= 0.83;
  }
  update(now, s) {
    for (const e of s.events ?? []) {
      if (e.type === 'hit' && e.part !== 'hand' && now - this.lastHit > 0.55) {
        this.lastHit = now;
        this.strike('impact', 0, Math.min(9, e.force / 30));
        this.crush = 1;
      } else if (e.type === 'rustle' || e.type === 'hit') {
        this.dig = e.type === 'hit' ? 0.9 : 0.5 + 0.5 * e.force;
      }
    }
    if (this.next < now + 0.003) this.next = now + 0.006;
    if (this.next > now + 0.036) return;
    this.render(s);
    const b = this.ctx.createBuffer(2, N, rate);
    for (const [i, x] of [this.left, this.right].entries()) {
      b.copyToChannel(x.subarray(0, N), i);
      x.copyWithin(0, N);
      x.fill(0, -N);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.connect(this.out);
    src.start(this.next);
    this.next += N / rate;
  }
}
