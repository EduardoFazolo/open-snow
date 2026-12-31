// Music comes and goes with the light. Two performances per mood, in three stems that follow your speed.
import { Packed, Tape } from './tape.js';
const STEMS = ['body', 'detail', 'space'],
  INTRO = 11.6,
  MORE = { day: ['col', 'horizon'], night: ['stars'] }, // pieces with an opening of their own, always played from the start
  unit = x => Math.min(1, Math.max(0, x));
export class Score {
  delay = 24;
  next = {};
  heard = {};
  loading = null;
  playing = null;
  ready = null;
  constructor(ctx, out) {
    this.ctx = ctx;
    this.parts = STEMS.map(() => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      return g;
    });
  }
  async #load(name, skip) {
    const r = await fetch(`/audio/${name}.opus`);
    if (!r.ok) throw Error(`${name} ${r.status}`);
    const packed = new Packed(await r.arrayBuffer());
    return new Tape(this.ctx, packed, skip, packed.duration - skip).load();
  }
  update(dt, s, speed, now, off) {
    const h = s.hour ?? 12,
      mood = h < 5.5 || h >= 20 ? 'night' : h < 9 ? 'dawn' : h < 16 ? 'day' : 'golden';
    if (this.playing && (off || now >= this.until || this.playing !== mood)) {
      const early = now < this.until;
      this.parts.forEach((p, i) => {
        p.gain.setTargetAtTime(0, now, off ? 0.2 : 1.4);
        if (early) this.voices[i].stop(now + (off ? 1.5 : 8));
      });
      this.delay = early ? 16 : 110 + 110 * Math.random();
      this.playing = this.voices = null;
    }
    if (off) return;
    this.voices?.forEach(v => v.feed());
    if (!this.playing) {
      this.delay -= dt * (0.25 + 0.75 * speed);
      if (this.delay > 2 || this.loading) return;
      if (this.ready !== mood) {
        // all pieces of the mood in turn, beginning anywhere
        const list = [mood + 1, ...(MORE[mood] ?? []).slice(0, 1), mood + 2, ...(MORE[mood] ?? []).slice(1)],
          n = (this.next[mood] ?? Math.floor(Math.random() * list.length)) % list.length;
        this.ready = this.buffers = null;
        this.own = !list[n].startsWith(mood);
        const skip = this.heard[mood] && !this.own ? INTRO : 0; // the shared opening is only played the first time
        this.loading = Promise.all(STEMS.map(k => this.#load(`${list[n]}-${k}`, skip)))
          .then(b => {
            this.buffers = b;
            this.ready = mood;
            this.next[mood] = n + 1;
          })
          .catch(e => {
            console.warn('Snow Trip Simulator music', e.message);
            this.delay = 60;
          })
          .finally(() => {
            this.loading = null;
          });
        return;
      }
      if (this.delay > 0) return;
      const start = now + 0.05;
      this.heard[mood] ||= !this.own;
      this.playing = mood;
      this.until = start + this.buffers[0].length;
      this.voices = this.buffers;
      this.voices.forEach((v, i) => v.play(start).connect(this.parts[i]));
      this.ready = this.buffers = null;
    }
    const e = this.playing === 'night' ? 0.37 : 0.61,
      [body, detail, space] = this.parts;
    body.gain.setTargetAtTime(e * (0.8 + 0.2 * speed), now, 2);
    detail.gain.setTargetAtTime(e * (0.55 + 0.5 * speed), now, 2.6);
    space.gain.setTargetAtTime(e * (0.78 + 0.22 * speed + 0.45 * unit(s.airTime ?? 0)), now, 0.85);
  }
}
