// Puts the board where the film's shadow says the feet are, instead of plumb under the head. node tools/replay/feet.mjs r9 r3 [--ground <folder>]
// Reads tools/replay/feet_<ride>.json (feet.py). The eye never moves. The board keeps its height over the snow. Counted from the head each time, so it may run any number of times;
// run it after `drift` or a new path, and settle.mjs after a new ground.
import fs from 'node:fs';
import { Vector3 } from 'three';
import { decodeRide, encodeRide, sample, stances } from '../../src/replay/format.js';
import { readGround } from './settle.mjs';
const args = process.argv.slice(2),
  at = args.indexOf('--ground'),
  ground = readGround(at < 0 ? undefined : args.splice(at, 2)[1]);
for (const name of args) {
  const file = `public/films/own/${name}.firn`,
    ride = decodeRide(new Uint8Array(fs.readFileSync(file))),
    { hz, slope } = JSON.parse(fs.readFileSync(`tools/replay/feet_${name}.json`)),
    T = ride.tracks,
    p = Float64Array.from(T.position.values),
    snow = Float64Array.from(T.snow.values),
    m = Float64Array.from(T.normal.values),
    up = new Vector3();
  if (ride.source.ground !== ground.name) throw Error(`${name} lies on ground ${ride.source.ground}, not ${ground.name}: run settle.mjs first`);
  let most = 0;
  for (let i = 0; i < p.length / 3; i++) {
    const t = i / T.position.hz,
      k = Math.min(t * hz, slope.length - 1.001),
      j = Math.floor(k),
      s = c => slope[j][c] + (slope[j + 1][c] - slope[j][c]) * (k - j);
    if (stances[sample(T, 'stance', t)] === 'lift') continue;
    const head = Array.from(sample(T, 'headPosition', t)),
      tall = Math.min(Math.max(head[1] - sample(T, 'headSnow', t), 0), 2),
      x = Math.round((head[0] + s(0) * tall) * 2000) / 2000,
      z = Math.round((head[2] + s(1) * tall) * 2000) / 2000,
      h = Math.round(ground.height(x, z) * 2000) / 2000;
    most = Math.max(most, Math.hypot(x - p[i * 3], z - p[i * 3 + 2]));
    p[i * 3 + 1] += h - snow[i];
    [p[i * 3], p[i * 3 + 2], snow[i]] = [x, z, h];
    const n = Math.round(t * T.normal.hz);
    if (n < m.length / 3 && p[i * 3 + 1] - h < 0.15) ground.normal(x, z, up).toArray(m, n * 3);
  }
  Object.assign(T.position, { values: p });
  Object.assign(T.snow, { values: snow });
  Object.assign(T.normal, { values: m });
  fs.writeFileSync(file, new Uint8Array(encodeRide(ride)));
  console.log(`${name}: feet moved by ${most.toFixed(3)} m at most`);
}
