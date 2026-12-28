// Reads what the flight recorder of the game saved (F9 on localhost, src/flight.js) and names what made pictures late, dearest first.
//   node tools/check/flight.mjs <flight.json> [1.25] [12]     late: so many times the usual picture round it; how many of the worst are told one by one
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { blame, costs } from '../../src/flight.js';
const pad = (v, n = 7, d = 1) => v.toFixed(d).padStart(n);
/** The same in words. */
export const words = (b, worst = 12) => {
  const out = [`${b.pictures} pictures, ${b.fps.toFixed(1)} FPS on the whole; middle ${b.mid.toFixed(1)} ms, slowest hundredth ${b.p99.toFixed(1)} (x ${(b.p99 / b.mid).toFixed(2)}), longest ${b.most.toFixed(1)} (x ${(b.most / b.mid).toFixed(2)}); late: ${b.late.length}`];
  if (b.causes.length) out.push('ms lost  times  worst  why');
  for (const [why, ms, n, most] of b.causes.slice(0, 20)) out.push(`${pad(ms, 7, 0)}${String(n).padStart(7)}  x${pad(most, 4)}  ${why}`);
  for (const l of [...b.late].sort((x, y) => y.gap - y.usual - x.gap + x.usual).slice(0, worst))
    out.push(`  ${(l.t / 1000).toFixed(1)} s: ${l.gap.toFixed(1)} ms for ${l.usual.toFixed(1)}, page ${l.js.toFixed(1)}, chip ${l.chip.toFixed(1)}, ${l.speed.toFixed(0)} km/h at ${l.x.toFixed(0)},${l.z.toFixed(0)}: ${l.why}`, `      ${[...l.more.map(([k, v]) => `${k} +${v.toFixed(1)}`), ...l.passes.map(([k, v]) => `${k} +${v.toFixed(1)}`), ...l.seen].join(', ')}`);
  return out.join('\n');
};
/** What the things that do not happen in every picture add to those in which they do. */
export const dear = d => `pictures with ... take longer (chip, page): ${costs(d).map(([name, chip, page, share]) => `${name} ${chip.toFixed(1)}, ${page.toFixed(1)} (${(share * 100).toFixed(0)} %)`).join('; ')}`;
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  console.log(words(blame(d, +(process.argv[3] ?? 1.25)), +(process.argv[4] ?? 12)) + '\n' + dear(d));
}
