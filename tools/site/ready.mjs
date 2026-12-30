// site/ready.json: the mountains that have a map, in few words, so that the front page has them at once. Run it after a new map.json (the fast map's baker) or a new line in mountains/index.json.
//   node tools/site/ready.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const read = f => JSON.parse(readFileSync(f, 'utf8')),
  play = read('mountains/index.json'),
  has = existsSync('public/maps') ? readdirSync('public/maps').filter(id => existsSync(`public/maps/${id}/map.json`)) : [],
  world = read('public/world/index.json').resorts,
  /** The listed resorts whose own middle lies on this map, no further than 1.5 km from one of its runs or lifts: whoever looks for one of them is led here. */
  held = m => {
    const on = [...m.runs, ...m.lifts].flatMap(r => (r.parts ?? [r.pts]).flat()), {at, x, z} = m.globe;
    return world.filter(([, , , lon, lat]) => {
      const u = lon - at[0], v = lat - at[1], [X, Z] = [x, z].map(c => c[0] + c[1] * u + c[2] * v + c[3] * u * u + c[4] * u * v + c[5] * v * v);
      return Math.abs(u) + Math.abs(v) < 0.5 && on.some(p => Math.hypot(p[0] - X, p[2] - Z) < 1500);
    }).map(r => r[0]); // prettier-ignore
  },
  order = id => (play.includes(id) ? play.indexOf(id) : 99),
  list = has.sort((a, b) => order(a) - order(b) || a.localeCompare(b)).map(id => {
    const m = read(`public/maps/${id}/map.json`), km = [0, 0, 0, 0], own = `mountains/${id}/mountain.json`; // prettier-ignore
    for (const r of m.runs) if (r.level !== 'free') km[['green', 'blue', 'red', 'black'].indexOf(r.level)] += r.len / 1000;
    return {
      id, name: m.name, land: m.country, lat: +m.lat.toFixed(3), lon: +m.lon.toFixed(3), top: m.top, base: m.base, lifts: m.lifts.length, runs: m.runs.filter(r => r.level !== 'free').length, km: km.map(k => +k.toFixed(1)),
      long: Math.round(km.reduce((a, b) => a + b)), hours: existsSync(own) ? read(own).hours : undefined, hour: m.hour, play: play.includes(id), holds: held(m), pictures: ['wide', 'tall', 'card', 'map', 'maptall'].filter(k => existsSync(`public/maps/${id}/${k}.webp`)),
    }; // prettier-ignore
  });
writeFileSync('site/ready.json', '[\n' + list.map(m => '  ' + JSON.stringify(m)).join(',\n') + '\n]\n');
console.log(list.map(m => `${m.id}: ${m.runs} runs, ${m.long} km, ${m.lifts} lifts, ${m.pictures}`).join('\n') || 'no mountain has a map yet');
