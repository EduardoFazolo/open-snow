// first.mjs <port> <mountain>: the two first parcels of a mountain, one for a tall picture and one for a wide one: which tiles there are, and those its first view needs, coarse ones first.
// The page itself says which: it is opened at the size of a phone and of a computer.
// And the first view itself as a small picture, first.webp and firsttall.webp, which stands on the screen until the map is whole. It shows more to every side than a screen needs: map.html lays it where it belongs.
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import puppeteer from '../chrome.mjs';
const [port, id] = process.argv.slice(2),
  at = new URL(`../../public/maps/${id}/`, import.meta.url),
  read = f => readFileSync(new URL(f, at)),
  { runs, lifts, peaks, places, ...about } = JSON.parse(read('map.json')),
  tiles = JSON.parse(read('tiles.json')),
  index = Object.entries(tiles).flatMap(([l, list]) => list.flatMap(t => [Number(l), ...t.map(Math.round)])),
  file = k => read(`t/${k.split('/')[0]}/${k.split('/').slice(1).join('_')}.bin`),
  hash = createHash('sha1');
for (let i = 0; i < index.length; i += 5) hash.update(file(index.slice(i, i + 3).join('/')));
const stamp = hash.digest('hex').slice(0, 8);
function pack(name, keys) {
  const parts = keys.map(file), head = deflateRawSync(JSON.stringify({ about, stamp, index, tiles: keys.flatMap((k, i) => [k, parts[i].length]) }), { level: 9 }), long = Buffer.alloc(4); // prettier-ignore
  long.writeUInt32LE(head.length);
  const all = Buffer.concat([long, head, ...parts]);
  writeFileSync(new URL(name, at), all);
  console.log(name, keys.length, 'tiles', head.length, 'bytes of head,', all.length, 'in all');
}
const bare = ['0/0/0'],
  shapes = { 'tall.bin': { width: 390, height: 844, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, 'wide.bin': { width: 1440, height: 900, deviceScaleFactor: 2 } };
for (const name of Object.keys(shapes)) pack(name, bare);
const browser = await puppeteer.launch({ headless: true, args: ['--use-angle=metal', '--mute-audio'] });
try {
  for (const [name, viewport] of Object.entries(shapes)) {
    const page = await browser.newPage(), told = new Set();
    page.on('pageerror', e => !told.has(e.message) && told.add(e.message) && console.log('page:', e.message));
    page.on('console', m => m.type() === 'error' && console.log('console:', m.text()));
    await page.setViewport(viewport);
    await page.goto(`http://localhost:${port}/tools/map/try.html?m=${id}&words=0&hour=${about.hour ?? 15}`);
    await page.waitForFunction('window.ready', { timeout: 40000 });
    pack(name, await page.evaluate(() => [...map.tiles.all.values()].filter(t => t.state === 2).sort((a, b) => a.l - b.l || b.need - a.need).map(t => t.key))); // prettier-ignore
    await page.close();
  }
  for (const [name, width, height, half] of [['first.webp', 2600, 1000, 0.4663], ['firsttall.webp', 868, 1400, 0.75]]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    await page.goto(`http://localhost:${port}/tools/map/try.html?m=${id}&words=0&hour=${about.hour ?? 15}&lens=${(Math.atan(half) * 360) / Math.PI}`);
    await page.waitForFunction('window.ready', { timeout: 40000 });
    await new Promise(r => setTimeout(r, 1200)); // the last tiles have faded in
    const path = new URL(name, at).pathname;
    await page.screenshot({ path, type: 'webp', quality: 56 });
    console.log(name, statSync(path).size, 'bytes');
    await page.close();
  }
} finally {
  await browser.close();
}
