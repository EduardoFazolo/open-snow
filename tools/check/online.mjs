// Is what lies online whole and does it work?  node tools/check/online.mjs https://<address> files [folder]   every large map byte for byte in length, a few of them bit for bit, and how the pages answer
//   bash tools/turn.sh node tools/check/online.mjs https://<address> look <prefix> [mountain]                 front page, map and game in a fresh browser: pictures, how long, what went wrong
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import puppeteer from '../chrome.mjs';
const [address, what, third, id = 'les-2-alpes'] = process.argv.slice(2), at = address.replace(/\/$/, ''), wait = ms => new Promise(r => setTimeout(r, ms)); // prettier-ignore
if (what === 'files') {
  const site = join(third ?? 'online', 'site'), sha = b => createHash('sha256').update(b).digest('hex').slice(0, 12); // prettier-ignore
  let bad = 0;
  for (const p of ['/', '/play', '/map?m=zermatt', '/map.html?m=zermatt&embed', '/home', '/play?mountain=verbier', '/not/there.bin']) {
    const r = await fetch(at + p, { redirect: 'manual' });
    console.log(p, r.status, r.headers.get('location') ?? '', r.headers.get('content-type'), r.headers.get('cache-control'));
  }
  const all = readdirSync(site, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !/^_|\.html$/.test(f.name)).map(f => relative(site, join(f.parentPath, f.name))),
    maps = all.filter(f => /packed|baked|\/maps\/[^/]+$/.test(f)), others = all.filter(f => !maps.includes(f)), some = (l, n) => l.filter((_, i) => i % Math.ceil(l.length / n) === 0); // prettier-ignore
  const list = [...maps.filter(f => !f.includes('walls-')), ...some(maps.filter(f => f.includes('walls-')), 60), ...some(others, 200)]; // prettier-ignore
  let next = 0, n = 0; // prettier-ignore
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let f; (f = list[next++]); ) {
        const size = statSync(join(site, f)).size, whole = size < 3e6 && next % 6 === 0, r = await fetch(`${at}/${f}`, { method: whole ? 'GET' : 'HEAD', headers: { 'accept-encoding': 'identity' } }); // prettier-ignore
        n++;
        const good = r.ok && (whole ? sha(Buffer.from(await r.arrayBuffer())) === sha(readFileSync(join(site, f))) : [null, String(size)].includes(r.headers.get('content-length')));
        if (!good) bad++, console.log('WRONG', f, r.status, r.headers.get('content-length'), size);
      }
    }),
  );
  console.log(bad ? `${bad} of ${n} files wrong` : `all ${n} files right`);
  process.exit(bad ? 1 : 0);
}
setTimeout(() => (console.log('too long'), process.exit(2)), 110000).unref();
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--window-size=1512,900'] }),
  p = await b.newPage(),
  said = new Map(),
  tell = t => said.set(t, (said.get(t) ?? 0) + 1);
await p.setViewport({ width: 1512, height: 900 });
p.on('console', m => ['error', 'warn'].includes(m.type()) && tell(`${m.type()} ${m.text().slice(0, 160)} ${m.location()?.url?.replace(at, '') ?? ''}`));
p.on('pageerror', e => tell(`ERROR ${String(e.stack ?? e).slice(0, 300)}`));
p.on('requestfailed', r => tell(`failed ${r.url().replace(at, '').slice(0, 90)} ${r.failure()?.errorText}`));
const see = async name => (await p.screenshot({ path: `${third}_${name}.jpg`, type: 'jpeg', quality: 88 }), console.log(name));
let from = Date.now(); // prettier-ignore
const took = w => console.log(w, ((Date.now() - from) / 1000).toFixed(1), 's');
await p.goto(at + '/', { waitUntil: 'load' });
took('front page');
await wait(3000);
await see('home');
from = Date.now();
await p.goto(`${at}/map?m=${id}`, { waitUntil: 'load' });
await p.waitForFunction('window.living', { timeout: 30000 }).then(() => took('map alive'), () => console.log('the map does not come alive')); // prettier-ignore
await wait(2500);
await see('map');
from = Date.now();
await p.goto(`${at}/play${id === 'les-2-alpes' ? '' : `?mountain=${id}`}`, { waitUntil: 'load' });
await p.waitForFunction('window.game?.ready', { timeout: 75000 }).then(() => took('game ready'), () => console.log('the game does not start')); // prettier-ignore
await wait(2500);
await see('title');
if (await p.evaluate(() => !!document.querySelector('#go'))) {
  await p.evaluate(() => document.querySelector('#go').click());
  await wait(6000);
  await p.keyboard.down('KeyW');
  await wait(3000);
  await p.keyboard.up('KeyW');
  await see('ride');
  console.log('kept in the browser:', await p.evaluate(async () => { const c = []; for (const n of await caches.keys()) c.push(`${n} ${(await (await caches.open(n)).keys()).length}`); return c.join(', '); }));
}
for (const [t, n] of said) console.log(n, t);
await b.close();
process.exit(0);
