// The real mountain as the game packs it, for tests and maps of the snow that need no browser.
import { readFileSync } from 'node:fs';
import { Ground } from '../src/ground.js';
import { mountain } from '../src/mountain.js';
import { Traffic } from '../src/snow/everyday.js';
import { inside, under } from '../src/snow/ways.js';
import { SnowState } from '../src/snow/state.js';
const file = n => { const b = readFileSync(new URL(`../${n}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
export function world() {
  const meta = JSON.parse(readFileSync(new URL('../data/baked/terrain.json', import.meta.url))), resort = JSON.parse(readFileSync(new URL('../data/baked/resort.json', import.meta.url))),
    ground = new Ground(meta, new Float32Array(file('data/baked/height_2m.f32')), new Uint8Array(file('data/baked/control_4m.rgba'))).pack().around(new Uint16Array(file('data/baked/peak_10m.u16')), mountain.maps),
    lanes = under(file('data/baked/lanes_8m.f32'), new Uint8Array(file('mountains/les-2-alpes/town/ways.bin')), meta), near = (x, z) => inside(lanes, meta, x, z), traffic = new Traffic(resort), houses = new Float32Array(file('data/baked/buildings.box.f32'));
  return { meta, resort, ground, near, traffic, houses, state: () => new SnowState({ ground, near, traffic, houses }) };
}
