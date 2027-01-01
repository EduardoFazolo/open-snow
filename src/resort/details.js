import { belt, mountain } from '../mountain.js';
import { UPRIGHT, built, formed } from './stuff.js';
import { cornice, driftNormal } from './roof.js';
import { HALL, STONE, TIMBER, spacing, widths, sills, heads, occupied, trade, wingOffset } from './architecture.js';
import { walls } from './homes.js';
import { inHall } from './halls.js';
import { BAYS, shop as shopAt } from './shops.js';
import * as THREE from 'three/webgpu';
import { attribute, mix, positionGeometry, normalLocal, normalize, positionWorld, varying, vec3, step } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Unseen } from './unseen.js';

export function paint(g, rgb) {
  const a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set(rgb, i);
  g.setAttribute('finish', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
/** what: how its wood is laid, where its size does not say it (UPRIGHT and the others in stuff.js). */
export function block(w, h, d, x, y, z, rgb, what) {
  return formed(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), rgb), w, h, d, what); // which way its grain runs, whether it is one piece (stuff.js)
}
export const join = parts => mergeGeometries(parts);
const timber = [0.193, 0.102, 0.053],
  dark = [0.074, 0.053, 0.041],
  snow = [0.87, 0.89, 0.92],
  zinc = [0.22, 0.235, 0.24];

/** Room for n parts in a tile, for what stands there already and more. As plain lists of numbers the village alone took 80 MB while it was built. */
const fit = (tile, n) => {
  for (const [k, w] of [['data', 16], ['lights', 2]]) {
    const old = tile[k];
    if (!old || old.length === n * w) continue;
    tile[k] = new Float32Array(n * w);
    tile[k].set(old.subarray(0, tile.n * w));
  }
}; // prettier-ignore

// Each tile holds transforms for a repeated part. Upload the nearby tiles together
// so even a street with thousands of railings costs a single draw per design.
export function batch(resort, geo, material, reach, capacity, lit = false) {
  const spill = lit && new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  if (lit) geo.setAttribute('spill', spill);
  const size = reach <= 190 ? 24 : 64,
    pad = size * 0.71,
    tiles = new Map(),
    mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  resort.group.add(mesh);
  geo.computeBoundingSphere();
  const round = geo.boundingSphere.radius + geo.boundingSphere.center.length();
  const spots = (mesh.userData.spots = []); // where its parts stand, so that a list wholly out of sight need not be drawn
  let packed = false;
  resort.batches.push(p => {
    if (!packed) for (const tile of tiles.values()) fit(tile, tile.n); // everything stands now
    packed = true;
    let count = 0;
    spots.length = 0;
    const radius = Math.ceil((reach + pad) / size);
    const x = Math.floor(p.x / size),
      z = Math.floor(p.z / size);
    for (let i = -radius; i <= radius; i++)
      for (let j = -radius; j <= radius; j++) {
        const tile = tiles.get((x + i) * 4096 + z + j);
        if (!tile) continue;
        if ((tile.x - p.x) ** 2 + (tile.z - p.z) ** 2 > (reach + pad) ** 2) continue;
        const n = Math.min(capacity - count, tile.n);
        if (!n) break;
        if (!tile.span) {
          let low = 1e9,
            high = -1e9;
          for (let k = 13; k < tile.n * 16; k += 16) (low = Math.min(low, tile.data[k])), (high = Math.max(high, tile.data[k]));
          tile.y = (low + high) / 2;
          let big = 1;
          for (let k = 0; k < tile.n * 16; k++) if (k % 16 < 12) big = Math.max(big, Math.abs(tile.data[k]));
          tile.span = pad + (high - low) / 2 + round * big * 1.75;
        }
        spots.push(tile);
        mesh.instanceMatrix.array.set(n * 16 === tile.data.length ? tile.data : tile.data.subarray(0, n * 16), count * 16);
        if (lit) spill.array.set(tile.lights.subarray(0, n * 2), count * 2);
        count += n;
      }
    if (lit) spill.needsUpdate = true;
    mesh.count = count;
    mesh.instanceMatrix.clearUpdateRanges();
    if (count) mesh.instanceMatrix.addUpdateRange(0, count * 16);
    mesh.instanceMatrix.needsUpdate = true;
  });
  // lean: how far the part's own up axis tips over per metre, in x and z. pitch: rise per metre along its length (z), roll: along its x.
  return (x, y, z, c, s, w = 1, h = 1, d = 1, light = 0, lean, pitch = 0, roll = 0) => {
    const i = Math.floor(x / size),
      j = Math.floor(z / size),
      key = i * 4096 + j;
    let tile = tiles.get(key);
    if (!tile) tiles.set(key, (tile = { x: i * size + size / 2, z: j * size + size / 2, n: 0, data: new Float32Array(64), lights: lit && new Float32Array(8) }));
    if (tile.data.length < tile.n * 16 + 16) fit(tile, tile.n * 2);
    if (lit) {
      const two = Array.isArray(light);
      tile.lights[tile.n * 2] = two ? light[0] : light;
      tile.lights[tile.n * 2 + 1] = two ? light[1] : light;
    }
    // a matrix, column by column
    const a = tile.data,
      o = tile.n++ * 16;
    a[o] = c * w;
    a[o + 1] = roll * w;
    a[o + 2] = s * w;
    if (lean) (a[o + 4] = lean[0] * h), (a[o + 6] = lean[1] * h);
    a[o + 5] = h;
    a[o + 8] = -s * d;
    a[o + 9] = pitch * d;
    a[o + 10] = c * d;
    a[o + 12] = x;
    a[o + 13] = y;
    a[o + 14] = z;
    a[o + 15] = 1;
  };
}

// Identify surveyed station shells by point-in-polygon, using the baked
// directed wall segments. Avoid adding apartment fittings across the cable.
// Not every outline is closed (a wall may be cut in two and its second half does not count as a wall): then a lift far off to the west would lie
// "inside" too, and small houses in the village once stood there as halls of steel and glass. So the end of the lift must lie within the house's reach.
export function stationShells(data, v) {
  const points = data.lifts
    .filter(l => l.mast > 7)
    .flatMap(l => [
      [l.pts[0], l.pts[1], !!l.into?.[0]],
      [l.pts.at(-1), l.pts.at(-2), !!l.into?.[1]],
    ]);
  const shells = new Map(),
    walls = [];
  const reach = new Map(); // of each house: west, east, north, south
  for (let i = 0; i < v.length; i += 10)
    if (v[i + 8] === 0 && v[i + 7] < 0 && v[i + 6] === 0) {
      walls.push(i);
      let r = reach.get(v[i + 9]);
      if (!r) reach.set(v[i + 9], (r = [1e9, -1e9, 1e9, -1e9]));
      for (const k of [i, i + 10]) (r[0] = Math.min(r[0], v[k])), (r[1] = Math.max(r[1], v[k])), (r[2] = Math.min(r[2], v[k + 2])), (r[3] = Math.max(r[3], v[k + 2]));
    }
  for (const [[x, y, z], q, hall] of points) {
    const inside = new Set();
    for (const i of walls) {
      const a = v[i + 2],
        b = v[i + 12],
        id = v[i + 9];
      if (a > z !== b > z && x < v[i] + ((v[i + 10] - v[i]) * (z - a)) / (b - a)) {
        if (inside.has(id)) inside.delete(id);
        else inside.add(id);
      }
    }
    for (const id of inside) {
      const [west, east, north, south] = reach.get(id);
      if (x < west || x > east || z < north || z > south) continue;
      if (!shells.has(id)) shells.set(id, []);
      shells.get(id).push([x, z, q[0] - x, q[2] - z, hall]);
    }
  }
  return shells;
}

export function details(resort, v, basic, cores) {
  const shining = (resort.t.asphalt.shops = { at: [], out: [], half: [], warm: [] });
  const looks = new Map([...(resort.data.houses ?? walls(v, mountain.walls)), ...(resort.data.looks ?? []).map(([, , style, seed]) => [seed, style])]);
  const shells = stationShells(resort.data, v);
  const holes = new Map(); // walls that open into a hall (halls.js)
  for (const h of resort.halls) for (const c of [...h.cuts, ...h.passes]) holes.set(c.a, [...(holes.get(c.a) ?? []), c]);
  resort.housed = new Set([...shells.values()].flat().map(([x, z]) => x + ' ' + z));
  const t = resort.t,
    rgb = attribute('finish', 'vec3');
  const material = basic(
    t,
    built(t, resort.maps, { rgb, extra: vec3(1, 0.55, 0.26).mul(t.lamps).mul(rgb.r).mul(step(rgb.r, 0.7)).mul(0.065) }),
  );
  const make = (g, r, n) => batch(resort, g, material, r, n);
  const ends = attribute('spill', 'vec2');
  const windowLight = mix(ends.x, ends.y, varying(positionGeometry.x).add(0.5).clamp(0, 1));
  const bounce = basic(
    t,
    built(t, resort.maps, { rgb, extra: vec3(1, 0.52, 0.23).mul(t.lamps).mul(windowLight).mul(step(rgb.r, 0.7)).mul(rgb.r.mul(0.21).add(0.045)) }),
  );
  const fitting = (g, r, n) => batch(resort, g, bounce, r, n, true);
  const column = make(block(0.43, 1, 0.54, 0, 0.5, 0, zinc), 1300, 1300);
  // Slat ends are buried in the continuous rails.
  function slat(x) {
    const g = block(0.068, 0.78, 0.055, x, 0.55, 0, timber);
    const i = g.index.array;
    g.setIndex([...i.slice(24)]);
    return g;
  }
  const timberRail = fitting(
    join([
      block(1, 0.075, 0.075, 0, 0.175, 0, dark),
      block(1, 0.072, 0.11, 0, 0.956, 0, timber),
      block(1, 0.044, 0.126, 0, 1.014, 0, snow),
      block(0.055, 0.94, 0.12, -0.47, 0.485, 0, dark),
      ...Array.from({ length: 9 }, (_, i) => slat((i - 4) * 0.101)),
    ]),
    72,
    6500,
  );
  const steelRail = fitting(
    join([
      ...[0.2, 0.44, 0.68, 0.94].map(h => block(1, 0.036, 0.044, 0, h, 0, zinc)),
      block(0.038, 0.95, 0.065, -0.48, 0.49, 0, dark),
    ]),
    85,
    4000,
  );
  const concrete = fitting(
    join([
      block(1, 0.71, 0.14, 0, 0.39, 0, [0.42, 0.39, 0.34]),
      block(1, 0.06, 0.16, 0, 0.77, 0, snow),
      block(0.06, 0.23, 0.06, -0.47, 0.88, 0, dark),
    ]),
    119,
    4000,
  );
  const screen = basic(
    t,
    t.shade(
      vec3(0.075, 0.15, 0.165),
      normalize(varying(normalLocal)),
      positionWorld,
      t.ambient.mul(0.18).add(vec3(1, 0.56, 0.29).mul(t.lamps).mul(windowLight).mul(0.16)),
    ),
  );
  screen.transparent = true;
  screen.opacity = 0.57;
  screen.depthWrite = false;
  const glazing = batch(resort, block(0.984, 0.83, 0.028, 0, 0.5, 0, zinc), screen, 108, 4000, true);
  const shutter = make(
    join([
      // four boards, none like the next, and the dark behind their gaps
      ...[0.86, 1.22, 0.7, 1.08].map((k, i) => block(0.228, 1.49, 0.058, (i - 1.5) * 0.25, 0, 0.046, timber.map(v => v * k), UPRIGHT)),
      block(0.96, 1.46, 0.02, 0, 0, 0.026, [0.02, 0.0135, 0.0095]),
      ...[-1, 1].map(k => block(0.9, 0.053, 0.032, 0, k * 0.51, 0.09, dark)),
    ]),
    66,
    1600,
  );
  const frame = fitting(
    join([
      ...[-1, 1].map(k => block(0.054, 1.06, 0.14, k * 0.52, 0.5, 0.062, dark)),
      block(1.11, 0.048, 0.145, 0, 1.025, 0.063, timber),
      block(1.15, 0.055, 0.28, 0, -0.027, 0.11, zinc),
      block(1.14, 0.022, 0.21, 0, 0.004, 0.153, snow),
      block(0.036, 1, 0.064, 0, 0.5, 0.03, dark),
      block(1, 0.028, 0.061, 0, 0.81, 0.031, dark),
    ]),
    54,
    3800,
  );
  const edge = fitting(block(1, 0.23, 0.38, 0, -0.18, 0, dark), 186, 4800);
  const cap = basic(
    t,
    t.shade(vec3(0.9, 0.925, 0.95), driftNormal(t, positionWorld, normalize(varying(normalLocal))), positionWorld, vec3(0)),
  );
  const lips = [0, 1, 2].map(i => batch(resort, cornice(i), cap, 42, 550));
  const parapet = make(
    join([
      block(1, 0.24, 0.29, 0, -0.11, 0, zinc),
      block(1, 0.045, 0.34, 0, 0.008, 0, zinc),
      block(1, 0.038, 0.155, 0, -0.17, 0.217, dark),
      block(1, 0.11, 0.036, 0, -0.137, 0.293, zinc),
    ]),
    160,
    1900,
  );
  const divider = make(
    join([
      block(0.073, 1.62, 0.94, 0, 0.86, 0.47, [0.295, 0.285, 0.26]),
      block(0.084, 1.72, 0.065, 0, 0.88, 0.95, zinc),
      block(0.085, 0.055, 0.99, 0, 1.69, 0.49, zinc),
    ]),
    106,
    1400,
  );
  const tower = make(
    join([
      block(1, 1, 1, 0, 0.42, 0, [0.42, 0.39, 0.34]),
      ...[-1, 1].flatMap(k => [
        block(0.58, 0.33, 0.018, 0, 0.46, k * 0.501, [0.046, 0.059, 0.061]),
        block(0.62, 0.042, 0.046, 0, 0.64, k * 0.51, zinc),
        block(0.035, 0.33, 0.019, 0, 0.46, k * 0.51, zinc),
        block(0.041, 0.86, 1.024, k * 0.48, 0.44, 0, zinc),
      ]),
      block(1.04, 0.09, 1.05, 0, 0.93, 0, zinc),
      block(1.01, 0.115, 1.03, 0, 1.02, 0, snow),
    ]),
    340,
    540,
  );
  const vent = make(
    join([
      block(1.15, 0.46, 0.86, 0, 0.14, 0, zinc),
      block(1.19, 0.053, 0.91, 0, 0.38, 0, dark),
      block(1.16, 0.081, 0.89, 0, 0.44, 0, snow),
      block(0.81, 0.16, 0.045, 0, 0.2, 0.434, dark),
    ]),
    240,
    500,
  );
  const extractor = make(
    join([
      paint(new THREE.CylinderGeometry(0.17, 0.23, 0.97, 10).translate(0, 0.39, 0), zinc),
      paint(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 10).translate(0, 0.86, 0), dark),
      paint(new THREE.CylinderGeometry(0.12, 0.36, 0.18, 10).translate(0, 1.02, 0), zinc),
    ]),
    195,
    340,
  );
  const skis = make(
    join(
      [-1, 1].flatMap(k => [
        block(0.106, 1.72, 0.041, k * 0.083, 0.88, 0, [0.52, 0.08, 0.03]),
        block(0.077, 0.37, 0.08, k * 0.083, 0.73, 0.05, zinc),
        block(0.11, 0.12, 0.05, k * 0.083, 1.54, 0, snow),
      ]),
    ).rotateZ(0.14),
    85,
    320,
  );
  const chair = make(
    join([
      block(0.54, 0.066, 0.49, 0, 0.44, 0, timber),
      block(0.54, 0.41, 0.066, 0, 0.69, -0.21, timber),
      ...[-1, 1].flatMap(k => [-1, 1].map(j => block(0.04, 0.46, 0.04, k * 0.22, 0.24, j * 0.19, zinc))),
    ]),
    70,
    250,
  );
  const hutDoor = make(
    join([
      block(1.37, 2.38, 0.35, 0, 1.27, 0.065, dark),
      block(1.13, 2.13, 0.1, 0, 1.29, 0.265, [0.32, 0.075, 0.036]),
      block(0.85, 0.77, 0.044, 0, 1.77, 0.33, [0.047, 0.092, 0.135]),
      block(0.23, 0.05, 0.075, 0.37, 1.19, 0.35, zinc),
      block(1.82, 0.12, 0.97, 0, 2.47, 0.42, timber),
      block(1.87, 0.13, 1.03, 0, 2.58, 0.42, snow),
      ...[0, 1, 2].map(i => block(1.62, 0.58 - i * 0.13, 0.39, 0, 0.014 - i * 0.065, 0.47 + i * 0.39, zinc)),
    ]),
    610,
    250,
  );
  const starts = resort.data.lifts.flatMap(l => [l.pts[0], l.pts.at(-1)]);
  const hall = make(
    join([
      block(1, 2.1, 7, 0, 0.7, -2.5, zinc),
      block(1.02, 0.45, 8, 0, 1.85, -2.4, dark),
      block(1.03, 0.46, 8.1, 0, 2.27, -2.4, snow),
      block(1.01, 0.94, 0.14, 0, 0.88, 1, [0.028, 0.053, 0.067]),
    ]),
    1500,
    200,
  );
  const canopy = make(
    join([
      block(1, 0.6, 4, 0, 0, 1.6, zinc),
      block(1, 0.37, 4.12, 0, 0.45, 1.6, snow),
      block(1, 0.27, 0.16, 0, -0.21, 3.56, [0.26, 0.28, 0.285]),
    ]),
    1500,
    500,
  );

  const drift = make(paint(new THREE.SphereGeometry(1, 8, 5), snow), 63, 4200);
  const flue = make(
    join([
      block(0.72, 1.65, 0.64, 0, 0.32, 0, [0.32, 0.27, 0.23]),
      block(0.91, 0.12, 0.83, 0, 1.14, 0, zinc),
      ...[-0.22, 0.22].map(x => paint(new THREE.CylinderGeometry(0.116, 0.121, 0.4, 8).translate(x, 1.34, 0), dark)),
      block(0.98, 0.083, 0.88, 0, 1.57, 0, zinc),
      block(1, 0.11, 0.9, 0, 1.66, 0, snow),
    ]),
    410,
    2200,
  );
  const frozen = basic(t, t.shade(vec3(0.55, 0.72, 0.81), normalize(varying(normalLocal)), positionWorld, t.ambient.mul(0.24)));
  frozen.transparent = true;
  frozen.opacity = 0.54;
  frozen.depthWrite = false;
  const ice = batch(
    resort,
    new THREE.LatheGeometry(
      [
        [0.001, -1],
        [0.009, -0.58],
        [0.014, -0.32],
        [0.018, -0.12],
        [0.026, 0],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      7,
    ),
    frozen,
    45,
    600,
  );
  const blind = make(
    join([block(1, 0.1, 1, 0, 0, 0.51, [0.31, 0.047, 0.023]), block(1, 0.21, 0.06, 0, -0.1, 1, [0.42, 0.085, 0.037])]),
    154,
    350,
  );
  const info = new Float32Array((v.length / 10) * 4);
  const note = (o, bay, shop, high, plan) => ((info[o] = bay), (info[o + 1] = shop), (info[o + 2] = high), (info[o + 3] = plan)); // four numbers for one corner of a wall
  // bake_resort emits a wall quad, then pairs of six-face slabs per storey.
  let path,
    hut,
    last = -1,
    family = 0,
    chimney = false;
  for (let a = 0; a < v.length; a += 10) {
    const kind = v[a + 8],
      seed = v[a + 9];
    if (seed !== last) {
      path = null;
      hut = null;
      last = seed;
      family = looks.get(seed) ?? TIMBER;
      chimney = false;
    }
    if (kind === 9) {
      eaves(a);
      continue;
    }
    if (kind === 11) {
      upstairs(a, family);
      a += 30; // its other corners are done
      continue;
    }
    if (kind === 1 && path && v[a + 4] === 1) {
      path.done = true;
      const { x, z, c, s, L } = path;
      const dx = v[a] - x,
        dz = v[a + 2] - z;
      v[a + 6] = dx * c + dz * s;
      v[a + 7] = dx * s - dz * c;
      note((a / 10) * 4, L, c, s, 0);
    }
    if (kind === 0 && (v[a + 6] !== 0 || v[a + 7] >= 0)) note((a / 10) * 4, 0, 0, v[a + 7] + 4, family); // a piece without windows
    if (kind !== 0 || v[a + 6] !== 0 || v[a + 7] >= 0) continue;
    if (path?.done) path = null;
    // Houses measured by the laser (tools/resort/houses.py) say what a wall is in the upward part of its first normal: 1 shop, 2 no windows, 4 under a flat roof, 16 a name over the door, 32 a house of commerce, 8 always, from 64 on what the shops sell.
    const says = v[a + 4],
      known = says >= 8,
      blank = known && (says & 2) > 0;
    v[a + 4] = 0;
    const x = v[a],
      z = v[a + 2],
      y = v[a + 1] - v[a + 7],
      c = v[a + 5],
      s = -v[a + 3],
      L = v[a + 16],
      H = v[a + 27];
    const count = Math.max(1, Math.round(L / spacing[family])),
      bay = L / count;
    const wing = wingOffset(x, z);
    const up = (v[a + 21] - v[a + 1]) / (H - v[a + 7]); // metres to a unit of height: a storey counts 2.75 units however high it is
    const layout = family + wing * 16;
    const shop = trade(says, L, H, x + c * L * 0.5, z + s * L * 0.5, -s);
    const lit = (j, f) => occupied(seed, j + wing, f, shop, wing);
    for (let j = 0; j < 4; j++) note((a / 10) * 4 + j * 4, blank ? 0 : bay, shop, H, layout);
    const put = (fn, u, h, d, w = 1, b = 1, k = 1, light = 0) =>
      fn(x + c * u - s * d, y + h * up, z + s * u + c * d, c, s, w, b, k, light);
    const hole = holes.get(a);
    if (hole || (shells.has(seed) && (H < 12 || y > belt(2300)))) {
      const loading = (shells.get(seed) ?? []).some(([px, pz, dx, dz, hall]) => {
        if (hall) return false; // it has its own opening
        const dot = dz * c - dx * s;
        if (dot <= 0.001) return false;
        const k = ((z - pz) * c - (x - px) * s) / dot;
        const u = (px + dx * k - x) * c + (pz + dz * k - z) * s;
        return k >= 0 && u >= -5 && u <= L + 5;
      });
      const h = loading ? Math.max(0, Math.min(10.8, H - 1.58)) : -1.3;
      for (let j = a; j < a + 40; j += 10) {
        v[j + 8] = 5;
        if (v[j + 7] < 0) {
          v[j + 1] = loading ? y + h : v[j + 1];
          v[j + 7] = 0;
        } else v[j + 7] = H - h;
      }
      const n = Math.ceil(L / 10);
      for (let j = 0; j < n; j++)
        if (!hole?.some(o => o.from < (j * L) / n + 0.4 && o.to > (j * L) / n - 0.4))
          put(column, (j * L) / n, -1.2, 0, 1, H + 1.12);
      let end = a + 40;
      while (v[end + 8] === 4 && v[end + 208] === 3) {
        for (let j = end; j < end + 360; j += 10) {
          v[j] = x;
          v[j + 1] = y;
          v[j + 2] = z;
        }
        end += 360;
      }
      put(edge, L / 2, H - 0.2, 0.1, L);
      // no roof edge of this house or the next one may reach into a hall
      const indoors = [0.02, 0.25, 0.5, 0.75, 0.98].some(f =>
        [-0.38, 1.6, 3.6].some(d => resort.halls.some(o => inHall(o, x + c * L * f - s * d, z + s * L * f + c * d))),
      );
      if (L > 5 && !hole && !indoors) put(canopy, L / 2, loading ? h : H - 0.4, 0, L + 0.45);
      if (H > 12 && L > 12) put(hall, L * 0.48, H, -1.1, L * 0.79, 1 + 0.66 * Math.abs(s));
      if (H > 12 && L > 8) put(vent, L * 0.68, H, -2, 1.6, 2, 1.6);
      if (hole) cores.open(a, hole, [bay, shop, H, layout]);
      a = end - 10;
      continue;
    }
    if (H < 5.5 && L > 2.6 && L < 18) {
      const u = (Math.floor(count / 2) + 0.5) * bay;
      const px = x + c * u,
        pz = z + s * u;
      for (let q = 0; q < starts.length; q++) {
        const a = starts[q][0],
          b = starts[q][2];
        if (Math.abs(px - a) > 19 || Math.abs(pz - b) > 19) continue;
        const d = Math.hypot(px - a, pz - b);
        if (d < (hut?.d ?? 19) && (b - pz) * c - (a - px) * s > 0) hut = { d, px, pz, c, s };
      }
    }
    const core = count >= 6 && H > 8 && y < belt(1950) && !shells.has(seed) && (!known || (!blank && !shop && family !== STONE && v[a + 48] !== 4)) ? Math.floor(count * (0.32 + 0.36 * seed)) : -1;
    const recess = 0.38 + 0.47 * seed;
    if (!blank && L > 1.4 && (y < belt(2150) || family === TIMBER)) {
      if (shop && !(says & 16)) put(blind, L / 2, 2.52, 0, L - 0.1);
      if (shop) for (let j = 0, n; j < count; j += n) { // each lit shop whole, for its light on the wet road (src/snow/asphalt.js)
        n = Math.min(BAYS - ((j + wing) % BAYS), count - j);
        const { lit, what } = shopAt(seed, j + wing, shop, wing), u = (j + n / 2) * bay;
        if (lit) shining.at.push(x + c * u, y + 1.27 * up, z + s * u), shining.out.push(Math.atan2(-s, c)), shining.half.push((n * bay * 0.9) / 2), shining.warm.push(what === 3);
      }
      for (let j = 0; j < count; j++) {
        const u = (j + 0.5) * bay;
        if (j === core) continue;
        if (shop) (resort.panes ??= []).push({ x: x + c * u, z: z + s * u, dx: -s, dz: c }); // somebody may stand there and look in (src/people/errands.js)
        for (let f = 0; f * 2.75 + heads[family] <= H + 0.06; f++) {
          const low = f || family === HALL ? sills[family] : shop ? 0.16 : 0.83;
          const high = !f && shop ? 2.38 : heads[family];
          const width = bay * (f || family === HALL ? widths[family] : shop ? 0.892 : 0.41);
          put(frame, u, f * 2.75 + low, 0, width, (high - low) * up, 1, +lit(j, f));
          if ((f || !shop) && (family === 0 || family === 4) && bay > 2.4)
            for (const k of [-1, 1])
              put(shutter, u + k * (width * 0.5 + 0.133 * bay), f * 2.75 + (low + high) * 0.5, 0, bay * 0.2, ((high - low) * up) / 1.49);
        }
      }
      for (let j = 0; j < L && y < belt(2150); j += 2.2) {
        const u = Math.min(L, j + 1.1),
          low = (d) => resort.ground.height(x + c * (u + d), z + s * (u + d)),
          h = (low(0) - y) / up;
        // Short where the ground falls along the wall: long ones stood out of the slope like a row of plates.
        put(drift, u, h - 0.18, 0, 1.76 / (1 + 5 * Math.abs(low(1) - low(-1))), 0.26 + 0.13 * Math.cos(j + seed * 27) ** 2, 0.46 + 0.25 * seed);
      }
    }
    let b = a + 40;
    while (v[b + 8] === 4 && v[b + 208] === 3) { // a slab of five faces and a rail of four (the end of tools/resort/houses.py)
      const h = (v[b + 1] - y + 0.16) / up,
        n = Math.ceil((L - 1) / 1.85),
        w = (L - 1) / n;
      let deep = 0; // as baked: 1.25 m, or 0.7 where the balconies lie back in the house
      for (let j = b; j < b + 200; j += 10) deep = Math.max(deep, (v[j + 2] - z) * c - (v[j] - x) * s);
      deep = Math.min(1, deep / 1.25);
      const pull = 0.79 + 0.2 * Math.sin(seed * 31 + c * 2 + h * 0.43) ** 2,
        reach = pull * deep;
      for (let j = b; j < b + 360; j += 10) {
        const delta = ((v[j + 2] - z) * c - (v[j] - x) * s) * (pull - 1);
        v[j] -= s * delta;
        v[j + 2] += c * delta;
      }
      // Local coordinates on slab surfaces let the room shader spill light
      // onto the landing in front of the corresponding balcony door.
      for (let j = b; j < b + 200; j += 10) {
        const dx = v[j] - x,
          dz = v[j + 2] - z;
        v[j + 6] = dx * c + dz * s;
        v[j + 7] = h;
        note((j / 10) * 4, bay, dz * c - dx * s, H, layout);
      }
      // Preserve the baked rail as the continuous handrail at every distance.
      for (let j = b + 200; j < b + 360; j += 10) {
        v[j + 1] = Math.max(y + h * up + 0.9, v[j + 1]);
        v[j + 6] = (v[j] - x) * c + (v[j + 2] - z) * s;
        v[j + 7] = h;
        note((j / 10) * 4, bay, 1.2, H, layout);
        if (v[j + 8] === 1) v[j + 8] = 6;
      }
      const rail = [timberRail, timberRail, concrete, steelRail, timberRail, glazing, timberRail, steelRail, steelRail, timberRail][family];
      const level = Math.round(h / 2.75);
      for (let j = 0; j < n; j++) {
        const u = 0.5 + (j + 0.5) * w;
        const brightness = at => {
          const cell = at / bay - 0.5,
            left = Math.floor(cell),
            t = cell - left;
          return (left >= 0 && lit(left, level) ? (1 - t) ** 2 : 0) + (left + 1 < count && lit(left + 1, level) ? t * t : 0);
        };
        put(rail, u, h, 1.21 * reach, w, 1, 1, [brightness(u - w / 2), brightness(u + w / 2)]);
      }
      for (let j = 0; j < count; j++) {
        const u = (j + 0.5) * bay,
          choice = Math.sin(seed * 374 + h * 13 + j * 67 + x + Math.cos(h * 25 + j * 7) * 47);
        if (j && (j === core || j === core + 1 || (j + family) % 3 === 0))
          put(divider, j * bay, h, 0.03, 1, 0.84 + 0.32 * seed, reach * 1.12);
        if (j === core) continue;
        if (deep < 0.8) continue;
        if ((level + j) % 2 && choice > 0.95) put(skis, u + 0.67 + choice * 0.11, h + 0.04, 0.31);
        else if (!((level + j) % 2) && choice < -0.91) put(chair, u - 0.45, h + 0.04, 0.61);
      }
      for (const u of [0.5, L - 0.5])
        rail(x + c * u - s * 0.61 * reach, y + h * up, z + s * u + c * 0.61 * reach, -s, c, 1.21 * reach);
      b += 360;
    }
    if (H > 0 && L > 2) {
      // Gable faces immediately preceding the roof identify a pitched building.
      let end = b;
      while (v[end + 9] === seed && v[end + 8] === 0 && v[end + 7] < 0) {
        end += 40;
        while (v[end + 8] === 4) end += 360;
      }
      const pitched = known ? !(says & 4) : v[end + 9] === seed && v[end + 8] === 0;
      if (core >= 0 && !known) {
        if (!pitched) put(tower, (core + 0.5) * bay, H - 0.12, -1.69, bay * 0.92, 0.73 + seed * 1.08, 2.89);
      }
      const ridge = pitched ? v[end + 27] : H;
      const D = known ? 1e9 : pitched ? v[end + 16] : 0; // the eaves and chimneys of a measured house come with its roof
      const score = L * (1 + 0.57 * s);
      if (!pitched && score > (path?.score ?? 0)) path = { x, z, c, s, L, score };
      if (!pitched || L > D + 0.01) {
        const n = Math.ceil(L / 8.3),
          width = (L + (pitched ? 1.8 : 0)) / n;
        const h = pitched ? H + 0.55 - ((ridge - H) * 1.4) / D : H - 0.1;
        const depth = pitched ? 0.7 : 0.135;
        const topFloor = Math.max(0, Math.floor((H + 0.06 - heads[family]) / 2.75));
        for (let j = 0; j < count; j++) put(edge, (j + 0.5) * bay, h - 0.08, depth, bay, 1, 1, lit(j, topFloor) ? 0.62 : 0);
        if (pitched) for (const u of [-0.45, L + 0.45]) put(edge, u, h - 0.08, depth, 0.9);
        if (!pitched) {
          // Hide the ten-centimetre wall upstand beneath the coping.
          v[a + 21] -= 0.115;
          v[a + 31] -= 0.115;
        }
        if (!pitched) put(parapet, L / 2, h, depth, L + 0.08, 0.82 + seed * 0.87);
        for (let j = 0; j < n; j++) {
          const u = (j + 0.5) * width - (pitched ? 0.9 : 0);
          const load = Math.sin(j * 3.79 + seed * 109 + z);
          const style = load < -0.65 ? 1 : load > 0.27 ? 2 : 0;
          put(lips[style], u, h, depth, width);
          if (load < -0.86)
            for (let m = 0; m < 2 + (j % 3); m++) {
              const r = Math.sin(m * 31 + j + seed * 131) ** 2;
              put(ice, u + width * 0.17 + m * 0.049 + r * 0.022, h - 0.075, depth + 0.19, 0.45 + r, 0.09 + 0.38 * r, 0.6 + r);
            }
        }
      }
      if (family !== HALL && !pitched && L > 14 && Math.sin(x + seed * 23) > -0.42) {
        put(seed < 0.47 ? extractor : vent, L * (0.35 + 0.29 * seed), H - 0.1, -2.3, 0.68 + seed * 0.65, 0.64 + seed * 0.86);
        if (L > 23 && seed > 0.43) put(extractor, L * 0.29, H - 0.1, -3.4, 0.85, 1.34);
      }
      if (!known && family !== HALL && !chimney && L > 6 && H > 3 && seed > 0.12 && (!pitched || L > D)) {
        put(flue, L * (0.26 + seed * 0.38), ridge - 0.15, pitched ? -D * 0.47 : -1.65, 0.67 + seed * 0.58, 0.76 + seed * 0.61);
        chimney = true;
      }
    }
    if (core >= 0) cores.inset(a, bay, core, recess, [bay, shop, H, layout]);
    if (hut && !(v[b + 9] === seed && v[b + 8] === 0 && v[b + 7] < 0)) {
      const { px, pz, c, s } = hut;
      hutDoor(px, resort.ground.height(px, pz), pz, c, s);
      hut = null;
    }
    a = b - 10;
  }
  // Chimneys where the laser saw them.
  for (const [x, y, z, turn, wide, high] of resort.data.flues ?? []) flue(x, y + 0.18 * high, z, Math.cos(turn), Math.sin(turn), wide / 0.91, high / 1.5, Math.min(wide / 0.91, 1.1));
  return info;

  /** The lower edge of a slanting roof: gutter, snow that has crept over it, ice. */
  function eaves(a) {
    const x = v[a], z = v[a + 2], c = v[a + 5], s = -v[a + 3], L = v[a + 16], y = v[a + 21], seed = v[a + 9], n = Math.ceil(L / 8.3), width = L / n; // prettier-ignore
    for (let j = a; j < a + 40; j += 10) v[j + 8] = 1;
    const at = (u, d) => [x + c * u - s * d, z + s * u + c * d];
    for (let k = Math.ceil(L / 4), j = 0; j < k; j++) {
      const p = at(((j + 0.5) * L) / k, 0);
      edge(p[0], y - 0.08, p[1], c, s, L / k, 1, 1, 0);
    }
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) * width, load = Math.sin(j * 3.79 + seed * 109 + z), p = at(u, 0); // prettier-ignore
      lips[load < -0.65 ? 1 : load > 0.27 ? 2 : 0](p[0], y, p[1], c, s, width);
      if (load < -0.6)
        for (let m = 0; m < 2 + (j % 3); m++) {
          const r = Math.sin(m * 31 + j + seed * 131) ** 2, q = at(u + width * 0.17 + m * 0.049 + r * 0.022, 0.19); // prettier-ignore
          ice(q[0], y - 0.075, q[1], c, s, 0.45 + r, 0.09 + 0.38 * r, 0.6 + r);
        }
    }
  }
  /** Windows in a gable: one storey of them, as wide as fits under the slopes. */
  function upstairs(a, family) {
    const x = v[a], y = v[a + 1], z = v[a + 2], c = v[a + 5], s = -v[a + 3], L = v[a + 16], seed = v[a + 9], low = v[a + 7], up = (v[a + 21] - y) / (v[a + 27] - low), f = Math.floor(low / 2.75); // prettier-ignore
    const count = Math.max(1, Math.floor(L / spacing[family])), bay = L / count, wing = wingOffset(x, z), width = bay * widths[family]; // prettier-ignore
    for (let j = 0; j < 4; j++) {
      v[a + j * 10 + 8] = 0;
      note((a / 10) * 4 + j * 4, Math.max(bay, 1.41), 0, (f + 3) * 2.75, family + wing * 16);
    }
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5) * bay;
      frame(x + c * u, y + (f * 2.75 + sills[family] - low) * up, z + s * u, c, s, width, (heads[family] - sills[family]) * up, 1, +occupied(seed, j + wing, f));
    }
  }
}

// Keep every roof and wall. Store balcony indices after the permanent shell,
// selecting the nearby spans only when the camera crosses a 128 m cell.
export function buildingIndex(resort, geometry, vertices, indices) {
  // Balconies reach two cells far, the boards and snow edges of the eaves four: there they are narrower than a pixel.
  const tiles = new Map(),
    trims = new Map(),
    draw = new Uint32Array(indices.length);
  let fixed = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 10,
      kind = vertices[a + 8];
    const rail = kind === 3 || kind === 4 || kind === 6;
    if (rail || kind === 2 || (kind === 1 && Math.abs(vertices[a + 4]) < 0.3)) {
      const x = Math.floor(vertices[a] / 128),
        z = Math.floor(vertices[a + 2] / 128),
        key = x * 4096 + z;
      const near = rail ? tiles : trims;
      if (!near.has(key)) near.set(key, []);
      near.get(key).push(indices[i], indices[i + 1], indices[i + 2]);
    } else {
      draw[fixed++] = indices[i];
      draw[fixed++] = indices[i + 1];
      draw[fixed++] = indices[i + 2];
    }
  }
  for (const near of [tiles, trims]) for (const [key, list] of near) near.set(key, new Uint32Array(list));
  const index = new THREE.BufferAttribute(draw, 1);
  geometry.setIndex(index);
  const walls = (resort.unseen = new Unseen(geometry, resort.ground, vertices, draw, fixed)); // what lies out of sight is not drawn
  let last;
  resort.batches.push(p => {
    const x = Math.floor(p.x / 128),
      z = Math.floor(p.z / 128),
      key = x * 4096 + z;
    if (last === key) return;
    last = key;
    let end = fixed;
    for (const [near, far] of [[tiles, 2], [trims, 4]]) // prettier-ignore
      for (let i = -far; i <= far; i++)
        for (let j = -far; j <= far; j++) {
          const tile = near.get(key + i * 4096 + j);
          if (!tile) continue;
          draw.set(tile, end);
          end += tile.length;
        }
    walls.near(end);
    if (end > fixed) {
      index.clearUpdateRanges();
      index.addUpdateRange(fixed, end - fixed);
      index.needsUpdate = true;
    }
  });
}
