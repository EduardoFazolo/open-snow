// Every ski resort of the world with lifts and runs, small enough to load in a blink: public/world/index.json, read by site/find.js.
//   node tools/world/index.mjs <raw> [fresh]     <raw>: a folder of your own outside the repository, what is there already is not fetched again ("fresh": all of it anew)
// From OpenSkiMap: names, places, heights, lifts and kilometres. From Wikidata: what else people call it, in how many languages somebody wrote about it (the only measure of "well known"
// here, nobody gives marks), and the famous summits close by, so that "matterhorn" finds Zermatt. All by rule, no resort is named in here.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { plain, words } from '../../site/words.js';

const [, , raw, fresh] = process.argv;
if (!raw) throw new Error('node tools/world/index.mjs <raw folder outside the repository> [fresh]');
mkdirSync(raw, { recursive: true });
const AGENT = { 'user-agent': 'ski-index/1.0' },
  { hypot, cos, PI, round, min, max, log2 } = Math,
  file = name => `${raw}/${name}`,
  read = name => JSON.parse(readFileSync(file(name), 'utf8')),
  rest = ms => new Promise(r => setTimeout(r, ms)),
  /** Kilometres between two places on the globe, near enough for neighbours. */
  apart = (a, b) => hypot((a[0] - b[0]) * cos(((a[1] + b[1]) * PI) / 360), a[1] - b[1]) * 111.2;
async function keep(name, get) {
  if (!fresh && existsSync(file(name))) return read(name);
  const r = await get();
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  writeFileSync(file(name), await r.text());
  return read(name);
}
const sparql = q => () =>
  fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { ...AGENT, accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query: q }) });

const [areas, wdResorts, wdPeaks] = await Promise.all([
  keep('ski_areas.geojson', () => fetch('https://tiles.openskimap.org/geojson/ski_areas.geojson', { headers: AGENT })),
  keep('wd_resorts.json', sparql('SELECT ?i ?c ?n WHERE { ?i wdt:P31/wdt:P279* wd:Q130003 . ?i wikibase:sitelinks ?n . OPTIONAL { ?i wdt:P625 ?c } }')),
  keep('wd_peaks.json', sparql('SELECT ?i ?c ?n ?l WHERE { ?i wikibase:sitelinks ?n . FILTER(?n >= 30) ?i wdt:P31 ?t . VALUES ?t { wd:Q8502 wd:Q8072 wd:Q169358 wd:Q332602 wd:Q159954 } ?i wdt:P625 ?c . ?i rdfs:label ?l . FILTER(LANG(?l)="en") }')),
]);

// ---- the resorts
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]+$/u;
/** "ニセコユナイテッド, Niseko United", "Уязы-Тау (Uyazy-Tau)": the name to be shown and the others. Two names in one alphabet in brackets belong together: "Brévent/Flégère (Chamonix)". */
function names(name) {
  const all = [];
  for (const part of name.split(/\s*[,;]\s+/)) {
    const m = /^(.*?)\s*\(\s*(.+?)\s*\)?\s*$/.exec(part);
    if (m && m[1] && LATIN.test(m[1]) !== LATIN.test(m[2])) all.push(m[1], m[2]);
    else all.push(part.trim());
  }
  const best = all.find(n => LATIN.test(n) && /\p{L}/u.test(n)) ?? all[0];
  return [best.replace(/\s+/g, ' '), ...all.filter(n => n !== best)];
}
// What a colour on the sign means differs: a blue run in America is a red one in Europe. Here stands the colour that is really on the signs.
const COLOUR = {
    europe: { novice: 0, easy: 1, intermediate: 2, advanced: 3, expert: 3, extreme: 3 },
    north_america: { novice: 0, easy: 0, intermediate: 1, advanced: 3, expert: 3, extreme: 3 },
    japan: { novice: 0, easy: 0, intermediate: 2, advanced: 3, expert: 3, extreme: 3 },
  },
  ring = g => (g.type === 'Point' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates.flatMap(p => p[0]) : []),
  frame = r => (r.frame ??= r.pts.reduce(([a, b, c, d], [x, y]) => [min(a, x), min(b, y), max(c, x), max(d, y)], [180, 90, -180, -90])),
  inside = (g, [x, y]) =>
    (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).some(([r]) => {
      let on = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
      return on;
    });
const resorts = [];
for (const { geometry, properties: p } of areas.features) {
  if (!p.name || p.status !== 'operating' || !p.activities.includes('downhill')) continue;
  const runs = p.statistics?.runs?.byActivity?.downhill?.byDifficulty ?? {},
    lifts = Object.values(p.statistics?.lifts?.byType ?? {}).reduce((s, l) => s + l.count, 0),
    km = [0, 0, 0, 0];
  let other = 0;
  for (const [k, v] of Object.entries(runs)) {
    const c = COLOUR[p.runConvention]?.[k];
    c === undefined ? (other += v.lengthInKm) : (km[c] += v.lengthInKm);
  }
  const all = km.reduce((a, b) => a + b) + other;
  if (!lifts || !all) continue; // nothing to ride, or nobody has drawn it yet
  const pts = ring(geometry),
    at = p.viewportHint?.center ?? pts[0],
    place = p.places[0],
    [name, ...others] = names(p.name);
  resorts.push({
    geometry, pts, at, name, others, km, all, lifts, wd: p.wikidataID, // prettier-ignore
    base: round(p.statistics.minElevation ?? 0),
    top: round(p.statistics.maxElevation ?? 0),
    lands: [...new Set(p.places.map(q => q.iso3166_1Alpha2))],
    region: (place?.localized?.en?.region ?? '').replace(/ ([DL])'/g, (_, d) => ` ${d.toLowerCase()}'`),
    towns: [...new Set(p.places.map(q => q.localized?.en?.locality).filter(Boolean))],
    land: place?.localized?.en?.country ?? '',
  });
}

// ---- what lies near what: squares of half a degree
const grid = new Map(),
  cell = (x, y) => `${Math.floor(x * 2)},${Math.floor(y * 2)}`;
for (const r of resorts) for (const k of new Set(r.pts.map(q => cell(...q)))) (grid.get(k) ?? grid.set(k, []).get(k)).push(r);
const near = ([x, y], km) => {
  const out = new Map();
  for (let i = -1; i < 2; i++)
    for (let j = -1; j < 2; j++)
      for (const r of grid.get(cell(x + i / 2, y + j / 2)) ?? []) {
        if (out.has(r)) continue;
        const [a, b, c, d] = frame(r),
          off = max(0, (max(a - x, x - c) * cos((y * PI) / 180)) * 111.2, max(b - y, y - d) * 111.2); // from the frame round it: seldom any more to do
        if (off > km) continue;
        const far = !off && inside(r.geometry, [x, y]) ? 0 : r.pts.reduce((m, q) => min(m, apart(q, [x, y])), 1e9);
        if (far <= km) out.set(r, far);
      }
  return [...out].sort((a, b) => a[1] - b[1]);
};

// ---- Wikidata: only what lies at a resort is asked for its names
const rows = t => t.results.bindings.map(b => ({ id: b.i.value.split('/').pop(), n: +b.n.value, label: b.l?.value, at: /Point\((\S+) (\S+)\)/.exec(b.c?.value ?? '')?.slice(1).map(Number) })),
  items = new Map(rows(wdResorts).filter(w => w.at && near(w.at, 8).length).map(w => [w.id, w])),
  peaks = new Map(rows(wdPeaks).filter(w => w.at && near(w.at, 9).some(([r]) => r.all >= 10)).map(w => [w.id, w])),
  known = !fresh && existsSync(file('wd_names.json')) ? read('wd_names.json') : {},
  missing = [...new Set([...items.keys(), ...peaks.keys(), ...resorts.map(r => r.wd).filter(Boolean)])].filter(q => !known[q]);
if (missing.length) {
  console.log(`${missing.length} names to ask Wikidata for`);
  const packs = [];
  for (let i = 0; i < missing.length; i += 50) packs.push(missing.slice(i, i + 50));
  const one = async () => {
    for (let p; (p = packs.shift()); ) {
      const q = new URLSearchParams({ action: 'wbgetentities', format: 'json', props: 'labels|aliases|sitelinks', languages: 'en|fr|de|it|es|ja|zh|ko|ru|nl|pl|pt|sv|nb|cs|sl|fi|ca|rm', ids: p.join('|') });
      for (let k = 0; k < 5; k++) {
        const r = await fetch('https://www.wikidata.org/w/api.php?' + q, { headers: AGENT }), told = r.ok && (await r.json());
        if (!told?.entities) { await rest(1000 * Math.min(+r.headers.get('retry-after') || 2 + k * 2, 15)); continue; } // prettier-ignore
        for (const [id, e] of Object.entries(told.entities)) known[id] = { n: Object.keys(e.sitelinks ?? {}).length, l: [...new Set([...Object.values(e.labels ?? {}), ...Object.values(e.aliases ?? {}).flat()].map(x => x.value))] };
        break;
      }
    }
  };
  await Promise.all([one(), one()]); // two at a time: with more it says no
  writeFileSync(file('wd_names.json'), JSON.stringify(known));
}

// ---- which page of Wikidata is which resort: the number OpenStreetMap gives, else the nearest whose rare words agree
const often = new Map();
for (const r of resorts) for (const w of new Set(words([r.name, ...r.others].join(' ')))) often.set(w, (often.get(w) ?? 0) + 1);
const rare = w => w.length > 2 && !/^\d+$/.test(w) && (often.get(w) ?? 0) < 12;
for (const r of resorts) (r.fame = known[r.wd]?.n ?? 0), (r.also = [...(known[r.wd]?.l ?? [])]);
const given = new Set(resorts.map(r => r.wd));
for (const w of items.values()) {
  const labels = known[w.id]?.l ?? [],
    said = new Set(labels.flatMap(l => words(l)).filter(rare));
  if (!said.size || given.has(w.id)) continue;
  const hit = near(w.at, 8)
    .map(([r, d]) => ({ r, d, same: words([r.name, ...r.others].join(' ')).filter(x => said.has(x)).length }))
    .filter(h => h.same)
    .sort((a, b) => b.same - a.same || words(a.r.name).length - words(b.r.name).length || a.d - b.d)[0];
  if (hit) (hit.r.fame = max(hit.r.fame, w.n)), hit.r.also.push(...labels);
}
// ---- famous summits: the two largest resorts at their feet
for (const p of peaks.values()) for (const [r] of near(p.at, 9).filter(([r]) => r.all >= 10).sort((a, b) => b[0].all - a[0].all).slice(0, 2)) (r.peaks ??= []).push({ name: p.label, n: p.n, l: known[p.id]?.l ?? [] });
// ---- the larger one it is part of: Val Thorens lies in Les Trois Vallées
const large = resorts.filter(r => r.geometry.type !== 'Point').sort((a, b) => a.all - b.all);
for (const r of resorts) {
  const [x, y] = r.at;
  r.part = large.find(o => o !== r && o.all > r.all * 1.25 && x > frame(o)[0] && x < frame(o)[2] && y > frame(o)[1] && y < frame(o)[3] && plain(o.name) !== plain(r.name) && inside(o.geometry, r.at));
}

// ---- in order of how well known they are: this order decides wherever a word fits several
// A whole village counts as much as a resort here (its page is in more languages), so more than 25 languages say no more; a famous summit at its foot is worth a third of its own.
const fame = r => max(min(r.fame, 25), min(max(0, ...(r.peaks ?? []).map(p => p.n)) / 3, 25)),
  score = r => 1.2 * log2(1 + r.all) + 0.7 * log2(1 + fame(r)) + 0.25 * log2(1 + r.lifts);
resorts.sort((a, b) => score(b) - score(a));
// The same resort drawn twice (one name, close by): the larger one stays.
const seen = new Map(),
  list = resorts.filter(r => {
    const k = plain(r.name), all = seen.get(k) ?? seen.set(k, []).get(k);
    if (all.some(o => apart(o.at, r.at) < 12)) return false;
    return all.push(r);
  });
const at = new Map(list.map((r, i) => [r, i])),
  lands = {}, regions = [], place = new Map(); // prettier-ignore
for (const r of list) {
  r.lands.forEach(c => c && (lands[c] ??= 0));
  if (!place.has(r.region)) place.set(r.region, regions.push(r.region) - 1);
}
const tongues = ['en', 'fr', 'de', 'it', 'es', 'ja', 'nl', 'pt', 'sv', 'pl'].map(l => new Intl.DisplayNames(l, { type: 'region' }));
for (const c in lands) lands[c] = [...new Set(tongues.map(t => t.of(c)))];
/** Only names that bring a word nobody would find it by otherwise, the shortest first. */
function more(r) {
  const have = new Set(words(r.name)), out = [];
  const add = (l, most) => {
    let n = 0;
    for (const s of [...new Set(l)].sort((a, b) => a.length - b.length)) {
      const w = words(s).filter(x => !have.has(x));
      if (!w.length || n >= most) continue;
      w.forEach(x => have.add(x));
      out.push(s), n++;
    }
  };
  add(r.others, 6);
  add(r.also, 7);
  add(r.towns, 10);
  return out;
}
const near2 = r => (r.peaks ?? []).sort((a, b) => b.n - a.n).slice(0, 3).map(p => {
  const have = new Set(words(p.name));
  return [p.name, ...p.l.filter(l => LATIN.test(l) && words(l).some(w => !have.has(w) && have.add(w))).slice(0, 4)].join('|');
}); // prettier-ignore
const tidy = a => { while (a.length && (a.at(-1) === 0 || a.at(-1) === '' || a.at(-1)?.length === 0 || a.at(-1) === -1)) a.pop(); return a; }; // prettier-ignore
const out = {
  made: new Date().toISOString().slice(0, 10),
  credit: '© OpenStreetMap contributors, OpenSkiMap (ODbL). Other names: Wikidata (CC0).',
  row: 'name, countries, region, longitude, latitude, base m, top m, lifts, km of [green, blue, red, black], km in all, row of the larger one it is part of, other names, summits near',
  lands,
  regions,
  resorts: list.map(r => tidy([r.name, r.lands.join(' '), place.get(r.region), +r.at[0].toFixed(3), +r.at[1].toFixed(3), r.base, r.top, r.lifts, r.km.map(k => (k < 10 ? +k.toFixed(1) : round(k))), r.all < 10 ? +r.all.toFixed(1) : round(r.all), at.get(r.part) ?? -1, more(r).join('|'), near2(r)])),
};
mkdirSync('public/world', { recursive: true });
const text = JSON.stringify(out);
writeFileSync('public/world/index.json', text);
console.log(`${list.length} resorts in ${Object.keys(lands).length} countries, ${(text.length / 1024) | 0} KB, ${(gzipSync(text).length / 1024) | 0} KB packed`);
console.log(list.slice(0, 40).map(r => `${r.name} (${r.fame})`).join(', '));
