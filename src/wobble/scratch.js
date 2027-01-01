import { sampler, uniform, wgslFn } from 'three/tsl';
import { NEAR } from './look.js';
// Edges leave a bright rough line on ice and no more (`scratched` in field.wgsl.js). The map round him marks such a line with far less than no loose snow (-1 to -4, `added` in field.wgsl.js), and there the ice is taken back: its colour, its shine and its smoothness go with it, and rough white snow is what is left.
/** 1 as soon as a scratch lies in the maps: until then the picture does not even look for one. */
export const scores = uniform(0);
const read = wgslFn(`fn wbUnscratched(p: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>, mids: vec4<f32>, rings: vec4<f32>, on: f32, nd: texture_2d<f32>, s: sampler) -> f32 {
  if (on < 0.5) { return 1.0; } let e = max(abs(p.x - mids.x), abs(p.y - mids.y)); if (e > ${NEAR.sure[1].toFixed(2)}) { return 1.0; }
  let much = textureSampleGrad(nd, s, p / ${NEAR.size}.0 + rings.xy, dx / ${NEAR.size}.0, dy / ${NEAR.size}.0).w; return 1.0 - smoothstep(1.0, 3.4, -much) * (1.0 - smoothstep(${(NEAR.sure[1] - 1.4).toFixed(2)}, ${NEAR.sure[1].toFixed(2)}, e)); }`);
/** How much of the ice at a place no edge has scratched, 0..1. look: src/wobble/look.js. near3: the place from the camera; dx, dy: one point of the picture across and down. */
export const unscratched = (look, { near3, dx, dy, by }) => read({ p: near3.xz, dx: dx.xz, dy: dy.xz, mids: look.mids, rings: look.rings, on: scores, nd: look.maps.nd, s: sampler(by) });
