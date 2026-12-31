// Long recordings, played without ever being unpacked whole. The packed file (Opus in an Ogg wrapper, about 1 MB for 96 s) stays as it came; only the seconds
// that are about to be heard are cut out of it, unpacked by the browser and handed to a small player on the sound's own thread. Unpacked whole, one background
// takes 25 MB, and a ride needs some twenty of them.
import { free } from '../load.js';

const PIECE = 2, // seconds unpacked at a time
  AHEAD = 3, // seconds that always lie ready: so long may the page stand still without a gap
  FRAME = 960, // samples of a packet at 48 kHz: all our files have packets of 20 ms
  WARM = 25; // packets unpacked before the wanted place and thrown away. Each builds on the ones before it; after half a second nothing is left of a wrong start

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i << 24;
  for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
  return c;
});

/** One after the other, each as a job of its own: ten sounds that begin together must not add up in one picture. */
let line = Promise.resolve();
const turn = () =>
  (line = line.then(
    () =>
      new Promise(done => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => (port1.close(), done());
        port2.postMessage(0);
      }),
  ));

/** A packed recording: knows where each packet lies, and unpacks any stretch of it. */
export class Packed {
  constructor(bytes) {
    const b = (this.bytes = new Uint8Array(bytes)),
      v = new DataView(bytes),
      starts = [];
    let end = 0,
      packet = 0; // which one: the first two describe the file
    for (let o = 0; o < b.length; ) {
      if (v.getUint32(o) !== 0x4f676753) throw Error('not an Ogg file');
      const n = b[o + 26];
      let q = o + 27 + n,
        size = 0;
      if (b[o + 5] & 1) throw Error('a packet runs over two pages');
      for (let i = 0; i < n; i++) {
        size += b[o + 27 + i];
        if (b[o + 27 + i] === 255) continue;
        if (!packet) this.head = b.slice(q, q + size);
        else if (packet > 1) starts.push(q, q + size);
        packet++;
        q += size;
        size = 0;
      }
      end = v.getUint32(o + 6, true) + v.getUint32(o + 10, true) * 2 ** 32;
      o = q;
    }
    this.at = Uint32Array.from(starts); // first and last byte of each packet
    this.count = starts.length / 2;
    this.channels = this.head[9];
    this.skip = this.head[10] | (this.head[11] << 8);
    this.end = end;
    this.duration = (end - this.skip) / 48000;
  }
  /** Packets a to b as a file of their own. */
  #cut(a, b) {
    const { at, bytes, head } = this,
      pages = [[[head]], [[new Uint8Array([79, 112, 117, 115, 84, 97, 103, 115, 0, 0, 0, 0, 0, 0, 0, 0])]]]; // "OpusTags", nobody, nothing
    let lace = 256;
    for (let i = a; i < b; i++) {
      const p = bytes.subarray(at[i * 2], at[i * 2 + 1]),
        n = Math.floor(p.length / 255) + 1;
      if (lace + n > 255) {
        pages.push([[]]);
        lace = 0;
      }
      pages.at(-1)[0].push(p);
      pages.at(-1)[1] = (i + 1 - a) * FRAME;
      lace += n;
    }
    const out = new Uint8Array(pages.reduce((s, [l]) => s + 27 + l.reduce((t, p) => t + Math.floor(p.length / 255) + 1 + p.length, 0), 0)),
      v = new DataView(out.buffer);
    let o = 0;
    pages.forEach(([list, time = 0], k) => {
      const from = o;
      out.set([79, 103, 103, 83, 0, k ? (k === pages.length - 1 ? 4 : 0) : 2], o);
      v.setUint32(o + 6, k === pages.length - 1 && b === this.count ? this.end - a * FRAME : time, true);
      v.setUint32(o + 14, 1, true);
      v.setUint32(o + 18, k, true);
      let q = o + 27;
      for (const p of list) {
        for (let n = p.length; n >= 0; n -= 255) out[q++] = Math.min(n, 255);
      }
      out[o + 26] = q - o - 27;
      for (const p of list) {
        out.set(p, q);
        q += p.length;
      }
      o = q;
      let c = 0;
      for (let i = from; i < o; i++) c = (c << 8) ^ CRC[(c >>> 24) ^ out[i]];
      v.setUint32(from + 22, c >>> 0, true);
    });
    return out.buffer;
  }
  /** Samples from..from + count at the decoder's own rate, one array a channel. mono: both sides laid together. */
  async unpack(decoder, from, count, mono = false) {
    const rate = decoder.sampleRate,
      packet = n => ((n / rate) * 48000 + this.skip) / FRAME,
      a = Math.max(Math.floor(packet(from)) - WARM, 0),
      b = Math.min(Math.ceil(packet(from + count)) + 4, this.count);
    if (a >= b) return Array.from({ length: mono ? 1 : this.channels }, () => new Float32Array(count));
    await turn();
    const all = await decoder.decodeAudioData(this.#cut(a, b)),
      o = from - Math.round((a * FRAME * rate) / 48000),
      side = c => {
        const d = new Float32Array(count);
        all.copyFromChannel(d, c, o);
        return d;
      },
      out = Array.from({ length: all.numberOfChannels }, (_, c) => side(c));
    for (let c = 0; c < all.numberOfChannels; c++) free(all.getChannelData(c).buffer); // at once: left to the browser a ride piles up 12 MB a second, and tidying that up stops it for 5 to 25 ms
    if (!mono || out.length < 2) return out;
    const [l, r] = out;
    for (let i = 0; i < count; i++) l[i] = (l[i] + r[i]) * 0.5;
    free(r.buffer);
    return [l];
  }
}

// The player. It keeps one place in the recording and moves on by the speed it is told, reading between two samples as the browser's own player does. Pieces
// may come at any time; should one ever be late, it fades out and in again within 5 ms instead of clicking, and it is still where it would have been.
const PLAYER = `registerProcessor('open-snow-tape', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'playbackRate', defaultValue: 1, automationRate: 'k-rate' }]; }
  constructor({ processorOptions: o }) {
    super();
    Object.assign(this, { start: o.start, stop: o.stop, ratio: o.ratio, end: o.end, pos: 0, parts: [], loud: 1 });
    this.done = p => { for (const d of p.data) d.buffer.transfer?.(0); }; // nobody tidies up on this thread
    const take = m => { if (m.stop !== undefined) this.stop = Math.min(this.stop, m.stop); else this.parts.push(m); };
    for (const m of o.parts) take(m);
    this.port.onmessage = e => take(e.data);
  }
  process(_, [out], { playbackRate }) {
    if (currentFrame >= this.stop) { this.parts.splice(0).forEach(this.done); return false; }
    const step = this.ratio * playbackRate[0], parts = this.parts, to = Math.min(128, this.stop - currentFrame);
    for (let i = Math.max(0, this.start - currentFrame); i < to; i++, this.pos += step) {
      const k = Math.floor(this.pos), f = this.pos - k;
      while (parts.length && k >= parts[0].from + parts[0].count) this.done(parts.shift());
      const p = parts[0];
      if (!p || k < p.from) { this.loud = 0; continue; }
      // how much is left without a break: over the last samples before one it goes quiet
      let left = 256;
      if (p.from + p.count - k < 256 && !(parts[1] && parts[1].from <= p.from + p.count) && p.from + p.count < this.end) left = p.from + p.count - k;
      this.loud = Math.min(this.loud + 1 / 256, left / 256, 1);
      const j = k - p.from;
      for (let c = 0; c < out.length; c++) { const d = p.data[c]; out[c][i] = (d[j] + (d[j + 1] - d[j]) * f) * this.loud; }
    }
    return true;
  }
})`;
const players = new WeakMap();
/** Has to be done once for each sound context before anything plays. */
export function player(ctx) {
  const c = ctx.createGain().context; // the tools put a clock of their own round the context; a node knows the real one
  if (!players.has(c)) {
    const url = URL.createObjectURL(new Blob([PLAYER], { type: 'text/javascript' }));
    players.set(
      c,
      c.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url)),
    );
  }
  return players.get(c);
}

const live = new Set();
let clock = null;
/** Keeps everything that sounds supplied. Called with every picture by the engine, and by itself where no engine runs. */
export function feed() {
  for (const t of live) t.feed();
}

/** One stretch of a recording: `at` and `length` in seconds, `reach`: how much more of the recording it may use up when it is played faster. */
export class Tape {
  #busy = null;
  #node = null;
  #seen = 0;
  #place = 0; // about where the player is, in samples from the start of the stretch
  #rate = 1;
  head = null; // the first piece
  ended = null; // called when it is over
  constructor(ctx, packed, at, length, { decoder = ctx, mono = false, reach = 1, track } = {}) {
    Object.assign(this, { ctx, packed, decoder, mono, track, at, length });
    this.first = Math.round(at * decoder.sampleRate);
    this.end = Math.min(Math.ceil(length * reach * decoder.sampleRate) + 512, Math.round(packed.duration * decoder.sampleRate) - this.first);
    this.fed = 0;
  }
  /** Unpacks the first piece, so that it can start at once. */
  ready() {
    if (!this.head && !this.#busy) this.#pull(0, p => (this.head = p));
    return !!this.head;
  }
  /** The same for those who wait. */
  async load() {
    this.ready();
    await this.#busy;
    return this;
  }
  /** Not needed soon: only remembers where it would begin. `packed` has to be given back before it is used again. */
  rest() {
    this.#spent();
    this.packed = null;
    this.fed = 0;
  }
  #spent() {
    free(...(this.head?.data ?? []).map(d => d.buffer));
    this.head = null;
  }
  #pull(from, then) {
    const count = Math.min(Math.round(PIECE * this.decoder.sampleRate), this.end - from);
    this.fed = from + count;
    const job = this.packed
      .unpack(this.decoder, this.first + from, count + 1, this.mono) // one sample more, to read between this piece and the next
      .then(data => then({ from, count, data }))
      .catch(e => console.warn('Snow Trip Simulator sound', e.message))
      .finally(() => (this.#busy = null));
    this.#busy = job;
    this.track?.(job);
  }
  /** Starts at the time t. Returns the node; playbackRate is its speed. */
  play(t, rate = 1) {
    const c = this.ctx.createGain().context,
      { sampleRate } = c,
      start = Math.round(t * sampleRate);
    this.#node = new AudioWorkletNode(c, 'open-snow-tape', {
      numberOfInputs: 0,
      outputChannelCount: [this.mono ? 1 : this.packed.channels],
      processorOptions: {
        start,
        stop: start + Math.round(this.length * sampleRate),
        ratio: this.decoder.sampleRate / sampleRate,
        end: this.end,
        parts: this.head ? [this.head] : [],
      },
    });
    this.playbackRate = this.#node.parameters.get('playbackRate');
    this.playbackRate.value = this.#rate = rate;
    this.#seen = t;
    this.over = t + this.length;
    if (!this.head && !this.#busy) this.fed = 0;
    this.#spent(); // the player has a copy of its own
    live.add(this);
    clock ??= setInterval(feed, 250);
    return this.#node;
  }
  speed(rate, now, lag = 0.12) {
    this.feed();
    this.#rate = rate;
    this.playbackRate.setTargetAtTime(rate, now, lag);
  }
  stop(t) {
    this.#node.port.postMessage({ stop: Math.round(t * this.#node.context.sampleRate) });
    this.over = Math.min(this.over, t);
  }
  feed() {
    const now = this.ctx.currentTime,
      { sampleRate } = this.decoder;
    if (now > this.over + 0.3) {
      live.delete(this);
      if (!live.size) clock = clearInterval(clock) ?? null;
      if (this.#node.context.currentTime < this.over) return; // a tool goes through a whole ride before it is made to sound
      this.#node.disconnect();
      this.ended?.();
      return;
    }
    if (now > this.#seen) {
      this.#place += (now - this.#seen) * this.#rate * sampleRate;
      this.#seen = now;
    }
    if (this.#busy || this.fed >= this.end || this.fed > this.#place + AHEAD * sampleRate) return;
    const { port } = this.#node;
    // after a long halt it goes on where it is now, not where it was left
    this.#pull(Math.max(this.fed, Math.floor(this.#place)), p =>
      port.postMessage(
        p,
        p.data.map(d => d.buffer),
      ),
    );
  }
}
