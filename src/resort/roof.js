import { normalize, vec3, wgslFn } from 'three/tsl';
import * as THREE from 'three/webgpu';

// A thin wind slab tapers into the coping. Keep the outside boundary
// straight and vary the deposition on the roof side of the gutter.
export function cornice(style) {
  const p = [],
    index = [];
  const rows = 15,
    cols = 6;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows,
      a = u * 2 * Math.PI,
      phase = style * 1.87;
    const blend = Math.sin(a * 0.5) ** 2;
    const load =
      0.29 +
      blend * (0.21 * Math.sin(a + phase) + 0.11 * Math.sin(2 * a + phase) + (style === 1 ? -0.54 : style === 2 ? 0.36 : 0));
    const k = Math.max(0, load);
    const profile = [
      [-1.48, -0.01],
      [-0.85, 0.034 * k],
      [-0.42, 0.105 * k],
      [-0.12, 0.142 * k],
      [0.055, 0.096 * k],
      [0.093, -0.018],
    ];
    for (let j = 0; j < cols; j++) {
      const [d, h] = profile[j],
        b = p.length / 3;
      p.push(u - 0.5, h + Math.min(0, load) * 0.15, d);
      if (i && j) index.push(b - cols - 1, b, b - 1, b - cols - 1, b - cols, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  for (let j = 0; j < cols; j++) {
    const end = rows * cols + j;
    n.setXYZ(j, 0, n.getY(j), n.getZ(j));
    n.setXYZ(end, 0, n.getY(j), n.getZ(j));
  }
  return geo;
}

// Use the same world-space snow field on the building and the last
// metre of the eave, including the tangent where the two surfaces meet.
export function driftNormal(t, p, n) {
  const height = q =>
    t
      .noiseAt(q.mul(0.54))
      .mul(0.86)
      .add(t.noiseAt(q.mul(vec3(1.9, 1.2, 1.17))).mul(0.22))
      .add(t.noiseAt(q.mul(6.7)).mul(0.044));
  const h = height(p);
  return normalize(n.add(vec3(height(p.add(vec3(0.15, 0, 0))).sub(h), 0, height(p.add(vec3(0, 0, 0.15))).sub(h)).mul(-0.86)));
}

// A partly filled service path between the hatch and vents, expressed in
// the local basis of the longest wall. Alternate heel contact on each stride.
export const trail = wgslFn(`fn trail(uv: vec2<f32>, span: f32) -> vec3<f32> {
  if (span<14.0 || uv.x<1.0 || uv.x>span*0.66 || uv.y<0.5 || uv.y>6.0) {return vec3<f32>(0.0);}
  let a=uv.x*1.79;
  let i=floor(a);
  let side=fract(i*0.5)*4.0-1.0;
  let d=uv.y-2.35-sin(i*0.27)*0.52-side*0.124-sin(i*55.2)*0.047;
  let p=vec2<f32>((fract(a)-0.5)*0.56+sin(i*87.0)*0.04, d);
  let q=p/vec2<f32>(0.18,0.091);
  let r=dot(q,q);
  let mask=exp(-r)*(0.69+0.27*sin(4.6*i));
  return vec3<f32>(q*mask*vec2<f32>(0.48,0.83),mask*0.33);
}`);
