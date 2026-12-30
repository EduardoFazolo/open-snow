// The land as lines of equal height (tools/site/lines.mjs), and the front page as text (site/page.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { lines, slim, trace } from '../tools/site/lines.mjs';
import { head, page } from '../site/page.js';
const { hypot, max, min } = Math,
  n = 80,
  cone = (x, y) => 40 - hypot(x - 39.3, y - 40.7),
  json = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));

test('round a cone every line is one closed ring at its own height', () => {
  for (const h of [5.2, 12, 25]) {
    const all = trace(cone, n, h + 0.013);
    assert.equal(all.length, 1);
    assert.deepEqual(all[0][0], all[0].at(-1));
    for (const [x, y] of all[0]) assert.ok(Math.abs(cone(x, y) - h) < 0.12, `${x} ${y}`);
  }
});
test('a line that leaves the land begins and ends at its edge, and a saddle does not join two hills', () => {
  const [slope, ...more] = trace((x, y) => x + y * 0.31, n, 30.013);
  assert.equal(more.length, 0);
  for (const [x, y] of [slope[0], slope.at(-1)]) assert.ok(min(x, y, n - 1 - x, n - 1 - y) < 1e-9);
  const two = (x, y) => max(20 - hypot(x - 20, y - 20), 20 - hypot(x - 58, y - 58));
  assert.equal(trace(two, n, 8.013).length, 2);
});
test('fewer points, none of them far off', () => {
  const ring = trace(cone, n, 12.013)[0], few = slim(ring, 0.1); // prettier-ignore
  assert.ok(few.length < ring.length / 3);
  for (const [x, y] of ring) {
    const off = min(...few.slice(1).map(([bx, by], i) => { const [ax, ay] = few[i], u = bx - ax, v = by - ay, t = min(max(((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1), 0), 1); return hypot(x - ax - t * u, y - ay - t * v); })); // prettier-ignore
    assert.ok(off <= 0.1001, off);
  }
});
test('the picture is one small file with a stronger line every so often', () => {
  const svg = lines(Array.from({ length: n * n }, (_, i) => 100 * cone(i % n, Math.floor(i / n))), n, { step: 100, bold: 500 });
  assert.equal(svg.match(/<path/g).length, 2);
  assert.ok(!/NaN|undefined/.test(svg) && svg.length < 60000);
});

const ready = json('../site/ready.json'),
  front = json('../site/front.json');
test('a mountain more in the list is one more on the front page, picture, choice and all', () => {
  const more = page({ ready: [...ready, { ...ready[0], id: 'one-more', name: 'One & More' }], front, from: ['ign'] }),
    count = (s, q) => s.split(q).length - 1;
  assert.equal(count(more, 'class="card"'), ready.length + 1);
  assert.equal(count(more, 'data-id="one-more"'), 1);
  assert.ok(more.includes('One &#38; More') && !more.includes('One & More'));
  assert.ok(!/undefined|\[object|NaN/.test(more + head(front)));
});
test('the first screen shows a mountain that can be opened, and its pictures are small', () => {
  assert.ok(ready.some(m => m.id === front.id));
  for (const [f, most] of [['front.webp', 130], ['fronttall.webp', 90], ['lines.svg', 90]]) assert.ok(statSync(new URL(`../public/maps/${front.id}/${f}`, import.meta.url)).size < most * 1024, f); // prettier-ignore
  assert.ok(head(front).length < 6000);
  for (const v of [front.wide, front.tall]) assert.ok(v.peak > 0.1 && v.peak < 0.6 && v.lens > 20);
});
test('every film of the game is small, and in a form that phones can play', () => {
  const films = [...page({ ready, front, from: [] }).matchAll(/data-film="(\w+)"/g)].map(m => m[1]);
  assert.ok(films.length > 2);
  for (const f of films) {
    const at = k => new URL(`../public/site/film/${f}.${k}`, import.meta.url);
    for (const k of ['webm', 'mp4']) assert.ok(statSync(at(k)).size < 2e6, `${f}.${k}`);
    assert.ok(statSync(at('webp')).size < 130 * 1024, f);
    const b = readFileSync(at('mp4')), i = b.indexOf('avcC'); // prettier-ignore
    assert.ok(i > 0 && b[i + 5] <= 100, `${f}.mp4: yuv420p, or an iPhone shows nothing`); // the profile; 244 is 4:4:4
    assert.ok(b.indexOf('moov') < b.indexOf('mdat'), `${f}.mp4: -movflags +faststart`);
  }
});
