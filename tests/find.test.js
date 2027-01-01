// Whoever types finds: accents, capitals, other tongues, numbers as words, half words, slips, summits, countries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Finder, slips } from '../site/find.js';
import { plain } from '../site/words.js';

const index = JSON.parse(readFileSync(new URL('../public/world/index.json', import.meta.url), 'utf8')),
  one = { id: 'les-2-alpes', name: 'Les 2 Alpes', land: 'FR', lat: 45.007, lon: 6.124 },
  f = new Finder(index, [one]),
  first = (text, n = 1) => f.find(text).slice(0, n).map(h => h.resort.name).join(' | '); // prettier-ignore

test('one spelling for all', () => {
  assert.equal(plain('Les Trois Vallées'), 'les 3 vallees');
  assert.equal(plain('Sankt Anton'), plain('St. Anton'));
  assert.equal(plain("Val d’Isère"), 'val d isere');
});
test('slips are counted as the plain way counts them', () => {
  const plain = (a, b, most) => {
    if (a.length - b.length > most) return most + 1;
    let was2, was = [...Array(a.length + 1).keys()], best = was[a.length]; // prettier-ignore
    for (let j = 1; j <= Math.min(b.length, a.length + most); j++) {
      const now = [j];
      for (let i = 1; i <= a.length; i++) {
        now[i] = Math.min(was[i] + 1, now[i - 1] + 1, was[i - 1] + (a[i - 1] !== b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[i] = Math.min(now[i], was2[i - 2] + 1);
      }
      (was2 = was), (was = now), (best = Math.min(best, now[a.length]));
    }
    return best;
  };
  let x = 5;
  const dice = m => (x = (x * 48271) % 2147483647) % m, word = most => Array.from({ length: 1 + dice(most) }, () => 'abcd'[dice(4)]).join(''); // prettier-ignore
  for (let i = 0; i < 30000; i++) {
    const a = word(9), b = word(11), most = 1 + dice(2); // prettier-ignore
    assert.equal(Math.min(slips(a, b, most), most + 1), Math.min(plain(a, b, most), most + 1), `${a} ${b} ${most}`);
  }
});
test('slips of the finger', () => {
  assert.equal(slips('zermat', 'zermatt', 2), 0); // the beginning of it
  assert.equal(slips('zremat', 'zermatt', 2), 1);
  assert.equal(slips('kitzbuhl', 'kitzbuhel', 2), 1);
});
test('what people type leads to the mountain they mean', () => {
  for (const [text, want, among = 1] of [
    ['3 vallees', /Trois Vallées/], ['three valleys', /Trois Vallées/, 3], ['TROIS VALLÉES', /Trois Vallées/],
    ['val tho', /Val Thorens/], ['val thorens', /^Val Thorens$/], ['zermatt', /Zermatt/], ['vla thorens', /Val Thorens/], ['zermat', /Zermatt/], ['matterhorn', /Zermatt/], ['cervinia', /Cervinia/],
    ['val d isere', /Val d'Isère/], ['tignes', /Tignes/], ['verbier', /Verbier/], ['st anton', /Anton|Arlberg/], ['sankt anton', /Anton|Arlberg/],
    ['chamonix', /Chamonix/], ['whistler', /Whistler/], ['wistler', /Whistler/], ['niseko', /Niseko/], ['ニセコ', /Niseko/], ['jackson hole', /Jackson Hole/], ['courcheval', /Courchevel/],
    ['kitzbuhel', /KitzSki/], ['kitzbühel', /KitzSki/], ['ischgl', /Ischgl/], ['morzine', /Portes du Soleil|Morzine|Gets/], ['grandvalira', /GrandValira/i], ['ski resort zermatt', /Zermatt/],
    ['alpe d huez', /Alpe d'Huez/], ['les deux alpes', /^Les 2 Alpes$/], ['les 2 alpes', /^Les 2 Alpes$/], ['2 alpes', /^Les 2 Alpes$/],
  ]) assert.match(first(text, among), want, text); // prettier-ignore
});
test('a country gives its best known mountains', () => {
  for (const [text, land] of [['japan', 'JP'], ['suisse', 'CH'], ['österreich', 'AT'], ['italia', 'IT'], ['norge', 'NO']]) {
    const all = f.find(text, 12);
    assert.ok(all.length >= 8 && all.every(h => h.resort.lands.includes(land)), text);
  }
});
test('it says why when the name does not', () => {
  assert.equal(f.find('matterhorn')[0].why, 'Matterhorn');
  assert.equal(f.find('zermatt')[0].why, '');
});
test('a mountain with a map takes the place of its line in the list', () => {
  const all = f.find('alpes');
  assert.equal(all[0].resort.ready.id, 'les-2-alpes');
  assert.equal(all.filter(h => /Deux Alpes/.test(h.resort.name)).length, 0);
  assert.ok(all[0].resort.lifts > 20);
});
test('nothing is found for nothing', () => {
  assert.deepEqual(f.find(''), []);
  assert.deepEqual(f.find('qqqxxyz'), []);
});
test('quick enough for every key', () => {
  const all = ['v', 'va', 'val', 'val t', 'val tho', 'vla thornes', 'qqqqqqqq'];
  let best = Infinity; // of five rounds: while other programs hold the machine a single one says nothing (606 ms once, 15 alone)
  for (let n = 0; n < 5; n++) {
    const t = performance.now();
    for (const s of all) f.find(s);
    best = Math.min(best, (performance.now() - t) / all.length);
  }
  assert.ok(best < 60, `${best} ms`);
});
test('smaller resorts on the same map lead to it', () => {
  const g = new Finder(index, [{ id: 'zermatt', name: 'Zermatt', land: 'CH', lat: 45.976, lon: 7.706, holds: ['Zermatt - Breuil-Cervinia', 'Valtournenche'] }]);
  for (const text of ['cervinia', 'valtournenche', 'matterhorn', 'zermatt']) assert.equal(g.find(text)[0].resort.ready?.id, 'zermatt', text);
  assert.equal(g.find('valtournenche')[0].why, 'Valtournenche');
  assert.equal(g.find('valtournenche').filter(h => h.resort.name === 'Valtournenche').length, 0);
});
test('from the globe to the map: a summit whose place everybody knows', () => {
  const { globe, peaks } = JSON.parse(readFileSync(new URL('../public/maps/zermatt/map.json', import.meta.url))),
    u = 7.65861 - globe.at[0], v = 45.97639 - globe.at[1], [x, z] = [globe.x, globe.z].map(c => c[0] + c[1] * u + c[2] * v + c[3] * u * u + c[4] * u * v + c[5] * v * v),
    top = peaks.find(p => p.name === 'Matterhorn'); // prettier-ignore
  assert.ok(Math.hypot(top.x - x, top.z - z) < 60, `${top.x - x} ${top.z - z}`);
});
