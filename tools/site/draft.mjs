// A map.json in the agreed shape out of a mountain's resort.json and heights, only where the baker of the fast map has not made one yet, so that the website has true runs and lifts to show.
//   node tools/site/draft.mjs <id> [force]
import { existsSync, mkdirSync, readFileSync, writeFileSync, openSync, readSync, closeSync } from 'node:fs';
const [, , id = 'les-2-alpes', force] = process.argv,
  out = `public/maps/${id}/map.json`;
if (existsSync(out) && !force && !JSON.parse(readFileSync(out, 'utf8')).draft) throw new Error(`${out} is the real one`);
const { hypot, round, floor, max, min } = Math,
  m = JSON.parse(readFileSync(`mountains/${id}/mountain.json`, 'utf8')),
  at = (m.maps?.at ?? `/mountains/${id}/maps/`).replace(/^\//, ''),
  { width, height, step, west, north } = JSON.parse(readFileSync(at + 'terrain.json', 'utf8')),
  data = JSON.parse(readFileSync(at + 'resort.json', 'utf8')),
  file = openSync(at + 'height_2m.f32', 'r'), rows = new Map(), // prettier-ignore
  row = j => { let r = rows.get(j); if (!r) readSync(file, (r = new Float32Array(width)), 0, width * 4, j * width * 4), rows.set(j, r); return r; }, // prettier-ignore
  up = (x, z) => row(min(max(floor((z - north) / step), 0), height - 1))[min(max(floor((x - west) / step), 0), width - 1)],
  LEVEL = { novice: 'green', easy: 'blue', intermediate: 'red', advanced: 'black', expert: 'black' },
  far = pts => pts.reduce((s, p, i) => (i ? s + hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : 0), 0);
// A run lies in the survey in several pieces. Its length is the longest way down through them, not the sum of all its arms.
const groups = new Map();
for (const p of data.pistes) {
  if (p.kind !== 'downhill' || p.area || !LEVEL[p.level] || p.pts.length < 2) continue;
  const pts = p.pts.map(([x, z]) => [x, +up(x, z).toFixed(1), z]);
  if (pts[0][1] < pts.at(-1)[1] - 3) pts.reverse();
  const k = p.name ? `${p.name}|${LEVEL[p.level]}` : `|${groups.size}`;
  (groups.get(k) ?? groups.set(k, { name: p.name, level: LEVEL[p.level], parts: [] }).get(k)).parts.push({ pts, long: far(pts) });
}
const runs = [];
for (const g of groups.values()) {
  const down = new Map(),
    way = (p, seen = new Set()) => {
      if (down.has(p)) return down.get(p);
      let best = { long: p.long, pts: p.pts };
      for (const q of g.parts) {
        if (q === p || seen.has(q)) continue;
        const [a, b] = [p.pts.at(-1), q.pts[0]];
        if (hypot(a[0] - b[0], a[2] - b[2]) > 45) continue;
        const w = way(q, new Set([...seen, p]));
        if (p.long + w.long > best.long) best = { long: p.long + w.long, pts: [...p.pts, ...w.pts] };
      }
      return down.set(p, best), best;
    },
    best = g.parts.map(p => way(p)).sort((a, b) => b.long - a.long)[0];
  if (!g.name && best.long < 150) continue;
  runs.push({ name: g.name, level: g.level, area: '', len: round(best.long), drop: round(best.pts[0][1] - best.pts.at(-1)[1]), pts: best.pts.filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map(p => [round(p[0]), round(p[1]), round(p[2])]) });
}
runs.sort((a, b) => !a.name - !b.name || a.name.localeCompare(b.name));
runs.forEach((r, n) => (r.n = n));
const lifts = data.lifts.map((l, n) => ({ n, name: l.name, kind: l.kind, seats: +l.seats || 0, len: round(l.pts.reduce((s, p, i) => (i ? s + hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1], p[2] - l.pts[i - 1][2]) : 0), 0)), rise: round(l.pts.at(-1)[1] - l.pts[0][1]), pts: [l.pts[0], l.pts.at(-1)] })), // prettier-ignore
  ends = [...runs.flatMap(r => [r.pts[0][1], r.pts.at(-1)[1]]), ...lifts.flatMap(l => l.pts.map(p => p[1]))];
closeSync(file);
mkdirSync(`public/maps/${id}`, { recursive: true });
writeFileSync(out, JSON.stringify({ draft: true, id, name: m.name, country: m.country ?? 'FR', lat: m.latitude, lon: m.longitude, top: round(max(...ends)), base: round(min(...ends)), runs, lifts, peaks: [], places: m.places ?? [], view: null }));
console.log(out, runs.length, 'runs', runs.filter(r => r.name).length, 'with a name', lifts.length, 'lifts', round(max(...ends)), round(min(...ends)));
