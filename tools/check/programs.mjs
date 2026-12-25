// Which programs does the graphics chip get? node programs.mjs <port> <out.json>, then again after a change that must not change the picture:
// node programs.mjs <port> <new.json> <old.json> says which programs are new. The same programs mean the same picture at the same cost.
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';
const [, , port, out, old] = process.argv, CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1000,600'], defaultViewport: { width: 1000, height: 600 } });
const p = await b.newPage();
p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 1200)); process.exit(1); });
await p.evaluateOnNewDocument(() => {
  window.programs = [];
  const make = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (d) { programs.push(d.code); return make.call(this, d); };
});
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
const all = await p.evaluate(async () => {
  const g = game;
  g.terrain.light(g.sky, g.renderer, true);
  g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
  for (let i = 0; i < 5; i++) { await new Promise(requestAnimationFrame); g.frame(); }
  // names carry running numbers that say nothing: number them afresh in order of appearance
  return programs.map(c => { const n = new Map(); return c.replace(/\b([A-Za-z]+_?)(\d+)\b/g, (m, a) => (/^(vec|mat|f|u|i|texture_)$/.test(a) ? m : (n.has(m) || n.set(m, a + '#' + n.size), n.get(m)))); });
});
await b.close();
const count = l => l.reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map());
writeFileSync(out, JSON.stringify(all));
console.log(all.length, 'programs,', all.filter(c => c.includes('fn inside')).length, 'of them draw trees');
if (old) {
  const A = count(JSON.parse(readFileSync(old))), B = count(all), more = [...B].filter(([c, n]) => n > (A.get(c) ?? 0)), less = [...A].filter(([c, n]) => n > (B.get(c) ?? 0));
  console.log(more.length || less.length ? `DIFFERENT: ${more.length} new, ${less.length} gone` : 'the same programs');
  process.exit(more.length || less.length ? 1 : 0);
}
