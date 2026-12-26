// Does the picture hang when the camera of ?light=new changes its program (dusk, weather)?   bash tools/turn.sh node tools/snowlight/swap.mjs <port>
import puppeteer from '../chrome.mjs';
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => /error|warn/.test(m.type()) && console.log(m.text().slice(0, 300)));
  await p.goto(`http://localhost:${process.argv[2]}/?test&scale=0.77&day=clear&light=new`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  console.log(await p.evaluate(async () => {
    const g = game, C = g.camera, D = g.renderer.backend.device, meter = C.meter, raf = () => new Promise(requestAnimationFrame), out = []; let made = 0, on = 1;
    for (const k of ['createRenderPipeline', 'createRenderPipelineAsync']) { const f = D[k]; D[k] = d => (made++, f.call(D, d)); }
    C.meter = function (o) { meter.call(this, o); this.on.value = on; };
    g.ui.show('ride'); g.play.manual = true; g.setHour(13); g.play.start(-4231, 331, 6.1, 9);
    const one = async () => { await raf(); const t = performance.now(); g.frame(); await D.queue.onSubmittedWorkDone(); return performance.now() - t; };
    for (let i = 0; i < 90; i++) { g.sim(1 / 60); await one(); }
    for (const to of [1, 0.5, 0, 0.5, 1]) { const was = made; C.on.value = on = to; const a = await one(), rest = []; for (let i = 0; i < 20; i++) rest.push(await one()); out.push(`to ${to}: first picture ${a.toFixed(1)} ms, then ${rest.sort((x, y) => x - y)[10].toFixed(1)}, programs made ${made - was}`); }
    return out.join('\n');
  }));
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
