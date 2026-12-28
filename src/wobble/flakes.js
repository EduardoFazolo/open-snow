import { store } from './job.js';
import { Airborne, Program, over, wrap, HEAD, STEPS, SOFT } from './airborne.js';
import { WIND } from './noise.js';
import * as W from './flakes.wgsl.js';
/** Falling snow as a layer (docs/WOBBLE.md). maps: { nearH, wideH, nearL, wideL }. wind: wind.js. */
export class Flakes {
  get flies() { return this.wind.flakes > 0.004; }
  rooms = () => []; // boxes round the eye where none falls, as in snowfall.js: { at, axis, half }
  constructor(device, maps, wind, { flakes = 30000 } = {}) {
    Object.assign(this, { maps, wind, count: flakes });
    this.air = new Airborne(device, W.ROWS);
    this.pieces = store(device, flakes * 48); // `count` may be made smaller at any time
    this.falling = new Program(device, 'wobble flakes', W.falling);
    this.drawn = new Program(device, 'wobble flakes drawn', W.drawn, over);
    this.round = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  }
  step() {}
  seen(pass, o, view) {
    const { air, maps, wind } = this, { eye } = view, up = Math.max(0, eye.y - o.ground), t = Math.min(Math.max((up - 60) / 200, 0), 1);
    air.begin({ ...o, gust: wind.gust, snowing: 1 }, view, SOFT);
    const v = o.vel?.length() ?? 0, calm = 1 - (1 - wind.snowing) * 0.7 * Math.min(1, Math.max(0, (v - 6) / 14)); // on a clear day hardly any at speed: there they were only scratches across the picture
    this.now = Math.ceil(this.count * wind.flakes * calm * (1 - t * t * (3 - 2 * t))); // from high up they are too far away to see
    if (!this.now) return false;
    W.BOXES.forEach((b, i) => {
      const tall = b * 0.8;
      air.put(HEAD + i, wrap(eye.x - b * 0.5, b), wrap(eye.y - tall * 0.42, tall), wrap(eye.z - b * 0.5, b), 0);
      air.put(HEAD + 3 + i, wrap(WIND[0] * wind.carried, b * STEPS), wrap(wind.fell, tall * STEPS), wrap(WIND[1] * wind.carried, b * STEPS), 0);
    });
    air.put(HEAD + 6, this.now, 0, 0, 0);
    const list = this.rooms();
    for (let i = 0; i < 2; i++) { const r = list[i]; air.put(HEAD + 7 + i * 2, ...(r ? [r.at[0] - eye.x, r.at[1] - eye.y, r.at[2] - eye.z, r.axis[0]] : [0, 0, 0, 1])); air.put(HEAD + 8 + i * 2, ...(r ? r.half : [-1, -1, -1]), r ? r.axis[1] : 0); }
    air.send();
    this.falling.use(pass, [air.A, maps.nearH, maps.wideH, maps.nearL, maps.wideL, this.round, view.depth, this.pieces]);
    pass.dispatchWorkgroups(Math.ceil(this.now / 64));
  }
  paint(r) { this.drawn.use(r, [this.air.A, this.pieces]); r.draw(4, this.now); }
  get bytes() { return this.count * 48; }
}
