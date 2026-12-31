// The sounds of the screens. Small moves are almost nothing; a full musical answer is kept for a choice, a place, a ride that begins. Behind them, as long as the
// mountain is seen from above, its air: always there, moving with the view. Made for the game (tools/audio/listen/cues.py), judged against Steep in docs/STEEP-AUDIO.md.
import { Packed, Tape, player } from '../sound/tape.js';
const CUES = {
    // file, loudness, highest tone let through
    move: ['move', 0.42, 6500],
    back: ['back', 0.4, 4200],
    choose: ['choose', 0.75],
    open: ['open', 1],
    close: ['close', 0.8],
    place: ['place', 0.5, 5200],
    drop: ['drop', 1.15],
    pause: ['pause', 0.6],
    resume: ['resume', 0.6],
    weather: ['weather', 1.1],
    land: ['land', 0.5],
    save: ['save', 0.9],
  },
  rand = (a, b) => a + (b - a) * Math.random();
export class Voice {
  bank = new Map();
  windy = 0;
  wanted = false;
  constructor(audio) {
    this.audio = audio;
  }
  /** Ready once the engine is built and somebody has touched the page. */
  get #ctx() {
    const { ctx, master } = this.audio;
    if (!ctx || !master || ctx.state !== 'running') return null;
    if (!this.out) {
      const gain = v => {
        const g = ctx.createGain();
        g.gain.value = v;
        return g;
      };
      this.out = gain(0.9);
      this.out.connect(master);
      this.clicks = this.audio.tap('menu', this.out);
      this.score = gain(0);
      this.score.connect(this.audio.tap('music', this.out));
      this.hollow = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' });
      this.hollow.frequency.value = 500;
      this.hollow.Q.value = 0.9;
      this.wind = gain(0);
      this.hollow.connect(this.wind).connect(this.audio.tap('wind', this.out));
      for (const [f] of Object.values(CUES)) this.#load(`ui/${f}`).catch(() => {});
    }
    return ctx;
  }
  #load(name, long) {
    if (!this.bank.has(name)) {
      const { ctx } = this.audio,
        got = fetch(`/audio/${name}.opus`)
          .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(Error(`${name} ${r.status}`))))
          .then(b => (long ? player(ctx).then(() => new Packed(b)) : ctx.decodeAudioData(b)));
      got.catch(() => this.bank.delete(name));
      this.bank.set(name, got);
    }
    return this.bank.get(name);
  }
  async play(name, k = 1) {
    const c = this.#ctx,
      [file, level, top] = CUES[name];
    if (!c || !this.audio.on('menu')) return;
    const asked = c.currentTime;
    if (name === 'move' && asked - (this.last ?? -1) < 0.05) return;
    this.last = asked;
    try {
      const b = await this.#load(`ui/${file}`);
      if (c.currentTime - asked > 0.25) return; // too late to belong to the hand
      const v = c.createBufferSource(),
        g = c.createGain();
      v.buffer = b;
      v.playbackRate.value = rand(0.985, 1.015);
      g.gain.value = level * k;
      let from = v;
      if (top) {
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = top;
        from = v.connect(f);
      }
      from.connect(g).connect(this.clicks);
      v.start();
    } catch (e) {
      console.warn('Snow Trip Simulator', e.message);
    }
  }
  /** The piece of the title, "The first ridge": from its beginning, once, then the wind alone. level 0 lets it go. */
  music(level, seconds = 1.2, from = 0) {
    this.level = level;
    const c = this.#ctx;
    if (!c) return;
    this.score.gain.setTargetAtTime(level * 0.62, c.currentTime, seconds);
    if (level && !this.piece) {
      const mine = (this.piece = { v: null });
      this.#load('first_ridge', true)
        .then(b => new Tape(c, b, from, b.duration - from).load())
        .then(v => {
          if (this.piece !== mine || !this.level) return void (this.piece = null);
          mine.v = v;
          v.ended = () => (mine.over = true) && this.piece === mine && this.level && setTimeout(() => this.piece === mine && ((this.piece = null), this.level && this.music(this.level)), 45000);
          v.play(c.currentTime + 0.01).connect(this.score);
        })
        .catch(() => (this.piece = null));
    } else if (!level && this.piece) {
      const { v } = this.piece;
      this.piece = null;
      v?.stop(c.currentTime + seconds * 5);
    }
  }
  /** Is the piece to be heard just now? Between two times it rests for a while. */
  get plays() {
    return !!this.piece && !this.piece.over;
  }
  /** The air up there. high 0..1 with the distance, rush 0..1 with the movement. Pieces of one recording, laid over each other, never the same twice. */
  air(level, high, rush, dt) {
    const c = this.#ctx;
    if (!c) return;
    const now = c.currentTime;
    this.wind.gain.setTargetAtTime(level * (0.34 + 0.5 * rush), now, level ? 0.5 : 0.9);
    this.hollow.frequency.setTargetAtTime(330 + 520 * (1 - high) + 1500 * rush, now, 0.28);
    if (!level || !this.audio.on('wind') || (this.windy -= dt) > 0) return;
    this.windy = 7;
    const long = 13,
      rate = rand(0.82, 1.04);
    this.#load('v2/world/air_summit', true)
      .then(b => new Tape(c, b, rand(0, Math.max(b.duration - long * 1.05, 0)), long, { reach: 1.05 }).load())
      .then(v => {
        const g = c.createGain(),
          t = c.currentTime + 0.05;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(1, t + 5);
        g.gain.setValueAtTime(1, t + long - 5);
        g.gain.linearRampToValueAtTime(0, t + long);
        v.play(t, rate).connect(g).connect(this.hollow);
        v.ended = () => g.disconnect();
      })
      .catch(() => {});
  }
}
