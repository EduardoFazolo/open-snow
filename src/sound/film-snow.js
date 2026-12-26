import { Packed, Tape } from './tape.js';
// Each pair is the typical 3–9 kHz and 300–1000 Hz level of the synthetic
// take, measured in the same units as tools/replay/bands.py.
const levels = { glide: [9.7, 24.7], run: [15.2, 25.7], carve: [18.7, 28.7], scrape: [15.5, 29.7], rest: [17.1, 23.1] };
// A breath through the face mask: where it rings, how sharply, and how loud against its 1.4 kHz (first three) or 3.5 kHz ring, as measured in two films.
const BREATH = [[950, 7, -3], [1385, 10, 0], [1740, 6, -3], [2700, 8, -9], [3480, 13, 0], [4580, 14, -8]];
const BREATH_LEVEL = 26.7;
const clamp = x => Math.min(1, Math.max(0, x)),
  db = x => 10 ** (x / 20);
const fade = Float32Array.from({ length: 65 }, (_, i) => Math.sin((i * Math.PI) / 128)),
  fall = fade.slice().reverse();
const url = '/audio/v7/',
  WINDY = ['wind', 'helmet'];

function gain(ctx, out) {
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(out);
  return g;
}

// Matched fourth-order crossovers. The low body and surface shear can
// move independently, without sweeping a filter through the sound.
function split(ctx, input, out, type, hz = 910) {
  for (let i = 0; i < 2; i++) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = -3.01;
    input.connect(f);
    input = f;
  }
  input.connect(out);
}

export class FilmSnow {
  layers = {};
  cues = {};
  last = {};
  // The new riding layers must not change the take order for falls.
  seed = 12371;
  contactRandom = () => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  wind = 1;
  nextWind = 0;
  grain = 0;
  nextAir = 0;
  flow = 1;
  flutter = [0, 0, 0];
  creak = 0;
  hit = -Infinity;
  /** out: where the board, the snow and his clothes go; air: where the wind goes. */
  constructor(ctx, out, air = out) {
    this.ctx = ctx;
    this.bus = gain(ctx, out);
    this.breeze = gain(ctx, air);
    this.bus.gain.value = this.breeze.gain.value = 1;
    this.ready = this.load().catch(e => console.warn('Film snow', e));
  }
  async load() {
    const files = await (await fetch(url + 'manifest.json')).json();
    const decoder = new OfflineAudioContext(2, 1, 32000);
    this.decoder = decoder;
    const packed = async file => new Packed(await (await fetch(url + file)).arrayBuffer());
    const decode = async file => decoder.decodeAudioData(await (await fetch(url + file)).arrayBuffer());
    const gust = await decode('gusts.wav');
    const input = this.ctx.createGain(),
      channels = this.ctx.createChannelSplitter(3);
    input.connect(channels);
    const gains = [0, 1, 2].map(i => {
      const g = gain(this.ctx, this.breeze);
      channels.connect(g, i);
      return g;
    });
    this.gust = { input, gains, takes: [gust], next: 0, index: -1 };
    // Start with one take per state. No film files are loaded in normal play.
    const list = Object.entries(files);
    for (let i = 0; i < 3; i++) {
      if (this.closed) return;
      await Promise.all(
        list.map(async ([key, item]) => {
          if (!Array.isArray(item)) {
            if (!i) this.cues[key] = { ...item, buffer: await decode(item.file) };
            return;
          }
          if (!item[i]) return;
          const buffer = await packed(item[i]);
          if (this.closed) return;
          if (!i) {
            const input = this.ctx.createGain(),
              bus = WINDY.includes(key) ? this.breeze : this.bus,
              high = gain(this.ctx, bus),
              low = gain(this.ctx, bus);
            if (key === 'wind') input.connect(low);
            else {
              split(this.ctx, input, high, 'highpass');
              split(this.ctx, input, low, 'lowpass');
            }
            const layer = (this.layers[key] = { input, high, low, takes: [], next: 0, index: -1 });
            if (!['wind', 'rest', 'helmet', 'sleeve'].includes(key)) {
              // Keep the original path for recovery. When riding, the
              // measured wind owns the bottom two octaves.
              const bass = this.ctx.createGain(),
                top = this.ctx.createGain();
              layer.board = gain(this.ctx, this.bus);
              layer.mid = gain(this.ctx, this.bus);
              layer.edge = gain(this.ctx, this.bus);
              split(this.ctx, input, bass, 'lowpass');
              split(this.ctx, bass, layer.board, 'highpass', 300);
              split(this.ctx, input, top, 'highpass');
              split(this.ctx, top, layer.mid, 'lowpass', 2900);
              split(this.ctx, top, layer.edge, 'highpass', 2900);
            }
          }
          this.layers[key].takes.push(buffer);
        }),
      );
    }
  }
  close(now) {
    this.closed = true;
    for (const b of [this.bus, this.breeze]) b.gain.setTargetAtTime(0, now, 0.012);
  }
  // Scatter long, overlapping excerpts. The next take starts at a different
  // offset even under constant pressure; neither file ends at the seam.
  stream(layer, now, random = layer === this.gust ? this.contactRandom : Math.random) {
    layer.tapes?.forEach(t => t.feed());
    if (now < layer.next - 0.25) return;
    const { takes, input } = layer,
      n = takes.length;
    layer.index = (layer.index + 1 + Math.floor(random() * Math.max(1, n - 1))) % n;
    const env = gain(this.ctx, input);
    const start = Math.max(layer.next, now + 0.008),
      duration = 9 + random() * 9,
      overlap = 0.42;
    const take = takes[layer.index],
      rate = 0.965 + 0.07 * random();
    env.gain.setValueCurveAtTime(fade, start, layer.next ? overlap : 0.08);
    env.gain.setValueCurveAtTime(fall, start + duration - overlap, overlap);
    const at = random() * (take.duration - duration * 1.04);
    if (take instanceof Packed) {
      // ready: the tools that make a film's sound ahead of the clock wait for it
      const { decoder } = this,
        tape = new Tape(this.ctx, take, at, duration, { decoder, reach: 1.04, track: job => (this.ready = Promise.all([this.ready, job])) });
      tape.play(start, rate).connect(env);
      tape.feed();
      tape.ended = () => env.disconnect();
      layer.tapes = [tape, ...(layer.tapes ?? [])].slice(0, 2);
    } else {
      const src = this.ctx.createBufferSource();
      src.buffer = take;
      src.playbackRate.value = rate;
      src.connect(env);
      src.start(start, at);
      src.stop(start + duration);
      src.onended = () => env.disconnect();
    }
    layer.next = start + duration - overlap;
  }
  shot(name, now, level, sharp = false) {
    const random = sharp ? this.contactRandom : Math.random;
    const cue = this.cues[name];
    if (!cue || !this.heard) return;
    const i = (this.last[name] = ((this.last[name] ?? -1) + 1 + Math.floor(random() * (cue.count - 1))) % cue.count);
    const src = this.ctx.createBufferSource(),
      env = gain(this.ctx, this.bus);
    env.gain.value = level;
    src.buffer = cue.buffer;
    src.playbackRate.value = 0.87 + random() * 0.26;
    if (sharp === 'thud') {
      // a board under a rider meets a bump with a soft push: nothing of it rings above the snow in the film
      const low = this.ctx.createGain();
      split(this.ctx, src, low, 'lowpass', 520);
      split(this.ctx, low, env, 'highpass', 110);
    } else if (sharp === 'dull') {
      const low = this.ctx.createGain(); // most grains crack in the middle, few reach the top
      split(this.ctx, src, low, 'lowpass', 3000);
      split(this.ctx, low, env, 'highpass', 275);
    } else if (sharp) split(this.ctx, src, env, 'highpass', 275);
    else src.connect(env);
    src.start(now + 0.005, i * cue.span, cue.span);
    src.onended = () => env.disconnect();
  }
  // Wind at the ears and the sleeves live their own lives: speed and turning of
  // the head move them, never the board. Outdoors is never quite silent.
  air(now, s, rest, riding, snow, wind) {
    if (now > this.nextAir) {
      this.flow = db(-4.5 + 9 * this.contactRandom());
      this.nextAir = now + 0.35 + 1.7 * this.contactRandom();
    }
    const f = s.fwd;
    let turn = 0;
    if (f && this.look) turn = Math.min(1, Math.hypot(f.x - this.look.x, f.y - this.look.y, f.z - this.look.z) / Math.max(now - this.at, 1 / 120) / 3);
    if (f) this.look = { ...f };
    this.at = now;
    this.turn = (this.turn ?? 0) + (turn - (this.turn ?? 0)) * 0.12;
    const on = s.snowStance !== 'lift',
      v = clamp((s.speed ?? 0) / 13);
    for (const [key, level, tau] of [
      ['helmet', (rest ? 0.055 : 0.05 + 0.2 * v ** 1.4) * this.flow * (1 + 0.8 * this.turn), 0.22],
      ['sleeve', (rest ? 0.03 : 0.02) + (rest ? 0.45 : 0.15) * this.turn, 0.07],
    ]) {
      const l = this.layers[key];
      if (!l || !(WINDY.includes(key) ? wind : snow)) continue;
      this.stream(l, now, this.contactRandom);
      for (const g of [l.low, l.high]) g.gain.setTargetAtTime(on ? level : 0, now, tau);
    }
  }
  // One breath as the film's camera heard it: quick to rise, slow to let go, always at the same few pitches. e: length s, low and high dBFS.
  breathe(now, e) {
    if (!this.heard) return;
    const c = this.ctx,
      r = this.contactRandom,
      span = e.length * 1.5 + 0.06,
      buffer = c.createBuffer(1, Math.ceil(span * c.sampleRate), c.sampleRate),
      x = buffer.getChannelData(0),
      src = c.createBufferSource();
    let flutter = 0;
    for (let i = 0; i < x.length; i++) {
      if (i % 480 === 0) flutter = 0.7 * flutter + 0.5 * (r() - 0.5);
      const u = i / c.sampleRate / e.length,
        rise = clamp(u / 0.16);
      x[i] = (r() * 2 - 1) * rise * rise * (3 - 2 * rise) * Math.exp(-0.85 * Math.max(u - 0.16, 0) ** 1.5 * 1.6) * clamp((span / e.length - u) * 3) * (1.2 + flutter);
    }
    src.buffer = buffer;
    const size = 0.985 + 0.03 * r(),
      out = gain(c, this.bus);
    out.gain.value = 1;
    BREATH.forEach(([hz, q, level], i) => {
      const g = gain(c, out);
      let from = src;
      for (let k = 0; k < 2; k++) {
        const f = c.createBiquadFilter(); // twice, so the ring stands clear of its surroundings
        f.type = 'bandpass';
        f.Q.value = q * 0.64;
        f.frequency.value = hz * size;
        from.connect(f);
        from = f;
      }
      from.connect(g);
      g.gain.value = db((i < 3 ? e.low : e.high - 2) + level + BREATH_LEVEL);
    });
    src.start(now + 0.005);
    src.onended = () => out.disconnect();
  }
  /** snow, wind: can these two be heard at all (the player's volumes). */
  update(now, s, snow = true, wind = true) {
    this.heard = snow;
    const riding = s.snowStance === 'ride' && s.windBands && s.edgeBands && now - this.hit > 1;
    const [bright, middle, board] = riding ? s.edgeBands : s.snowBands;
    const rest = ['still', 'strap', 'sit', 'rise', 'lie'].includes(s.snowStance);
    for (const e of s.events ?? []) {
      // No two contacts are alike: many short dull thuds, few that ring.
      if (e.type === 'chatter' && riding) this.shot('rebound', now, 0.06 + 0.3 * e.force ** 1.5, 'thud');
      if (e.type === 'knock') riding ? this.shot('rebound', now, 0.05 + 0.3 * e.force, 'thud') : this.shot('slap', now, 0.065 + 0.3 * e.force);
      if (e.type === 'hit' && e.part !== 'hand' && now - this.hit > 0.6) {
        this.hit = now;
        this.shot('body', now, 0.84);
      }
      if (e.type === 'breath') this.breathe(now, e);
      if (e.type === 'rustle' || (e.type === 'hit' && e.part === 'hand')) {
        const contact = e.type === 'hit' ? 0.72 : clamp(e.force);
        this.shot('cloth', now, 0.088 * contact);
        if (now > this.creak && rest) {
          this.shot('creak', now + 0.055, 0.056 * contact);
          this.creak = now + 1.35 + Math.random();
        }
      }
    }
    // Hard grains under the edge. In the film about three a second stand out threefold from the hiss, one a second fourfold, one in three
    // seconds sixfold, each 2 ms long, whether the snow is loud or soft.
    if (riding && now > this.grain) {
      const r = this.contactRandom,
        stands = Math.min(11, 2.1 * (r() + 0.004) ** (-1 / 3));
      if (this.grain) this.shot('grit', now, db(middle - 50) * stands, r() < 0.14 || 'dull');
      this.grain = now - Math.log(1 - r() * 0.999) / 8;
    }
    this.air(now, s, rest, riding, snow, wind);
    if (now > this.nextWind) {
      this.wind = db(-3 + Math.random() * 6);
      this.nextWind = now + 0.42 + 1.9 * Math.random();
    }
    if (this.gust && wind) {
      this.stream(this.gust, now);
      this.gust.gains.forEach((g, i) => {
        // Carriers are -20 dB RMS. Allow for the master gain and the
        // shoulders of the adjacent bands. Restore gust peaks after smoothing.
        const level = riding ? s.windBands[i] : -90;
        const crest = Math.max(level + 39, 0) * (i < 2 ? 0.16 : 0.08);
        // Between the measured points the air flutters by itself, more in the upper half: 1.8 dB in the film where the recording has 1.
        const step = Math.min(now - (this.fluttered ?? now), 0.1);
        this.flutter[i] += -this.flutter[i] * Math.min(1, step * 14) + (this.contactRandom() - 0.5) * Math.sqrt(step * 28) * 3.46 * [1.1, 0.9, 2.3][i];
        g.gain.setTargetAtTime(riding ? db(level + 15.5 + crest + this.flutter[i] - (i > 1 ? 0.7 : 0.2)) : 0, now, 0.03);
      });
      this.fluttered = now;
    }
    const glide = clamp((12 - bright) / 5),
      carve = clamp((bright - 12) / 5);
    const scrape = clamp((middle - bright - 2) / 5) * (1 - 0.65 * glide);
    const weights = {
      glide: glide * (1 - scrape),
      run: (1 - glide - carve) * (1 - scrape),
      carve: carve * (1 - scrape),
      scrape,
      rest: 0,
    };
    for (const key of ['glide', 'run', 'carve', 'scrape', 'rest', 'wind']) {
      const l = this.layers[key];
      if (!l || !(key === 'wind' ? wind : snow)) continue;
      this.stream(l, now);
      if (key === 'wind') {
        const across = s.fwd && s.side ? Math.abs(s.fwd.x * s.side.x + s.fwd.z * s.side.z) : 0;
        const w = (rest ? 0.53 : 0.37 + 0.53 * clamp(s.speed / 6)) * (0.92 + 0.24 * across) * this.wind;
        l.low.gain.setTargetAtTime(riding ? 0 : w, now, riding ? 0.045 : 0.29);
        continue;
      }
      const weight = rest ? Number(key === 'rest') : weights[key];
      const [top, body] = levels[key],
        a = Math.sqrt(weight);
      // A faint sleeve movement should not bring up a whole close scrape.
      const nearLoss = rest ? 1.6 + 4 * clamp((7 - bright) / 7) : 0.3;
      if (l.edge) {
        const r = riding ? a : 0;
        const centre = { glide: 14.5, run: 16.9, carve: 19.7, scrape: 21.5 }[key];
        // Independent midrange follows the mass of snow under the edge.
        l.mid.gain.setTargetAtTime(r * db(Math.min(9, middle - centre)), now, 0.035);
        l.edge.gain.setTargetAtTime(r * db(Math.min(9, bright - top)), now, 0.035);
        l.board.gain.setTargetAtTime(r * db(Math.min(10, board - body + 0.12 * (board - 24) + 1.1)), now, 0.026);
      }
      l.high.gain.setTargetAtTime(riding ? 0 : a * db(Math.min(8, bright - top + 0.1 * (bright - 14) - nearLoss)), now, 0.085);
      l.low.gain.setTargetAtTime(
        riding ? 0 : a * db(Math.min(7, board - body + 0.11 * (board - 24) - (rest ? 2.9 : 1.4))),
        now,
        0.092,
      );
    }
  }
}
