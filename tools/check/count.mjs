// How many triangles the forest draws, by part and level of detail. node count.mjs <port> [place]
import puppeteer from 'puppeteer-core';
const [, , port, only] = process.argv, CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'], defaultViewport: { width: 1512, height: 982 } });
const p = await b.newPage();
p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 600)); process.exit(1); });
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
const S = { forest: [-4700, 900, 270, 13], thick: [-5045, -1709, 300, 13] };
for (const [n, at] of Object.entries(S)) {
  if (only && only !== n) continue;
  console.log(n, await p.evaluate(async ([x, z, h, hour]) => {
    const g = game, P = g.play, F = g.resort.forest, lib = await import('/src/trees/library.js');
    g.ui.show('ride'); P.manual = true; g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, 9);
    for (let i = 0; i < 150; i++) { await new Promise(requestAnimationFrame); g.sim(1 / 60); g.frame(); }
    const a = new Uint32Array(await g.renderer.getArrayBufferAsync(F.args)), rows = [];
    // args: count, instances, first index, base vertex, first instance. The draws come level by level: needles, wood, heavy snow, light snow of every bough, then trunks.
    let at = 0; const next = () => { const o = at; at += 5; return [a[o] / 3, a[o + 1]]; }, T = { needles: [], wood: [], snow: [], trunks: [] };
    for (let l = 0; l < 5; l++) {
      const s = { needles: [0, 0], wood: [0, 0], snow: [0, 0], trunks: [0, 0] }, add = (k, range) => { if (!range[1]) return; const [t, c] = next(); s[k][0] += t * c; s[k][1] += c; };
      for (const q of lib.boughs) { const d = q.lod[l]; add('needles', d.leaf); add('wood', d.solid); add('snow', d.snow0); add('snow', d.snow1); }
      for (const k of lib.kinds) add('trunks', k.lod[l].solid);
      for (const k in s) T[k].push(`${Math.round(s[k][0] / 1000)}k (${s[k][1]})`);
    }
    const [q, cards] = next();
    return `detail reach ${F.lod.value.toFixed(2)}\n` + Object.entries(T).map(([k, v]) => `  ${k.padEnd(8)} ${v.map(s => s.padStart(15)).join('')}`).join('\n') + `\n  far trees ${cards}`;
  }, at));
}
await b.close();
process.exit(0);
