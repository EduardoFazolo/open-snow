// Everything that touches the ground has a place in the ears of its own: the board one, a skier two, left and right. What they say stands in ground.js; here it is played.
// Nothing exists before it is heard for the first time: on a board in soft snow none of this is there, and it costs nothing.
import { Weave } from './bank.js';
import { STREAMS, VOICES, SOUNDS, GEAR, beat, deep, does, shape } from './ground.js';
const { abs, max, min, sqrt, sin, PI } = Math, sat = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const RATE = 8000, STEP = 400, BEATS = 160; // the unevenness: at its own speed 20 bumps a second
const NONE = [], LEAST = 0.0006;

export class Contacts {
  list = [];
  at = { glide: 0, edge: 0, slip: 0 };
  /** ears: the engine (its context, bank, groups, `gain`, `shot`). */
  constructor(ears) {
    this.ears = ears;
    for (const s of STREAMS) ears.layers[s.name] = { group: 'ground', set: NONE, level: 0 };
  }
  /** Bumps after one another, no two as high or as far apart: played as fast as the ground goes by, it opens and shuts a contact's sound. */
  #uneven() {
    const b = this.ears.ctx.createBuffer(1, STEP * BEATS, RATE), d = b.getChannelData(0);
    let n = 77, sum = 0;
    const dice = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < BEATS; k++) {
      const high = 0.25 + 0.75 * dice(), long = STEP * (0.7 + 0.6 * dice()), from = STEP * (k + 0.35 * dice());
      for (let i = 0; i < long; i++) d[Math.floor(from + i) % d.length] += high * sin((PI * i) / long) ** 2;
    }
    for (const v of d) sum += v;
    for (let i = 0; i < d.length; i++) d[i] = 1.4 * (d[i] - sum / d.length);
    return b;
  }
  /** A way out: thinned and brightened by its shape, shaken by the ground, heard where it is. */
  #way() {
    const { ears } = this, c = ears.ctx, into = c.createGain(), thin = c.createBiquadFilter(), bright = c.createBiquadFilter(), shaken = c.createGain(), pan = c.createPanner(), room = c.createGain(), depth = c.createGain(), bumps = c.createBufferSource();
    thin.type = 'highpass'; thin.Q.value = -3; thin.frequency.value = 60;
    bright.type = 'highshelf'; bright.frequency.value = 2600; bright.gain.value = 0;
    Object.assign(pan, { panningModel: 'HRTF', rolloffFactor: 0 });
    room.gain.value = 0.08; depth.gain.value = 0;
    into.connect(thin); thin.connect(bright); bright.connect(shaken); shaken.connect(pan); pan.connect(ears.groups.board); shaken.connect(room); room.connect(ears.wet.snow);
    bumps.buffer = this.bumps ??= this.#uneven(); bumps.loop = true;
    bumps.connect(depth); depth.connect(shaken.gain); bumps.start(0, this.list.length * 3.1);
    return { into, thin, bright, pan, depth, bumps, streams: new Map(), shape: '', deep: 0, hz: 0, x: 0, y: 0, z: 0 };
  }
  #stream(way, s) {
    const set = s.of.map(n => new Weave(this.ears.bank, n, way.into, { span: [3.5, 7], fade: 0.9 })), made = { set, level: 0 };
    way.streams.set(s.name, made);
    return made;
  }
  /** s.contacts: [{ shape, edge, press, slip, up, x, y, z }], s.grounds: shares of voices. Without contacts all of them fall silent. */
  update(dt, s, now) {
    const { ears, list } = this, all = s?.contacts ?? NONE, grounds = s?.grounds, v = s?.speed ?? 0,
      reach = grounds && s.grounded && !s.crash && !s.lifted && s.mode !== 'walk' ? (s.reach ?? 1) : 0;
    if (this.loud) this.until = now + 30; // so long a silent stream may keep what is unpacked of it (Weave, 25 s)
    if (!reach && !(now < this.until)) return;
    this.touch = (this.touch ?? 0) + (reach - (this.touch ?? 0)) * (1 - Math.exp(-dt * (reach ? 24 : 16)));
    if (this.touch < 0.002) this.touch = 0;
    const how = sat(v / 24), hz = beat(v, s?.grain ?? 1);
    let shakes = 0;
    for (const g in grounds) shakes += grounds[g] * VOICES[g].shake;
    for (const S of STREAMS) ears.layers[S.name].level = 0;
    this.loud = 0;
    for (let i = 0; i < max(all.length, list.length); i++) {
      const c = all[i], form = shape(c?.shape), narrow = sqrt(1 - form.wide ** 2), d = c ? does(c, v, s.wash, this.at) : null;
      let way = list[i];
      for (const S of STREAMS) {
        const share = grounds?.[S.voice] ?? 0, had = way?.streams.get(S.name);
        if (!had && share < 0.004) continue;
        let level = 0;
        if (d && share)
          level = this.touch * sqrt(share) * sqrt((S.glide * d.glide) ** 2 + (S.edge * d.edge) ** 2 + (S.slip * d.slip) ** 2) * (S.narrow ? narrow : 1) * ears.gain(S.name);
        if (level < LEAST) level = 0;
        if (!level && !had) continue;
        way ??= list[i] = this.#way();
        const stream = had ?? this.#stream(way, S), n = stream.set.length, at = how * (n - 1), rate = S.rate[0] + (S.rate[1] - S.rate[0]) * how;
        for (let k = 0; k < n; k++) stream.set[k].set(now, n === 1 ? level : level * sin((max(0, 1 - abs(at - k)) * PI) / 2), rate, S.lag);
        stream.level = level;
        this.loud = max(this.loud, level);
        ears.layers[S.name].level = max(ears.layers[S.name].level, level);
      }
      if (!way) continue;
      if (c && way.shape !== c.shape) {
        way.shape = c.shape;
        way.thin.frequency.setTargetAtTime(form.thin, now, 0.05);
        way.bright.gain.setTargetAtTime(form.bright, now, 0.05);
      }
      const cut = c ? 0.75 * deep(hz, s.rattle ?? 0, s.grit ?? 0, s.stiff ?? 1) * sat(shakes) * (0.6 + 0.4 * sat(d.slip + d.edge)) : 0;
      if (abs(cut - way.deep) > 0.01) way.depth.gain.setTargetAtTime((way.deep = cut), now, 0.06);
      if (cut && abs(hz - way.hz) > 0.03 * way.hz) way.bumps.playbackRate.setTargetAtTime((way.hz = hz) * (STEP / RATE), now, 0.05);
      if (c && abs(c.x - way.x) + abs(c.y - way.y) + abs(c.z - way.z) > 0.004) {
        way.pan.positionX.setTargetAtTime((way.x = c.x), now, 0.04);
        way.pan.positionY.setTargetAtTime((way.y = c.y), now, 0.04);
        way.pan.positionZ.setTargetAtTime((way.z = c.z), now, 0.04);
      }
    }
  }
  /** One of the single sounds of the ground there ('plant', 'blow', 'set'), of each kind as much as there is of it. */
  meet(what, layer, at, level, s, more) {
    if (!s.grounds) return;
    for (const v of SOUNDS) {
      const share = s.grounds[v];
      if (share > 0.08) this.play(VOICES[v][what], layer, at, level * sqrt(share), more);
    }
  }
  play(list, layer, at, level, more) {
    for (const [name, o] of list) this.ears.shot(layer, name, { wet: 0.05, ...at, ...more, ...o, level: level * (o.level ?? 1), rate: (o.rate ?? 1) * (0.94 + 0.12 * Math.random()) });
  }
  /** He steps into something that has a noise of its own, or out of it. */
  gear(name, on, at) {
    const g = GEAR[name];
    if (g) this.play(on ? g.on : g.off, 'gear_on', at, 1);
  }
}
