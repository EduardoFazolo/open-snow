// What the films show beside the runs and what stands there all winter: nets, boards, barriers, signs, pads, real poles, guns and lances.
// Free riding gets the same things. No people, no tracks, nothing that only stood there for a while.
//   node tools/replay/lasting.mjs [out.json]      the newest film first; an older film only adds what the newer one has nothing like nearby
import { readFileSync, writeFileSync } from 'node:fs';
const FILMS = ['r9', 'r3'],
  NOT = new Set(['person', 'crowd', 'tracks', 'stick', 'cap']);
const middle = o => (o.pts ? [0, 1].map(k => o.pts.reduce((s, p) => s + p[k], 0) / o.pts.length) : [o.x, o.z]);
// one and the same thing seen in two films lies up to this far apart
const near = o => (o.pts || o.type === 'barriers' ? 60 : ['pole', 'stake'].includes(o.type) ? 6 : 25);
const all = [];
for (const film of FILMS) {
  const before = [...all];
  for (const o of JSON.parse(readFileSync(new URL(`./props/${film}.json`, import.meta.url))).things) {
    if (o.during || NOT.has(o.type)) continue;
    const [x, z] = middle(o);
    if (before.some(q => q.type === o.type && Math.hypot(middle(q)[0] - x, middle(q)[1] - z) < near(o))) continue;
    all.push(o.type === 'terrace' ? { ...o, people: 0 } : o);
  }
}
const out = process.argv[2] ?? new URL('../../mountains/les-2-alpes/built/lasting.json', import.meta.url);
writeFileSync(out, '[\n' + all.map(o => '  ' + JSON.stringify(o)).join(',\n') + '\n]\n');
const count = {};
for (const o of all) count[o.type] = (count[o.type] ?? 0) + 1;
console.log(all.length, 'lasting things', count);
