// foot.mjs <mountain>: how low it is ridden, from its finished maps. A twentieth of all its runs, by length, lies lower than `foot` in mountain.json; valley mist and clouds count from there
// (`air` in src/mountain.js). By the woods alone Vail and Hakuba would lie in the mist with all their villages: there the woods go on high above the valley.   make.mjs calls it after `finish`.
import { openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function foot(own, maps) {
  const was = readFileSync(own, 'utf8');
  if (/"foot":/.test(was)) return null;
  const { pistes } = JSON.parse(readFileSync(join(maps, 'resort.json'), 'utf8')),
    t = JSON.parse(readFileSync(join(maps, 'terrain.json'), 'utf8')),
    file = openSync(join(maps, 'height_2m.f32')),
    cell = new Float32Array(1),
    all = [];
  for (const { pts } of pistes)
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]],
        col = Math.floor(((a[0] + b[0]) / 2 - t.west) / 2),
        row = Math.floor(((a.at(-1) + b.at(-1)) / 2 - t.north) / 2);
      if (col < 0 || row < 0 || col >= t.width || row >= t.height) continue;
      readSync(file, cell, 0, 4, (row * t.width + col) * 4);
      all.push([cell[0], Math.hypot(a[0] - b[0], a.at(-1) - b.at(-1))]);
    }
  if (!all.length) return null;
  all.sort((a, b) => a[0] - b[0]);
  let left = all.reduce((sum, [, long]) => sum + long, 0) / 20,
    k = 0;
  while (k < all.length - 1 && (left -= all[k][1]) > 0) k++;
  const high = Math.round(all[k][0] / 10) * 10;
  writeFileSync(own, was.replace(/\n( *)"maps":/, (_, gap) => `\n${gap}"foot": ${high},\n${gap}"maps":`));
  console.log(`a twentieth of the runs lies below ${high} m`);
  return high;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) foot(`mountains/${process.argv[2]}/mountain.json`, `mountains/${process.argv[2]}/maps`);
