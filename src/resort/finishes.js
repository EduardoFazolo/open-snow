import * as THREE from 'three/webgpu';
import { bringPicture } from '../bring.js';
import { letGo, maps, smaller } from '../graphics.js';
import { texture, vec2, vec3, step, mix, normalize, varying, normalLocal, positionWorld } from 'three/tsl';

// Unpacked beside the game, not at the moment of the upload; asked for at once, so that they are there for the first picture.
const pictures = ['siding', 'render', 'cement', 'masonry', 'steel'].map(name => {
  const map = letGo(new THREE.Texture());
  bringPicture(`/resort/${name}.webp`, at => new THREE.ImageBitmapLoader().loadAsync(at)).then(image => smaller(image, maps === 2 ? 1 : 0.5)).then(image => Object.assign(map, { image, needsUpdate: true }));
  return [name, map];
});

export function finishes() {
  return Object.fromEntries(
    pictures.map(([name, map]) => {
      Object.assign(map, {
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        flipY: false,
        anisotropy: 8,
        colorSpace: THREE.NoColorSpace,
      });
      return [name, texture(map)];
    }),
  );
}

// Project in metres after instancing, so scaling a balcony doesn't stretch the grain.
export function hardwareFinish(maps, rgb, n = normalize(varying(normalLocal)), upright) {
  const p = positionWorld;
  let uv = vec2(p.x.mul(n.z).sub(p.z.mul(n.x)).add(p.x.mul(n.y.abs())), p.y.negate().add(p.z.mul(n.y.abs())));
  if (upright) uv = mix(uv, uv.yx, upright); // 1: the grain runs up and down
  const wood = step(rgb.b.mul(1.5), rgb.r);
  const concrete = step(0.38, rgb.r);
  const data = mix(
    mix(maps.steel.sample(uv.div(2.5)), maps.siding.sample(uv.div(1.57)), wood),
    maps.cement.sample(uv.div(1.805)),
    concrete,
  );
  const strength = step(rgb.r, 0.69);
  const slope = (upright ? mix(data.xy, data.yx, upright) : data.xy).sub(0.502).mul(strength).mul(0.58);
  return {
    color: rgb.mul(mix(1, data.b.mul(2), strength)),
    normal: normalize(n.add(vec3(n.z.mul(slope.x), slope.y, n.x.negate().mul(slope.x)))),
  };
}
