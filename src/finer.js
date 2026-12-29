// The scene is painted in fewer dots than the screen has, and src/smooth.js puts the finished picture together from many of them. So whatever a thing shows must be drawn as finely as the
// finished picture shows it, not as finely as the single one: a map read for the coarse picture is a soft map, and no smoothing brings back what was never painted. Here every material thinks
// its dots are as small as those of the screen: maps read by themselves take a finer copy, and every "how far from dot to dot" (dFdx, dFdy, fwidth) is that much shorter. Nobody has to think of
// it. Code of the chip written by hand (wgslFn) is not reached: hand it a length made with dFdx. The ground does the same with `finer` of its own.
import { MathNode } from 'three/webgpu';

/** How far apart the dots of the screen are, counted in points of the scene. The scene's sharpness moves between 0.5 and 0.6 (SHARP in src/graphics.js): one number serves all. */
export const FINER = +(globalThis.location && new URLSearchParams(location.search).get('finer') || 0.56);
const BIAS = Math.log2(FINER).toFixed(3),
  STEPS = [MathNode.DFDX, MathNode.DFDY, MathNode.FWIDTH],
  /** A picture taken for shadows is no picture anybody sees. */
  seen = builder => builder.shaderStage === 'fragment' && !builder.camera?.isOrthographicCamera;

const whole = MathNode.prototype.generate;
MathNode.prototype.generate = function (builder, output) {
  const code = whole.call(this, builder, output);
  return STEPS.includes(this.method) && seen(builder) ? `( ${code} * ${FINER} )` : code;
};

/** Must stand before the first program is written. */
export function finer({ backend }) {
  const make = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (object, renderer) => {
    const builder = make(object, renderer),
      plain = builder._generateTextureSample.bind(builder), told = builder.getOutputType.bind(builder);
    builder.getOutputType = i => { const type = told(i); return type === 'vec2' ? 'vec4' : type; }; // the motion is kept in two numbers, but how far it covers what lies behind stands in the fourth
    builder._generateTextureSample = (map, name, at, layer, shift, stage = builder.shaderStage) =>
      stage === 'fragment' && !map.isDepthTexture && seen(builder) ? `textureSampleBias( ${[name, name + '_sampler', at, layer, BIAS, shift].filter(Boolean).join(', ')} )` : plain(map, name, at, layer, shift, stage);
    return builder;
  };
}
