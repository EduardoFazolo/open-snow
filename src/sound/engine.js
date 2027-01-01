import { belt } from '../mountain.js';
import { FilmSnow } from './film-snow.js';
import { Bank, Weave } from './bank.js';
import { Space } from './space.js';
import { Score } from './score.js';
import { loudness } from './loudness.js';
import { STREAMS, streams, flap, MOMENTS, REST } from './wings.js';
import { Contacts } from './contacts.js';
import { STREAMS as GROUND, shape, snowy } from './ground.js';
import MIX from './mix.json';
// The ears of the game. Every frame it is told what truly happens: how the board stands in the snow, what lies under it,
// how the wind blows, what is near. From that it plays the mountain. Nothing in here is a loop with a volume knob.
const { min, max, abs, sqrt, hypot, sin, random } = Math,
  sat = x => min(1, max(0, x)),
  db = v => 10 ** (v / 20),
  ramp = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mixIn = (a, b, t) => a + (b - a) * t;
// layer: [group, textures from slow to fast]
const TEXTURES = {
  glide_powder: ['board', ['glide_powder_slow', 'glide_powder_mid', 'glide_powder_fast']],
  glide_piste: ['board', ['glide_piste_slow', 'glide_piste_mid', 'glide_piste_fast']],
  glide_hard: ['board', ['glide_hard_mid', 'glide_hard_fast']],
  carve_piste: ['board', ['carve_piste_soft', 'carve_piste_hard']],
  carve_powder: ['board', ['carve_powder_soft', 'carve_powder_hard']],
  skid_piste: ['board', ['skid_piste_soft', 'skid_piste_hard']],
  skid_powder: ['board', ['skid_powder']],
  slide_scrape: ['board', ['slide_scrape']],
  spray_fall: ['board', ['spray_fall']],
  board_body: ['board', ['board_body']],
  bed_powder: ['board', ['bed_powder'], 'bed'],
  bed_edge: ['board', ['bed_edge'], 'bed'],
  bed_skid: ['board', ['bed_skid'], 'bed'],
  bed_wind: ['air', ['bed_wind']],
  bed_gust: ['air', ['bed_wind'], 'gust'],
  deep_powder: ['board', ['deep_powder']],
  silk: ['board', ['spray_fall'], 'silk'],
  carve_calm: ['board', ['carve_calm'], 'near'],
  glide_calm: ['board', ['glide_calm'], 'near'],
  slide_powder: ['board', ['slide_powder']],
  slide_piste: ['board', ['slide_piste']],
  flight: ['air', ['flight']],
  rush: ['air', ['rush_slow', 'rush_mid', 'rush_fast']],
  wind_soft: ['air', ['wind_soft']],
  wind_ridge: ['air', ['wind_ridge']],
  wind_drift: ['air', ['wind_drift']],
  air_summit: ['air', ['air_summit']],
  air_slope: ['air', ['air_slope']],
  air_valley: ['air', ['air_valley']],
  air_night: ['air', ['air_night']],
  forest_day: ['nature', ['forest_day']],
  forest_wind: ['nature', ['forest_wind']],
  village_day: ['world', ['village_day']],
  village_evening: ['world', ['village_evening']],
  village_night: ['world', ['village_night']],
  chairlift_ride: ['world', ['chairlift_ride']],
  gondola_ride: ['world', ['gondola_ride']],
  station_hum: ['world', ['station_hum'], 'place'],
  ...STREAMS,
};
const GROUP = {
  step: 'steps',
  jacket: 'body',
  breath_effort: 'body',
  glove_snow: 'body',
  hands: 'body',
  binding: 'board',
  edge_bite: 'board',
  edge_release: 'board',
  powder_burst: 'board',
  chunk_patter: 'board',
  stop_spray: 'board',
  bump: 'board',
  pop: 'board',
  land_powder: 'board',
  land_piste: 'board',
  tumble: 'board',
  weight: 'board',
  spill: 'board',
  body_hit: 'board',
  brush: 'board',
  gear: 'board',
  sting: 'board',
  breath_ride: 'body',
  breath_hit: 'body',
  heart: 'body',
  gust: 'nature',
  tree_creak: 'nature',
  branch_snow: 'nature',
  snow_settle: 'nature',
  chough: 'nature',
  raven: 'nature',
  tree_pass: 'nature',
  wing: 'air',
  pole_plant: 'board',
  ground_blow: 'board',
  ground_set: 'board',
  gear_on: 'board',
  ...Object.fromEntries(GROUND.map(s => [s.name, 'board'])),
};
// What the player can turn down by itself (src/ui/choices.js), and the groups that belong to it. The screens have the channel 'menu' (src/ui/voice.js).
const CHANNEL = { board: 'snow', steps: 'snow', body: 'snow', air: 'wind', nature: 'wind', world: 'place', music: 'music' };
const groupOf = layer => TEXTURES[layer]?.[0] ?? GROUP[layer] ?? 'world';
// What is played for a moment while he moves a slider and nothing else of that channel can be heard: [texture, level, played at this speed].
const EXAMPLES = { snow: [['carve_piste_soft', 0.5, 0.95], ['glide_piste_mid', 0.35, 1]], wind: [['wind_ridge', 0.6, 1]], place: [['village_day', 0.5, 1]] };
const NOBODY = {};
// What a body sounds like against each thing.
const HITS = {
  powder: 'body_powder',
  piste: 'body_piste',
  wood: 'body_wood',
  wall: 'body_wall',
  rock: 'body_rock',
  metal: 'body_rock',
  branch: 'branch_brush',
};
// Things that happen on a mountain whether or not you are there. [seconds between, how near and far, height, when]
const LIFE = {
  gust: [[9, 26], [8, 30], 4, c => 0.25 + c.gust * 0.9 + c.open * 0.4],
  tree_creak: [[16, 60], [5, 26], 5, c => c.forest * (0.3 + c.gust)],
  branch_snow: [[14, 55], [5, 30], 4, c => c.forest * (0.4 + c.gust * 0.8) * c.calm],
  snow_settle: [[40, 130], [6, 40], -1, c => c.powder * c.calm * 0.8],
  far_voices: [[60, 180], [110, 230], 0, c => c.day * c.piste * 0.6 * (1 - c.village)],
  chough: [[70, 240], [70, 190], 30, c => c.day * c.calm * (1 - c.village * 0.7)],
  raven: [[120, 340], [70, 190], 25, c => c.day * c.calm * 0.8],
  dog_far: [[60, 190], [70, 180], 0, c => c.village * 0.7],
  avalanche_blast_far: [[240, 700], [400, 700], 60, c => (c.hour > 7.5 && c.hour < 10.5 ? 1 : 0) * ramp(belt(1700), belt(2300), c.high)],
  shovel: [[22, 70], [14, 60], 0, c => c.village * c.day * 0.8],
  flag_flap: [[40, 120], [18, 40], 7, c => c.village * c.day * ramp(0.45, 0.8, c.gust)],
  rope_tick: [[18, 55], [7, 26], 4, c => max(c.village, c.lift) * (0.25 + c.gust)],
};

// What hands do in the snow: close, soft and quiet, thick gloves in cold powder. They are his own steps, cut to a hand's size: shorter, a little higher, without the
// hiss on top. The recorded glove on snow is nothing but that hiss (all of it over 4000 Hz) and sounded like gravel, but without any of it the hands were lost in the wind:
// a little of it, dulled, lies over the scoops.
const HANDS = {
  scoop: [['glove_snow', { level: 2.1, rate: 0.85, cut: 3300, from: 0.36, long: 0.46, rise: 0.12, loose: 0.08 }], ['step_fresh', { level: 0.9, rate: 1.22, cut: 3000, rise: 0.03, loose: 0.08 }]],
  lay: [['step_fresh', { level: 0.9, rate: 1.4, cut: 2800, loose: 0.05 }], ['weight_powder', { level: 0.45, rate: 1.5, cut: 1300, long: 0.2 }]],
  pat: [['step_fresh', { level: 1, rate: 1.5, cut: 2600 }], ['weight_powder', { level: 0.6, rate: 1.7, cut: 1300, long: 0.15 }], ['glove_snow', { level: 1.1, rate: 0.9, cut: 3000, from: 0.5, long: 0.13, rise: 0.02 }]],
  dig: [['glove_snow', { level: 1.5, rate: 0.75, cut: 2400, from: 0.36, long: 0.42, rise: 0.1, loose: 0.06 }], ['step_fresh', { level: 1.2, rate: 1.08, cut: 2400, rise: 0.02, loose: 0.06 }], ['weight_powder', { level: 0.5, rate: 1.4, cut: 1100, long: 0.2 }]],
  grip: [['step_cold_pack', { level: 1.1, rate: 1.3, cut: 3600 }], ['glove_snow', { level: 1.5, rate: 0.75, cut: 3000, from: 0.3, long: 0.6, rise: 0.15 }]],
  crumble: [['glove_snow', { level: 0.9, rate: 1.1, cut: 3400, from: 0.5, long: 0.2, rise: 0.06, loose: 0.1 }]],
  squeeze: [['step_cold_pack', { level: 1, rate: 1.35, cut: 3300, long: 0.3 }], ['glove_snow', { level: 1.3, rate: 0.85, cut: 3000, from: 0.42, long: 0.3, rise: 0.08 }]],
  set: [['step_cold_pack', { level: 1.4, rate: 0.95, cut: 3600 }], ['weight_powder', { level: 1, rate: 1.05, cut: 1500, long: 0.4 }]],
  rolled: [['glove_snow', { level: 0.28, rate: 0.8, cut: 2300, from: 0.34, long: 0.6, rise: 0.22, loose: 0.1 }], ['step_fresh', { level: 0.2, rate: 1.15, cut: 1900, rise: 0.05, loose: 0.1 }]],
  drag: [['glove_snow', { level: 0.7, rate: 0.9, cut: 3000, from: 0.36, long: 0.5, rise: 0.16, loose: 0.05 }], ['step_fresh', { level: 0.22, rate: 1.3, cut: 2200, rise: 0.08, loose: 0.08 }]],
  poke: [['step_cold_pack', { level: 0.8, rate: 1.7, cut: 4000, long: 0.18 }]],
  shuffle: [['step_fresh', { level: 0.7, rate: 0.95, cut: 2400, rise: 0.03 }]],
  kneel: [['step_fresh', { level: 1.2, rate: 0.85, cut: 2900, wait: 0.35 }], ['weight_powder', { level: 0.6, rate: 1, cut: 1000, long: 0.4, wait: 0.38 }], ['jacket', { level: 0.25, rate: 0.85, cut: 2400, long: 0.7, rise: 0.1, wait: 0.05 }]],
};

export class GameAudio {
  levels = { master: 1, music: 1, snow: 1, wind: 1, place: 1, menu: 1 }; // as the sliders stand
  #taps = []; // every way out: [channel, gain]
  #examples = {};
  muted = false;
  mix = structuredClone(MIX);
  solo = null;
  hush = new Set();
  peaks = {};
  elapsed = 0;
  tick = 0;
  clocks = {};
  ground = 0;
  still = 1;
  lift = null;
  turn = { armed: true, rel: false };
  cool = {};
  duck = 0;
  effort = 0;
  roll = 0;
  edge = 0;
  constructor(options = {}) {
    this.options = options;
  }
  /** Built during the title, silent until the first click lets it speak. */
  async start() {
    if (this.ctx) return void (this.away ? (this.woke = true) : this.asleep || this.ctx.resume?.());
    const Ctx = this.options.context ? null : globalThis.AudioContext;
    if (!this.options.context && !Ctx) return;
    const shape = { crisp: -3, body: -1, sweet: -6, ...this.options.shape },
      c = (this.ctx = this.options.context ?? new Ctx({ latencyHint: 'interactive' })),
      gain = (to, v = 1) => {
        const g = c.createGain();
        g.gain.value = v;
        g.connect(to);
        return g;
      };
    // Out: everything meets in a gentle glue, then a safety limiter.
    const limit = c.createDynamicsCompressor(),
      glue = c.createDynamicsCompressor();
    Object.assign(limit.threshold, { value: -3 });
    limit.knee.value = 2;
    limit.ratio.value = 20;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    glue.threshold.value = -13;
    glue.knee.value = 10;
    glue.ratio.value = 1.5;
    glue.attack.value = 0.03;
    glue.release.value = 0.35;
    glue.connect(limit);
    limit.connect(this.options.out ?? c.destination);
    this.out = limit;
    this.master = gain(glue, 0);
    this.active = gain(this.master);
    this.cabin = c.createBiquadFilter();
    this.cabin.type = 'lowpass';
    this.cabin.frequency.value = 20000;
    this.cabin.Q.value = -2;
    this.cabin.connect(this.active);
    this.groups = {};
    for (const k in this.mix.groups)
      this.groups[k] = gain(this.tap(CHANNEL[k] ?? 'place', k === 'music' || k === 'body' ? this.active : this.cabin), db(this.mix.groups[k]));
    // A replay of a real film: the snow as its camera heard it. Neutral in the game itself.
    this.filmTone = c.createBiquadFilter();
    this.filmTone.type = 'peaking';
    this.filmTone.frequency.value = 1700;
    this.filmTone.Q.value = 0.6;
    this.filmTone.gain.value = 0;
    this.groups.board.disconnect();
    this.groups.board.connect(this.filmTone).connect(this.tap('snow', this.cabin));
    this.space = new Space(c, gain(this.cabin, 0.9));
    // What a sound sends into the room and to the far slopes goes past its group: so each channel has its own way there.
    this.wet = {};
    this.far = {};
    for (const k of ['snow', 'wind', 'place']) (this.wet[k] = this.tap(k, this.space.wet)), (this.far[k] = this.tap(k, this.space.far));
    {
      const soft = c.createBiquadFilter(),
        g = this.groups.steps;
      soft.type = 'lowshelf';
      soft.frequency.value = 240;
      soft.gain.value = -16;
      const box = c.createBiquadFilter(),
        thin = c.createBiquadFilter(),
        ice = c.createBiquadFilter();
      box.type = 'peaking';
      box.frequency.value = 260;
      box.Q.value = 0.9;
      box.gain.value = -5;
      thin.type = 'highpass';
      thin.frequency.value = 180;
      ice.type = 'highshelf';
      ice.frequency.value = 4000;
      ice.gain.value = 0;
      g.disconnect();
      g.connect(soft);
      soft.connect(box);
      box.connect(thin);
      thin.connect(ice);
      ice.connect(this.tap('snow', this.cabin));
    } // outdoors a boot has no boom, only the snow
    // The board is heard where it is. Two points, nose and tail, so a turn sweeps across you.
    this.boardTone = c.createBiquadFilter();
    this.boardTone.type = 'lowpass';
    this.boardTone.Q.value = -2;
    this.boardTone.frequency.value = 9000;
    this.boardLow = gain(this.groups.board, 0.42);
    this.boardPan = this.#panner(this.groups.board);
    const body = c.createBiquadFilter(),
      crisp = c.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 240;
    body.Q.value = 0.7;
    body.gain.value = shape.body;
    this.bodyCut = body.gain;
    this.bodyBase = shape.body;
    crisp.type = 'highshelf';
    crisp.frequency.value = 1300;
    crisp.gain.value = shape.crisp;
    this.crispness = crisp.gain;
    this.crispBase = shape.crisp;
    const sweet = c.createBiquadFilter();
    sweet.type = 'peaking';
    sweet.frequency.value = 4200;
    sweet.Q.value = 0.8;
    sweet.gain.value = shape.sweet;
    this.sweetness = sweet.gain;
    this.sweetBase = shape.sweet;
    this.boardTone.connect(body);
    body.connect(sweet);
    sweet.connect(crisp); // less mud, more crystal
    crisp.connect(this.boardPan);
    crisp.connect(this.boardLow);
    crisp.connect(gain(this.wet.snow, 0.1));
    // The bed of the ride: one steady, wide stream of snow whose pitch, tone and level lean with the board. It never pumps.
    this.bedTone = c.createBiquadFilter();
    this.bedTone.type = 'lowpass';
    this.bedTone.Q.value = -2;
    this.bedTone.frequency.value = 6000;
    this.bedPan = this.#panner(this.groups.board);
    // At walking pace the low middle of the snow would be a drone. It steps back, and fine crystals are heard instead.
    this.bedThin = c.createBiquadFilter();
    this.bedThin.type = 'peaking';
    this.bedThin.frequency.value = 260;
    this.bedThin.Q.value = 0.5;
    this.bedTone.connect(this.bedThin);
    this.bedThin.connect(this.bedPan);
    // Single grains: their low cushion is thinned out, so that one hears crystals and not a cloth.
    this.grainTone = c.createBiquadFilter();
    this.grainTone.type = 'lowshelf';
    this.grainTone.frequency.value = 620;
    this.grainTone.gain.value = -6;
    const grainTop = (this.grainTop = c.createBiquadFilter());
    grainTop.type = 'highshelf';
    grainTop.frequency.value = 4200;
    grainTop.gain.value = -5;
    this.grainTone.connect(grainTop);
    grainTop.connect(this.bedPan);
    this.silkTone = c.createBiquadFilter();
    this.silkTone.type = 'highpass';
    this.silkTone.frequency.value = 2400;
    this.silkTone.Q.value = -3;
    this.silkTone.connect(this.bedPan);
    this.gustPan = this.#panner(this.groups.air);
    this.lean = c.createStereoPanner();
    this.lean.connect(this.groups.air);
    this.stationPan = this.#panner(this.groups.world);
    // Flying: the cloth beats what streams over it, and what is close is heard on its side.
    this.sidePan = c.createStereoPanner();
    this.sidePan.connect(this.groups.air);
    [this.leftWall, this.rightWall] = [-0.85, 0.85].map(way => {
      const pan = c.createStereoPanner();
      pan.pan.value = way;
      pan.connect(this.groups.air);
      const bright = c.createBiquadFilter(); // on which side something is, the ear takes from what lies over the rumble
      bright.type = 'highpass';
      bright.frequency.value = 520;
      bright.Q.value = -3;
      bright.connect(pan);
      return bright;
    });
    this.flap = gain(this.groups.air);
    this.flapTone = c.createBiquadFilter();
    this.flapTone.type = 'lowpass';
    this.flapTone.frequency.value = 2600;
    this.flapTone.connect(this.flap);
    this.bank = new Bank(c, this.options.sets);
    this.layers = {};
    this.meters = {};
    await this.bank.open();
    for (const [k, [group, names, place]] of Object.entries(TEXTURES)) {
      const to =
          place === 'bed'
            ? this.bedTone
            : place === 'near'
              ? this.grainTone
              : place === 'silk'
                ? this.silkTone
                : { side: this.sidePan, left: this.leftWall, right: this.rightWall, flap: this.flapTone, lean: this.lean }[place]
                ? { side: this.sidePan, left: this.leftWall, right: this.rightWall, flap: this.flapTone, lean: this.lean }[place]
                : place === 'gust'
                  ? this.gustPan
                  : group === 'board'
                    ? this.boardTone
                    : k === 'rush'
                      ? this.lean
                      : place
                        ? this.stationPan
                        : this.groups[group],
        out = gain(to);
      this.layers[k] = {
        group,
        out,
        set: names.map(
          n =>
            new Weave(
              this.bank,
              n,
              out,
              place === 'bed' || k.startsWith('bed')
                ? { span: [6, 12], fade: 2.2 }
                : group === 'board'
                  ? { span: [3.5, 8], fade: 0.9 }
                  : { span: [16, 34], fade: 4.5 },
            ),
        ),
        level: 0,
      };
    }
    this.feet = new Contacts(this);
    this.score = new Score(c, this.groups.music);
    this.setMuted(this.muted);
    if (!this.levels.master) this.setVolume('master', 0); // he left it silent: it may rest at once
    this.bank.load([
      'edge_bite',
      'edge_release',
      'powder_burst',
      'chunk_patter',
      'pop',
      'bump',
      'land_powder',
      'stop_spray',
      'land_piste_light',
      'land_piste_heavy',
      'jacket',
      'step_cold_pack',
      'step_fresh',
      'step_crust',
      'step_run',
      'gust',
      'weight_powder',
      'weight_piste',
      'powder_spill',
      'body_powder',
      'body_piste',
      'body_wood',
      'body_wall',
      'body_rock',
      'branch_brush',
      'gear_rattle',
      'breath_ride',
      'breath_hit',
      'breath_relief',
      'tree_whoosh',
    ]);
    return this;
  }
  setMuted(b) {
    this.muted = !!b;
    if (this.ctx)
      this.master.gain.setTargetAtTime(this.muted ? 0 : loudness(this.levels.master) * db(this.mix.master), this.ctx.currentTime, 0.05);
  }
  setVolume(kind, v) {
    if (!(kind in this.levels) || !Number.isFinite(v)) return;
    this.levels[kind] = sat(v);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [k, g] of this.#taps) if (k === kind) this.#turn(g.gain, loudness(v), t);
    if (kind !== 'master') return;
    this.setMuted(this.muted);
    // Nothing at all to be heard: the whole engine rests until he wants it back.
    clearTimeout(this.resting);
    if (this.options.context) return;
    if (v > 0) this.asleep && ((this.asleep = false), this.away ? (this.woke = true) : this.ctx.resume());
    else this.resting = setTimeout(() => ((this.asleep = true), this.ctx.suspend()), 600);
  }
  /** Nobody looks at the page: a hidden page draws no pictures, so nothing would tell the sounds of the ride to stop. All of it rests until he is back, then goes on if it was running. */
  leave(away) {
    if (!this.ctx || this.options.context || !!this.away === away) return;
    this.away = away;
    if (away) (this.woke = this.ctx.state === 'running'), this.ctx.suspend();
    else if (this.woke && !this.asleep) this.ctx.resume();
  }
  /** Quickly but without a click, and all the way: setTargetAtTime alone never arrives at 0. */
  #turn(param, v, t) {
    param.cancelScheduledValues(t);
    param.setTargetAtTime(v, t, 0.02);
    if (!v) param.setValueAtTime(0, t + 0.25);
  }
  /** A way out that follows the slider of its channel. Every sound there is goes through exactly one. */
  tap(channel, to) {
    const g = this.ctx.createGain();
    g.gain.value = loudness(this.levels[channel]);
    g.connect(to);
    this.#taps.push([channel, g]);
    return g;
  }
  /** Can anything of this channel be heard at all? If not, nothing is unpacked or played for it. */
  on(channel) {
    return this.levels.master > 0 && this.levels[channel] > 0;
  }
  /** A few seconds of this channel past the pause, so that he hears what he is moving. Goes on while he keeps asking. */
  async example(channel) {
    const list = EXAMPLES[channel],
      c = this.ctx;
    if (!list || !this.bank || !this.on(channel) || this.muted || c.state !== 'running') return;
    const E = (this.#examples[channel] ??= { until: 0, out: this.tap(channel, this.master) });
    if (E.busy || c.currentTime < E.until - 1) return;
    E.busy = true;
    try {
      await this.bank.load(list.map(l => l[0]));
      const long = 3.6,
        tapes = await Promise.all(
          list.map(([name]) => {
            const e = this.bank.texture(name, c.currentTime);
            return e && this.bank.tape(e, 2 + random() * max(e.packed.duration - long - 5, 0), long, 1.1).load();
          }),
        ),
        t = c.currentTime + 0.02;
      tapes.forEach((tape, i) => {
        if (!tape) return;
        const [name, level, rate] = list[i],
          env = c.createGain(),
          g = level * this.bank.textures[name].gain;
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(g, t + 0.25);
        env.gain.setValueAtTime(g, t + long - 1.2);
        env.gain.linearRampToValueAtTime(0, t + long);
        tape.play(t, rate).connect(env).connect(E.out);
        tape.ended = () => env.disconnect();
      });
      E.until = t + long;
    } finally {
      E.busy = false;
    }
  }
  /** After the lab moves a fader. */
  remix() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const k in this.groups)
      this.groups[k].gain.setTargetAtTime(db(this.mix.groups[k]), t, 0.03);
    this.setMuted(this.muted);
  }
  #panner(out) {
    const p = this.ctx.createPanner();
    Object.assign(p, { panningModel: 'HRTF', rolloffFactor: 0 });
    p.connect(out);
    return p;
  }
  #gain(layer) {
    if (this.hush.has(layer) || (this.solo && this.solo !== layer) || !this.on(CHANNEL[groupOf(layer)])) return 0;
    return db(this.mix.layers[layer] ?? -12);
  }
  gain(layer) {
    return this.#gain(layer);
  }
  /** A living texture. how: 0 slow or soft .. 1 fast or hard. */
  #texture(layer, level, how, now, lag = 0.07, rate = 1) {
    const L = this.layers[layer];
    level = max(level, 0) * this.#gain(layer);
    L.level = level;
    L.how = how;
    const n = L.set.length,
      at = sat(how) * (n - 1);
    for (let i = 0; i < n; i++) {
      const w = n === 1 ? 1 : max(0, 1 - abs(at - i));
      L.set[i].set(now, level * sin((w * Math.PI) / 2), rate, lag);
    }
  }
  /** One event. o: level 0..1, force picks a softer or heavier take, x y z relative to the ears, wet and far feed the space. */
  shot(
    layer,
    family,
    {
      level = 1,
      force = 0.5,
      rate = 1,
      x,
      y = 0,
      z,
      wet = 0.18,
      far = 0,
      wait = 0,
      cut = 20000,
      thin = 0,
      rise = 0,
      long = 0, // stop early, seconds
      from = 0, // begin later in the recording
      near,
      only,
    } = {},
  ) {
    const g = level * this.#gain(layer);
    if (g < 0.0008) return;
    const take = this.bank.take(family, force, only);
    if (!take) return;
    const c = this.ctx,
      t = c.currentTime + wait + 0.004,
      src = c.createBufferSource(),
      v = c.createGain();
    src.playbackRate.value = rate * (0.97 + random() * 0.06);
    v.gain.value = rise ? 0 : g;
    let node = src.connect(c.createGain());
    node.gain.value = take.gain;
    const d = x === undefined ? 0 : hypot(x, y, z);
    if (d > 12 || cut < 18000) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = -2;
      f.frequency.value = min(cut, 19000 / (1 + d * 0.022));
      node.connect(f);
      node = f;
    }
    if (thin) {
      const f = c.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = thin;
      f.Q.value = -1;
      node.connect(f);
      node = f;
    }
    node.connect(v);
    const name = groupOf(layer),
      group = this.groups[name],
      channel = CHANNEL[name];
    let pan;
    if (x === undefined) v.connect(group);
    else {
      pan = this.#panner(group);
      pan.positionX.value = x;
      pan.positionY.value = y;
      pan.positionZ.value = z;
      v.connect(pan);
    }
    const w = c.createGain();
    w.gain.value = wet;
    v.connect(w);
    w.connect(this.wet[channel]);
    let e;
    if (far) {
      e = c.createGain();
      e.gain.value = far;
      v.connect(e);
      e.connect(this.far[channel]);
    }
    const go = buffer => {
      const at = max(t, c.currentTime);
      if (rise) {
        v.gain.setValueAtTime(0, at);
        v.gain.linearRampToValueAtTime(g, at + rise);
      }
      if (long) v.gain.setValueAtTime(g, at + max(rise, long * 0.45)), v.gain.linearRampToValueAtTime(0, at + long); // only its beginning
      src.buffer = buffer;
      src.start(at, from, take.length - from);
    };
    if (take.buffer.then) take.buffer.then(go).catch(e => console.warn('Snow Trip Simulator sound', family, e.message));
    else go(take.buffer);
    src.onended = () => {
      v.disconnect();
      w.disconnect();
      pan?.disconnect();
      e?.disconnect();
    };
    this.diary?.push([+t.toFixed(2), family, take.index]);
    const P = (this.peaks[layer] ??= { n: 0, at: 0 });
    P.n++;
    P.at = c.currentTime;
    P.level = g;
    P.take = take.index;
    if (near) this.duck = max(this.duck, near);
    return src;
  }
  #ready(key, seconds) {
    if (this.elapsed < (this.cool[key] ?? 0)) return false;
    this.cool[key] = this.elapsed + seconds;
    return true;
  }

  #event(e, s) {
    const at = { x: e.x, y: e.y, z: e.z },
      g = sat(e.groomed ?? s.groomed ?? 0),
      b = this.boardAt;
    if (e.type === 'step') {
      // whole steps, heel to toe, chosen by what lies under the boot
      const run = (e.speed ?? 1.3) > 2.4,
        deep = sat((e.depth ?? 0) / 0.2),
        odd = random() < 0.22,
        family = e.bare // boots on a wet road: a dull, short tread, nothing creaks
          ? 'step_cold_pack'
          : !run && odd && deep < 0.32
            ? 'step_crust'
            : run
              ? 'step_run'
              : deep > 0.32
                ? 'step_fresh'
                : g > 0.45 || s.village > 0.4
                  ? 'step_cold_pack'
                  : 'step_crust',
        f = sat(e.force ?? 0.6);
      this.shot('step', family, {
        ...at,
        level: (0.45 + 0.6 * f) * db((random() - 0.5) * 6) * (e.bare ? 0.55 : 1),
        ...(e.bare && { cut: 1100, long: 0.16 }),
        force: random(),
        rate: 0.96 + 0.04 * (e.side ?? 0) + (random() - 0.5) * 0.13,
        wet: 0.22 + 0.2 * (s.village ?? 0),
      });
      if (random() < 0.55)
        this.shot('jacket', 'jacket', { level: 0.16 + 0.2 * f, force: 0.1 + 0.3 * f, rate: 0.92, wait: 0.05, wet: 0, cut: 3800 });
      return;
    }
    if (e.type === 'toe') return;
    // What lies under him answers a pole, a ski that is put down, a stone he runs over (src/sound/ground.js).
    if (e.type === 'plant') return void this.feet.meet('plant', 'pole_plant', at, 0.35 + 0.65 * e.force, s);
    if (e.type === 'set') return void this.feet.meet('set', 'ground_set', at, 0.4 + 0.6 * e.force, s);
    if (e.type === 'struck') return void this.feet.meet('blow', 'ground_blow', b, sat(e.force) ** 0.7, s, { force: sat(e.force) });
    if (e.type === 'gear') return void this.feet.gear(e.gear, e.on, b);
    // Snow in the hands: see HANDS.
    if (e.type === 'hand') {
      const f = sat(e.force ?? 0.5), big = e.big ?? 0;
      for (const [family, o] of HANDS[e.what] ?? [])
        this.shot('hands', family, {
          ...at, level: (o.level ?? 1) * (0.45 + 0.75 * f) * (1 + 0.9 * big), force: f, rate: (o.rate ?? 1) * (0.92 + 0.16 * random()) * (1 - 0.34 * big), cut: (o.cut ?? 2600) * (0.8 + 0.4 * random()) * (1 - 0.3 * big),
          long: o.long, from: o.from, rise: o.rise ?? 0.012, wait: (o.wait ?? 0) + (o.loose ?? 0.03) * random(), thin: o.thin, wet: 0.05,
        });
      return;
    }
    if (e.type === 'throw') return void this.shot('jacket', 'jacket', { level: 0.25 + 0.3 * e.force, force: 0.2 + 0.4 * e.force, rate: 0.8, cut: 1900, rise: 0.05, wet: 0 });
    if (e.type === 'splat') {
      this.shot('land_powder', 'land_powder', { ...at, level: 0.55 * e.force ** 0.7, force: 0.15 + 0.3 * e.force, rate: 1.25 + 0.2 * random(), thin: 160 });
      this.shot('spill', 'powder_spill', { ...at, level: 0.4 * e.force, force: 0.3, wait: 0.05, rise: 0.04 });
      return;
    }
    if (e.type === 'land') {
      const hit = sat((e.impact ?? 4) / 10),
        p = 1 - g,
        k = sqrt(hit) * sat((e.air ?? 1) * 5);
      if (k < 0.08) return;
      this.feet.meet('blow', 'ground_blow', b, k, s);
      const clack = s.contacts?.length > 1 && shape(s.contacts[0].shape).clack;
      if (clack && hit > 0.2) this.shot('gear_on', clack, { ...b, level: 0.7 * k, force: hit, wait: 0.03, wet: 0.05 });
      // Weight comes back. Snow gives way under it, a low, soft push that says how hard it was, never a crack.
      if (this.bank.takes.weight_powder) {
        const w = sat((e.impact ?? 4) / 9),
          much = w ** 0.8;
        if (p > 0.1)
          this.shot('weight', 'weight_powder', {
            ...b,
            level: much * sqrt(p),
            force: w,
            far: 0.08 * w,
            near: 0.55 * w,
            wet: 0.06,
          });
        if (g > 0.1)
          this.shot('weight', 'weight_piste', {
            ...b,
            level: much * sqrt(g),
            force: w,
            far: 0.16 * w,
            near: 0.55 * w,
            wet: 0.06,
          });
        this.shot('spill', 'powder_spill', {
          ...b,
          level: much * (0.35 + 0.65 * p),
          force: w,
          wait: 0.12 + 0.1 * random(),
          rise: 0.12,
        });
        if (w > 0.45) this.shot('breath_hit', 'breath_hit', { level: 0.35 + 0.65 * w, force: w, wait: 0.05, wet: 0 });
        if (e.saved) this.relief = 1;
        if ((e.off ?? 0) > 0.4) this.shot('stop_spray', 'stop_spray', { ...b, level: 0.7 * e.off * w, force: w, wait: 0.05 });
        this.shot('jacket', 'jacket', { level: 0.8 * k, force: 0.8, wait: 0.03, wet: 0 });
        this.fallSnow = max(this.fallSnow ?? 0, min(1, hit * 1.3) * (0.6 + 0.4 * p));
        return;
      }
      if (p > 0.15)
        this.shot('land_powder', 'land_powder', {
          ...b,
          thin: 200,
          rate: 0.88 + 0.26 * random(),
          level: k * sqrt(p),
          force: hit,
          far: 0.1 * hit,
          near: 0.5 * hit,
        });
      if (g > 0.15)
        this.shot('land_piste', hit > 0.45 ? 'land_piste_heavy' : 'land_piste_light', {
          ...b,
          thin: 270,
          rate: 0.86 + 0.3 * random(),
          wet: 0.08,
          level: k * sqrt(g),
          force: hit,
          far: 0.22 * hit,
          near: 0.5 * hit,
        });
      this.shot('powder_burst', 'powder_burst', {
        ...b,
        level: k * 1.5 * (0.55 + 0.45 * p),
        force: 0.2 + 0.5 * hit,
        wait: 0.02,
        thin: 140,
        rate: 0.95 + 0.15 * g,
      });
      if (hit > 0.25) {
        this.shot('chunk_patter', 'chunk_patter', { ...b, level: k, wait: 0.16 });
        this.shot('breath_effort', 'breath_effort', { level: hit, force: hit, wait: 0.05, wet: 0 });
      }
      this.shot('jacket', 'jacket', { level: 0.8 * k, force: 0.8, wait: 0.03, wet: 0 });
      this.fallSnow = max(this.fallSnow ?? 0, min(1, hit * 1.3) * (0.6 + 0.4 * p));
      return;
    }
    if (e.type === 'pop') {
      this.shot('pop', 'pop', {
        ...b,
        level: (0.35 + 0.65 * (e.power ?? 0.5)) * (0.6 + 0.4 * random()),
        force: random(),
        rate: 0.85 + 0.3 * random(),
      });
      this.shot('jacket', 'jacket', { level: 0.8, force: 0.7, wet: 0 });
      return;
    }
    if (e.type === 'pole') {
      // thin plastic against a padded leg: short, dull, soft, and the cloth it slides along
      this.shot('body_hit', 'body_wood', { ...at, level: 0.24 + 0.24 * e.force, force: 0.2, rate: 2.1 + 0.3 * random(), thin: 260, cut: 4800, rise: 0.006, wet: 0.12 });
      this.shot('jacket', 'jacket', { level: 0.32 + 0.32 * e.force, force: 0.6, rate: 1.25, wait: 0.008, wet: 0 });
      return;
    }
    if (e.type === 'hit') {
      const brush = e.material === 'branch',
        k = sat((e.force ?? 200) / 420) ** 0.6,
        board = /board|foot/.test(e.part ?? ''),
        soft = e.material === 'powder',
        ground = soft || e.material === 'piste',
        // the board slaps, the body thuds, and nobody lands twice the same way
        name = board && ground ? (soft ? 'weight_powder' : 'weight_piste') : (HITS[e.material] ?? 'body_piste');
      if (k < 0.14 || (k < 0.4 && !this.#ready('touch', 0.09))) return;
      const again = this.elapsed - (this.lastHit ?? -9) < 2.5, // a later bounce of the same tumble
        tune = (board ? 1.12 : /head|hand|arm/.test(e.part ?? '') ? 1.2 : 0.94) * (0.86 + 0.3 * random());
      this.shot(brush ? 'brush' : 'body_hit', name, {
        ...at,
        level: (e.part === 'hand' ? 0.4 * k : k) * (again ? 0.8 : 1),
        force: sat(k + (random() - 0.5) * 0.4),
        rate: brush ? 0.9 + 0.2 * random() : tune,
        near: brush ? 0.1 : 0.6 * k,
        far: brush ? 0 : 0.14 * k,
        wet: 0.08,
      });
      if (brush) return;
      this.lastHit = this.elapsed;
      // The sting: a short crisp crunch of snow, or grit on stone, right at the blow.
      if (k > 0.3)
        this.shot('sting', soft ? 'powder_burst' : ground ? 'land_piste_heavy' : 'body_rock', {
          ...at,
          thin: soft ? 700 : 1100,
          level: (k - 0.15) * (soft ? 0.8 : 1),
          force: k,
          rate: 0.95 + 0.35 * random(),
          wet: 0.05,
        });
      if (k > 0.3 && ground)
        this.shot('spill', 'powder_spill', {
          ...at,
          level: 0.7 * k,
          force: k,
          wait: 0.08 + 0.12 * random(),
          rise: 0.08,
          thin: 300,
        });
      if (k > 0.35 && this.#ready('gear', 0.5))
        this.shot('gear', 'gear_rattle', { ...at, level: k, force: random(), rate: 0.9 + 0.25 * random(), wait: 0.03 });
      if (k > 0.45 && this.#ready('winded', 2.2))
        this.shot('breath_hit', 'breath_hit', { level: 0.55 + 0.45 * k, force: k, wait: 0.07, wet: 0 });
      // The first real blow takes the hearing for a moment. In a long tumble it comes back between the bounces.
      if (!again || e.part === 'head') this.dull = max(this.dull ?? 0, e.part === 'head' ? 0.35 + 0.4 * k : 0.8 * k);
      else this.dull = max(this.dull ?? 0, 0.3 * k);
      return;
    }
    if (e.type === 'crash' && this.bank.takes.body_powder) {
      this.relief = 1;
      this.effort = 1; // out of breath for a while
      return;
    }
    if (e.type === 'crash') {
      const k = 0.55 + 0.45 * sat((e.speed ?? 10) / 18);
      this.shot('tumble', 'tumble', { ...b, level: k, force: k, near: 0.7, far: 0.12 });
      this.shot('powder_burst', 'powder_burst', { ...b, level: k * 0.8, force: k, wait: 0.05 });
      this.shot('breath_effort', 'breath_effort', { level: 1, force: 0.9, wait: 0.25, wet: 0 });
      this.shot('glove_snow', 'glove_snow', { level: 0.9, wait: 0.9, wet: 0 });
      return;
    }
    if (e.type === 'rustle') {
      // Gloves in the snow, a sleeve, a knee: someone sorting themselves out on the ground.
      const glove = e.part === 'glove',
        k = sat(e.force ?? 0.5);
      this.shot(glove ? 'glove_snow' : 'jacket', glove ? 'glove_snow' : 'jacket', {
        level: glove ? 0.12 + 0.36 * k : 0.26 + 0.44 * k,
        cut: 7000,
        force: k,
        rate: 0.92 + 0.16 * random(),
        wet: 0,
      });
      return;
    }
    if (e.type === 'strap') {
      this.shot('binding', e.on ? 'binding_in' : 'binding_out', { ...b, level: 1 });
      return;
    }
    if (e.type === 'pylon') {
      if (s.lifted === 'cabin') {
        this.shot('pylon_pass', 'pylon_pass', { ...at, level: 0.42, rate: 0.82, cut: 900, wet: 0.05 });
        return;
      }
      this.shot('pylon_pass', 'pylon_pass', { ...at, level: 1, far: 0.08 });
      this.shot('sheave_clack', 'sheave_clack', { ...at, level: 0.8, wait: 0.4, wet: 0.15 });
      if (random() < 0.4) this.shot('chair_creak', 'chair_creak', { level: 0.8, wait: 0.5 + random(), x: 0, y: 1.5, z: -0.3 });
      return;
    }
    if (e.type === 'clack') {
      // a pylon far off is only just there
      this.shot('sheave_clack', 'sheave_clack', {
        ...at,
        level: (0.5 + 0.5 * random()) / (1 + (hypot(e.x, e.y, e.z) / 11) ** 1.3),
        wet: 0.25,
      });
      return;
    }
    if (e.type === 'door') {
      this.shot('cabin_door', 'cabin_door', { level: 1, x: 0.6, y: 0, z: -0.6 });
      return;
    }
    if (e.type === 'wing') {
      const k = sat(e.force ?? 1);
      if (REST[e.what] && !this.#ready(e.what, REST[e.what])) return;
      for (const [family, { level = 1, grows = 0, rate = 1, ...o }] of MOMENTS[e.what] ?? []) this.shot('wing', family, { wet: 0.04, force: 0.35 + 0.5 * k, ...o, ...(e.x !== undefined && at), level: level * (1 - grows + grows * k), rate: rate * (0.94 + 0.12 * random()) });
      return;
    }
    if (e.type === 'tree')
      this.shot('tree_pass', this.bank.takes.tree_whoosh ? 'tree_whoosh' : 'branch_brush', {
        ...at,
        level: sat((e.speed - 6) / 16),
        force: 0.1,
        rate: this.bank.takes.tree_whoosh ? 0.9 + 0.2 * random() + 0.1 * sat(e.speed / 25) : 1.35 + random() * 0.3,
        cut: this.bank.takes.tree_whoosh ? 9000 : 2600,
        wet: 0.05,
      });
  }

  /** The board, straight from the physics. */
  #board(dt, s, now) {
    const v = max(s.speed ?? 0, 0),
      g = sat(s.groomed ?? 0),
      p = 1 - g,
      on = s.grounded && s.mode !== 'walk' && !s.lifted,
      edge = s.edge ?? 0,
      lean = abs(sin(edge)),
      // The scrape of a sideways board swells over a quarter of a second. Only a real stop comes at once.
      skid = (this.scrape = mixIn(
        this.scrape ?? 0,
        sat(s.skid ?? 0) * (0.5 + 0.5 * sat((s.brake ?? 1) * 1.5)),
        // a film brings the scrape as it was, moment by moment
        1 - Math.exp(-dt * (s.film ? 18 : (s.skid ?? 0) > (this.scrape ?? 0) ? 2.6 + 7 * sat((s.brake ?? 0) * 1.2) : 6)),
      )),
      load = min(max(s.load ?? 1, 0.2), 2.4),
      down = s.crash ? 0.25 : 1,
      ears = s.reach ?? 1,
      // The wide stream of soft snow below is a whole board's. Ice, stone and grass leave little of it, and two narrow skis make less of it than a board: the rest they say themselves (contacts.js).
      wide = s.contacts?.length ? shape(s.contacts[0].shape).wide : 1,
      snow = snowy(s.grounds),
      near = ears * snow * wide;
    this.blend ??= this.options.blend ?? 1;
    this.fresh = this.options.fresh ?? 0.8 * g * g; // powder is mostly the bed, a groomed run mostly the board itself
    if (edge > 0.12 !== this.wasRight && abs(edge) > 0.12) {
      this.wasRight = edge > 0.12;
      this.whim = [db((random() - 0.5) * 5), (random() - 0.5) * 0.4, db((random() - 0.5) * 3)];
    }
    const whim = (this.whim ??= [1, 0, 1]);
    /* no two turns alike */ this.contact = mixIn(this.contact ?? 0, on ? 1 : 0, 1 - Math.exp(-dt * (on ? 22 : 11)));
    const how = sat(v / 23),
      slow = 1 - sat((v - 4) / 9), // 1 at an easy pace
      easy = slow * g * (this.bank.textures.carve_calm ? 1 : 0), // gliding along a groomed run: single grains of snow, not noise
      wash = (1 - 0.8 * easy) * db(-10 * easy), // the wide, noise-like layers belong to speed
      own = (this.own = mixIn(this.own ?? 0, whim[1] * 5, 1 - Math.exp(-dt * 1.5))); // -1..1, this turn's own colour
    // Between two turns the board floats and nearly falls silent; in the middle of one it is pressed into the snow and roars.
    const float =
        0.62 - 0.3 * slow + (0.38 + 0.3 * slow) * sat(lean * 1.05 * min(load, 1.6) + skid * 0.7 + (1 - sat(v / 4)) * 0.35),
      go =
        wash *
        this.contact *
        sqrt(sat((v - 0.15) / 13)) *
        down *
        near *
        float *
        this.fresh *
        (1 + slow * (0.15 + 1.1 * (this.calm ?? 0))); // at an easy pace a turn swells out of near silence and sinks back into it
    // What lies under the base at this very spot. The same metre of mountain always sounds the same.
    const rough = s.rough ?? 0,
      live = whim[2] * db(1.6 * rough),
      press = sat((load - 0.55) / 1.4),
      hard = g * sat((s.hard ?? 0.25) + 0.5 * rough),
      cut = lean * (0.35 + 0.75 * press) * sat(v / 5) * (1 - 0.7 * skid);
    this.#texture('glide_powder', go * sqrt(p) * (1 - 0.45 * cut) * live, how, now);
    this.#texture('glide_piste', go * sqrt(g) * (1 - 0.6 * hard) * (1 - 0.2 * cut) * (1 - 0.35 * skid) * live, how, now);
    this.#texture('glide_hard', go * sqrt(hard) * (1 - 0.35 * cut) * live, sat((v - 7) / 15), now);
    this.#texture('carve_piste', whim[0] * go * sqrt(g) * (this.calm ?? 0) * sat(v / 6), 0.25 * how, now, 0.3, 0.9);
    this.#texture('carve_powder', whim[0] * go * sqrt(p) * sat(cut * 1.4), press * 0.5 + how * 0.5 + whim[1], now, 0.07);
    this.#texture(
      'skid_piste',
      0.35 * this.fresh * this.contact * down * near * sqrt(g) * skid * sat(v / 6) * db(1.5 * rough),
      sat(v / 14) * (0.4 + 0.6 * press),
      now,
      0.03,
    );
    this.#texture('skid_powder', this.fresh * this.contact * down * near * sqrt(p) * skid * sat(v / 7), 0, now, 0.05);
    {
      // steady bed
      this.calm = mixIn(this.calm ?? 0, sat(lean * (0.5 + 0.5 * sat(load - 0.4))), 1 - Math.exp(-dt * 3.2));
      /* pressure swells over a third of a second, like breath */ const w = this.blend,
        V = sat(v / 26),
        T = this.elapsed,
        c = this.contact * sqrt(sat((v - 0.12) / 17)) * down * near,
        press2 = sat((load + (s.charge ?? 0) * 0.35) / 2.3),
        cut2 = sat(abs(edge)) * (0.44 + 0.84 * press2),
        drift = 0.028 * sin(T * 0.81) + 0.014 * sin(T * 2.13);
      this.#texture(
        'bed_powder',
        w *
          c *
          wash *
          (1 - 0.6 * slow) *
          db(1.6 * own) *
          (0.36 + 0.135 * p) *
          (0.68 - 0.26 * slow + (0.72 + 0.3 * slow) * this.calm) *
          (1 - 0.22 * sat((v - 15) / 12)),
        0,
        now,
        0.16,
        0.62 + 0.52 * V + drift,
      );
      this.#texture(
        'bed_edge',
        0.0 * w * c * (0.11 + 0.3 * g) * (0.19 + 0.63 * cut2) * (1 - 0.55 * skid),
        0,
        now,
        0.065,
        0.65 + 0.65 * V - drift,
      );
      this.#texture(
        'bed_skid',
        (s.film ? 2.4 : 1) * w * c * skid * (1 - 0.5 * slow * (1 - sat(s.brake ?? 1))) * (0.32 + 0.48 * g),
        0,
        now,
        0.03,
        0.74 + 0.34 * V + drift,
      );
      this.bedTone.frequency.setTargetAtTime(
        (2500 + 3100 * V + (2600 - 1500 * sat((v - 15) / 12)) * this.calm + 500 * skid) *
          (0.8 + 0.12 * g) *
          (1 + 0.16 * own + 0.25 * hard + 0.12 * (s.patch ?? 0)),
        now,
        0.28,
      );
      this.bedThin.gain.setTargetAtTime(-9 * slow - 6 * (1 - wide), now, 0.5);
      this.crispness.setTargetAtTime(this.crispBase + slow * (1 + 5 * this.calm) + 2 * (1 - wide), now, 0.5);
      this.sweetness.setTargetAtTime(this.sweetBase + 3.5 * this.calm * (1 - 0.6 * sat((v - 15) / 12)), now, 0.35); // pressing the edge opens the sound slowly, it never clicks
      const at = s.board ?? { x: 0, y: -1.6, z: -0.5 };
      this.bedPan.positionX.setTargetAtTime(at.x * 0.5 + 0.25 * edge, now, 0.06); // it sweeps with the turn, and stays in front, where the ears are open
      this.bedPan.positionY.setTargetAtTime(-0.12, now, 0.05);
      this.bedPan.positionZ.setTargetAtTime(-1, now, 0.05);
      const breeze =
        (0.012 + 0.43 * sat((s.wind ?? v) / 26) ** 1.5 + 0.2 * sat((s.airTime ?? 0) * 1.6)) *
        (0.93 + 0.12 * sin(0.43 * T) + 0.09 * sin(0.87 * T)) *
        (1 - 0.54 * (s.trees ?? 0)) *
        (s.lifted ? 0 : 1);
      this.#texture('bed_wind', w * breeze * 0.88, 0, now, 0.26, 0.77 + 0.29 * V + drift);
      this.#texture('bed_gust', w * breeze * 0.48, 0, now, 0.32, 0.91 + 0.24 * V - drift);
      this.gustPan.positionX.setTargetAtTime(5 * Math.cos(0.17 * T), now, 0.05);
      this.gustPan.positionY.value = 1;
      this.gustPan.positionZ.setTargetAtTime(4 * sin(0.17 * T), now, 0.05);
    }
    // Deep snow swallows the hiss: wide, thick and low, and it closes over the board when he sinks in.
    this.#texture(
      'deep_powder',
      this.contact * down * near * p * sqrt(sat(v / 15)) * (0.55 + 0.45 * press) * (0.7 + 0.3 * (this.calm ?? 0)),
      0,
      now,
      0.14,
      0.86 + 0.22 * how - 0.06 * press,
    );
    const sl = s.slide,
      drag = sl ? sat(sl.speed / 12) ** 0.6 * (0.55 + 0.45 * sat((sl.area ?? 0.6) * 1.5)) * sat(sl.speed * 2) : 0;
    this.#texture('slide_powder', drag * sqrt(p), 0, now, 0.05, 0.85 + 0.25 * sat((sl?.speed ?? 0) / 18));
    this.#texture('slide_piste', drag * sqrt(g), 0, now, 0.05, 0.85 + 0.25 * sat((sl?.speed ?? 0) / 18));
    // Cold crystals under the base: a whisper, stronger on hard and wind-packed patches, almost gone in deep powder and in the roar of speed.
    this.#texture(
      'carve_calm',
      easy * this.contact * down * near * sat(v / 3) * sat(1.15 * (this.calm ?? 0)) ** 1.2 * db(1.5 * own),
      0,
      now,
      0.2,
      0.96 + 0.06 * how + 0.03 * own,
    );
    this.#texture(
      'glide_calm',
      (s.film ? 0.35 : 1) *
        easy *
        this.contact *
        down *
        near *
        sat(v / 2) *
        (1 - 0.7 * (this.calm ?? 0)) *
        db(3 * (s.patch ?? 0)),
      0,
      now,
      0.4,
      0.95 + 0.08 * how,
    );
    this.#texture(
      'silk',
      (1 - easy) *
        db(-9 * easy) *
        this.contact *
        down *
        near *
        sat(v / 2.5) *
        (1 - 0.6 * sat((v - 5) / 12)) *
        (0.35 + 0.65 * g) *
        (0.7 + 0.5 * hard) *
        (0.12 + 1.1 * (this.calm ?? 0)) *
        db(5 * (s.patch ?? 0.5 * sin(this.elapsed * 0.9))),
      0,
      now,
      0.25,
      0.92 + 0.1 * how + 0.05 * own,
    );
    this.#texture(
      'slide_scrape',
      (s.film ? 0.16 : 1) * // chopped snow at an easy pace is dry crumbs, not the low roar of a full brake
        this.contact *
        near *
        skid *
        (0.25 + 0.75 * sat(s.brake ?? 1)) *
        g *
        sat(v / 1.5) *
        (1 - sat((v - 3) / 4)),
      0,
      now,
      0.06,
    );
    this.#texture(
      'board_body',
      go * (0.35 + 0.65 * g) * (0.5 + 0.5 * press) * db(2 * abs(rough)),
      0,
      now,
      0.06,
      0.85 + 0.3 * how,
    );
    // Thrown snow comes back down a moment later.
    const spray = go * sat(v / 9) * (p * (lean * lean * 0.9 + skid) + g * skid * 1.1);
    this.fallSnow = max((this.fallSnow ?? 0) - dt * (0.35 + 0.5 * (this.fallSnow ?? 0)), 0, spray);
    this.falling = mixIn(this.falling ?? 0, this.fallSnow, 1 - Math.exp(-dt * (this.fallSnow > (this.falling ?? 0) ? 3.2 : 1.6)));
    this.#texture('spray_fall', (0.35 + 0.65 * g) * this.falling * near * (1 - 0.86 * sat(go * 1.5)), 0, now, 0.1); // you only hear it land once the board itself is quiet
    this.bodyCut.setTargetAtTime(this.bodyBase - 10 * (1 - sat((v - 2) / 7)) - 6 * (1 - wide), now, 0.2);
    this.boardTone.frequency.setTargetAtTime(
      (5000 + 2400 * sat(v / 18) + 900 * (this.calm ?? 0) + 1500 * skid) * (1.05 + 0.1 * g) * (0.55 + 0.45 * ears),
      now,
      0.06,
    );
    const b = (this.boardAt = s.board ? { x: s.board.x, y: s.board.y, z: s.board.z } : { x: 0, y: -1.6, z: -0.4 });
    this.boardPan.positionX.setTargetAtTime(b.x + (s.side?.x ?? 0) * edge * 0.45, now, 0.03);
    this.boardPan.positionY.setTargetAtTime(b.y, now, 0.03);
    this.boardPan.positionZ.setTargetAtTime(b.z + (s.side?.z ?? 0) * edge * 0.45, now, 0.03);
    // A turn has a beginning, a bite and a let-go.
    const speedy = sat((v - 2.5) / 12),
      rate = (abs(edge) - abs(this.edge)) / max(dt, 0.004);
    this.roll = mixIn(this.roll, (edge - this.edge) / max(dt, 0.004), 1 - Math.exp(-dt * 14));
    this.edge = edge;
    if (on && v > 2.5) {
      if (this.turn.armed && abs(edge) > 0.4) {
        this.turn.armed = false;
        this.turn.rel = true;
        const k = speedy * (0.45 + 0.55 * sat(rate / 4));
        if (g > 0.2) this.shot('edge_bite', 'edge_bite', { ...b, level: k * sqrt(g), force: sat(0.2 + k * 0.7) });
      }
      if (!this.turn.armed && this.turn.rel && abs(edge) < 0.3) {
        this.turn.rel = false;
        if (g > 0.3) this.shot('edge_release', 'edge_release', { ...b, level: speedy * g });
      }
      if (abs(edge) < 0.22) this.turn.armed = true;
      const power = sat(v / 17) * (p * (lean * lean * press * 1.1 + skid * 0.9) + g * skid * 0.45);
      if (power < 0.25) this.fired = false;
      if (!this.fired && power > 0.42 && this.#ready('burst', 1.5)) {
        this.fired = true;
        if (random() < 0.3 + 0.4 * g)
          this.shot('powder_burst', 'powder_burst', {
            ...b,
            rise: 0.3,
            cut: 1500 + 2500 * g,
            rate: 0.86 + 0.1 * g,
            wait: random() * 0.15,
            level: (0.35 + 0.65 * random()) * (0.5 + 0.6 * power) * snow,
            force: power,
            near: 0.25 * power,
          });
        if (random() < 0.35)
          this.shot('chunk_patter', 'chunk_patter', { ...b, rise: 0.12, cut: 3200, level: (0.4 + 0.5 * power) * snow, wait: 0.3 });
      }
      this.power = power;
      // A hard stop throws a fan of snow that rains down after you stand still.
      this.braking = skid > 0.5 ? max(this.braking ?? 0, v) : max((this.braking ?? 0) - dt * 6, 0);
      if ((s.brake ?? 1) > 0.3 && skid > 0.45 && this.braking > 6.5 && v < this.braking * 0.62 && this.#ready('stop', 2.6)) {
        this.shot('stop_spray', 'stop_spray', {
          ...b,
          level: sat(this.braking / 15) * 1.1 * snow,
          force: sat(this.braking / 18),
          far: 0.06,
          rise: 0.16, // it grows out of the scraping: at once at full force it was a crack
        });
        this.braking = 0;
      }
      if ((s.jolt ?? 0) > 0.2 && this.#ready('bump', 0.22 + random() * 0.9))
        this.shot('bump', 'bump', { ...b, level: 1.6 * sat(s.jolt) * (0.35 + 0.65 * speedy) * snow, force: sat(s.jolt) });
      // Over a rounded rise the snow is pressed together under him: one short cushioned whump below the glide, which goes on.
      if ((s.heave ?? 0) > 0 && this.#ready('heave', 0.7))
        this.shot('land_powder', 'land_powder', { ...b, level: (0.18 + 0.46 * sat(s.heave)) * (0.4 + 0.6 * speedy), force: 0.65 + 0.35 * sat(s.heave), rate: 0.8, cut: 520, rise: 0.04, long: 0.9 });
    }
    if (abs(this.roll) > 1.5 && this.#ready('jacket', 0.45 + random() * 0.4))
      this.shot('jacket', 'jacket', {
        level: sat(abs(this.roll) / 5) * (0.5 + 0.5 * speedy),
        force: sat(abs(this.roll) / 6),
        wet: 0,
      });
  }

  /** Other people who glide past. Each of the three voices stays with one person: it is where they are, and as loud as they are fast and pressed into their turn. */
  #passers(s, now) {
    if (!s.others?.length && !this.passing) return;
    this.passing ??= [0, 1, 2].map(() => {
      const pan = this.#panner(this.groups.world), tone = this.ctx.createBiquadFilter(), thin = this.ctx.createBiquadFilter();
      tone.type = 'lowpass';
      thin.type = 'highpass';
      tone.Q.value = thin.Q.value = -2;
      thin.frequency.value = 480; // from outside a board has no depth, only snow
      thin.connect(tone).connect(pan);
      const [glide, turn] = ['glide_calm', 'bed_edge'].map(n => new Weave(this.bank, n, thin, { span: [4, 8], fade: 1.2 }));
      return { pan, tone, glide, turn, id: null, off: 0 };
    });
    const gain = this.#gain('passers');
    for (const v of this.passing) {
      let q = s.others?.find(o => o.id === v.id);
      if (!q && now > v.off) {
        q = s.others?.find(o => !this.passing.some(w => w.id === o.id));
        v.id = q?.id ?? null;
        v.fresh = true;
      }
      if (q) v.off = now + 0.5;
      const near = q ? (1 - ramp(28, 45, q.d)) / (1 + (q.d / 5) ** 1.4) : 0,
        go = q ? gain * near * sqrt(sat(q.v / 13)) : 0,
        rate = q ? (0.82 + 0.3 * sat(q.v / 16)) * (1 - q.away / 335) : v.glide.rate;
      v.glide.set(now, 1.1 * go * (0.3 + 0.8 * sat(q?.hard ?? 0)), rate, 0.14);
      v.turn.set(now, 0.75 * go * (0.12 + 0.88 * sat(1.3 * (q?.hard ?? 0))), rate, 0.18);
      if (!q) continue;
      const soon = v.fresh ? 0.001 : 0.03;
      v.fresh = false;
      v.pan.positionX.setTargetAtTime(q.x, now, soon);
      v.pan.positionY.setTargetAtTime(q.y, now, soon);
      v.pan.positionZ.setTargetAtTime(q.z, now, soon);
      v.tone.frequency.setTargetAtTime(11000 / (1 + q.d * 0.055), now, 0.05);
    }
  }

  /** An engine somewhere in the world. One recording runs into the next. q: where, or null; loud: how loud there; rate: how fast it turns; dull: how soon the air takes its bright part. */
  #motor(D, q, loud, now, rate = 1, bright = 9000, dull = 0.014) {
    D.vol.gain.setTargetAtTime(q ? loud : 0, now, 0.25);
    for (const src of D.on) src.playbackRate.setTargetAtTime(rate, now, 0.4);
    if (!q) return;
    if (now > D.next && loud > 0.0005) {
      const take = this.bank.take('groomer_far', 0.5);
      if (!take) return;
      const src = this.ctx.createBufferSource(), env = this.ctx.createGain(), end = now + take.length / max(rate, 1) - 0.05;
      env.gain.setValueAtTime(0, now), env.gain.linearRampToValueAtTime(1, now + 2.4), env.gain.setValueAtTime(1, end - 2.5), env.gain.linearRampToValueAtTime(0, end);
      src.playbackRate.value = rate;
      src.connect(env).connect(D.vol);
      D.on.add(src);
      Promise.resolve(take.buffer).then(b => {
        src.buffer = b; // a few milliseconds later, while it is still silent
        src.start(max(now, this.ctx.currentTime), 0, take.length);
        src.stop(end + 0.1);
      });
      src.onended = () => (env.disconnect(), D.on.delete(src));
      D.next = end - 2.4;
    }
    const soon = D.id === q.id ? 0.04 : 0.001;
    D.id = q.id;
    D.pan.positionX.setTargetAtTime(q.x, now, soon), D.pan.positionY.setTargetAtTime(q.y, now, soon), D.pan.positionZ.setTargetAtTime(q.z, now, soon);
    D.tone.frequency.setTargetAtTime(bright / (1 + q.d * dull), now, 0.1);
  }
  #engine() {
    const pan = this.#panner(this.groups.world), tone = this.ctx.createBiquadFilter(), vol = this.ctx.createGain();
    tone.type = 'lowpass', tone.Q.value = -2, vol.gain.value = 0;
    vol.connect(tone).connect(pan);
    return { pan, tone, vol, next: 0, on: new Set() };
  }
  /** The groomer nearest to him: its engine comes from where it really is. */
  #groomer(q, now) {
    if (!q && !this.diesel) return;
    this.#motor((this.diesel ??= this.#engine()), q, q ? (this.#gain('groomer') * (1 - ramp(600, 900, q.d))) / (1 + (q.d / 40) ** 1.2) : 0, now);
  }
  /** The two cars nearest to him: most of it is the wheels on trodden snow, soft and low, a little engine under it. */
  #traffic(s, now) {
    if (!s.cars?.length && !this.cars) return;
    this.cars ??= [0, 1].map(() => {
      const motor = this.#engine(), soft = this.ctx.createBiquadFilter(), thin = this.ctx.createBiquadFilter();
      soft.type = 'lowpass', thin.type = 'highpass', soft.Q.value = thin.Q.value = -2, thin.frequency.value = 215;
      thin.connect(soft).connect(motor.pan);
      const [wheels, grit] = ['glide_calm', 'bed_edge'].map(n => new Weave(this.bank, n, thin, { span: [4, 8], fade: 1.2 }));
      return { motor, soft, wheels, grit, id: null, off: 0 };
    });
    const gain = this.#gain('traffic');
    for (const v of this.cars) {
      let q = s.cars?.find(c => c.id === v.id);
      if (!q && now > v.off) (q = s.cars?.find(c => !this.cars.some(w => w.id === c.id))), (v.id = q?.id ?? null);
      if (q) v.off = now + 0.8;
      const near = q ? (gain * (1 - ramp(80, 120, q.d))) / (1 + (q.d / 7) ** 1.35) : 0, fast = q ? sat(q.v / 10) : 0, passing = q ? 1 - q.away / 335 : 1;
      v.wheels.set(now, 1.7 * near * fast ** 1.3, (0.62 + 0.2 * fast) * passing, 0.14);
      v.grit.set(now, 0.9 * near * fast ** 1.3, (0.6 + 0.14 * fast) * passing, 0.16);
      v.soft.frequency.setTargetAtTime(4200 / (1 + (q?.d ?? 30) * 0.035), now, 0.1);
      this.#motor(v.motor, q, 0.17 * near * (0.55 + 0.45 * fast), now, (1.35 + 0.4 * fast + (q ? (q.id % 7) * 0.035 : 0)) * passing, 1500, 0.02);
    }
  }

  /** Air, weather and the place you are in. */
  #place(dt, s, now) {
    const h = s.hour ?? 12,
      day = sat(min(h - 6.2, 19.5 - h) / 1.4),
      night = 1 - sat(min(h - 5.4, 21 - h) / 1.6),
      evening = ramp(16.6, 18, h) * (1 - ramp(21.4, 22.6, h)),
      high = s.altitude ?? belt(2200),
      trees = sat((s.trees ?? 0) * 1.6),
      town = sat(s.village ?? 0),
      v = s.wind ?? s.speed ?? 0,
      gust = sat(s.gust ?? 0.3),
      open = sat(s.open ?? 0.4) * (1 - 0.75 * trees) * (1 - 0.6 * town),
      fast = sat(v / 24),
      inside = s.lifted === 'cabin' ? 1 : 0,
      chair = s.lifted === 'chair' ? 1 : 0;
    const calm = 1 - ramp(0.1, 0.55, fast),
      up = ramp(belt(1500), belt(2700), high),
      c = (this.c = {
        day,
        night,
        evening,
        high,
        hour: h,
        forest: trees,
        village: town,
        gust,
        open,
        calm,
        powder: 1 - (s.groomed ?? 0),
        piste: sat((s.groomed ?? 0) * 1.4) * (1 - town),
        lift: sat(s.lift ?? 0),
      });
    // Speed is mostly air. It swells past the ears, leans with your head, and hushes when you leave the ground.
    const flight = sat((s.airTime ?? 0) * 2.2),
      T = this.elapsed,
      buffet =
        0.5 * sin(T * 2.3 + 2 * sin(T * 0.7)) + 0.3 * sin(T * 5.9 + 3 * sin(T * 1.3)) + 0.2 * sin(T * 11.3 + 2 * sin(T * 2.9));
    this.#texture(
      'rush',
      (1 - 0.8 * this.blend) *
        fast ** 1.25 *
        db((0.7 + 0.6 * fast) * buffet) *
        (1 + 0.35 * abs(s.across ?? 0)) *
        (1 + 0.45 * flight) *
        (1 + 0.12 * gust) *
        (1 - 0.18 * trees),
      sat((v - 4) / 19),
      now,
      0.16,
      1 + 0.05 * flight,
    );
    this.lean.pan.setTargetAtTime(max(-0.55, min(0.55, (s.across ?? 0) * 0.6)), now, 0.12);
    // In the air only the wind is left. It opens with height, and closes again just before the snow comes back: you can hear it coming.
    {
      const up = s.grounded || s.mode === 'walk' || s.lifted || s.falling ? 0 : sat((s.airTime ?? 0) * 3 - 0.25),
        soon = ramp(0.55, 0.05, s.ahead ?? 9),
        tall = sat((s.above ?? 0) / 7);
      this.#texture(
        'flight',
        up * (0.3 + 0.7 * fast) * (0.55 + 0.45 * tall) * (1 - 0.6 * soon),
        0,
        now,
        0.09,
        0.93 + 0.16 * tall - 0.1 * soon,
      );
    }
    this.#wings(dt, s, now);
    this.#senses(dt, s, now);
    // The mountain's own wind is for standing still and listening. As soon as he glides it steps back, or it would cover the snow.
    const still = (this.still = mixIn(
        this.still ?? 1,
        this.dry ? 0.13 : s.film ? 0.28 : s.mode === 'walk' || s.lifted ? 1 : 1 - ramp(0.6, 3.2, v) * (0.91 - 0.41 * sat((v - 4) / 9)),
        1 - Math.exp(-dt * 0.7),
      )),
      wind = (1 - 0.45 * fast) * still;
    this.#texture('wind_soft', wind * (0.35 + 0.65 * gust) * (1 - 0.55 * trees) * (1 - 0.45 * town), 0, now, 0.6);
    this.#texture('wind_ridge', wind * open * (0.1 + 0.9 * gust) * (0.35 + 0.65 * up), 0, now, 0.8, 0.94 + 0.1 * gust);
    this.#texture('wind_drift', wind * open * gust * gust * calm * (0.3 + 0.7 * up), 0, now, 0.5);
    const bed = (0.25 + 0.75 * calm) * (1 - 0.8 * night) * still;
    this.#texture('air_summit', bed * ramp(belt(2300), belt(2950), high), 0, now, 1.4);
    this.#texture('air_slope', bed * (1 - ramp(belt(2300), belt(2950), high)) * (1 - 0.6 * trees) * (1 - 0.7 * town), 0, now, 1.4);
    this.#texture('air_valley', bed * (1 - ramp(belt(1700), belt(2300), high)) * (1 - 0.5 * town), 0, now, 1.4);
    this.#texture('air_night', night * (0.3 + 0.7 * calm) * (1 - 0.35 * town), 0, now, 1.4);
    this.#texture('forest_day', trees * (0.35 + 0.65 * calm) * (0.45 + 0.55 * day), 0, now, 0.9);
    this.#texture('forest_wind', trees * (0.25 + 0.75 * gust) * (1 - 0.35 * fast), 0, now, 0.9);
    const t = town * town * (3 - 2 * town) * (0.4 + 0.6 * calm);
    this.#texture('village_day', t * day * (1 - evening), 0, now, 1.1);
    this.#texture('village_evening', t * evening, 0, now, 1.1);
    this.#texture('village_night', t * max(night - evening * 0.6, 0), 0, now, 1.1);
    this.#texture('chairlift_ride', chair * (0.7 + 0.3 * gust), 0, now, 0.8);
    this.#texture('gondola_ride', inside, 0, now, 0.5);
    if (inside) this.cabin.frequency.setTargetAtTime(1500, now, 0.25);
    const st = s.sources?.find(q => q.kind === 'station');
    this.#texture('station_hum', st ? st.level * st.level * day : 0, 0, now, 0.5);
    if (st) {
      this.stationPan.positionX.setTargetAtTime(st.x, now, 0.05);
      this.stationPan.positionY.setTargetAtTime(st.y, now, 0.05);
      this.stationPan.positionZ.setTargetAtTime(st.z, now, 0.05);
    }
    this.space.set(
      now,
      { open: 0.16 + 0.34 * open, forest: 0.75 * trees, village: 0.8 * town, cabin: inside * 0.9 },
      s.slopes && s.slopes !== this.slopes ? (this.slopes = s.slopes) : null,
    );
    // Life around you. Each kind keeps its own slow, uneven clock, and only runs where it belongs.
    this.filmTone.gain.setTargetAtTime(s.film && !this.dry ? -7 : 0, now, 0.1);
    // A replayed film brings its own happenings: nothing is invented there.
    for (const k in s.film ? {} : LIFE) {
      const [every, range, tall, when] = LIFE[k],
        w = sat(when(c)) * (inside ? 0 : 1) * (k === 'gust' ? 0.25 + 0.75 * this.still : 1);
      let left = (this.clocks[k] ??= (0.25 + random()) * every[0]);
      left -= dt * (0.15 + w) * (w > 0.05 ? 1 : 0);
      if (left <= 0) {
        left = every[0] + random() * (every[1] - every[0]);
        const d = range[0] + random() * random() * (range[1] - range[0]),
          a = random() * Math.PI * 2;
        this.shot(k, k, {
          x: sin(a) * d,
          y: tall * (0.6 + random() * 0.8),
          z: Math.cos(a) * d,
          level: ((w * (0.6 + 0.4 * random())) / sqrt(1 + (d / (range[0] * 2.5 + 4)) ** 2)) * 1.25,
          force: random(),
          wet: /chough|raven|dog|voices/.test(k) ? 0.9 : 0.25,
          far: /blast|voices|chough|raven|dog/.test(k) ? 0.4 : 0,
          cut: /chough|raven|dog|voices/.test(k) ? 4200 : 20000,
        });
      }
      this.clocks[k] = left;
    }
    const bell = s.sources?.find(q => q.kind === 'bell');
    if (bell && day > 0.2) {
      const strike = Math.floor(h * 2);
      if (this.bellAt !== undefined && strike !== this.bellAt && bell.level > 0.03)
        for (let i = 0, n = h % 1 < 0.5 ? ((Math.floor(h) + 11) % 12) + 1 : 1; i < n; i++)
          this.shot('church_bell', 'church_bell', {
            x: bell.x,
            y: bell.y,
            z: bell.z,
            level: bell.level,
            wait: i * 2.4,
            wet: 0.5,
            far: 0.3,
          });
      this.bellAt = strike;
    }
  }

  /** In the air on his own cloth: src/sound/wings.js says how much of what. */
  #wings(dt, s, now) {
    const w = s.wing;
    if (!w && !this.flew) return;
    const all = w && streams(w, this.elapsed);
    this.flew = 0;
    for (const k in STREAMS) {
      const [level, how, rate] = all?.[k] ?? [0, 0, 1];
      this.#texture(k, level, how, now, w ? 0.12 : 0.35, rate);
      this.flew += w ? 1 : 0;
    }
    if (!w) return;
    this.sidePan.pan.setTargetAtTime(max(-0.8, min(0.8, w.beside)), now, 0.06);
    this.flapTone.frequency.setTargetAtTime(1300 + 2600 * sat(w.speed / 60) + 1500 * w.strain, now, 0.1);
    // No motor: every beat of the cloth comes a little early or late, and not as hard as the one before.
    if ((this.nextFlap ?? 0) > now + 0.25) this.nextFlap = now;
    while ((this.nextFlap ??= now) < now + 0.12) {
      const t = max(this.nextFlap, now), long = (0.75 + 0.5 * random()) / w.beat, deep = flap(w) * (0.5 + 0.8 * random());
      this.flap.gain.setTargetAtTime(1 + 0.6 * deep, t, long * 0.12);
      this.flap.gain.setTargetAtTime(max(1 - deep, 0.05), t + long * 0.4, long * 0.22);
      this.nextFlap = t + long;
    }
  }

  /** The rider's own body: breath, heart, and ears that go dull after a hit. */
  #senses(dt, s, now) {
    const strain = sat(s.strain ?? 0),
      walk = s.mode === 'walk',
      on = !s.lifted;
    this.dull = max((this.dull ?? 0) - dt * 0.8, 0);
    const dull = max(this.dull, ramp(0.62, 0.97, strain) * 0.85),
      inside = s.lifted === 'cabin';
    if (!inside) this.cabin.frequency.setTargetAtTime(20000 * 0.085 ** dull, now, dull > (this.dullWas ?? 0) ? 0.03 : 0.3);
    this.dullWas = dull;
    // The heart is only there when it matters.
    const pulse =
      on && !walk
        ? max(
            ramp(0.5, 0.95, strain),
            0.9 *
              (this.fear = mixIn(this.fear ?? 0, s.fear ?? 0, 1 - Math.exp(-dt * ((s.fear ?? 0) > (this.fear ?? 0) ? 9 : 2)))),
          )
        : 0;
    if (pulse > 0.02 && (this.beat = (this.beat ?? 0) - dt) <= 0) {
      this.beat = 0.92 - 0.36 * pulse;
      this.#thud(now + 0.01, 54, 0.5 * pulse);
      this.#thud(now + 0.01 + 0.17 + 0.05 * (1 - pulse), 47, 0.33 * pulse);
    }
    // Breath follows effort, slowly: pressed turns, braking, speed, and above all a fright.
    const fast = sat((s.speed ?? 0) / 26),
      work = walk
        ? sat(s.effort ?? 0)
        : on
          ? sat(0.12 + 0.22 * fast + 0.34 * sat(((s.load ?? 1) - 1.2) / 1.4) + 0.2 * (s.skid ?? 0) + 0.75 * strain)
          : 0.08;
    this.effort += (work - this.effort) * (1 - Math.exp(-dt / (work > this.effort ? 3 : 9)));
    if (this.relief > 0 && strain < 0.75 && s.grounded && (s.stumble ?? 0) < 0.05) {
      this.relief = 0;
      this.shot('breath_hit', 'breath_relief', { level: 0.55, force: random(), wait: 0.3, wet: 0 });
      this.inhale = 2.6;
    }
    if (this.dry) return; // a film brings its own breaths (film-snow.js)
    const kinds = this.bank.takes.breath_ride?.kind;
    if (kinds) {
      if (!((s.airTime ?? 0) > 0.25)) this.inhale = (this.inhale ?? 1) - dt; // in the air one holds one's breath
      if (this.inhale <= 0) {
        this.out = !this.out;
        const e = this.effort,
          half = (2.3 - 1.35 * e) * (0.88 + 0.24 * random());
        this.inhale = this.out ? half * 1.15 : half * 0.85;
        // Only heard when he is really out of breath: after a fall, a fright, a long hard pull.
        this.shot('breath_ride', 'breath_ride', {
          level: ramp(0.42, 0.9, e) * (this.out ? 1 : 0.55) * db((random() - 0.5) * 4),
          force: sat(e + (random() - 0.5) * 0.3),
          only: this.out ? 'out' : 'in',
          rate: 0.94 + 0.12 * e,
          wet: 0,
        });
      }
    }
  }
  #thud(t, hz, level) {
    const c = this.ctx,
      o = c.createOscillator(),
      v = c.createGain(),
      g = level * this.#gain('heart');
    if (g < 0.001) return;
    o.frequency.setValueAtTime(hz * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.05);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(g, t + 0.022);
    v.gain.exponentialRampToValueAtTime(0.0004, t + 0.24);
    o.connect(v);
    v.connect(this.groups.body);
    o.start(t);
    o.stop(t + 0.26);
    o.onended = () => v.disconnect();
  }

  #turnHead(s, now) {
    const l = this.ctx.listener,
      f = s.fwd,
      u = s.up;
    if (!f) return;
    if (l.forwardX) {
      for (const [k, v] of [
        ['forwardX', f.x],
        ['forwardY', f.y],
        ['forwardZ', f.z],
        ['upX', u?.x ?? 0],
        ['upY', u?.y ?? 1],
        ['upZ', u?.z ?? 0],
      ])
        l[k].setTargetAtTime(v, now, 0.02);
    } else l.setOrientation(f.x, f.y, f.z, u?.x ?? 0, u?.y ?? 1, u?.z ?? 0);
  }

  update(dt, s) {
    if (!this.ctx || !this.score) return;
    if (!this.options.context && this.ctx.state !== 'running') return; // still waiting for the first click
    const now = this.ctx.currentTime;
    if (this.paused !== !!s.paused) {
      this.paused = !!s.paused;
      this.active.gain.setTargetAtTime(this.paused ? 0 : 1, now, 0.08);
    }
    if (this.paused) return;
    this.tick += dt;
    const events = s.events?.length ?? 0;
    if (!events && this.tick < 0.015) return;
    dt = min(this.tick, 0.25);
    this.tick = 0;
    this.elapsed += dt;
    if (s.film && s.snowBands) {
      if (!this.dry) {
        this.blend ??= this.options.blend ?? 1;
        for (const [name, layer] of Object.entries(this.layers))
          if (layer.group === 'board' || name.startsWith('bed_')) this.#texture(name, 0, 0, now, 0.015);
        this.dry = new FilmSnow(this.ctx, this.groups.board, this.groups.air);
      }
      this.dry.update(now, s, this.on('snow'), this.on('wind'));
      this.feet.update(dt, null, now);
    } else {
      this.dry?.close(now);
      this.dry = null;
      this.#board(dt, s, now);
      this.feet.update(dt, s, now);
      for (let i = 0; i < events; i++) this.#event(s.events[i], s);
    }
    this.#place(dt, s, now);
    this.#passers(s.film ? NOBODY : s, now);
    this.#groomer(s.film || !this.on('place') ? null : s.groomer, now);
    this.#traffic(s.film || !this.on('place') ? NOBODY : s, now);
    this.#turnHead(s, now);
    // Big moments push the background back for a breath.
    this.duck = max(this.duck - dt * 1.3, 0);
    const d = 1 - 0.55 * this.duck;
    if (abs(d - (this.ducked ?? 1)) > 0.01) {
      this.ducked = d;
      for (const k of ['air', 'nature', 'world']) this.groups[k].gain.setTargetAtTime(db(this.mix.groups[k]) * d, now, 0.05);
    }
    this.score.update(
      dt,
      s,
      sat((s.speed ?? 0) / 26),
      now,
      this.muted || !this.on('music') || this.hush.has('music') || !!this.solo,
    );
    if ((this.clean = (this.clean ?? 0) + dt) > 5) {
      this.clean = 0;
      this.bank.sweep(now);
    }
  }
}
