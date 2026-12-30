// The search: every resort of public/world/index.json (tools/world/index.mjs), found while one types, in any spelling. No page in here, only names and numbers (tests/find.test.js).
import { plain, words } from './words.js';
const { min, abs, log2, hypot, cos, PI } = Math,
  FILLER = new Set(['ski', 'skiing', 'skigebiet', 'snowboard', 'snowboarding', 'resort', 'resorts', 'station', 'mountain', 'mountains', 'map', 'the', 'in', 'of', 'near', 'at', 'and']),
  WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u; // no gaps between their words: found anywhere inside

let was2 = [], was = [], now = []; // prettier-ignore; the same three lists for every word: a misspelt name is held against 60 000 of them at every key
/** Letters to change, add, leave out or swap to get from a to the beginning of b; more than `most` counts as too many. */
export function slips(a, b, most) {
  const n = a.length;
  if (n - b.length > most) return most + 1;
  for (let i = 0; i <= n; i++) was[i] = i;
  let best = n, low = 0; // prettier-ignore; low: the least of the row before
  for (let j = 1; j <= min(b.length, n + most); j++) {
    const c = b.charCodeAt(j - 1), d = j > 1 ? b.charCodeAt(j - 2) : -1; // prettier-ignore
    let v = (now[0] = j), least = j, last = -1; // prettier-ignore
    for (let i = 1; i <= n; i++) {
      const l = a.charCodeAt(i - 1);
      v = min(was[i] + 1, v + 1, was[i - 1] + (l === c ? 0 : 1));
      if (i > 1 && l === d && last === c) v = min(v, was2[i - 2] + 1);
      now[i] = v;
      last = l;
      if (v < least) least = v;
    }
    if (v < best) best = v;
    if (least > most && low >= most) break; // it can only become more
    low = least;
    const free = was2;
    (was2 = was), (was = now), (now = free);
  }
  return best;
}
/** How well a typed word fits one of these, 0 is exact, 9 not at all. loose: slips of the finger are forgiven. */
function fits(t, list, loose) {
  const wide = WIDE.test(t);
  loose &&= t.length > 2 && !/\d/.test(t);
  let best = 9;
  for (const w of list) {
    let c = 9;
    if (w === t) c = 0;
    else if (w.startsWith(t)) c = 0.25 + 0.25 * (1 - t.length / w.length);
    else if (wide ? w.includes(t) : t.length > 3 && w.includes(t)) c = 0.9;
    else if (loose) {
      // Another first letter must be one of fewer slips; a word of three letters allows neither that nor another length. Most words need no counting then.
      const first = w[0] === t[0], most = (t.length > 6 ? 2 : 1) - !first; // prettier-ignore
      if (most && (t.length > 3 || (first && w.length === t.length))) {
        const n = slips(t, w, most);
        if (n <= most) c = first ? 1 + n * 0.6 : 2.4;
      }
    }
    if (c < best && !(best = c)) break;
  }
  return best;
}

/** One line of the index as a thing with names. */
function open(row, i, all) {
  const [name, lands, region, lon, lat, base, top, lifts, km = [], long = 0, part = -1, also = '', peaks = []] = row;
  return {
    name, lon, lat, base, top, lifts, long, i,
    km: [0, 1, 2, 3].map(k => km[k] ?? 0),
    lands: lands ? lands.split(' ') : [],
    region: all.regions[region] ?? '',
    part: part < 0 ? null : part,
    also: also ? also.split('|') : [],
    peaks: peaks.map(p => p.split('|')),
  }; // prettier-ignore
}
/**
 * index: what the file says. ready: the mountains that have a map ({ id, name, lat, lon, ... } of site/ready.json); each is laid on the resort it is, and stands before equals.
 */
export class Finder {
  constructor(index, ready = []) {
    this.lands = index.lands;
    this.resorts = index.resorts.map((r, i) => open(r, i, index));
    for (const m of ready) {
      const r = this.#same(m);
      if (r) Object.assign(r, { ready: m, also: [r.name, ...r.also], name: m.name });
      else this.resorts.push({ km: m.km ?? [0, 0, 0, 0], long: m.long ?? 0, lands: [m.land].filter(Boolean), region: '', part: null, also: [], peaks: [], ...m, i: 0, ready: m });
    }
    // Smaller resorts on the same map lead to it: their names, villages and summits become its own.
    for (const r of this.resorts.filter(r => r.ready?.holds)) {
      const { holds } = r.ready, on = o => o !== r && !o.ready && holds.includes(o.name) && hypot(o.lon - r.lon, o.lat - r.lat) < 0.5; // prettier-ignore
      for (const o of this.resorts.filter(on)) (o.held = r), r.also.push(o.name, ...o.also), r.peaks.push(...o.peaks), (r.lands = [...new Set([...r.lands, ...o.lands])]); // prettier-ignore
    }
    this.landWords = Object.fromEntries(Object.entries(index.lands).map(([c, names]) => [c, [...new Set(names.flatMap(words))]]));
    for (const r of this.resorts) {
      const up = r.part === null ? null : this.resorts[r.part];
      r.up = up;
      r.own = words(r.name);
      r.plain = r.own.join(' ');
      // the rows of words he may mean, and what each costs more than the name itself
      r.rows = [
        [r.own, 0],
        [[...new Set(r.also.flatMap(words))], 0.5],
        [[...new Set([...(up ? [up.name, ...up.also].flatMap(words) : []), ...r.peaks.flat().flatMap(words)])], 1.1],
        [[...words(r.region), ...r.lands.flatMap(c => this.landWords[c] ?? [])], 1.3],
      ];
    }
  }
  /** The resort a finished mountain is: within 12 km the one that shares most of its name, else the largest. */
  #same(m) {
    const own = new Set(words(m.name));
    let best = null, most = 0; // prettier-ignore
    for (const r of this.resorts) {
      const far = hypot((r.lon - m.lon) * cos((m.lat * PI) / 180), r.lat - m.lat) * 111.2;
      if (r.ready || far > 12) continue;
      const mine = [r.name, ...r.also].flatMap(words), n = [...own].filter(w => w.length > 1 && mine.includes(w)).length * 2 + log2(1 + r.long) / 9 - far / 12; // prettier-ignore
      if (n > most) (most = n), (best = r);
    }
    return best;
  }
  /** The best known ones, those with a map first. */
  known(max = 8) {
    return this.resorts.filter(r => !r.held).sort((a, b) => !!b.ready - !!a.ready || a.i - b.i).slice(0, max).map(resort => ({ resort })); // prettier-ignore
  }
  /** [{ resort, why }]: why is another name, a village or a summit he typed, when that is not in the name itself. */
  find(text, max = 40) {
    const typed = words(text), said = typed.filter(t => !FILLER.has(t)), wanted = said.length ? said : typed; // prettier-ignore
    if (!wanted.length) return [];
    const strict = this.#look(wanted, text, false);
    // Slips are forgiven only when the letters as they stand lead nowhere good
    const list = strict.length ? strict : this.#look(wanted, text, true);
    return list.sort((a, b) => a.cost - b.cost).slice(0, max).map(h => ({ resort: h.resort, why: this.#why(h.resort, wanted) })); // prettier-ignore
  }
  #look(wanted, text, loose) {
    const whole = plain(text), out = []; // prettier-ignore
    for (const r of this.resorts) {
      if (r.held) continue;
      let cost = 0;
      for (const t of wanted) {
        let best = 9;
        for (const [list, more] of r.rows) {
          if (more >= best) break;
          best = min(best, fits(t, list, loose) + more);
        }
        if ((cost += best) >= 9) break;
      }
      if (cost >= 9) continue;
      cost /= wanted.length;
      if (r.plain === whole) cost -= 0.5;
      else if (r.plain.startsWith(whole)) cost -= 0.25;
      out.push({ resort: r, cost: cost + 0.13 * log2(1 + r.i) - (r.ready ? 0.45 : 0) });
    }
    return out;
  }
  #why(r, wanted) {
    const missing = wanted.filter(t => fits(t, r.own, false) > 1);
    if (!missing.length) return '';
    const hit = names => names.find(n => { const w = words(n); return missing.every(t => fits(t, w, true) < 2.5); }); // prettier-ignore
    const peak = r.peaks.find(p => hit(p));
    return peak ? peak[0] : (hit(r.also) ?? '');
  }
}
/** Where he may go instead: the nearest mountains that have a map. */
export const nearest = (r, ready) =>
  ready.map(m => ({ ...m, far: hypot((r.lon - m.lon) * cos((abs(m.lat + r.lat) * PI) / 360), r.lat - m.lat) * 111.2 })).sort((a, b) => a.far - b.far); // prettier-ignore
