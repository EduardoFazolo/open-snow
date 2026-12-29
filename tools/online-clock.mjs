// Reads what the pictures cost on the other machine: the `clock` lines that tools/online.mjs wrote into told.log, with every pass of the chip under the file and line that asked for it.
//   npx vite build --sourcemap hidden && node tools/online-clock.mjs [dist] [how many of the last measurements 1] [rows 40]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';
const [, , dist = 'dist', last = 1, rows = 40] = process.argv, maps = new Map();
const place = at => {
  const [, file, line, col] = /^(.+\.js):(\d+):(\d+)$/.exec(at) ?? [];
  if (!file) return null;
  if (!maps.has(file)) {
    const f = join(dist, 'assets', file + '.map');
    maps.set(file, existsSync(f) ? new SourceMapConsumer(JSON.parse(readFileSync(f, 'utf8'))) : null);
  }
  const p = maps.get(file)?.originalPositionFor({ line: +line, column: +col - 1 });
  return p?.source ? `${p.source.replace(/^.*?(src|node_modules|tools)\//, (m, d) => (d === 'node_modules' ? '~' : ''))}:${p.line}` : at;
};
if (!readdirSync(join(dist, 'assets')).some(f => f.endsWith('.map'))) console.log('no source maps here: places stay as they are in the built code');
const said = readFileSync(join(dist, 'told.log'), 'utf8').split('\n').filter(l => l.includes('"kind":"clock"')).slice(-last);
for (const l of said) {
  const { text: c } = JSON.parse(l.slice(9)), by = new Map(), mean = s => (s.split(' ').reduce((a, x) => a + +x, 0) / s.split(' ').length).toFixed(1);
  console.log(`\n${l.slice(0, 8)} ${c.agent.slice(12, 50)} ${c.size} ${c.level} ${c.mode} ${c.kmh} km/h\n  ${(1000 / mean(c.between)).toFixed(0)} FPS: a picture every ${mean(c.between)} ms, the page works ${mean(c.page)} ms, the chip ${c.chip.toFixed(1)} ms in ${c.passes} passes\n  between ${c.between}\n  page    ${c.page}`);
  for (const [ms, n, most, draw, label, where] of c.by) {
    const own = where.split(' ').map(place).filter(x => x && !x.startsWith('~') && !x.startsWith('src/onesend') && !x.startsWith('onesend')).slice(0, 3).join(' < '), key = `${draw ? 'draw   ' : 'compute'} ${own || label || where}`, r = by.get(key) ?? [0, 0, 0];
    by.set(key, [r[0] + ms, r[1] + n, Math.max(r[2], most)]);
  }
  for (const [k, r] of [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, rows)) console.log(`${r[0].toFixed(2).padStart(8)} ms ${r[1].toFixed(1).padStart(5)} x  longest ${r[2].toFixed(1).padStart(5)}  ${k}`);
}
