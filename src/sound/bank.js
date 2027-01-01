// The recorded material. Long textures are woven, never looped: every few seconds a new stretch from somewhere else in the
// recording fades in over the last one. Single events are dealt like cards, so none returns until the others were heard.
import { free } from '../load.js';
import { Packed, Tape, player } from './tape.js';
const db = v => 10 ** (v / 20),
  REF = -23,
  small = d => {
    const x = new Int16Array(d.length);
    for (let i = 0; i < x.length; i++) x[i] = Math.round(Math.max(-1, Math.min(d[i], 1)) * 32767);
    return x;
  };
export class Bank {
  textures = {};
  takes = {};
  missing = new Set();
  used = {};
  bags = {};
  constructor(ctx, sets) {
    this.ctx = ctx;
    this.sets = sets ?? ['v2/board', 'v2/world', 'v3/board', 'v3/world', 'v3/bed', 'v4/board', 'v5/board', 'v8/board'];
  } // later recordings replace earlier ones of the same name
  async open() {
    await player(this.ctx);
    const found = await Promise.all(
      this.sets.map(async set => {
        try {
          const res = await fetch(`/audio/${set}/manifest.json`);
          if (!res.ok || res.headers.get('content-type')?.includes('html')) return null;
          return [set, await res.json()];
        } catch (e) {
          console.warn('Snow Trip Simulator sound', set, e.message);
          return null;
        }
      }),
    );
    for (const f of found)
      if (f) {
        const [path, m] = f,
          set = path.split('/')[1],
          root = `/audio/${path}/`;
        for (const [k, t] of Object.entries(m.textures ?? {}))
          this.textures[k] = {
            url: root + t.file,
            gain: db(REF - (t.lufs ?? REF)),
            mono: set === 'board',
            set,
            hint: t.suggested_db,
          };
        for (const [k, t] of Object.entries(m.takes ?? {}))
          this.takes[k] = { url: root + t.file, list: t.takes, kind: t.kind, set };
      }
  }
  /** Whatever is on its way for this sound is in e.loading, for the tools that make a ride's sound without waiting for the clock. */
  #track(e, job) {
    const all = (e.loading = Promise.all([e.loading, job]).finally(() => e.loading === all && (e.loading = null)));
    return job;
  }
  #fetch(e) {
    return (e.coming ??= this.#track(
      e,
      fetch(e.url)
        .then(r => r.arrayBuffer())
        .then(b => {
          e.packed = new Packed(b);
          return e.list && this.#deal(e);
        })
        .then(() => e)
        .catch(err => {
          console.warn('Snow Trip Simulator sound', e.url, err.message);
          e.failed = true;
        })
        .finally(() => (e.coming = null)),
    ));
  }
  /** Single events. What answers the rider lies ready, in 16 bits and without the pauses between the takes; the far sounds of the mountain are unpacked one
      by one when they are heard. Both are put in order once, softest to heaviest. */
  async #deal(e) {
    const ready = e.set === 'board',
      loud = [],
      rate = this.ctx.sampleRate;
    if (!ready && e.rank) return;
    e.ready = ready ? [] : null;
    for (const [i, [at, length]] of e.list.entries()) {
      const data = await e.packed.unpack(this.ctx, Math.floor(at * rate), Math.ceil(length * rate) + 1),
        x = data[0];
      let p = 0;
      for (let k = 0; k < Math.floor(length * rate); k += 7) p += x[k] ** 2;
      loud.push([i, p]);
      e.ready?.push(data.map(d => small(d)));
      free(...data.map(d => d.buffer));
    }
    e.rank = loud.sort((p, q) => p[1] - q[1]).map(p => p[0]);
    if (ready) e.packed = null;
  }
  /** Wide backgrounds hold nothing above 15 kHz, so they are unpacked at a lower rate and take a third less memory. */
  #decoder(e) {
    return e.set === 'world' && !e.list ? (this.low ??= new OfflineAudioContext(2, 1, 32000)) : this.ctx;
  }
  /** A long texture, fetched when first wanted and dropped again when nobody has needed it for a while. */
  texture(name, now) {
    const e = this.textures[name];
    if (!e) {
      this.missing.add(name);
      return null;
    }
    e.at = now;
    if (!e.packed && !e.failed) this.#fetch(e);
    return e.packed ? e : null;
  }
  /** A stretch of a texture, see tape.js. */
  tape(e, at, length, reach) {
    return new Tape(this.ctx, e.packed, at, length, { decoder: this.#decoder(e), mono: e.mono, reach, track: job => this.#track(e, job) });
  }
  sweep(now) {
    for (const e of Object.values(this.textures)) if (e.packed && !e.coming && now - (e.at ?? now) > 25) e.packed = null;
  }
  load(names) {
    return Promise.all(
      names
        .map(n => this.takes[n] ?? this.textures[n])
        .filter(e => e && !e.packed && !e.ready)
        .map(e => this.#fetch(e)),
    );
  }
  /** One take. force 0..1 leans towards the quieter or the heavier recordings. */
  take(name, force = 0.5, only) {
    const e = this.takes[name];
    if (!e) {
      this.missing.add(name);
      return null;
    }
    if (!e.rank || (!e.packed && !e.ready) || e.coming) {
      if (!e.failed) this.#fetch(e);
      return null;
    }
    const n = e.rank.length,
      seen = (this.bags[name] ??= []),
      want = force * (n - 1);
    let best = 0,
      score = 1e9;
    for (let k = 0; k < n; k++) {
      if (only && e.kind?.[e.rank[k]] !== only) continue;
      const age = seen.lastIndexOf(e.rank[k]),
        tired = age < 0 ? 0 : ((age + 1) / seen.length) * n * 1.2,
        s = Math.abs(k - want) * 0.55 + tired + Math.random() * n * 0.45;
      if (s < score) {
        score = s;
        best = e.rank[k];
      }
    }
    seen.push(best);
    if (seen.length > Math.max(2, Math.floor(n * 0.75))) seen.shift();
    const [at, length] = e.list[best],
      { sampleRate } = this.ctx,
      made = data => {
        const b = this.ctx.createBuffer(data.length, data[0].length, sampleRate);
        data.forEach((d, c) => b.getChannelData(c).set(d));
        return b;
      };
    // buffer: at once, or a promise of it a moment later. gain: whole numbers are far too loud, and the sound's own thread sets that right for nothing.
    return {
      gain: e.ready ? 1 / 32767 : 1,
      buffer: e.ready
        ? made(e.ready[best])
        : this.#track(e, e.packed.unpack(this.ctx, Math.floor(at * sampleRate), Math.ceil(length * sampleRate) + 1).then(data => {
            const b = made(data);
            free(...data.map(d => d.buffer));
            return b;
          })),
      length,
      index: best,
    };
  }
}

const RISE = Float32Array.from({ length: 65 }, (_, i) => Math.sin(((i / 64) * Math.PI) / 2)),
  FALL = RISE.slice().reverse();
/** One endless texture, woven from its recording. */
export class Weave {
  level = 0;
  rate = 1;
  next = 0;
  asked = 0;
  coming = null; // the stretch after this one
  live = [];
  last = [];
  quiet = 999;
  constructor(bank, name, out, { span = [5, 11], fade = 1.4 } = {}) {
    this.bank = bank;
    this.name = name;
    this.span = span;
    this.fade = fade;
    this.node = bank.ctx.createGain();
    this.node.gain.value = 0;
    this.node.connect(out);
  }
  set(now, level, rate = 1, lag = 0.08) {
    const g = this.node.gain;
    if (level < 0.0006) level = 0;
    if (level || this.level) {
      if (Math.abs(level - this.level) > 0.0006 + this.level * 0.012 || (!level && this.level)) {
        g.setTargetAtTime(level, now, lag);
        this.level = level;
      }
    }
    this.quiet = level ? 0 : this.quiet + 1;
    this.live = this.live.filter(v => {
      v.tape.feed();
      return now < v.end;
    });
    if (this.quiet > 240) {
      if (now - this.asked > 25) this.coming?.tape.rest(); // it keeps its place, not the sound
      return;
    }
    this.asked = now;
    const e = this.bank.texture(this.name, now);
    if (!e) return;
    if (Math.abs(rate - this.rate) > 0.004) {
      this.rate = rate;
      for (const v of this.live) v.tape.speed(rate * v.own, now);
    }
    // The next stretch lies ready long before it is due, so a sound that is called for is there at once.
    const { tape, own, length, fade } = (this.coming ??= this.#deal(e));
    tape.packed = e.packed;
    if (!tape.ready() || now < this.next - 0.25) return;
    const t = Math.max(now + 0.02, this.next),
      env = this.bank.ctx.createGain();
    env.gain.value = 0;
    // The first stretch comes in quickly.
    const inn = this.live.length ? fade : 0.05;
    env.gain.setValueCurveAtTime(
      RISE.map(v => v * e.gain),
      t,
      inn,
    );
    env.gain.setValueCurveAtTime(
      FALL.map(v => v * e.gain),
      t + length - fade,
      fade,
    );
    tape.play(t, this.rate * own).connect(env);
    env.connect(this.node);
    tape.ended = () => env.disconnect();
    this.live.push({ tape, own, end: t + length + 0.05 });
    this.next = t + length - fade;
    this.coming = this.#deal(e);
    this.coming.tape.ready();
  }
  /** Which stretch comes next: far from the last three. */
  #deal(e) {
    const total = e.packed.duration,
      fade = Math.min(this.fade, total * 0.15),
      length = Math.min(this.span[0] + Math.random() * (this.span[1] - this.span[0]), total * 0.7);
    let at = 0,
      best = -1;
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.max(total - length * 1.25 - 0.1, 0.01),
        far = Math.min(...this.last.map(b => Math.abs(a - b)), 1e3);
      if (far > best) {
        best = far;
        at = a;
      }
    }
    this.last.push(at);
    if (this.last.length > 3) this.last.shift();
    return { tape: this.bank.tape(e, at, length + 0.05, 1.4), own: 0.965 + Math.random() * 0.07, length, fade };
  }
}
