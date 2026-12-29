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
if (last === 'bench') {
  // the last run of tools/online-bench.js: every way beside the ride as it is
  const lines = readFileSync(join(dist, 'told.log'), 'utf8').split('\n').filter(l => l.includes('"kind":"bench"')).map(l => JSON.parse(l.slice(9))), run = lines.slice(lines.findLastIndex(l => l.what === 'start')), usual = {};
  for (const { what, text: c } of run) {
    if (what === 'start') { console.log(c.agent, c.size, c.level); continue; }
    if (what === 'page') { for (const k of ['own', 'whole']) if (c[k]) { console.log(`\n${k}: ${c.samples ? `${c.samples} samples in ${c.pictures} pictures, ${c.idle} of them idle` : ''}`); for (const [w, n] of c[k].slice(0, rows)) { const [name, at] = w.split(' '); console.log(`${String(n).padStart(6)}  ${name.padEnd(14)} ${at ? place(at) : ''}`); } } if (c.error) console.log(c.error); continue; }
    if (!c.name) { console.log(what, JSON.stringify(c)); continue; }
    if (c.name === 'as it is') usual[what] = c;
    console.log(`${what.padEnd(8)} chip ${String(c.chip).padStart(6)} ms ${usual[what] && usual[what] !== c ? (c.chip - usual[what].chip).toFixed(1).padStart(6) : '      '}   page ${c.page} + ${c.sim}   ${c.name}${c.name.startsWith('as it') || c.name.startsWith('smoothing') || c.name.startsWith('scene at') ? '\n' + Object.entries(c.by).map(([k, v]) => `           ${v.toFixed(2).padStart(6)}  ${k}`).join('\n') : ''}`);
  }
  process.exit();
}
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
