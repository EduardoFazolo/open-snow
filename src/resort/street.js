import { hardwareFinish } from './finishes.js';
import { bring } from '../bring.js';
import * as THREE from 'three/webgpu';
import {
  smoothstep,
  cameraPosition,
  reflect,
  dot,
  vec2,
  texture,
  atan,
  max,
  length,
  mix,
  attribute,
  step,
  normalLocal,
  normalize,
  positionWorld,
  varying,
  vec3,
} from 'three/tsl';
import { block, paint, join, batch } from './details.js';

const snow = [0.86, 0.89, 0.94],
  steel = [0.073, 0.084, 0.095],
  wood = [0.25, 0.116, 0.048],
  glass = [0.036, 0.064, 0.084];
const mound = (w, h, d, x, y, z, color = snow) =>
  paint(new THREE.SphereGeometry(w, 9, 5).scale(1, h / w, d / w).translate(x, y, z), color);
// Snow pushed aside by the plough: lumpy, rounded, half sunk into the ground so no edge shows.
function heap() {
  const g = new THREE.SphereGeometry(1, 30, 16),
    p = g.attributes.position,
    wave = (x, y, z) =>
      Math.sin(x * 3.1 + z * 2.3) * 0.5 + Math.sin(x * 6.7 - y * 5.1 + 1.3) * 0.28 + Math.sin(z * 8.9 + y * 7.3 + x * 4.1) * 0.22;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      k = 1 + 0.13 * wave(x, y, z);
    p.setXYZ(i, x * k * 1.12, (y > 0 ? y * k : y * 0.6) - 0.16, z * k * 1.18);
  }
  g.computeVertexNormals();
  return paint(g, snow);
}
function car(body) {
  const parts = [
    block(4.17, 0.66, 1.77, 0, 0.65, 0, body),
    block(4.21, 0.15, 1.81, 0, 0.42, 0, steel),
    block(2.52, 0.53, 1.64, -0.28, 1.22, 0, glass),
    mound(1.61, 0.25, 1.04, -0.28, 1.48, 0),
    mound(0.71, 0.16, 1.05, 1.53, 0.98, 0),
    mound(0.41, 0.16, 1, -1.79, 0.97, 0),
    block(0.088, 0.58, 1.71, -0.31, 1.21, 0, steel),
  ];
  for (const k of [-1, 1]) {
    parts.push(
      block(0.035, 0.17, 0.44, 2.092, 0.81, 0.56 * k, [0.66, 0.69, 0.68]),
      block(0.04, 0.19, 0.41, -2.091, 0.8, 0.61 * k, [0.54, 0.025, 0.018]),
      block(0.12, 0.68, 1.67, 0, 0, 0, glass)
        .rotateZ(-k * 0.61)
        .translate(-0.28 + k * 1.43, 1.21, 0),
    );
    for (const j of [-1, 1]) {
      const wheel = (r, d, z, col) =>
        paint(new THREE.CylinderGeometry(r, r, d, 10).rotateX(Math.PI / 2).translate(j * 1.38, 0.29, k * z), col);
      parts.push(wheel(0.336, 0.24, 0.824, [0.017, 0.019, 0.021]), wheel(0.19, 0.04, 0.946, [0.31, 0.32, 0.33]));
    }
  }
  return join(parts);
}
export async function streetFurniture(resort, basic) {
  const bytes = await bring('/resort/street.f32', { optional: true });
  if (!bytes) return;
  const data = new Float32Array(bytes);
  const t = resort.t,
    rgb = attribute('finish', 'vec3');
  const material = basic(
    t,
    t.shade(
      rgb,
      normalize(varying(normalLocal)),
      positionWorld,
      vec3(1, 0.56, 0.23).mul(step(0.96, rgb.r)).mul(t.lamps).mul(4).add(rgb.mul(t.lampLight(positionWorld.xz)).mul(normalLocal.y.max(0))), // what lies on the ground looks up into the lamps like the ground itself
    ),
  );
  const start = resort.batches.length;
  const make = (g, r = 114, n = 220) => batch(resort, g, material, r, n);
  const bank = make(heap(), 140, 1900);
  const bench = make(
    join([
      ...[-1, 0, 1].map(k => block(1.73, 0.055, 0.144, 0, 0.45, 0.158 * k, wood)),
      ...[-1, 1].flatMap(k => [
        block(0.08, 1.02, 0.08, k * 0.68, 0.35, -0.18, steel),
        block(0.08, 0.61, 0.08, k * 0.68, 0.13, 0.17, steel),
        block(1.73, 0.126, 0.061, 0, 0.76 + k * 0.08, -0.19, wood),
      ]),
      mound(0.89, 0.092, 0.28, 0, 0.48, 0),
    ]),
  );
  const sign = make(
    join([
      block(0.084, 2.7, 0.084, 0, 1.07, 0, steel),
      block(1.04, 0.44, 0.06, 0, 2.16, 0, [0.018, 0.095, 0.22]),
      block(0.62, 0.064, 0.02, 0, 2.16, 0.038, snow),
      ...[-1, 1].map(k =>
        block(0.19, 0.062, 0.02, 0, 0, 0, snow)
          .rotateZ(k * 0.74)
          .translate(0.26, -k * 0.063 + 2.16, 0.039),
      ),
      block(1.08, 0.057, 0.11, 0, 2.4, 0, snow),
    ]),
  );
  const rack = make(
    join([
      block(2, 0.092, 0.1, 0, 0.97, 0, wood),
      ...[-1, 1].map(k => block(0.088, 1.3, 0.12, 0.89 * k, 0.41, 0, wood)),
      ...[-0.59, -0.46, -0.1, 0.03, 0.38, 0.51].map(x =>
        block(0.1, 1.86, 0.035, 0, 0, 0, x < 0 ? steel : [0.59, 0.092, 0.036])
          .rotateZ(x * 0.15)
          .translate(x, 0.8, 0.078),
      ),
    ]),
  );
  const finish = hardwareFinish(resort.maps, rgb);
  const view = normalize(positionWorld.sub(cameraPosition));
  const n = normalize(varying(normalLocal));
  const ray = reflect(view, n);
  const probe = texture(
    resort.probe,
    vec2(
      atan(ray.x, ray.z.negate())
        .div(2 * Math.PI)
        .add(0.5),
      ray.y.div(max(0.01, length(ray.xz))).add(0.42),
    ),
  ).level(0);
  const hill = t.ambient.add(t.sunColor.mul(max(0, dot(probe.rgb.mul(2).sub(1), t.sunDir)))).mul(probe.a);
  const reflectedSnow = mix(t.ambient.mul(vec3(0.57, 0.71, 0.83)), hill, smoothstep(-0.12, 0.16, ray.y));
  const reflection = mix(t.skyAt(ray), reflectedSnow, smoothstep(0.03, 0.25, probe.a))
    .mul(0.12)
    .mul(step(length(rgb.sub(vec3(...glass))), 0.005));
  const door = batch(
    resort,
    join([
      ...[-1, 1].flatMap(k => [
        block(0.122, 2.58, 0.37, k * 0.674, 1.01, 0.1, wood),
        block(0.082, 2.36, 0.094, k * 0.568, 1.026, 0.296, steel),
        block(0.025, 1.28, 0.025, k * 0.52, 1.46, 0.335, [0.25, 0.27, 0.28]),
        block(0.068, 0.035, 0.123, 0.42, 1.08 + k * 0.19, 0.388, steel),
      ]),
      block(1.26, 0.18, 0.37, 0, 2.21, 0.1, wood),
      block(1.08, 0.1, 0.094, 0, 2.08, 0.296, steel),
      block(1.09, 1.04, 0.105, 0, 0.32, 0.296, steel),
      block(1.07, 0.05, 0.055, 0, 0.84, 0.336, [0.25, 0.27, 0.28]),
      block(1.04, 1.23, 0.024, 0, 1.46, 0.322, glass),
      block(0.044, 1.24, 0.056, 0, 1.46, 0.363, wood),
      block(1.05, 0.04, 0.056, 0, 1.71, 0.364, wood),
      block(0.29, 0.13, 0.2, 0, 2.27, 0.39, [0.98, 0.81, 0.52]),
      block(0.042, 0.51, 0.042, 0.42, 1.08, 0.461, [0.47, 0.35, 0.17]),
      block(2, 0.17, 1.38, 0, 2.41, 0.64, wood),
      block(2.06, 0.13, 1.41, 0, 2.56, 0.65, snow),
      block(1.79, 0.23, 0.83, 0, -0.028, 0.59, [0.23, 0.216, 0.19]),
    ]),
    basic(
      t,
      t.shade(
        finish.color,
        finish.normal,
        positionWorld,
        vec3(1, 0.56, 0.23).mul(step(0.96, rgb.r)).mul(t.lamps).mul(4).add(reflection),
      ),
    ),
    134,
    220,
  );
  const path = make(
    join([...[-1, 1].map(k => mound(0.076, 0.048, 0.15, k * 0.126, -0.017, k * 0.195, [0.53, 0.58, 0.63]))]),
    65,
    740,
  );
  const types = [bank, make(car([0.09, 0.15, 0.2])), bench, sign, rack, door, path, make(car([0.34, 0.065, 0.048]))];
  for (let i = 0; i < data.length; i += 9) {
    const [type, x, , z, c, s, w, h, d] = data.subarray(i, i + 9),
      lie = resort.ground.sample(x, z),
      y = lie.y - Math.min(Math.hypot(lie.gx, lie.gz) * (type ? 0.9 : 0.5), 0.3); // always on the snow you see
    types[type](x, y, z, c, s, w, h, d);
  }
  for (const update of resort.batches.slice(start)) update({ x: resort.at.x, z: resort.at.y });
}
