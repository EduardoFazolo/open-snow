// A small town for the tests of the people in the village: two streets that cross, houses, lamps.
import { readFileSync } from 'node:fs';
import { Street, roads } from '../src/people/street.js';

export const dice = (n = 7) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
export const none = () => false, read = f => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
// A small town: two streets that cross, 8 m wide, on a map of 4 m cells. Houses stand along them, one right on the pavement; a lamp every 25 m.
export const W = 160, map = { data: new Uint8Array(2 * W * W), w: W, h: W, west: 0, north: 0 }, house = [[200, 290, 12, 12], [300, 345, 14, 9], [420, 288, 20, 10], [262, 200, 10, 6]]; // x z half half
for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = 4 * i + 2, z = 4 * j + 2, near = Math.min(Math.abs(x - 280), Math.abs(z - 320)); if (x > 40 && x < 600 && z > 40 && z < 600) map.data[2 * (j * W + i)] = 255 * Math.min(Math.max((6 - near) / 4, 0), 1); }
export const lamps = []; for (let a = 60; a < 600; a += 25) lamps.push(a, 0, 314.6, 285.4, 0, a);
export const inHouse = (x, z, r = 0) => house.some(([a, b, c, d]) => Math.abs(x - a) < c + r && Math.abs(z - b) < d + r), atLamp = (x, z, r) => { for (let k = 0; k < lamps.length; k += 3) if (Math.hypot(lamps[k] - x, lamps[k + 2] - z) < r) return true; return false; };
export const town = (more = {}) => new Street({ roads: roads(map, Float32Array.from(lamps)), height: (x, z) => 0.05 * x, free: (x, z) => !inHouse(x, z, 0.4) && !atLamp(x, z, 0.45), doors: [{ x: 200, z: 302.2, dx: 0, dz: 1 }, { x: 420, z: 298.2, dx: 0, dz: 1 }], spots: [{ x: 240, z: 290, r: 5 }, { x: 330, z: 300, r: 5 }], gates: [[560, 300]], rnd: dice(), ...more });
export const eye = { x: 280, y: 2, z: 320 };
export const run = (s, seconds, each = () => {}, { me = () => null, hour = 9, at = () => eye, seen = none } = {}) => { for (let i = 0; i < seconds * 60; i++) s.update(1 / 60, at(i / 60), me(i / 60), hour, seen), each(i / 60); };
