import { hardwareFinish } from './finishes.js';
import { bringOwn } from '../bring.js';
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
  wood = [0.205, 0.135, 0.083], // it has stood out in the weather
  glass = [0.036, 0.064, 0.084];
/** What fell on a seat and stayed: as wide as the seat, blunt at its edges, eaten away here and there. */
function laid(w, h, d, x, y, z) {
  const g = new THREE.PlaneGeometry(2, 2, 18, 6).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getZ(i), body = Math.sqrt(Math.max(1 - Math.abs(u) ** 9, 0) * Math.max(1 - Math.abs(v) ** 5, 0));
    p.setXYZ(i, u * w * (1 + 0.03 * Math.sin(v * 5 + 1)), h * body * (1 + 0.22 * Math.sin(u * 4.3 + v * 1.7) + 0.13 * Math.sin(u * 11 + v * 4 + 2)), v * d * (0.93 + 0.07 * Math.sin(u * 7 + 0.6) + 0.05 * Math.sin(u * 17)));
  }
  g.computeVertexNormals();
  return paint(g.translate(x, y, z), snow);
}
export async function streetFurniture(resort, basic) {
  const bytes = await bringOwn('town/street.f32');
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
      vec3(1, 0.56, 0.23).mul(step(0.96, rgb.r)).mul(t.lamps).mul(4).add(rgb.mul(varying(t.lampOnLevel(positionWorld.xz))).mul(normalLocal.y.max(0))), // what lies on the ground looks up into the lamps like the ground itself
    ),
  );
  const start = resort.batches.length;
  const make = (g, r = 114, n = 220) => batch(resort, g, material, r, n);
  const bench = make(
    join([
      ...[-1, 0, 1].map(k => block(1.73, 0.055, 0.144, 0, 0.45, 0.158 * k, wood)),
      ...[-1, 1].flatMap(k => [
        block(0.08, 1.02, 0.08, k * 0.68, 0.35, -0.18, steel),
        block(0.08, 0.61, 0.08, k * 0.68, 0.13, 0.17, steel),
        block(1.73, 0.126, 0.061, 0, 0.76 + k * 0.08, -0.19, wood),
      ]),
      laid(0.84, 0.085, 0.2, 0, 0.476, 0.02),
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
  const types = [null, null, bench, sign, rack, door], heaps = []; // 1 and 7 are parked cars (src/people/carlook.js draws them)
  for (let i = 0; i < data.length; i += 9) {
    const [type, x, , z, c, s, w, h, d] = data.subarray(i, i + 9);
    // Snow the plough pushed aside, only where it leaves any (src/snow/ways.js: a third of the places in the file are footpaths and the middle of streets): every second heap the other way round. Beside a bare road its banks lie already.
    if (!type && t.heaps(x, z) && t.bareness(x, z) <= -5) heaps.push(x, z, ((Math.atan2(c, -s) + (i % 18 ? 3 : 2) * Math.PI) % (2 * Math.PI)) + 2 * Math.PI * (i % 7), d * 1.35 * (0.9 + 0.2 * Math.abs(Math.sin(i * 1.7))), h * 0.8);
    if (!types[type]) continue; // the steps to the doors are pressed into the snow itself (src/snow/street.js)
    const lie = resort.ground.sample(x, z),
      y = lie.y - Math.min(Math.hypot(lie.gx, lie.gz) * 0.9, 0.3); // always on the snow you see, sunk a little
    types[type](x, y, z, c, s, w, h, d);
  }
  for (const update of resort.batches.slice(start)) update({ x: resort.at.x, z: resort.at.y });
  return heaps; // in rows of five numbers, as in town/banks.bin
}
