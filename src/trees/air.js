import * as THREE from 'three/webgpu';
import { texture3D, cameraPosition, vec3, vec4, float, mix, exp, length, dot } from 'three/tsl';
import { uniform } from '../shared.js';
import { noiseTexture } from '../noise.js';
/** The light and weather a forest stands in, in its simplest form: one sun, an even sky, thin haze, no shadows. A game hands over its own object with the
    same names instead. Positions are in metres, y up. wp: place in the world, p: vec2(x, z), n: a direction of length 1. */
export function plainAir({ sun = [0.55, 0.5, 0.45], sunColor = [3.4, 3.0, 2.5], sky = [0.42, 0.56, 0.82], haze = 6000, snow = 0.62 } = {}) {
  const noise = texture3D(noiseTexture()),
    sunDir = uniform(new THREE.Vector3(...sun).normalize()),
    sunLight = uniform(new THREE.Vector3(...sunColor)),
    skyColor = uniform(new THREE.Vector3(...sky)),
    viewProj = uniform(new THREE.Matrix4()),
    prevViewProj = uniform(new THREE.Matrix4());
  return {
    time: uniform(0), // seconds: moves the wind, times the falling snow
    tick: uniform(0), // number of the picture: changes the grain, so smoothing over time can average it. Leave it at 0 without such smoothing
    sunDir, // towards the sun
    sunColor: sunLight,
    skyLight: n => skyColor.mul(n.y.mul(0.35).add(0.65)), // light from the whole sky on a surface that faces n
    sunlit: () => float(1), // p: 1 where the sun is not behind a mountain
    castFor: () => float(1), // (from, wp, eye): 1 where no tree or house stands between `from` and the sun
    castOne: () => float(1), // the same, for things with very many corners: it may leave out work that has no say
    castDepth: wp => dot(wp, sunDir).add(5000), // what the shadow picture stores. Never below 0
    haze: (color, wp, eye = cameraPosition) => mix(skyColor, color, exp(length(wp.sub(eye)).div(-haze))), // what the eye sees of a colour through the air
    hazeOf: (wp, eye) => { const pass = exp(length(wp.sub(eye)).div(-haze)).toVar(); return { pass: vec3(pass), add: skyColor.mul(pass.oneMinus()) }; }, // the same as two numbers: what the air lets through, what it adds
    lampAt: () => float(0), // p: light of street lamps
    noiseAt: p => noise.sample(p.div(24)).level(0).r, // soft 3D noise, 0 to 1, one hill per metre
    slopeAt: p => noise.sample(p.div(24)).level(0).yzw.sub(0.5).mul(4.05), // which way it rises
    viewProj, // this picture's camera and the last one's, for the movement every dot writes
    prevViewProj,
    velocity: wp => {
      const a = viewProj.mul(vec4(wp, 1)), b = prevViewProj.mul(vec4(wp, 1));
      return vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1);
    },
    weather: { trees: uniform(snow), line: uniform(0) }, // snow on the trees, 0 to 1, and the height above which it lies (0: everywhere)
    // Left out here. lowTex and area: the lowest ground of every 8 m, so trees behind a mountain are not drawn. wells and wellAt: the snow round the feet of the trees, looseAt(x, z): how deep it lies there loose, in metres.
    look(camera) {
      prevViewProj.value.copy(viewProj.value);
      viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    },
  };
}
