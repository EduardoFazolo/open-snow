// What one redraw of the sun's view costs on the graphics chip: it happens every 22 m (near picture) and every 90 m (wide picture) while riding, and lands on
// a single frame. ALONE=1 bash tools/turn.sh node tools/check/shadows.mjs <port>
import puppeteer from 'puppeteer-core';
const [, , port] = process.argv, CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'], defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 } });
const p = await b.newPage();
p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 600)); process.exit(1); });
await p.goto(`http://localhost:${port}/?test&scale=0.77`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
for (const [n, at] of Object.entries({ forest: [-4700, 900, 270, 13], thick: [-5045, -1709, 300, 13], cretes: [-4231, 331, 350, 13.9], low_sun: [-4700, 900, 270, 16] }))
  console.log(n.padEnd(8), await p.evaluate(async ([x, z, h, hour]) => {
    const g = game, P = g.play, r = g.resort, A = g.renderer._animation, raf = () => new Promise(requestAnimationFrame);
    g.ui.show('ride'); P.manual = true; g.setHour(hour); g.terrain.light(g.sky, g.renderer, true); P.start(x, z, (h * Math.PI) / 180, 9);
    for (let i = 0; i < 90; i++) { await raf(); g.sim(1 / 60); g.frame(); }
    const F = r.forest, mid = d => d.sort((a, b) => a - b)[d.length >> 1];
    // six frames back to back, one of them with a redraw: what the six cost more is the redraw. Good to about 0.3 ms
    const run = async before => {
      g.timer.begin();
      for (let i = 0; i < 6; i++) { A.updateFrame(); g.terrain.light(g.sky, g.renderer); if (i === 3) before(); g.frame(); }
      return (await g.timer.end()).delta;
    };
    const near = () => { r.sat = null; }, wide = () => { r.sat2 = null; }, D = { none: [], near: [], wide: [], 'near without trees': [], 'wide without trees': [] };
    const bare = f => () => { f(); const s = F.shade; F.shade = () => {}; const v = F.caster.geometry.indirectOffset; F.caster.geometry.indirectOffset = []; F.back = () => { F.shade = s; F.caster.geometry.indirectOffset = v; }; };
    for (let k = 0; k < 16; k++) for (const [n, f] of [['none', () => {}], ['near', near], ['wide', wide], ['near without trees', bare(near)], ['wide without trees', bare(wide)]]) { D[n].push(await run(f)); F.back?.(); F.back = null; }
    const base = mid(D.none);
    return `one frame ${(base / 6).toFixed(1)} ms | extra for one redraw: ` + Object.entries(D).slice(1).map(([k, d]) => `${k} ${(mid(d) - base).toFixed(1)}`).join(', ') + ' ms';
  }, at));
await b.close();
process.exit(0);
