// The trees without the game: an empty scene with a flat floor. node alone.mjs <port> <prefix> ['kind=spruce_tall' ...]   No question: the whole show.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const [, , port, pre, ...asks] = process.argv, CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--window-size=1600,1000'], defaultViewport: { width: 1600, height: 1000 } });
let bad = 0;
for (const ask of asks.length ? asks : ['']) {
  const p = await b.newPage(), files = [];
  p.on('request', r => files.push(new URL(r.url()).pathname));
  p.on('pageerror', e => { bad++; console.log('ERR', String(e.stack ?? e).slice(0, 1200)); });
  p.on('console', m => { if (m.type() === 'error' && ++bad < 4) console.log('error', m.text().slice(0, 700)); });
  await p.goto(`http://localhost:${port}/trees.html?${ask}`);
  await p.waitForFunction('window.look?.frames > 60', { timeout: 40000 }).catch(() => { bad++; console.log('never drew'); });
  const name = `shots/${pre}_${ask.replace(/\W+/g, '_') || 'all'}.png`;
  await p.screenshot({ path: name });
  const own = files.filter(f => f.startsWith('/src/') && !f.startsWith('/src/trees/')); // what it needs from outside its own folder
  console.log(name, 'also loads', own.join(' ') || 'nothing');
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
