// How much memory does a phone need for the game? The page as a phone of eight cores sees it, from the first byte to the ride (Mac only: `footprint` counts what the system really gives).
//   bash tools/turn.sh node tools/check/phone.mjs <port> ['?mountain=zermatt'] [seconds]     half a minute
// The program of the graphics chip shows about 1.2 GB more here than on a phone: what Apple's driver keeps for later and gives back when it is short. So count `chip holds`, what the game asked for.
// The network must stay unwatched (`networkEnabled: false`): watched by a script the page keeps a copy of all that came down, 200 MB.
import puppeteer from '../chrome.mjs';
import { count } from './chip.mjs';
import { execFile } from 'node:child_process';
const [, , port, query = '', after = 3] = process.argv,
  agent = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36',
  wait = s => new Promise(r => setTimeout(r, s * 1000)),
  mb = v => Math.round(v / 1048576),
  foot = pid => new Promise(r => execFile('/usr/bin/footprint', ['-p', String(pid), '-f', 'bytes', '--summary'], (e, o) => r(+(/footprint: (\d+)/i.exec(o ?? '')?.[1] ?? NaN))));
setTimeout(() => (console.log('too slow'), process.exit(2)), 110000).unref();
const b = await puppeteer.launch({ headless: true, networkEnabled: false, args: ['--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: null }),
  p = await b.newPage(),
  cdp = await p.createCDPSession(),
  sys = await b.target().createCDPSession();
await cdp.send('Emulation.setUserAgentOverride', { userAgent: agent, platform: 'Linux armv81', userAgentMetadata: { platform: 'Android', platformVersion: '16', architecture: '', model: '', mobile: true, brands: [] } }); // prettier-ignore
await p.setViewport({ width: 780, height: 360, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await p.evaluateOnNewDocument(count);
await p.evaluateOnNewDocument(() => {
  // the chip of such a phone reads no 32-bit number smoothly
  const has = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, 'features').get;
  Object.defineProperty(GPUAdapter.prototype, 'features', { get() { return new Set([...has.call(this)].filter(x => x !== 'float32-filterable')); } }); // prettier-ignore
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
});
let wrong = 0, say = 'loading', run = true; // prettier-ignore
p.on('pageerror', e => (wrong++, console.log('error', String(e).slice(0, 300))));
const rows = [], t0 = Date.now(); // prettier-ignore
const watch = (async () => {
  while (run) {
    const t = (Date.now() - t0) / 1000,
      all = (await sys.send('SystemInfo.getProcessInfo')).processInfo.filter(o => /renderer/i.test(o.type)),
      page = Math.max(...(await Promise.all(all.map(o => foot(o.id))))),
      ask = q => Promise.race([q, wait(1.5)]).catch(() => null),
      heap = await ask(cdp.send('Runtime.getHeapUsage')),
      chip = await ask(p.evaluate(() => (window.budget ? [...budget.held.values()].reduce((a, o) => a + o.bytes, 0) : 0)));
    rows.push({ t, say, page, heap: heap?.usedSize, arrays: heap?.backingStorageSize, chip });
    await wait(0.06);
  }
})();
await p.goto(`http://localhost:${port}/${query || '?'}${query ? '&' : ''}packed=1`, { waitUntil: 'domcontentloaded' });
const ready = await p.waitForFunction('window.game?.ready', { timeout: 80000, polling: 100 }).then(() => (Date.now() - t0) / 1000, () => 0); // prettier-ignore
if (ready) {
  say = 'title';
  await wait(+after);
  await p.evaluate(() => document.querySelector('#go')?.click());
  say = 'ride';
  await p.waitForFunction('!game.ui.sight?.on', { timeout: 15000 }).catch(() => {});
  await wait(+after);
}
run = false;
await watch;
console.log(ready ? `ready after ${ready.toFixed(1)} s` : 'never ready');
for (const s of ['loading', 'title', 'ride']) {
  const l = rows.filter(r => r.say === s), most = k => mb(Math.max(...l.map(r => r[k] || 0))); // prettier-ignore
  if (l.length) console.log(`${s.padEnd(8)} MB at most: page ${most('page')}, in it numbers of the maps ${most('arrays')} and scripts ${most('heap')}; the chip holds ${most('chip')}; at its end the page has ${mb(l.at(-1).page)}`);
}
await Promise.race([b.close(), wait(4)]);
process.exit(ready && !wrong ? 0 : 1);
