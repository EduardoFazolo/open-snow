import * as THREE from 'three/webgpu';
import { bringOwn } from '../bring.js';
import { mountain } from '../mountain.js';
import { Fn, If, texture, vec2, vec3 } from 'three/tsl';
import { REACH, level } from './lampfile.js';

const W = 1024, H = 2048, [WEST, NORTH] = mountain.village?.lit ?? [0, 0], // a value every 1.5 m from this corner
  ROWS = W / 2, MOST = 2.4; // below it the same town once more, a value every 3 m, lying on its side: what the street lamps give, orange and white, as the root of a share of MOST
/** The light out of the windows on the ground of the village (tools/resort/spill.mjs): the warm one of rooms and restaurants, and the white one of the shops. Call once while making the ground's material. The border is black, so clamping
    outside the town is safe. */
export function villageSpill() {
  const map = new THREE.DataTexture(new Uint8Array(W * (H + ROWS) * 2), W, H + ROWS, THREE.RGFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  bringOwn('town/spill.rg8')
    .then(bytes => {
      if (!bytes) return; // no town: black
      if (bytes.byteLength !== W * H * 2) throw new Error('Invalid village spill map');
      map.image.data.set(new Uint8Array(bytes));
      map.needsUpdate = true;
    })
    .catch(e => console.warn('Village lighting unavailable', e));
  const read = at => texture(map, at.div(vec2(W, H + ROWS))).level(0), windows = Fn(([xz, lamps]) => {
    const o = vec3(0).toVar();
    If(lamps.greaterThan(0), () => { // by day nobody reads it
      const q = xz.sub(vec2(WEST, NORTH)).div(1.5), light = read(vec2(q.x, q.y.clamp(0.5, H - 0.5)));
      o.assign(light.r.mul(vec3(1.05, 0.51, 0.205)).add(light.g.mul(vec3(0.42, 0.42, 0.47))).mul(lamps));
    });
    return o;
  }), spill = (xz, lamps) => windows(xz, lamps);
  /** The street lamps from far away (src/snow/lamps.js lights the near snow). glow: what holds beyond this map, orange. */
  spill.lamps = (xz, glow) => {
    const q = xz.sub(vec2(WEST, NORTH)).div(3), v = read(vec2(q.y.clamp(0.5, W - 0.5), q.x.clamp(0.5, ROWS - 0.5).add(H))).rg;
    return q.x.greaterThan(0).and(q.x.lessThan(ROWS)).and(q.y.greaterThan(0)).and(q.y.lessThan(W)).select(v.mul(v).mul(MOST), vec2(glow, 0));
  };
  /** heads: [x, y, z, kind] of every lamp. */
  spill.lay = heads => {
    const sum = new Float32Array(W * ROWS * 2), r = Math.ceil(REACH / 3);
    for (const [x, , z, kind] of heads) {
      const u = (z - NORTH) / 3 - 0.5, v = (x - WEST) / 3 - 0.5;
      for (let j = Math.max(Math.floor(v) - r, 0); j <= Math.min(v + r + 1, ROWS - 1); j++) for (let i = Math.max(Math.floor(u) - r, 0); i <= Math.min(u + r + 1, W - 1); i++) sum[2 * (j * W + i) + kind] += level(kind, 3 * Math.hypot(i - u, j - v));
    }
    for (let i = 0; i < sum.length; i++) map.image.data[2 * W * H + i] = Math.round(255 * Math.sqrt(Math.min(sum[i] / MOST, 1)));
    map.needsUpdate = true;
  };
  return spill;
}
