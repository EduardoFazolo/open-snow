import { DataTexture, DataUtils, HalfFloatType, LinearFilter, NodeMaterial, NodeUpdateType, QuadMesh, RedFormat, RenderTarget, RendererUtils, Node, Vector2 } from 'three/webgpu';
import { Fn, clamp, dot, exp, float, log2, max, min, mix, passTexture, pow, select, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
// The camera of ?light=new: how light turns into a picture. Every action camera does it like this. Large light and shade are told apart from small relief (a guided
// filter over the logarithm of the light: the large part follows a strong edge, so nothing gets a halo). What is large and brighter than snow in ordinary sun is held
// back below white, small relief keeps its whole strength. The game's older curve (AgX) shows a small shadow on bright snow half as strongly: that read as clay.
// It has no memory of earlier pictures, so nothing lags behind the eye or pumps; each large value comes from every point of the picture under it, so nothing flickers.
const SHARE = 1 / 16, // the large light needs no more points than this
  LUM = vec3(0.26, 0.6, 0.14),
  state = {},
  quad = new QuadMesh(),
  full = new Vector2();
class LargeLight extends Node {
  static get type() {
    return 'LargeLight';
  }
  constructor(picture, look) {
    super('vec4');
    this.flying = look.flying;
    this.picture = picture;
    this.look = look;
    const target = () => new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
    this.first = target();
    this.second = target();
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.from = [texture(this.first.texture)];
    this.answer = passTexture(this, this.second.texture);
  }
  /** How large light is told from the light at a point, both in stops from sunlit snow: large = x * own + y. */
  sample(p) {
    return this.answer.sample(p);
  }
  updateBefore({ renderer }) {
    const kept = RendererUtils.resetRendererState(renderer, state.now);
    state.now = kept;
    renderer.getDrawingBufferSize(full);
    const w = Math.max(1, Math.round(full.x * SHARE * this.look.share)),
      h = Math.max(1, Math.round(full.y * SHARE * this.look.share));
    for (const t of [this.first, this.second]) t.setSize(w, h);
    for (const [i, m] of this.steps.entries()) {
      quad.material = m;
      quad.name = m.name;
      renderer.setRenderTarget(i % 2 ? this.second : this.first);
      quad.render(renderer);
    }
    RendererUtils.restoreRendererState(renderer, kept);
  }
  setup() {
    const { picture, look } = this,
      make = (name, node) => Object.assign(new NodeMaterial(), { name: 'LargeLight ' + name, fragmentNode: node() });
    this.steps ??= [
      make('gather', Fn(() => {
        // thirty-six smooth readings cover every point underneath; each counts by its logarithm, so one spark weighs little
        const sum = vec2(0).toVar(), step = vec2(this.small).reciprocal();
        for (let i = 0; i < 36; i++) {
          const at = uv().add(step.mul(vec2(((i % 6) - 2.5) / 6, (Math.floor(i / 6) - 2.5) / 6))), air = this.flying?.sample(at),
            c = air ? picture.sample(at).rgb.mul(air.a.oneMinus()).add(air.rgb) : picture.sample(at).rgb,
            l = clamp(log2(max(dot(c, LUM), 1e-5).mul(look.exposure).div(look.key)), -7, 5);
          sum.addAssign(vec2(l, l.mul(l)).div(36));
        }
        return vec4(sum, 0, 1);
      })),
      // Across and down in one go: a step more costs far more here than these few readings of a tiny picture.
      make('wide', Fn(() => {
        const step = vec2(this.small).reciprocal(), sum = vec2(0).toVar(), D = [0, ...O.slice(1), ...O.slice(1).map(o => -o)], G = [...W, ...W.slice(1)];
        let all = 0;
        for (const [i, x] of D.entries()) for (const [j, y] of D.entries()) if (G[i] * G[j] > 0.001) sum.addAssign(this.from[0].sample(uv().add(step.mul(vec2(x, y)))).rg.mul(G[i] * G[j])), (all += G[i] * G[j]);
        sum.divAssign(all);
        const v = max(sum.y.sub(sum.x.mul(sum.x)), 0), a = v.div(v.add(look.edge));
        return vec4(a, sum.x.mul(a.oneMinus()), 0, 1);
      })),
    ];
    return this.answer;
  }
  get small() {
    return (this.wh ??= uniform(new Vector2(1, 1)).onRenderUpdate(() => new Vector2(this.first.width, this.first.height)));
  }
  dispose() {
    this.first.dispose();
    this.second.dispose();
  }
}
// A bell of 1.6 points, two points in each smooth reading.
const W = [], O = [];
{
  const g = Array.from({ length: 8 }, (_, i) => Math.exp(-0.5 * (i / 1.6) ** 2)), all = g[0] + 2 * g.slice(1, 7).reduce((a, b) => a + b);
  W.push(g[0] / all), O.push(0);
  for (let i = 1; i < 7; i += 2) W.push((g[i] + g[i + 1]) / all), O.push((i * g[i] + (i + 1) * g[i + 1]) / (g[i] + g[i + 1]));
}
// The two bent lines of this camera, worked out once: at every point of the picture they cost more than all the rest. First row: large light, in stops from sunlit snow, to stops on
// the screen. Second: stops on the screen to light of the screen, with a soft foot and a soft end below white.
const OUT = 0.565, // where sunlit snow lands, 1 is white
  HIGH = 0.42, // how many stops something large may rise above it at most
  EVEN = 0.62, // slopes a little turned away from the sun: the share of their stops that is left
  TOE = 0.012, FROM = -9, TO = 6, N = 512;
export const bent = b => {
  const over = at => -0.15 * Math.log1p(Math.exp(Math.min(60, (b + at) / -0.15))); // 0 above -at, below it one stop a stop, without a corner
  return b > 0 ? HIGH * (1 - Math.exp(-b / HIGH)) + Math.max(b - 1.3, 0) * 0.35 : b * EVEN + over(0.5) * (0.95 - EVEN) - over(1.4) * 0.25 + over(2.6) * 0.3; // snow in shade as deep as in the film; darker things, cloth and rock against the sun, keep their colour
};
export const shown = e => {
  let y = OUT * 2 ** e;
  y = ((y * y) / (y + TOE)) * (TOE * 1.6 + 1);
  return y > 0.55 ? 0.55 + 0.42 * (1 - Math.exp((0.55 - y) / 0.42)) : y;
};
const lines = new DataTexture(new Uint16Array(N * 2), N, 2, RedFormat, HalfFloatType);
for (let i = 0; i < N; i++) for (const [row, f] of [bent, shown].entries()) lines.image.data[row * N + i] = DataUtils.toHalfFloat(f(FROM + ((TO - FROM) * i) / (N - 1)));
Object.assign(lines, { minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
const curve = (x, row) => texture(lines, vec2(x.sub(FROM).div(TO - FROM).mul((N - 1) / N).add(0.5 / N), row)).level(0).r;
export class Camera {
  exposure = uniform(1);
  on = uniform(1); // 0: the older curve (films, night). Between the two at dusk
  key = uniform(1); // light of snow in ordinary sun, after exposure
  deep = uniform(1); // less in thick air, whose light is flat
  detail = uniform(1.05); // strength of small relief on snow; everything dark or coloured keeps 1
  colour = uniform(0.94);
  bias = uniform(0.55); // stops
  edge = uniform(0.3);
  share = 1;
  constructor(picture, flying) {
    this.flying = flying; // thrown snow, which lies over the finished picture
    this.large = new LargeLight(picture, this);
  }
  /** Set by the sky: snow lying level in the sun has the light `key`; when the sun is low its light is taken as if it stood somewhat higher, or slopes that face it burn out. */
  meter({ sky, gain, film }) {
    const l = c => 0.26 * c.r + 0.6 * c.g + 0.14 * c.b, up = Math.max(sky.key.y, 0.24 + 0.4 * Math.max(sky.key.y, 0)),
      open = 0.93 * (l(sky.snowSun) * up + l(sky.ambient) * 0.75);
    this.exposure.value = (gain * 2 ** (this.bias.value - 0.1 * (1 - sky.pure))) / Math.max(open, 1e-5);
    this.colour.value = 0.94 - 0.24 * (1 - sky.pure); // thick air: white and flat
    this.deep.value = 1 - 0.3 * (1 - sky.pure);
    this.detail.value = 1.05 - 0.13 * (1 - sky.pure); // stronger in thick air it flickered in a fast glide
    const t = Math.min(1, Math.max(0, (sky.elevation + 2.5) / 3.5));
    this.on.value = film ? 0 : t * t * (3 - 2 * t);
  }
  /** seen: the light at a point as the picture has it, all: the same with glare, balance and dark corners. Gives numbers for the screen. */
  draw(p, seen, all) {
    const lum = max(dot(all, LUM), 1e-5).toVar(), L = log2(lum.mul(this.exposure).div(this.key)).toVar(), L0 = log2(max(dot(seen, LUM), 1e-5).mul(this.exposure).div(this.key)),
      ab = this.large.sample(p).toVar(), large = ab.x.mul(L0.clamp(-7, 5)).add(ab.y).add(L.sub(L0)).toVar(), base = large.mul(select(large.lessThan(0), this.deep, 1)).toVar(),
      c = all.div(lum).toVar(), most = max(c.r, max(c.g, c.b)), least = c.r.min(c.g).min(c.b), full = most.sub(least).div(max(most, 1e-4)).toVar(), grey = smoothstep(0.62, 0.4, full), cloth = smoothstep(0.55, 0.8, full).mul(smoothstep(-0.1, 0.1, c.r.sub(c.b))).toVar(),
      own = mix(1, this.detail, grey.mul(smoothstep(-4, -2.2, base))),
      d = L.sub(large).mul(own).toVar(), // small shadows end softly: light goes round in every dent of real snow
      e = curve(base, 0.25).add(select(d.lessThan(0), exp(d.div(2.4)).oneMinus().mul(-2.4), d)),
      y = curve(e, 0.75).toVar();
    const room = float(0.98).div(most);
    y.assign(mix(y, exp(y.mul(-0.8).div(room)).oneMinus().mul(room), cloth)); // orange cloth in the sun is as bright as orange can be and stays orange; the sky and snow keep the paler colours of a bright picture
    const blue = c.b.sub(c.r).toVar(), tint = this.colour.mul(smoothstep(0.05, 0.25, blue).mul(smoothstep(1.6, 1.1, blue)).mul(0.1).sub(smoothstep(0.7, 1.4, blue).mul(0.12)).add(1)), // shade on snow is a clear blue, the sky no poster
      o = max(c.sub(1).mul(smoothstep(0.42, 0.92, y).mul(cloth.mul(0.9).oneMinus()).mul(-0.72).add(1).mul(tint).mul(smoothstep(1.4, 3.6, L).oneMinus())).add(1), 0).mul(y).toVar();
    const cold = max(o.b.sub(o.r), 0).toVar();
    o.assign(vec3(o.r, max(o.g, o.g.add(cold.mul(0.17)).sub(o.g.sub(o.r).mul(0.22).mul(smoothstep(0, 0.02, cold)))), o.b)); // the hue AgX gives a sky, measured in ten places: blue pressed together turns violet without it
    o.g.addAssign(o.g.mul(0.014).add(min(cold, 0.12).mul(0.09)).mul(smoothstep(0.6, 0.35, cold.div(max(o.b, 1e-4))))); // snow in the sun of the reference films is a hair green, never lilac; deep shade is plain blue (measured on four pictures)
    o.addAssign(max(o.sub(0.97), 0).dot(vec3(1)).mul(0.3)); // what one colour cannot hold runs over into the others
    o.assign(o.clamp(0, 1));
    return mix(o.mul(12.92), pow(o, vec3(1 / 2.4)).mul(1.055).sub(0.055), smoothstep(0.003, 0.0033, o));
  }
}
