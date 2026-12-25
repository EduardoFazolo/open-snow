import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  cameraPosition,
  positionGeometry,
  instanceIndex,
  textureLoad,
  uint,
  uvec2,
  varying,
  wgslFn,
  mrt,
  vec3,
  vec4,
  normalize,
  dot,
  max,
  smoothstep,
  length,
  mix,
} from 'three/tsl';
import { across } from './snow-close.js';

// Roll, break and bury one of four profiles. The variation belongs to the
// patch's world cell, never its current instance index in the moving window.
const shape = wgslFn(`fn pellet(v:vec3f, seed:f32)->vec3f {
  let a=seed*67.7;
  let r=mat2x2f(cos(a),sin(a),-sin(a),cos(a));
  var u=v;
  if(seed<0.25){
    u.y=min(0.6,u.y+0.15*u.z); u.z*=0.78;
  }else if(seed<0.5){
    u.x=clamp(u.x,-0.69,0.84);
    u.y=min(u.y,0.71-u.x*0.31); u.z*=1.16;
  }else if(seed<0.75){
    u.y*=0.67; u.z*=0.68; u.x*=1.31;
  }else{
    u.x*=0.88; u.z=min(u.z,0.64+0.31*u.y); u.y=min(u.y,0.62+0.41*u.x);
  }
  let d=r*u.xz;
  return vec3f(d.x,u.y,d.y)*(1.0+0.34*sin(dot(u,vec3f(4,6,1))+a)*cos(7.0*u.z+a));
}`);

export function pellets(day) {
  const t = day.terrain;
  const data = Object.assign(new THREE.StorageTexture(across, across), {
    type: THREE.HalfFloatType,
    generateMipmaps: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  // Leave the outer two rows around each edge to the contact filter.
  const width = uint(across - 4);
  const piece = textureLoad(data, uvec2(instanceIndex.mod(width), instanceIndex.div(width)).add(uint(2))).toVar();
  const p = piece.xy.add(day.detail.xy),
    anchor = day.anchor(p).toVar();
  const weight = day.detail.z
    .mul(smoothstep(0.26, 0.95, anchor.y))
    .mul(day.amount.w.oneMinus())
    .mul(smoothstep(0.78, 1.5, length(piece.xy)).oneMinus());
  const offset = shape({ v: positionGeometry, seed: piece.w }).toVar();
  const center = vec3(p.x, anchor.x, p.y);
  const wp = center
    .add(
      offset
        .mul(smoothstep(0.0, 0.36, weight))
        .add(vec3(0, weight.mul(1.25).sub(1.8).add(piece.w.mul(0.26)), 0))
        .mul(piece.z),
    )
    .toVar();
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(wp, 1)));
  const at = varying(wp),
    v = varying(offset),
    L = t.sunDir;
  // Interpolate local coordinates to retain millimetres even kilometres from the origin.
  const local = varying(offset.mul(piece.z));
  const ice = t.slopeAt(local.mul(770)).toVar();
  const grain = t.noiseAt(local.mul(1110)).sub(0.5);
  const n = normalize(v.add(ice.mul(0.16)).add(vec3(grain, 0, grain.mul(-0.72))));
  const direct = t
    .sunlit(at.xz)
    .mul(t.castPlain(at))
    .mul(t.riderShade(at).mul(0.92).oneMinus())
    .mul(t.cloudShade(at, length(at.sub(cameraPosition))));
  // Light diffuses through the free edges. The underside is in contact
  // with the bed, so it receives less sky and almost no transmitted light.
  const top = smoothstep(-0.28, 0.6, v.y);
  const facing = max(dot(n, L).add(0.19), 0);
  const light = t
    .skyLight(n)
    .mul(mix(0.97, 1.24, top))
    .add(t.sunColor.mul(direct).mul(facing.mul(0.69).add(top.mul(0.104))));
  m.colorNode = light.mul(vec3(0.96, 0.979, 0.998)).mul(grain.mul(0.5).add(1.02));
  m.mrtNode = mrt({ velocity: t.velocity(at) });
  const base = new THREE.IcosahedronGeometry(1, 1);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const g = new THREE.InstancedBufferGeometry();
  const indexed = mergeVertices(base);
  g.setAttribute('position', indexed.attributes.position);
  g.setIndex(indexed.index);
  g.instanceCount = (across - 4) ** 2;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.userData.noCast = true;
  return { data, mesh };
}

// One texel is 0.5 mm. Round crystals and chipped faces share a mipped
// normal map. Keep a per-grain sparkle mask so subpixel glints average away.
export function crystals() {
  const size = 512;
  const h = new Float32Array(size * size);
  const bytes = new Uint8ClampedArray(h.length * 4);
  let seed = 61233;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const at = (x, y) => (x & (size - 1)) + (y & (size - 1)) * size;
  for (let i = 0; i < 44000; i++) {
    const x = rand() * size,
      y = rand() * size,
      r = 0.72 + 2.5 * rand() ** 2,
      flat = 0.56 + rand() * 0.44;
    const spec = rand() ** 6,
      rise = 0.36 + rand() * 0.53;
    for (let v = Math.ceil(y - r); v <= y + r; v++)
      for (let u = Math.ceil(x - r); u <= x + r; u++) {
        const q = ((u - x) ** 2 + (v - y) ** 2) / (r * r);
        if (q > 1) continue;
        const z = rise * Math.min(1 - q, flat),
          k = at(u, v);
        if (z > h[k]) {
          h[k] = z;
          bytes[4 * k + 3] = 255 * spec * (1 - q);
        }
      }
  }
  for (let i = 0; i < h.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    bytes[i * 4] = 128 + 165 * (h[at(x + 1, y)] - h[at(x - 1, y)]);
    bytes[i * 4 + 1] = 128 + 165 * (h[at(x, y + 1)] - h[at(x, y - 1)]);
    bytes[i * 4 + 2] = h[i] * 255;
  }
  return Object.assign(new THREE.DataTexture(new Uint8Array(bytes.buffer), size, size), {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: true,
    needsUpdate: true,
  });
}
