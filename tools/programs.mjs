// Writes down which programs a start asks of the graphics chip, for everybody's first visit: public/programs.bin (src/programs.js, src/kept.js). A program that has changed since is made as
// always, only later: nothing can go wrong with an old file, the first start just loses what it gained. So run it now and then, on the computer most people have, before a release:
//   bash tools/turn.sh node tools/programs.mjs <port>          writes it
//   bash tools/turn.sh node tools/programs.mjs <port> look     only says how many still fit
import puppeteer from './chrome.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
const [, , port, what] = process.argv,
  FILE = 'public/programs.bin',
  LEVELS = { 2: 'ultra', 1: 'medium', 0: 'low', '0p': 'low&smooth=plain' }, // with the full maps, with those a computer other than a Mac begins with, with the smallest, and as a phone paints them (`sort` in src/main.js)
  codes = [],
  sizes = {},
  words = (list, codes) => list.map(p => p.replace(/"code\$":(\d+)/g, (_, i) => codes[i])),
  old = existsSync(FILE) ? JSON.parse(gunzipSync(readFileSync(FILE))) : null;
for (const [maps, level] of Object.entries(LEVELS)) {
  const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 } });
  try {
    const p = await b.newPage();
    // a start that finds everything in the list has nothing to write down: it must not find the list
    await p.evaluateOnNewDocument(() => {
      const get = window.fetch;
      window.fetch = (a, ...o) => (a === '/programs.bin' ? Promise.reject(Error('not now')) : get(a, ...o));
    });
    // a phone's chip reads no 32-bit numbers smoothly (src/wobble/job.js) and keeps a height as two bytes (src/sixteen.js): those programs are others
    if (maps === '0p') await p.evaluateOnNewDocument(() => {
      const P = GPUAdapter.prototype, all = Object.getOwnPropertyDescriptor(P, 'features').get, ask = P.requestDevice, less = l => new Set([...l].filter(n => n !== 'float32-filterable' && !n.startsWith('texture-formats-tier')));
      Object.defineProperty(P, 'features', { get() { return less(all.call(this)); } });
      P.requestDevice = function (d = {}) { return ask.call(this, { ...d, requiredFeatures: [...less(d.requiredFeatures ?? [])] }); };
    });
    await p.goto(`http://localhost:${port}/?level=${level}&day=clear`);
    const now = JSON.parse(await (await p.waitForFunction(async () => (await (await caches.open('open-snow')).match('/kept/programs'))?.text(), { timeout: 100000, polling: 500 })).jsonValue()),
      number = i => (codes.includes(now.codes[i]) ? codes.indexOf(now.codes[i]) : codes.push(now.codes[i]) - 1),
      had = new Set(words(old?.sizes?.[maps]?.programs ?? [], old?.codes));
    console.log(`${level}: ${words(now.programs, now.codes).filter(w => had.has(w)).length} of ${now.programs.length} programs stand in ${FILE} already`);
    sizes[maps] = { first: now.first, programs: now.programs.map(t => t.replace(/"code\$":(\d+)/g, (_, i) => `"code$":${number(+i)}`)) };
  } finally {
    await b.close();
  }
}
if (what !== 'look') {
  const z = gzipSync(JSON.stringify({ codes, sizes }), { level: 9 });
  writeFileSync(FILE, z);
  console.log(`written: ${(z.length / 1e6).toFixed(2)} MB`);
}
process.exit(0); // a browser that closes slowly must not hold the turn
