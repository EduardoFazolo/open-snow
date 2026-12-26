// What the camera of ?light=new costs, part by part, in one page and in turns.   ALONE=1 bash tools/turn.sh node tools/snowlight/cost.mjs <port> [width] [height]
import puppeteer from '../chrome.mjs';
const [, , port, w = 1280, h = 720] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', `--window-size=${w},${h}`], defaultViewport: { width: +w, height: +h, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear&light=new`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  console.log(await p.evaluate(async () => {
    const g = game, C = g.camera, raf = () => new Promise(requestAnimationFrame), Q = g.renderer.backend.device.queue, pass = C.large.updateBefore, meter = C.meter;
    g.ui.show('ride'); g.play.manual = true; g.setHour(13.9); g.play.start(-4231, 331, 6.1, 9);
    for (let i = 0; i < 90; i++) { await raf(); g.sim(1 / 60); g.frame(); }
    const kinds = { 'old curve, no passes': [0, 0], 'old curve, passes': [0, 1], 'both, passes': [0.5, 1], 'new curve, no passes': [1, 0], 'new curve, passes': [1, 1] }, t = {}, js = []; let run = 0;
    for (let r = 0; r < 24; r++) for (const [n, [on, run]] of Object.entries(kinds)) {
      C.meter = function (o) { meter.call(this, o); this.on.value = on; }; C.on.value = on; C.large.updateBefore = run ? function (f) { const a = performance.now(); pass.call(this, f); js.push(performance.now() - a); } : () => {};
      for (let i = 0; i < 11; i++) { await raf(); const a = performance.now(); g.frame(); await Q.onSubmittedWorkDone(); if (i > 2) (t[n] ??= []).push(performance.now() - a); }
    }
    const c = g.renderer.domElement, q = (d, f) => d.sort((a, b) => a - b)[(d.length * f) | 0].toFixed(2);
    return `${c.width} x ${c.height}\n` + Object.entries(t).map(([n, d]) => `${n.padEnd(22)} quietest tenth ${q(d, 0.1)}, middle ${q(d, 0.5)} ms`).join('\n') + `\nthe passes alone, on the first core: ${q(js, 0.5)} ms`;
  }));
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
