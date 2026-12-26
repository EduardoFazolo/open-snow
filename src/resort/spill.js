import * as THREE from 'three/webgpu';
import { bring } from '../bring.js';
import { texture, vec2, vec3 } from 'three/tsl';

const W = 1024, H = 2048; // a value every 1.5 m
/** The light out of the windows on the ground of the village (tools/resort/spill.mjs): the warm one of rooms and restaurants, and the white one of the shops. Call once while making the ground's material. The border is black, so clamping
    outside the town is safe. */
export function villageSpill() {
  const map = new THREE.DataTexture(new Uint8Array(W * H * 2), W, H, THREE.RGFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  bring('/resort/spill.rg8', { optional: true })
    .then(bytes => {
      if (bytes?.byteLength !== map.image.data.length) throw new Error('Invalid village spill map');
      map.image.data.set(new Uint8Array(bytes));
      map.needsUpdate = true;
    })
    .catch(e => console.warn('Village lighting unavailable', e));
  return (xz, lamps) => {
    const light = texture(map, xz.add(vec2(6656, 2048)).div(vec2(W, H).mul(1.5))).level(0);
    return light.r.mul(vec3(1.05, 0.51, 0.205)).add(light.g.mul(vec3(0.42, 0.42, 0.47))).mul(lamps);
  };
}
