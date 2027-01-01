// What he sees from the first moment in the headset until the mountain stands there: the last light over two ridges, and a few words. It goes the same way to the glass as
// every later picture, and asks almost nothing of the chip: whoever sees this and then nothing has a headset that shows, and a mountain that is too much for it.
import { CanvasTexture, LinearFilter, Matrix3, Matrix4, RenderPipeline, Vector2 } from 'three/webgpu';
import { Fn, abs, atan, dot, float, fract, mix, normalize, screenCoordinate, screenUV, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';

const WIDE = 0.86; // the sheet with the words, one metre away

export class Waiting {
  constructor(renderer) {
    const sheet = Object.assign(document.createElement('canvas'), { width: 1024, height: 256 }), words = (this.words = new CanvasTexture(sheet));
    words.generateMipmaps = false;
    words.minFilter = LinearFilter;
    this.sheet = sheet;
    const back = (this.back = uniform(new Matrix4())), turn = (this.turn = uniform(new Matrix3())), ahead = (this.ahead = uniform(new Vector2(0, -1))), share = (this.share = uniform(0));
    const node = Fn(() => {
      const seen = back.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), 1, 1)), d = normalize(turn.mul(seen.xyz)).toVar();
      const side = d.x.mul(ahead.y.negate()).add(d.z.mul(ahead.x)), far = d.x.mul(ahead.x).add(d.z.mul(ahead.y)).toVar(), way = atan(side, far).toVar(); // from where he looked first
      const warm = smoothstep(-0.2, 1, far).mul(share.mul(0.65).add(0.35)).toVar();
      const low = mix(vec3(0.50, 0.58, 0.70), vec3(0.97, 0.76, 0.58), warm).toVar(), c = mix(low, vec3(0.13, 0.23, 0.40), smoothstep(-0.02, 0.62, d.y)).toVar();
      const ridge = (at, high, a, b, e) => float(at).add(sin(way.mul(a).add(1.3)).mul(high)).add(abs(sin(way.mul(b).add(0.4))).mul(high * 0.7)).add(abs(sin(way.mul(e))).mul(high * 0.22));
      c.assign(mix(c, mix(low, vec3(0.38, 0.47, 0.62), 0.55), smoothstep(0.0015, -0.0015, d.y.sub(ridge(0.005, 0.04, 2, 5, 17)))));
      c.assign(mix(c, mix(low, vec3(0.30, 0.40, 0.56), 0.8), smoothstep(0.0015, -0.0015, d.y.sub(ridge(-0.085, 0.035, 3, 4, 13)))));
      c.assign(mix(c, vec3(0.60, 0.69, 0.81), smoothstep(-0.16, -0.5, d.y)));
      const at = vec2(side, d.y).div(far.max(0.05)).div(vec2(WIDE, WIDE / 4)).add(vec2(0.5, 0.42)), ink = texture(words, at).r;
      c.assign(mix(c, vec3(1, 0.99, 0.965), far.greaterThan(0.1).and(abs(at.sub(0.5)).lessThan(0.5).all()).select(ink, 0)));
      return vec4(c.add(fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).div(255)), 1); // no bands in the sky
    })();
    this.pipeline = new RenderPipeline(renderer, node);
    this.pipeline.outputColorTransform = false;
    this.say('Getting the mountain ready');
  }
  say(line) {
    const c = this.sheet.getContext('2d');
    c.fillStyle = '#000';
    c.fillRect(0, 0, 1024, 256);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 84px "Avenir Next", Avenir, system-ui, sans-serif';
    c.fillText('Snow Trip Simulator', 512, 88, 1000);
    c.font = '500 46px "Avenir Next", Avenir, system-ui, sans-serif';
    c.fillText(line, 512, 184, 1000);
    this.words.needsUpdate = true;
  }
  /** One eye. look: the head's turn, at is where the words stay. */
  paint(eye) {
    this.back.value.copy(eye.projectionMatrixInverse);
    this.turn.value.setFromMatrix4(eye.matrixWorld);
    this.pipeline.render();
  }
  dispose() {
    this.pipeline.dispose();
    this.words.dispose();
  }
}
