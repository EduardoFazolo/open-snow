// Pictures of the wobble-fx demo itself, from chosen places:  node tools/wobble/demo.mjs <prefix> <seats.json>   (first tools/wobble/serve.mjs, see docs/WOBBLE.md)
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [, , pre, list] = process.argv, seats = JSON.parse(readFileSync(list));
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 170000, args: ['--mute-audio', '--enable-webgl', '--ignore-gpu-blocklist'], defaultViewport: { width: 1000, height: 620 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 400)));
  await p.goto('http://127.0.0.1:5499/' + (process.env.PAGE ?? '') + 'ref.html'); await p.waitForFunction('window.ready', { timeout: 45000 });
  for (const [name, o] of Object.entries(seats)) { writeFileSync(`shots/${pre}_${name}.png`, Buffer.from(await p.evaluate(o => shoot(o), o), 'base64')); console.log(name); }
} finally { await b.close(); }
