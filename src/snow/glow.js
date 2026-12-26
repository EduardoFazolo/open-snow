import { wgslFn } from 'three/tsl';
// Free riding only (the films keep the snow that was measured in them).
// Snow glows: light that enters the sunny side of a crumb or a groove comes out again on the shaded side a few centimetres on. So a shaded side is never as
// dark as its angle to the sun alone would make it, while a side that faces the sun keeps all its light.
export const glow =
  wgslFn(`fn snowGlow(n:vec3f, slope:vec3f, sun:vec3f, bare:f32)->vec3f{
  let less=max(dot(slope,sun)-dot(n,sun),0.0);
  return normalize(mix(n,slope,(1.0-bare)*mix(0.30,0.16,smoothstep(0.10,0.45,dot(slope,sun)))*smoothstep(0.02,0.40,less)));
}`);
