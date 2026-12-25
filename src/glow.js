import { Fn, vec2, vec4, uv, luminance, smoothstep, safeHalfFloat } from 'three/tsl';
import BloomNode from 'three/addons/tsl/display/BloomNode.js';
// The glow round the sun and round lamps at night. three.js starts it at half the picture and blurs five sizes. Nearly all of that work goes into the finest
// one, which counts least (0.32 of 2.8). This starts at a quarter, with the four wider ones just as they were, and the finest one's light given to the next.
const COUNT = [0.32, 0.44, 0.56, 0.68, 0.8]; // what each size counts for at a radius of 0.85
class Glow extends BloomNode {
  static get type() {
    return 'Glow';
  }
  constructor(picture, strength, threshold) {
    super(picture, strength, 0.85, threshold);
    this._nMips = 4;
    const [a, b, c, d, e] = COUNT;
    [(a + b) / a, c / b, d / c, e / d, 0].forEach((k, i) => this.bloomTintColors[i].setScalar(k));
    // One point stands for 4 by 4 of the picture: look at all of them, or a small lamp would flicker as it slips between.
    this.highPassFn = Fn(({ input, threshold: from, smoothWidth }) => {
      const e = vec2(1).div(vec2(input.size())), sum = vec4(0).toVar();
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const t = safeHalfFloat(input.sample(uv().add(e.mul(vec2(x, y))))).toVar();
        sum.addAssign(vec4(t.rgb.mul(smoothstep(from, from.add(smoothWidth), luminance(t.rgb))), 1).mul(0.25));
      }
      return sum;
    });
  }
  setResolutionScale(k) {
    return super.setResolutionScale(k / 2);
  }
  _getSeparableBlurMaterial(context, wide) {
    return super._getSeparableBlurMaterial(context, wide + 4); // each size as wide on the screen as the one it replaces
  }
}
export const glow = (picture, strength, threshold) => new Glow(picture, strength, threshold);
