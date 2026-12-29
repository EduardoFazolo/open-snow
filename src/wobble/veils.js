import { store, picture } from './job.js';
import { Airborne, Program, over, cells, wrap, HEAD, STEPS, SOFT } from './airborne.js';
import { WIND } from './noise.js';
import * as W from './veils.wgsl.js';
/** Snow blown along the ground while it snows or storms, as a layer (docs/WOBBLE.md). maps: { nearH, wideH, nearL, wideL }. wind: wind.js. */
export class Veils {
  get all() { return this.veils + this.further * (W.RINGS.length - 1); }
  get flies() { return this.wind.blows > 0.32; }
  constructor(device, maps, wind, { blown = 60000, veils = 1200, further = 600 } = {}) {
    Object.assign(this, { maps, wind, blown, veils, further }); // may be made smaller at any time, never larger
    this.air = new Airborne(device, W.ROWS);
    this.grains = store(device, blown * 48);
    this.strips = store(device, this.all * 48);
    this.torn = picture(device, 512, 'rgba8unorm');
    this.round = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.P = { grains: new Program(device, 'wobble blown', W.grains), veils: new Program(device, 'wobble veils', W.veils), drawGrains: new Program(device, 'wobble blown drawn', W.drawGrains, over), drawVeils: new Program(device, 'wobble veils drawn', W.drawVeils, over) };
    const e = device.createCommandEncoder(), pass = e.beginComputePass();
    new Program(device, 'wobble torn', W.torn).use(pass, [this.torn]);
    pass.dispatchWorkgroups(64, 64); pass.end();
    device.queue.submit([e.finish()]);
  }
  step() {}
  seen(pass, o, view) {
    const { air, maps, P, wind } = this, { eye, back } = view, b = Array.isArray(back) ? back : [back.x, back.y, back.z], flat = Math.hypot(b[0], b[2]) || 1, ax = -b[0] / flat, az = -b[2] / flat;
    this.low = Math.max(0, eye.y - o.ground) < 40; // from high above there is nothing of it to see
    if (!this.low) return false;
    air.begin({ ...o, gust: wind.blows, snowing: wind.snowing }, view, SOFT);
    air.f[43] = this.blown;
    air.put(11, wrap(eye.x, 128), wrap(eye.z, 128), this.veils, this.further);
    let finer = [0, 0, 0, 0];
    W.RINGS.forEach((s, k) => {
      const size = W.SQUARE * s, row = HEAD + k * W.EACH, on = [3.6, 11, 20][k], mx = ax * on, mz = az * on, X = eye.x + mx - size / 2, Z = eye.z + mz - size / 2; // it lies ahead of the eye, where one looks
      air.put(row, wrap(X, size), wrap(Z, size), wrap(WIND[0] * wind.carried, size * STEPS), wrap(WIND[1] * wind.carried, size * STEPS)); air.put(row + 1, mx, mz, size, s);
      const x = (eye.x * WIND[0] + eye.z * WIND[1]) / s, y = (-eye.x * WIND[1] + eye.z * WIND[0]) / s, gone = (wind.carried * 1.5) / s;
      [[(x - gone) * 0.22, y * 0.3], [(x - gone * 0.9) * 0.55, y * 0.5 + 30], [(x - gone * 1.1) * 1.3, y * 0.9 + 9], [(x - gone) * 0.15, y * 2.1], [(x - gone * 1.15) * 0.42, y * 5.6 + 20]].forEach((v, i) => air.put(row + 2 + i, ...cells(...v)));
      air.put(row + 7, ...finer); finer = [mx, mz, size / 2, 0];
    });
    air.send();
    const from = [air.A, maps.nearH, maps.wideH, maps.nearL, maps.wideL, this.round, view.depth];
    P.grains.use(pass, [...from, this.grains]); pass.dispatchWorkgroups(Math.ceil(this.blown / 64));
    P.veils.use(pass, [...from.slice(0, 6), null, this.strips]); pass.dispatchWorkgroups(Math.ceil(this.all / 64));
  }
  paint(r, o, view) {
    if (!this.low) return;
    const { air, P } = this;
    P.drawVeils.use(r, [air.A, this.strips, view.depth, this.torn, this.round]); r.draw(4, this.all);
    P.drawGrains.use(r, [air.A, this.grains]); r.draw(4, this.blown);
  }
  get bytes() { return (this.blown + this.all) * 48 + 512 * 512 * 4; }
}
