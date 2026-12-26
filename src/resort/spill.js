import * as THREE from 'three/webgpu';
import { bring } from '../bring.js';
import { texture, vec2, vec3 } from 'three/tsl';

// Call once while constructing the terrain material. The border texels
// remain black, so clamping outside the town is safe.
export function villageSpill() {
  const map = new THREE.DataTexture(new Uint8Array(1536 * 3072), 1536, 3072, THREE.RedFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  bring('/resort/spill.r8', { optional: true })
    .then(bytes => {
      if (bytes?.byteLength !== map.image.data.length) throw new Error('Invalid village spill map');
      map.image.data.set(new Uint8Array(bytes));
      map.needsUpdate = true;
    })
    .catch(e => console.warn('Village lighting unavailable', e));
  return (xz, lamps) =>
    texture(map, xz.add(vec2(6656, 2048)).div(vec2(1536, 3072)))
      .level(0)
      .r.mul(lamps)
      .mul(vec3(1.05, 0.51, 0.205));
}
