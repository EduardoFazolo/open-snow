// The recorded material. Long textures are woven, never looped: every few seconds a new stretch from somewhere else in the
// recording fades in over the last one. Single events are dealt like cards, so none returns until the others were heard.
const db = v => 10 ** (v / 20),
  REF = -23;
export class Bank {
  textures = {};
  takes = {};
  missing = new Set();
  used = {};
  bags = {};
  constructor(ctx, sets) {
    this.ctx = ctx;
    this.sets = sets ?? ['v2/board', 'v2/world', 'v3/board', 'v3/world', 'v3/bed', 'v4/board', 'v5/board'];
  } // later recordings replace earlier ones of the same name
  async open() {
    const found = await Promise.all(
      this.sets.map(async set => {
        try {
          const res = await fetch(`/audio/${set}/manifest.json`);
          if (!res.ok || res.headers.get('content-type')?.includes('html')) return null;
          return [set, await res.json()];
        } catch (e) {
          console.warn('Open Snow sound', set, e.message);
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
  #fetch(e) {
    return (e.loading ??= fetch(e.url)
      .then(r => r.arrayBuffer())
      .then(b => this.#decoder(e).decodeAudioData(b))
      .then(async b => {
        e.buffer = e.mono && b.numberOfChannels > 1 ? await this.#mono(b) : b;
        e.loading = null;
        if (e.list) this.#order(e);
        return e;
      })
      .catch(err => {
        console.warn('Open Snow sound', e.url, err.message);
        e.failed = true;
      }));
  }
  /** Wide backgrounds hold nothing above 15 kHz, so they are unpacked at a lower rate and take a third less memory. */
  #decoder(e) {
    return e.set === 'world' && !e.list ? (this.low ??= new OfflineAudioContext(2, 1, 32000)) : this.ctx;
  }
  /** Bit by bit: a minute of sound in one go would hold the picture up for 40 ms. */
  async #mono(b) {
    const o = this.ctx.createBuffer(1, b.length, b.sampleRate),
      d = o.getChannelData(0),
      l = b.getChannelData(0),
      r = b.getChannelData(1);
    for (let from = 0; from < d.length; ) {
      const to = Math.min(from + 200000, d.length);
      for (let i = from; i < to; i++) d[i] = (l[i] + r[i]) * 0.5;
      if ((from = to) < d.length) await new Promise(next => setTimeout(next, 4));
    }
    return o;
  }
  /** A long texture, loaded when first wanted and dropped again when nobody has needed it for a while. */
  texture(name, now) {
    const e = this.textures[name];
    if (!e) {
      this.missing.add(name);
      return null;
    }
    e.at = now;
    if (!e.buffer && !e.failed) this.#fetch(e);
    return e.buffer ? e : null;
  }
  sweep(now) {
    for (const e of Object.values(this.textures)) if (e.buffer && now - e.at > 25) e.buffer = null;
  }
  load(names) {
    return Promise.all(
      names
        .map(n => this.takes[n] ?? this.textures[n])
        .filter(e => e && !e.buffer)
        .map(e => this.#fetch(e)),
    );
  }
  /** Softest to heaviest, worked out once when a recording arrives, not in the middle of a jump. */
  #order(e) {
    e.rank ??= e.list
      .map(([a, d], i) => {
        const x = e.buffer.getChannelData(0),
          s = Math.floor(a * e.buffer.sampleRate),
          n = Math.floor(d * e.buffer.sampleRate);
        let p = 0;
        for (let k = s; k < s + n; k += 7) p += (x[k] ?? 0) ** 2;
        return [i, p];
      })
      .sort((p, q) => p[1] - q[1])
      .map(p => p[0]);
  }
  /** One take. force 0..1 leans towards the quieter or the heavier recordings. */
  take(name, force = 0.5, only) {
    const e = this.takes[name];
    if (!e) {
      this.missing.add(name);
      return null;
    }
    if (!e.buffer) {
      if (!e.failed) this.#fetch(e);
      return null;
    }
    this.#order(e);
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
    const [at, length] = e.list[best];
    return { buffer: e.buffer, at, length, index: best };
  }
}

const RISE = Float32Array.from({ length: 65 }, (_, i) => Math.sin(((i / 64) * Math.PI) / 2)),
  FALL = RISE.slice().reverse();
/** One endless texture, woven from its recording. */
export class Weave {
  level = 0;
  rate = 1;
  next = 0;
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
    if (this.quiet > 240) return;
    const e = this.bank.texture(this.name, now);
    if (!e) return;
    if (Math.abs(rate - this.rate) > 0.004) {
      this.rate = rate;
      for (const v of this.live) v.src.playbackRate.setTargetAtTime(rate * v.own, now, 0.12);
    }
    if (now < this.next - 0.25) return;
    const total = e.buffer.duration,
      fade = Math.min(this.fade, total * 0.15),
      length = Math.min(this.span[0] + Math.random() * (this.span[1] - this.span[0]), total * 0.7),
      t = Math.max(now + 0.02, this.next);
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
    const src = this.bank.ctx.createBufferSource(),
      env = this.bank.ctx.createGain(),
      own = 0.965 + Math.random() * 0.07;
    src.buffer = e.buffer;
    src.playbackRate.value = this.rate * own;
    env.gain.value = 0;
    // The first stretch comes in quickly, so a sound that is called for is there at once.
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
    src.connect(env);
    env.connect(this.node);
    src.start(t, at);
    src.stop(t + length + 0.05);
    const v = { src, own };
    this.live.push(v);
    src.onended = () => {
      this.live.splice(this.live.indexOf(v), 1);
      env.disconnect();
    };
    this.next = t + length - fade;
  }
}
